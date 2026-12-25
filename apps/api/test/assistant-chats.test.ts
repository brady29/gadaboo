import type { AgentChatList, AssistantThread, RouteView } from "@gadaboo/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { RoundRequest } from "../src/ai";
import { createScriptedAdapter, type ScriptStep } from "../src/ai/scripted";
import { assistantRepository } from "../src/repositories/assistant";
import { client, signIn, startHarness, type Harness } from "./harness";

/** Many private chats with the agent on one trip. */

const TRIP = "asia-2027";
const MAIN = "route-main";
const NOTE = "The palace is closed on Tuesdays";

let steps: ((request: RoundRequest) => ScriptStep | Promise<ScriptStep>)[] = [];
const model = createScriptedAdapter();
model.script("assistant", (request) => (steps.shift() ?? (() => ({ text: "Sure." })))(request));
const lastRequest = () => model.requests("assistant").at(-1)!;

let h: Harness;
let editor: Awaited<ReturnType<typeof signIn>>;
let owner: Awaited<ReturnType<typeof signIn>>;

type Who = typeof editor;
const ask = (who: Who, body: Record<string, unknown>) => who.api.post(`/trips/${TRIP}/assistant`, body);
const thread = async (who: Who, chat?: string) => (await who.api.get<AssistantThread>(`/trips/${TRIP}/assistant${chat ? `?chat=${chat}` : ""}`)).body;
const chats = async (who: Who) => (await who.api.get<AgentChatList>("/assistant/chats")).body.chats;
const texts = (t: AssistantThread) => t.turns.map((x) => x.text);
const seoul = async () => (await editor.api.get<RouteView>(`/routes/${MAIN}`)).body.stops.find((s) => s.city.code === "SEL")!;

beforeAll(async () => {
  h = await startHarness({ modelAdapter: model, env: { AI_MEMBER_AGENT_TURNS: "200" } });
  owner = await signIn(h.app, "Chats Owner");
  editor = await signIn(h.app, "Chats Editor");
  await owner.api.post(`/invites/${h.ownerInvite}/accept`);
  const invite = await owner.api.post(`/trips/${TRIP}/invites`, { role: "editor" });
  await editor.api.post(`/invites/${invite.body.token}/accept`);
});
afterAll(async () => {
  await h?.close();
});
beforeEach(() => {
  steps = [];
});

