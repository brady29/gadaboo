import {
  agentChatId,
  ASSISTANT_MAX_MESSAGE,
  assistantAskBody,
  assistantSettingsBody,
  canRetry,
  PROPOSAL_STALE_MESSAGE,
  renameChatBody,
  type AgentChat,
  type AgentChatList,
  type AssistantEvent,
  type AssistantProposalResult,
  type AssistantSettings,
  type AssistantThread,
} from "@gadaboo/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppContext } from "../app";
import { AppError } from "../errors";
import type { InlineMedia } from "../services/assistant/service";
import { isAudio, multipartScope, readUploads, uploadBodyLimit, UPLOAD_RULES, type UploadedFile } from "../services/uploads";
import { parseWebOrigins } from "../origins";

const idParams = z.object({ id: z.string().min(1) });
const proposalParams = z.object({ id: z.string().min(1), proposalId: z.string().min(1).max(80) });
const chatParams = z.object({ id: z.string().min(1), chatId: agentChatId });
const threadQuery = z.object({ chat: agentChatId.optional() });
const HEARTBEAT_MS = 15_000;
/** The demo account is read-only; this is what it sees instead of the generic message. */
const DEMO_MESSAGE = "Asking the assistant is off for the demo account, so public visitors don't run up a bill. Here's an example conversation instead.";
const DEMO_PROPOSAL_MESSAGE = "The demo account is read-only, so it can't apply suggested changes.";

/** JSON questions keep the API's usual body limit; only the multipart variant may carry a photo or a clip. */
const JSON_LIMIT = 64 * 1024;

