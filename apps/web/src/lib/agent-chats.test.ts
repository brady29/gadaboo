import type { AgentChat, TripListItem } from "@gadaboo/contracts";
import { agentChatId } from "@gadaboo/contracts";
import { describe, expect, it } from "vitest";
import { agentHref, agentPath, groupChats, newChatId, openChat } from "./agent-chats";

const trip = (id: string, archivedAt: string | null = null) => ({ id, name: id, archivedAt }) as TripListItem;
const chat = (id: string, tripId: string): AgentChat => ({ id, tripId, title: id, updatedAt: "" });

describe("the chat list", () => {
  it("puts each chat under its trip, keeping the order it came in", () => {
    const groups = groupChats([trip("a"), trip("b")], [chat("2", "a"), chat("x", "b"), chat("1", "a"), chat("z", "gone")], { tripId: "a", chatId: "1" });
    expect(groups.map((g) => [g.trip.id, g.chats.map((c) => c.id)])).toEqual([["a", ["2", "1"]], ["b", ["x"]]]);
  });

  it("shows the open chat before anything is asked in it, and only while it is open", () => {
    const open = groupChats([trip("a"), trip("b")], [chat("1", "a")], { tripId: "a", chatId: "new" });
    expect(open[0]!.chats).toEqual([{ id: "new", tripId: "a", title: "New chat", updatedAt: "", unsaved: true }, chat("1", "a")]);
    expect(groupChats([trip("a")], [chat("1", "a")], { tripId: "a", chatId: "1" })[0]!.chats).toHaveLength(1);
  });

  it("lists a chat still getting its first answer, open or not, until the API lists it", () => {
    const answering = [{ tripId: "a", chatId: "new", question: "Food?" }];
    const elsewhere = groupChats([trip("a")], [chat("1", "a")], { tripId: "a", chatId: "1" }, answering);
    expect(elsewhere[0]!.chats.map((c) => [c.id, c.title, Boolean(c.answering)])).toEqual([["new", "Food?", true], ["1", "1", false]]);
    expect(groupChats([trip("a")], [], { tripId: "a", chatId: "new" }, answering)[0]!.chats).toHaveLength(1);
    expect(groupChats([trip("a")], [chat("new", "a")], { tripId: "a", chatId: "new" }, answering)[0]!.chats).toEqual([chat("new", "a")]);
  });

  it("leaves out archived trips, unless one is open", () => {
    const trips = [trip("a"), trip("old", "2026-01-01")];
    expect(groupChats(trips, [], { tripId: "a", chatId: "main" }).map((g) => g.trip.id)).toEqual(["a"]);
    expect(groupChats(trips, [], { tripId: "old", chatId: "main" }).map((g) => g.trip.id)).toEqual(["a", "old"]);
  });

  it("makes ids the API takes, and addresses the page understands", () => {
    const id = newChatId();
    expect(agentChatId.safeParse(id).success).toBe(true);
    expect(newChatId()).not.toBe(id);
    expect(agentHref("t1", id)).toBe(`/trips/t1/agent/${id}`);
    expect(agentHref("t1")).toBe("/trips/t1/agent");
    expect([agentPath("/trips/t1/agent"), agentPath("/trips/t1/agent/abc"), agentPath("/trips/t1/agents"), agentPath("/trips/t1")]).toEqual([true, true, false, false]);
    expect(openChat("/trips/t1/agent/abc")).toEqual({ tripId: "t1", chatId: "abc" });
    expect([openChat("/trips/t1/agent").chatId, openChat("/trips/t1/agent/a%20b").chatId]).toEqual([null, null]);
  });
});
