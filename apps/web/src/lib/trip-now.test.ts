import type { LedgerView, LegBooking } from "@gadaboo/contracts";
import type { Check, NextToBookItem } from "@gadaboo/rules";
import { describe, expect, it } from "vitest";
import { countdown, homeDate, homeRides, myPayments, myTodos, nextTicket, nextUp, ridesToday, tripStage, type NextUpInput } from "./trip-now";

const dates = { setOff: "2027-09-12", startDate: "2027-09-13", returnDate: "2027-10-22" };
const stage = (today: string, over: object = {}) => tripStage({ ...dates, today, stopCount: 3, anyBooked: false, ...over });

describe("tripStage", () => {
  it("is planning until something is booked or 90 days are left", () => {
    expect(stage("2026-12-24")).toBe("planning");
    expect(stage("2026-12-24", { anyBooked: true })).toBe("booking");
    expect(stage("2027-06-14")).toBe("planning"); // 91 days before the start
    expect(stage("2027-06-15")).toBe("booking");
  });
  it("is soon in the last week, on from the day the group sets off, and after from the day after it is home", () => {
    expect(stage("2027-09-04")).toBe("booking");
    expect(stage("2027-09-05")).toBe("soon"); // 7 days before setting off
    expect(stage("2027-09-11")).toBe("soon");
    expect(stage("2027-09-12")).toBe("on"); // the evening flight before the first night
    expect(stage("2027-10-22")).toBe("on");
    expect(stage("2027-10-23")).toBe("after");
  });
  it("is planning while the trip has no stops, whatever the date", () => {
    expect(stage("2028-01-01", { stopCount: 0 })).toBe("planning");
  });
});

describe("countdown", () => {
  it("counts to the first night, then through the days, then back", () => {
    expect(countdown("planning", dates, "2027-09-03")).toEqual({ label: "Starts in", value: "10 days" });
    expect(countdown("soon", dates, "2027-09-11")).toEqual({ label: "Starts in", value: "2 days" });
    expect(countdown("on", dates, "2027-09-12")).toEqual({ label: "Day", value: "1 of 41" });
    expect(countdown("on", dates, "2027-10-22")).toEqual({ label: "Day", value: "41 of 41" });
    expect(countdown("after", dates, "2027-10-23")).toEqual({ label: "Ended", value: "yesterday" });
  });
  it("says nothing for an empty trip whose date has passed", () => {
    expect(countdown("planning", dates, "2028-01-01")).toBeNull();
  });
});

const check = (level: Check["level"], title: string, stopId?: string): Check => ({ id: title, kind: "visa", level, title, detail: `${title} detail`, stopId }) as unknown as Check;
const book = (over: Partial<NextToBookItem> = {}): NextToBookItem => ({ kind: "transport", stopId: "s1", title: "Flight to Taipei", reasons: ["Starts the trip"], date: "2027-09-13", score: 50, ...over });
const input = (over: Partial<NextUpInput> = {}): NextUpInput => ({
  tripId: "t1",
  routeId: "r1",
  stage: "booking",
  role: "owner",
  meId: "me",
  today: "2027-05-01",
  setOff: "2027-09-12",
  stopCount: 3,
  memberCount: 3,
  checks: [check("info", "39 nights"), check("warn", "Tight connection", "s2")],
  toBook: [book(), book({ title: "Hotel in Seoul", kind: "stay", score: 30 })],
  todos: [],
  unvoted: 12,
  inboxWaiting: 0,
  payments: [],
  ...over,
});
const kinds = (over?: Partial<NextUpInput>) => nextUp(input(over)).map((i) => i.kind);
const todo = (over: object) => ({ id: "d1", title: "Travel insurance", scope: "each", due: null, assignee: null, done: false, doneBy: [], ...over }) as never;

