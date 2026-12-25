import type { AssistantThread, AssistantTurn, FileUrl } from "@gadaboo/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Attachment, RoundRequest } from "../src/ai";
import { createScriptedAdapter, type ScriptStep } from "../src/ai/scripted";
import type { Extracted, InboxReader, ReaderMessage } from "../src/services/inbox/reader";
import { client, signIn, startHarness, type Harness } from "./harness";
import { form, jpeg, pdf, type FormPart } from "./upload-kit";

/** Photos and PDFs sent to the agent: read, kept in the chat, private, and deleted with it. */

const TRIP = "asia-2027";
let steps: ((request: RoundRequest) => ScriptStep | Promise<ScriptStep>)[] = [];
const model = createScriptedAdapter();
model.script("assistant", (request) => (steps.shift() ?? (() => ({ text: "Got it." })))(request));
const sent = () => {
  const entry = [...model.requests("assistant").at(-1)!.transcript].reverse().find((e) => e.role === "member")!;
  const parts = entry.role === "member" ? entry.parts : [];
  return { types: parts.filter((p): p is Attachment => typeof p !== "string").map((p) => p.mediaType), words: parts.filter((p) => typeof p === "string").join("\n") };
};

let found: Extracted = { items: [] };
let read: ReaderMessage[] = [];
let reading: Promise<void> | undefined;
const reader: InboxReader = {
  name: "gemini",
  async read(message) {
    read.push(message);
    await reading;
    return found;
  },
};

let h: Harness;
let owner: Awaited<ReturnType<typeof signIn>>;
let editor: Awaited<ReturnType<typeof signIn>>;

async function send(token: string, chatId: string, message: string | null, files: Omit<FormPart, "name">[], trip = TRIP) {
  const { payload, headers } = form([
    ...(message === null ? [] : [{ name: "message", value: message }]),
    { name: "chatId", value: chatId },
    ...files.map((f) => ({ ...f, name: "file" })),
  ]);
  const res = await h.app.inject({ method: "POST", url: `/trips/${trip}/assistant`, payload, headers: { ...headers, authorization: `Bearer ${token}` } });
  return res.statusCode;
}
const thread = async (who: { api: typeof editor.api }, chat: string, trip = TRIP) => (await who.api.get<AssistantThread>(`/trips/${trip}/assistant?chat=${chat}`)).body;
const photo = async () => ({ filename: "sign.jpg", type: "image/jpeg", data: await jpeg() });
const ticket = (name = "ticket.pdf") => ({ filename: name, type: "application/pdf", data: pdf(2) });

beforeAll(async () => {
  h = await startHarness({ modelAdapter: model, inboxReader: reader, env: { AI_MEMBER_AGENT_TURNS: "200" } });
  owner = await signIn(h.app, "Files Owner");
  editor = await signIn(h.app, "Files Editor");
  await owner.api.post(`/invites/${h.ownerInvite}/accept`);
  const invite = await owner.api.post(`/trips/${TRIP}/invites`, { role: "editor" });
  await editor.api.post(`/invites/${invite.body.token}/accept`);
});
afterAll(async () => {
  await h?.close();
});
beforeEach(() => {
  steps = [];
  read = [];
  found = { items: [] };
});