describe("chats with the agent", () => {
  it("starts with one empty chat that isn't listed", async () => {
    expect(await thread(editor)).toMatchObject({ chatId: "main", title: null, turns: [] });
    expect(await chats(editor)).toEqual([]);
  });

  it("keeps each chat's questions and history apart, named from its first question, newest first", async () => {
    // Asked without a chat, as the web did before: the first chat.
    expect((await ask(editor, { message: "What's still unbooked?" })).status).toBe(200);
    expect((await ask(editor, { message: "Where should we eat in Seoul?", chatId: "food" })).status).toBe(200);
    // The new chat's question went without the other chat's history.
    expect(lastRequest().transcript).toEqual([{ role: "member", parts: ["Where should we eat in Seoul?"] }]);

    expect(texts(await thread(editor, "main"))).toEqual(["What's still unbooked?", "Sure."]);
    expect(texts(await thread(editor, "food"))).toEqual(["Where should we eat in Seoul?", "Sure."]);
    expect((await chats(editor)).map(({ id, tripId, title }) => ({ id, tripId, title }))).toEqual([
      { id: "food", tripId: TRIP, title: "Where should we eat in Seoul?" },
      { id: "main", tripId: TRIP, title: "What's still unbooked?" },
    ]);

    await ask(editor, { message: "And the flights?", chatId: "main" });
    expect((await chats(editor)).map((c) => c.id)).toEqual(["main", "food"]);
    // No chat named: the latest one.
    expect((await thread(editor)).chatId).toBe("main");
    // Only looking at a chat doesn't move it up.
    await thread(editor, "food");
    expect((await chats(editor)).map((c) => c.id)).toEqual(["main", "food"]);
  });

  it("shortens a long first question for the name", async () => {
    await ask(editor, { message: `Plan our first full day in Kyoto with an early start\nand ${"a very long list of temples ".repeat(8)}`, chatId: "long" });
    const title = (await chats(editor)).find((c) => c.id === "long")!.title;
    expect(title).toMatch(/^Plan our first full day in Kyoto/);
    expect(title.length).toBeLessThanOrEqual(60);
    expect(title).not.toContain("\n");
  });

  it("is private: nobody else sees a chat, whatever id they ask for", async () => {
    expect(await chats(owner)).toEqual([]);
    expect((await thread(owner, "food")).turns).toEqual([]);
    expect((await owner.api.patch(`/trips/${TRIP}/assistant/chats/food`, { title: "Mine now" })).status).toBe(404);
    expect((await owner.api.del(`/trips/${TRIP}/assistant/chats/food`)).status).toBe(404);
    // The same id on the other member's side is their own chat.
    await ask(owner, { message: "My own food chat", chatId: "food" });
    expect(texts(await thread(owner, "food"))).toEqual(["My own food chat", "Sure."]);
    expect(texts(await thread(editor, "food"))).toEqual(["Where should we eat in Seoul?", "Sure."]);
    expect((await editor.api.get(`/trips/${TRIP}/assistant?chat=a:b`)).status).toBe(400);
    expect((await ask(editor, { message: "Hi", chatId: "../x" })).status).toBe(400);
  });

  it("renames and deletes a chat", async () => {
    expect((await editor.api.patch(`/trips/${TRIP}/assistant/chats/food`, { title: "  Seoul food  " })).body).toMatchObject({ id: "food", title: "Seoul food" });
    expect((await editor.api.patch(`/trips/${TRIP}/assistant/chats/food`, { title: "  " })).status).toBe(400);
    // A later question keeps the name.
    await ask(editor, { message: "Anything vegetarian?", chatId: "food" });
    expect((await chats(editor)).find((c) => c.id === "food")!.title).toBe("Seoul food");

    const used = (await thread(editor)).usedToday;
    expect((await editor.api.del(`/trips/${TRIP}/assistant/chats/food`)).status).toBe(204);
    expect((await chats(editor)).some((c) => c.id === "food")).toBe(false);
    expect((await thread(editor, "food")).turns).toEqual([]);
    // Deleting gives no questions back.
    expect((await thread(editor)).usedToday).toBe(used);
    expect((await editor.api.del(`/trips/${TRIP}/assistant/chats/food`)).status).toBe(404);
  });

  it("stays deleted when it is deleted while its answer streams", async () => {
    await ask(editor, { message: "First", chatId: "gone" });
    steps = [
      async () => {
        expect((await editor.api.del(`/trips/${TRIP}/assistant/chats/gone`)).status).toBe(204);
        return { text: "Too late." };
      },
    ];
    expect((await ask(editor, { message: "Second", chatId: "gone" })).status).toBe(200);
    expect((await thread(editor, "gone")).turns).toEqual([]);
  });

  it("leaves out chats on trips the member has left", async () => {
    const leaver = await signIn(h.app, "Chats Leaver");
    const invite = await owner.api.post(`/trips/${TRIP}/invites`, { role: "viewer" });
    await leaver.api.post(`/invites/${invite.body.token}/accept`);
    await ask(leaver, { message: "Hello" });
    expect(await chats(leaver)).toHaveLength(1);
    const me = (await leaver.api.get("/me")).body.id as string;
    expect((await owner.api.del(`/trips/${TRIP}/members/${me}`)).status).toBeLessThan(300);
    expect(await chats(leaver)).toEqual([]);
  });

  it("applies a card in whichever chat holds it", async () => {
    await editor.api.put(`/trips/${TRIP}/assistant/settings`, { askFirst: true });
    const stop = await seoul();
    steps = [
      () => ({ call: { name: "propose_changes", args: { proposals: [{ kind: "add_note", stopId: stop.id, note: NOTE }] } } }),
      () => ({ text: "Shall I note that?" }),
    ];
    await ask(editor, { message: "Note the palace hours", chatId: "cards" });
    const card = (await thread(editor, "cards")).turns.at(-1)!.proposals![0]!;
    // Another chat becomes the latest before the card is applied.
    await ask(editor, { message: "Something else", chatId: "main" });
    expect((await editor.api.post(`/trips/${TRIP}/assistant/proposals/${card.id}/apply`)).body.proposal.status).toBe("applied");
    expect((await thread(editor, "cards")).turns.at(-1)!.proposals![0]!.status).toBe("applied");
    expect((await seoul()).notes).toContain(NOTE);
    await editor.api.put(`/trips/${TRIP}/assistant/settings`, { askFirst: false });
  });

  it("tries the last question again in place of its answer", async () => {
    await ask(editor, { message: "One", chatId: "again" });
    steps = [() => ({ text: "First go." })];
    await ask(editor, { message: "Two", chatId: "again" });
    steps = [() => ({ text: "Second go." })];
    expect((await ask(editor, { retry: true, chatId: "again" })).status).toBe(200);
    expect(texts(await thread(editor, "again"))).toEqual(["One", "Sure.", "Two", "Second go."]);
    // The model was asked the question afresh, without its earlier answer.
    expect(lastRequest().transcript.at(-1)).toEqual({ role: "member", parts: ["Two"] });
    expect(JSON.stringify(lastRequest().transcript)).not.toContain("First go.");
  });

  it("won't try again when the answer changed the plan, or there is nothing to try", async () => {
    const stop = await seoul();
    steps = [
      () => ({ call: { name: "change_plan", args: { changes: [{ kind: "add_note", stopId: stop.id, note: `${NOTE} again` }] } } }),
      () => ({ text: "Noted." }),
    ];
    await ask(editor, { message: "Note it again", chatId: "changed" });
    expect((await thread(editor, "changed")).turns.at(-1)!.changes).toHaveLength(1);
    expect((await ask(editor, { retry: true, chatId: "changed" })).status).toBe(400);
    expect((await seoul()).notes).toContain(`${NOTE} again`);
    expect((await ask(editor, { retry: true, chatId: "never-asked" })).status).toBe(400);
    expect((await ask(editor, { chatId: "again" })).status).toBe(400);
  });

  it("keeps both questions when two are answered at once, and a chat deleted during a save stays deleted", async () => {
    await ask(editor, { message: "Start", chatId: "busy" });
    await Promise.all(["Left", "Right", "Centre"].map((message) => ask(editor, { message, chatId: "busy" })));
    const asked = (await thread(editor, "busy")).turns.filter((t) => t.role === "user").map((t) => t.text);
    expect(asked.slice(0, 1)).toEqual(["Start"]);
    expect(asked.slice(1).sort()).toEqual(["Centre", "Left", "Right"]);

    // Deleted after the chat was read and before it is written.
    const repo = assistantRepository(h.db);
    const me = (await editor.api.get<{ id: string }>("/me")).body.id;
    let reads = 0;
    const saved = await repo.update(me, TRIP, "busy", async (turns) => {
      if (reads++ === 0) await editor.api.del(`/trips/${TRIP}/assistant/chats/busy`);
      return turns.length ? [...turns, ...turns] : null;
    });
    expect([saved, reads]).toEqual([null, 2]);
    expect((await chats(editor)).some((c) => c.id === "busy")).toBe(false);
    // Two first questions at once start one chat.
    await Promise.all([ask(editor, { message: "A", chatId: "twins" }), ask(editor, { message: "B", chatId: "twins" })]);
    expect((await thread(editor, "twins")).turns).toHaveLength(4);
  });

  it("keeps the card when a second try changes the plan and then fails, and replaces it once undone", async () => {
    const stop = await seoul();
    const change = () => ({ call: { name: "change_plan", args: { changes: [{ kind: "add_note" as const, stopId: stop.id, note: "Second try" }] } } });
    await ask(editor, { message: "Note this", chatId: "retried" });
    steps = [change, () => ({ fail: "denied" as const })];
    await ask(editor, { retry: true, chatId: "retried" });
    const after = await thread(editor, "retried");
    expect(after.turns).toHaveLength(2);
    const [card] = after.turns.at(-1)!.changes!;
    expect(card).toMatchObject({ status: "applied" });

    expect((await editor.api.post(`/changesets/${card!.changeSetId}/undo`)).status).toBe(200);
    expect((await ask(editor, { retry: true, chatId: "retried" })).status).toBe(200);
    expect(texts(await thread(editor, "retried"))).toEqual(["Note this", "Sure."]);
  });

  it("asks for formatting in the private chat", async () => {
    await ask(editor, { message: "Hi" });
    expect(lastRequest().instructions.join("\n")).toContain("**bold**");
  });

  it("gives the demo account no chats", async () => {
    const demo = client(h.app, (await client(h.app).post("/auth/demo")).body.token);
    expect((await demo.get<AgentChatList>("/assistant/chats")).body).toEqual({ chats: [] });
    expect((await demo.del("/trips/demo-trip/assistant/chats/main")).status).toBe(403);
  });
});