describe("nextUp", () => {
  it("shows at most three things, one of each kind, and says how many more there are", () => {
    const items = nextUp(input({ inboxWaiting: 2, todos: [todo({ due: "2027-04-01" })] }));
    expect(items).toHaveLength(3);
    expect(new Set(items.map((i) => i.kind)).size).toBe(3);
    expect(nextUp(input()).find((i) => i.kind === "book")).toMatchObject({ title: "Flight to Taipei", more: 1 });
  });
  it("puts booking first while booking, and voting first while planning", () => {
    expect(kinds()[0]).toBe("book");
    expect(kinds({ stage: "planning" })[0]).toBe("vote");
  });
  it("puts a real problem first and names it, linking to its stop", () => {
    const [first] = nextUp(input({ checks: [check("warn", "Tight connection"), check("error", "Over the visa-free days", "s2")] }));
    expect(first).toMatchObject({ kind: "fix", title: "Over the visa-free days", more: 1, href: "/trips/t1/routes/r1#stop-s2" });
  });
  it("gives a viewer only what a viewer can do", () => {
    expect(kinds({ role: "viewer", inboxWaiting: 3, memberCount: 1, todos: [todo({})] }).sort()).toEqual(["todo", "vote"]);
  });
  it("offers to-dos that are mine and still open", () => {
    expect(kinds({ role: "viewer", unvoted: 0, todos: [todo({ doneBy: ["me"] }), todo({ id: "d2", scope: "group", assignee: "sam" })] })).toEqual([]);
    const [first] = nextUp(input({ stage: "soon", toBook: [], checks: [], todos: [todo({ id: "a", title: "Later", due: "2027-06-30" }), todo({ id: "b", title: "Late", due: "2027-04-30" })] }));
    expect(first).toMatchObject({ kind: "todo", title: "Late", detail: "Overdue, was due Apr 30", more: 1 });
  });
  it("offers inviting friends to an owner who is on their own", () => {
    expect(kinds({ stage: "planning", memberCount: 1, checks: [], toBook: [] })).toEqual(["vote", "invite"]);
    expect(kinds({ stage: "planning", memberCount: 1, checks: [], toBook: [], role: "editor" })).toEqual(["vote"]);
  });
  it("offers the first city on an empty trip, and nothing about booking", () => {
    expect(nextUp(input({ stage: "planning", stopCount: 0, checks: [], toBook: [], unvoted: 0 }))[0]).toMatchObject({ kind: "start", href: "/trips/t1/routes/r1" });
    expect(kinds({ stage: "planning", stopCount: 0, role: "viewer", unvoted: 0 })).toEqual([]);
  });
  it("after the trip is only about settling up", () => {
    expect(kinds({ stage: "after", payments: [{ name: "Sam", amount: "40.00 CAD", iPay: true }] })).toEqual(["settle"]);
    expect(nextUp(input({ stage: "after", payments: [{ name: "Sam", amount: "40.00 CAD", iPay: true }] }))[0]!.title).toBe("Pay Sam 40.00 CAD");
  });
  it("on the road, books what is soonest, skips days gone by, and lets go of what was due before leaving", () => {
    const on = { stage: "on", today: "2027-09-20", setOff: "2027-09-12", checks: [], unvoted: 0 } as const;
    const toBook = [book({ title: "Flight to Bangkok", date: "2027-10-14", score: 90 }), book({ title: "Hotel in Seoul", date: "2027-09-13" }), book({ title: "Hotel in Taipei", date: "2027-09-20", score: 12 })];
    expect(nextUp(input({ ...on, toBook }))[0]).toMatchObject({ title: "Hotel in Taipei", more: 1, urgent: true });
    expect(nextUp(input({ ...on, toBook: [], todos: [todo({ due: "2027-09-01" })] }))[0]).toMatchObject({ kind: "todo", urgent: false });
    expect(nextUp(input({ ...on, toBook: [], todos: [todo({ due: "2027-09-18" })] }))[0]).toMatchObject({ kind: "todo", urgent: true });
  });
  it("raises a free cancellation that is ending above everything else", () => {
    const [first] = nextUp(input({ checks: [check("error", "Visa")], toBook: [book({ kind: "deadline", title: "Free cancellation on Inn ends" })] }));
    expect(first).toMatchObject({ kind: "book", title: "Free cancellation on Inn ends" });
  });
});