describe("files in a chat with the agent", () => {
  it("sends a photo and a PDF to the model and keeps them on the question", async () => {
    expect(await send(editor.token, "files", "Do these match?", [await photo(), ticket()])).toBe(200);
    expect(sent()).toEqual({ types: ["image/jpeg", "application/pdf"], words: "Do these match?" });
    const turn = (await thread(editor, "files")).turns[0]!;
    expect(turn.attachments).toMatchObject([
      { name: "sign.jpg", kind: "image" },
      { name: "ticket.pdf", kind: "pdf" },
    ]);
    expect(turn.attachments!.every((a) => a.fileId)).toBe(true);
  });

  it("lets only the sender open them", async () => {
    const [image, doc] = (await thread(editor, "files")).turns[0]!.attachments!;
    const url = await editor.api.get<FileUrl>(`/files/${doc!.fileId}`);
    expect(url.body.contentType).toBe("application/pdf");
    const raw = await h.app.inject({ method: "GET", url: new URL(url.body.url).pathname + new URL(url.body.url).search });
    expect(raw.rawPayload.equals(pdf(2))).toBe(true);
    // The trip's owner is on the trip, but the chat isn't theirs.
    for (const file of [image, doc]) expect((await owner.api.get(`/files/${file!.fileId}`)).status).toBe(404);
  });

  it("takes files without words, and names the chat after them", async () => {
    expect(await send(editor.token, "bare", null, [ticket("hiroshima-hotel.pdf")])).toBe(200);
    expect(sent().types).toEqual(["application/pdf"]);
    expect(sent().words).toContain("without a message");
    const t = await thread(editor, "bare");
    expect(t.title).toBe("hiroshima-hotel.pdf");
    expect(t.turns[0]).toMatchObject({ role: "user", text: "" });
    expect(await send(editor.token, "nothing", null, [])).toBe(400);
  });

  it("still sees them on the next question and on a second try, but not for ever", async () => {
    await editor.api.post(`/trips/${TRIP}/assistant`, { message: "What time is check-in?", chatId: "bare" });
    expect(sent().types).toEqual(["application/pdf"]);
    expect(sent().words).toContain("What time is check-in?");
    await editor.api.post(`/trips/${TRIP}/assistant`, { retry: true, chatId: "bare" });
    expect(sent().types).toEqual(["application/pdf"]);
    for (const message of ["One", "Two", "Three"]) await editor.api.post(`/trips/${TRIP}/assistant`, { message, chatId: "bare" });
    expect(sent().types).toEqual([]);
    // The history still says a file was there.
    expect(JSON.stringify(model.requests("assistant").at(-1)!.transcript)).toContain("hiroshima-hotel.pdf");
  });

  it("refuses a fourth file and one that isn't a photo or PDF", async () => {
    expect(await send(editor.token, "many", "All of these", [ticket(), ticket(), ticket(), ticket()])).toBe(413);
    expect(await send(editor.token, "many", "This", [{ filename: "notes.txt", type: "text/plain", data: Buffer.from("hello") }])).toBe(415);
    expect((await thread(editor, "many")).turns).toEqual([]);
  });

  it("stores a stopped question and its file without waiting for the booking reader", async () => {
    let finish = () => {};
    reading = new Promise((resolve) => (finish = resolve));
    const url = await h.app.listen({ port: 0, host: "127.0.0.1" });
    const { payload, headers } = form([{ name: "chatId", value: "stopped" }, { ...ticket(), name: "file" }]);
    const stop = new AbortController();
    const asked = fetch(`${url}/trips/${TRIP}/assistant`, {
      method: "POST",
      body: new Uint8Array(payload),
      headers: { ...headers, authorization: `Bearer ${editor.token}` },
      signal: stop.signal,
    }).then((res) => res.text());
    try {
      await expect.poll(() => read.length).toBe(1);
      stop.abort();
      await asked.catch(() => {});
      await expect.poll(async () => (await thread(editor, "stopped")).turns.length, { timeout: 5000 }).toBe(2);
      expect((await thread(editor, "stopped")).turns[0]!.attachments![0]!.fileId).toBeTruthy();
    } finally {
      finish();
      reading = undefined;
    }
  });

  it("offers a booking in a PDF", async () => {
    const stay = {
      kind: "stay" as const,
      summary: "Hiroshima hotel, 2 nights",
      expense: null,
      leg: null,
      activity: null,
      stay: { status: "booked" as const, hotelName: "Hiroshima hotel", cityCode: "SEL", areaName: null, checkIn: "2027-05-10", checkOut: "2027-05-12", rooms: 1, perNightCad: 150, url: null, bookingRef: "H1" },
    };
    found = { items: [stay] };
    await send(editor.token, "booking", "Is this right?", [ticket("hotel.pdf"), await photo()]);
    expect(read).toHaveLength(1);
    expect(read[0]!.pdfs.map((p) => p.name)).toEqual(["hotel.pdf"]);
    expect(read[0]!.images).toHaveLength(1);
    const turns = (await thread(editor, "booking")).turns;
    expect(turns.at(-1)!.bookings).toMatchObject([{ kind: "stay", status: "open" }]);
    // Asking again could offer it twice.
    expect((await editor.api.post(`/trips/${TRIP}/assistant`, { retry: true, chatId: "booking" })).status).toBe(400);
  });

  it("deletes the files with the chat", async () => {
    const ids = (await thread(editor, "files")).turns[0]!.attachments!.map((a) => a.fileId!);
    expect((await editor.api.del(`/trips/${TRIP}/assistant/chats/files`)).status).toBe(204);
    for (const id of ids) expect((await editor.api.get(`/files/${id}`)).status).toBe(404);
  });

  it("keeps no files when the chat is deleted while it answers", async () => {
    await send(editor.token, "midway", "First", []);
    const before = await h.db.query<{ n: number }>("MATCH (f:Upload) RETURN count(f) AS n", {});
    steps = [
      async () => {
        await editor.api.del(`/trips/${TRIP}/assistant/chats/midway`);
        return { text: "Too late." };
      },
    ];
    expect(await send(editor.token, "midway", "Look", [ticket()])).toBe(200);
    expect((await thread(editor, "midway")).turns).toEqual([]);
    expect(await h.db.query("MATCH (f:Upload) RETURN count(f) AS n", {})).toEqual(before);
  });

  it("moves a guest's chats and files to the account they sign up with", async () => {
    const guest = (await client(h.app).post("/auth/guest", {})).body as { token: string };
    const g = client(h.app, guest.token);
    const trip = (await g.post("/trips", { name: "Guest trip", startDate: "2027-09-01", travellers: 2 })).body.id as string;
    await g.post(`/trips/${trip}/assistant`, { message: "Guest first" });
    expect(await send(guest.token, "docs", "My ticket", [ticket()], trip)).toBe(200);
    const fileId = (await thread({ api: g }, "docs", trip)).turns[0]!.attachments![0]!.fileId!;

    const ana = await signIn(h.app, "Files Ana");
    const invite = await g.post(`/trips/${trip}/invites`, { role: "editor" });
    // Guests may not be able to invite; joining by the claim alone is fine too.
    if (invite.status < 300) {
      await ana.api.post(`/invites/${invite.body.token}/accept`);
      await ana.api.post(`/trips/${trip}/assistant`, { message: "Ana first" });
    }
    expect((await ana.api.post("/auth/claim", { guestToken: guest.token })).status).toBe(200);
    const list = (await ana.api.get<{ chats: { id: string; title: string }[] }>("/assistant/chats")).body.chats.map((c) => c.title);
    expect(list).toEqual(expect.arrayContaining(["Guest first", "My ticket", ...(invite.status < 300 ? ["Ana first"] : [])]));
    expect((await ana.api.get(`/files/${fileId}`)).status).toBe(200);
    const docs = (await ana.api.get<{ chats: { id: string; title: string }[] }>("/assistant/chats")).body.chats.find((c) => c.title === "My ticket")!;
    expect(((await thread(ana, docs.id, trip)).turns[0] as AssistantTurn).attachments![0]!.fileId).toBe(fileId);
    expect((await ana.api.del(`/trips/${trip}/assistant/chats/${docs.id}`)).status).toBe(204);
    expect((await ana.api.get(`/files/${fileId}`)).status).toBe(404);
  });
});