export function assistantRoutes(app: FastifyInstance, ctx: AppContext) {
  const { config, guards, assistant } = ctx;
  const chatOn = config.CHAT === "on";
  const allowed = parseWebOrigins(config.WEB_ORIGIN);

  /** My chats on every trip I'm on, the latest first. */
  app.get("/assistant/chats", async (req): Promise<AgentChatList> => ({ chats: await assistant.chats(ctx.user(req)) }));

  /** One of my chats on this trip (`?chat=`, else the latest), and whether I can ask. */
  app.get("/trips/:id/assistant", async (req): Promise<AssistantThread> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { role } = await guards.trip(user, id, "viewer");
    return assistant.thread(user, id, role, ctx.parse(threadQuery, req.query).chat);
  });

  /** Rename one of my chats. */
  app.patch("/trips/:id/assistant/chats/:chatId", { config: { demoMessage: DEMO_MESSAGE } }, async (req): Promise<AgentChat> => {
    const user = ctx.user(req);
    const { id, chatId } = ctx.parse(chatParams, req.params);
    const { title } = ctx.parse(renameChatBody, req.body);
    await guards.trip(user, id, "viewer");
    return assistant.renameChat(user, id, chatId, title);
  });

  /** Delete one of my chats, and the files sent in it. */
  app.delete("/trips/:id/assistant/chats/:chatId", { config: { demoMessage: DEMO_MESSAGE } }, async (req, reply) => {
    const user = ctx.user(req);
    const { id, chatId } = ctx.parse(chatParams, req.params);
    await guards.trip(user, id, "viewer");
    await assistant.deleteChat(user, id, chatId);
    reply.status(204);
  });

  /**
   * Apply one of my suggested changes: the normal API request(s), made as me.
   * If the route changed since it was suggested, it becomes stale and this
   * answers 409 with "The plan changed; ask again."
   */
  app.post(
    "/trips/:id/assistant/proposals/:proposalId/apply",
    { config: { demoMessage: DEMO_PROPOSAL_MESSAGE } },
    async (req): Promise<AssistantProposalResult> => {
      const user = ctx.user(req);
      const { id, proposalId } = ctx.parse(proposalParams, req.params);
      await guards.trip(user, id, "editor");
      const proposal = await assistant.applyProposal(user, id, proposalId);
      if (proposal.status === "stale") throw new AppError(409, "version_conflict", proposal.note ?? PROPOSAL_STALE_MESSAGE, { proposal });
      return { proposal };
    },
  );

  /** Dismiss one of my suggested changes. */
  app.post(
    "/trips/:id/assistant/proposals/:proposalId/dismiss",
    { config: { demoMessage: DEMO_PROPOSAL_MESSAGE } },
    async (req): Promise<AssistantProposalResult> => {
      const user = ctx.user(req);
      const { id, proposalId } = ctx.parse(proposalParams, req.params);
      await guards.trip(user, id, "editor");
      return { proposal: await assistant.dismissProposal(user, id, proposalId) };
    },
  );

  /** My own agent settings: "Ask me first" turns every change into a card to approve. */
  app.put("/trips/:id/assistant/settings", { config: { demoMessage: DEMO_PROPOSAL_MESSAGE } }, async (req): Promise<AssistantSettings> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { askFirst } = ctx.parse(assistantSettingsBody, req.body);
    const { role } = await guards.trip(user, id, "viewer");
    return assistant.settings(user, role, askFirst);
  });

  /** Deletes my latest chat (today's question count stays); web builds from before there were many chats call this. */
  app.delete("/trips/:id/assistant", { config: { demoMessage: DEMO_MESSAGE } }, async (req, reply) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    await guards.trip(user, id, "viewer");
    await assistant.clear(user, id);
    reply.status(204);
  });

  /**
   * Ask a question. Answers stream as server-sent events (see AssistantEvent):
   * `text` deltas, `tool` activity lines, then `done` with the stored turn
   * (references, citations) or `error`.
   *
   * `chatId` names the chat (the latest when left out); a new one starts with its first question. `retry` asks the
   * chat's last question again and replaces its answer.
   *
   * As multipart/form-data it takes the `message`, the `chatId`, and up to 3 photos and PDFs or one voice clip (up to
   * 30 seconds, 1 MB). Files can come without a message, and are kept with the question. A clip is transcribed first: the first event is `transcript`, with what was heard, which then stands for
   * the message, and changes it leads to are marked as made by voice. Files go with the message to Gemini, and a
   * booking in one is offered with "Save as booking".
   */
  multipartScope(app, (scope) => {
    scope.post(
      "/trips/:id/assistant",
      {
        config: { demoMessage: DEMO_MESSAGE },
        bodyLimit: uploadBodyLimit(UPLOAD_RULES.assistant),
        onRequest: async (req) => {
          const multipart = String(req.headers["content-type"] ?? "").toLowerCase().startsWith("multipart/");
          if (!multipart && Number(req.headers["content-length"] ?? 0) > JSON_LIMIT) throw new AppError(413, "bad_request", "That question is too long.");
        },
      },
      async (req, reply) => {
        const user = ctx.user(req);
        const { id } = ctx.parse(idParams, req.params);
        if (!assistant.enabled) throw new AppError(503, "unavailable", "The trip assistant is turned off here.");
        const { role } = await guards.trip(user, id, "viewer");

        let message = "";
        let chat: string | undefined;
        let retry = false;
        let clip: InlineMedia | null = null;
        let files: UploadedFile[] = [];
        if (req.isMultipart()) {
          const sent = await readUploads(req, UPLOAD_RULES.assistant);
          message = (sent.fields.message ?? "").trim();
          chat = sent.fields.chatId ? ctx.parse(agentChatId, sent.fields.chatId) : undefined;
          if (message.length > ASSISTANT_MAX_MESSAGE) throw new AppError(400, "bad_request", `Keep questions under ${ASSISTANT_MAX_MESSAGE} characters`);
          const voice = sent.files.find((f) => isAudio(f.kind));
          if (voice) clip = { mimeType: voice.mimeType, data: voice.bytes.toString("base64") };
          files = sent.files.filter((f) => !isAudio(f.kind));
          if (!clip && !message && !files.length) throw new AppError(400, "bad_request", "Ask a question");
        } else {
          const body = ctx.parse(assistantAskBody, req.body);
          message = body.message;
          chat = body.chatId;
          retry = body.retry ?? false;
        }

        const prepared = await assistant.prepare(user, id, chat);
        const last = retry ? prepared.turns.at(-2) : undefined;
        if (retry) {
          if (!last || !canRetry(prepared.turns)) throw new AppError(400, "bad_request", "That answer can't be tried again. Ask a new question instead.");
          message = last.text;
        }
        // One agent turn from today's allowance (429 "ai_limit" when it's used up).
        await ctx.ai.charge(user, "agent");
        await assistant.count(user, id);

        const origin = req.headers.origin;
        reply.hijack();
        const res = reply.raw;
        res.writeHead(200, {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache, no-transform",
          connection: "keep-alive",
          "x-accel-buffering": "no",
          ...(origin && allowed.allows(origin) ? { "access-control-allow-origin": origin, vary: "Origin" } : {}),
        });
        const controller = new AbortController();
        // The browser closed the panel or lost the connection before the answer finished.
        res.on("close", () => {
          if (!res.writableEnded) controller.abort();
        });
        const send = (event: AssistantEvent) => {
          if (!res.writableEnded && !res.destroyed) res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
        };
        const heartbeat = setInterval(() => {
          if (!res.writableEnded) res.write(`: ping\n\n`);
        }, HEARTBEAT_MS);
        try {
          await ctx.ai.run(user, "agent", async () => {
            if (clip) {
              const heard = await assistant.transcribe(clip, controller.signal);
              if (!heard) {
                send({ type: "error", message: assistant.nothingHeard });
                return;
              }
              send({ type: "transcript", text: heard });
              message = heard;
            }
            const name = prepared.detail.members.find((m) => m.id === user.id)?.name ?? user.name ?? null;
            const bookings = files.length ? assistant.offerBookings(user, id, role, files, message, name) : undefined;
            await assistant.ask(
              {
                user,
                tripId: id,
                role,
                message,
                send,
                signal: controller.signal,
                via: clip || last?.input === "voice" ? "voice" : "agent",
                ...(clip ? { input: "voice" as const } : last?.input ? { input: last.input } : files.some((f) => f.kind !== "pdf") ? { input: "photo" as const } : {}),
                files,
                retry,
                ...(bookings ? { bookings } : {}),
                suggest: chatOn,
              },
              prepared,
            );
          });
        } catch (err) {
          req.log.error({ err }, "assistant failed");
          send({ type: "error", message: "Something went wrong while answering. Try again." });
        } finally {
          clearInterval(heartbeat);
          if (!res.writableEnded) res.end();
        }
      },
    );
  });
}