describe("myTodos", () => {
  const rows = [todo({ id: "old", due: "2027-09-01" }), todo({ id: "now", due: "2027-09-20" }), todo({ id: "group", scope: "group" })];
  const who = { meId: "me", role: "editor", setOff: "2027-09-12" } as const;
  it("puts what was due before leaving last once the group is away", () => {
    expect(myTodos(rows, { ...who, stage: "soon" }).map((t) => t.id)).toEqual(["old", "now", "group"]);
    expect(myTodos(rows, { ...who, stage: "on" }).map((t) => t.id)).toEqual(["now", "group", "old"]);
  });
  it("leaves a viewer out of group to-dos they can't tick", () => {
    expect(myTodos(rows, { ...who, role: "viewer", stage: "soon" }).map((t) => t.id)).toEqual(["old", "now"]);
    expect(myTodos([todo({ scope: "group", assignee: "me" })], { ...who, role: "viewer", stage: "soon" })).toHaveLength(1);
  });
});

describe("the way home", () => {
  const leg = (id: string, departAt: string | null, arriveAt: string | null) => ({ id, departAt, arriveAt });
  const out = leg("out", "2027-10-22T23:00+07:00", "2027-10-23T06:00-04:00");
  it("ends the trip the day the last ticket lands", () => {
    expect(homeDate("2027-10-22", [out])).toBe("2027-10-23");
    expect(homeDate("2027-10-22", [])).toBe("2027-10-22");
    expect(homeDate("2027-10-22", [leg("typo", null, "2028-10-22T06:00-04:00")])).toBe("2027-10-22");
  });
  it("is on the day it leaves and the day it lands; without a time, on the last day", () => {
    const ids = (today: string) => homeRides([out, leg("idea", null, null)], today, "2027-10-22").map((l) => l.id);
    expect(ids("2027-10-21")).toEqual([]);
    expect(ids("2027-10-22")).toEqual(["out", "idea"]);
    expect(ids("2027-10-23")).toEqual(["out"]);
  });
});

describe("ridesToday", () => {
  const leg = (id: string, status: string, to = "TPE") => ({ leg: { id, status, from: { id: "PUS" }, to: { id: to } } });
  it("drops an idea for a journey that is booked, and keeps the rest", () => {
    expect(ridesToday([leg("idea", "idea"), leg("ticket", "booked"), leg("bus", "idea", "CITY")]).map((l) => l.leg.id)).toEqual(["ticket", "bus"]);
  });
});

describe("nextTicket", () => {
  const leg = (id: string, departAt: string | null) => ({ kind: "leg", id, status: "booked", departAt }) as LegBooking;
  it("is the first booked ticket that has not left yet, by the real instant", () => {
    const legs = [leg("b", "2027-09-20T09:00+09:00"), leg("a", "2027-09-12T22:00-04:00")];
    expect(nextTicket(legs, new Date("2027-09-13T01:00:00Z"))?.id).toBe("a");
    expect(nextTicket(legs, new Date("2027-09-13T03:00:00Z"))?.id).toBe("b");
    expect(nextTicket([leg("x", null)], new Date("2027-09-13T03:00:00Z"))).toBeNull();
  });
});

describe("myPayments", () => {
  const ledger = {
    currency: "CAD",
    people: [{ id: "me", name: "Me" }, { id: "sam", name: "Sam" }, { id: "jo", name: "Jo" }],
    settleUp: [{ from: "me", to: "sam", cents: 4000 }, { from: "jo", to: "me", cents: 500 }, { from: "jo", to: "sam", cents: 9 }],
  } as unknown as LedgerView;
  it("lists only the payments I am part of", () => {
    expect(myPayments(ledger, "me")).toEqual([
      { name: "Sam", amount: "40.00 CAD", iPay: true },
      { name: "Jo", amount: "5.00 CAD", iPay: false },
    ]);
    expect(myPayments(undefined, "me")).toEqual([]);
  });
});
