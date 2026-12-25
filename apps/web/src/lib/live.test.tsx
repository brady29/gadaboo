import type { ChatMessage, ChatPage, ChatUnread, RouteView, TripDetail, TripListItem } from "@gadaboo/contracts";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHAT_OPEN } from "./chat";
import { keys } from "./query-keys";
import { routeQueue } from "./route-save";

// What a live stream that ended and opened again catches up on. The router, sign-in and toasts are faked; the cache,
// the hook and the streams it reads are real.
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push: vi.fn() }) }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ status: "signedIn", me: { id: "jo", name: "Jo" }, offline: false }) }));
vi.mock("@/components/toast", () => ({ useToast: () => vi.fn() }));
const { useTripLive } = await import("./live");

/** A tiny server: its answers, and a live stream that only reaches whoever is connected at that moment. */
let expenses: string[] = [];
let expenseReads = 0;
let sinks: ReadableStreamDefaultController<Uint8Array>[] = [];
let opened = 0;
let refuse: number | null = null;
const send = (change: object) => {
  for (const s of sinks) s.enqueue(new TextEncoder().encode(`event: change\ndata: ${JSON.stringify(change)}\n\n`));
};
const addExpense = (title: string) => {
  expenses = [...expenses, title];
  send({ kind: "expenses", by: "sam" });
};
const endStreams = () => {
  const open = sinks;
  sinks = [];
  open.forEach((c) => c.close());
};
const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const show = (state: "visible" | "hidden") => {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  fireEvent(document, new Event("visibilitychange"));
};

let qc: QueryClient;
function Page() {
  useTripLive("t1");
  const q = useQuery({
    queryKey: keys.expenses("t1"),
    queryFn: async () => {
      expenseReads++;
      return expenses;
    },
    staleTime: Infinity,
  });
  return <p data-testid="list">{q.data?.join(",") ?? ""}</p>;
}
const shown = () => screen.getByTestId("list").textContent;
const mount = (children = <Page />) => render(<QueryClientProvider client={qc}>{children}</QueryClientProvider>);

beforeEach(() => {
  vi.useFakeTimers();
  replace.mockReset();
  expenses = ["Hotel"];
  expenseReads = 0;
  sinks = [];
  opened = 0;
  refuse = null;
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (refuse) return new Response("{}", { status: refuse });
      opened++;
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          sinks.push(c);
          init?.signal?.addEventListener("abort", () => {
            if (!sinks.includes(c)) return;
            sinks = sinks.filter((s) => s !== c);
            c.error(new DOMException("aborted", "AbortError"));
          });
        },
      });
      return new Response(body, { status: 200 });
    }),
  );
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  qc.setQueryData(keys.trips, [{ id: "t1", name: "T" }] as TripListItem[]);
  qc.setQueryData(keys.trip("t1"), { trip: { name: "T" }, routes: [{ id: "r1" }] } as unknown as TripDetail);
});
afterEach(() => {
  cleanup();
  CHAT_OPEN.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("a change nobody was listening for", () => {
  it("made while connected arrives by itself, and a fresh page asks for nothing twice", async () => {
    mount();
    await tick(10);
    expect(expenseReads).toBe(1);
    addExpense("Sushi");
    await tick(50);
    expect(shown()).toBe("Hotel,Sushi");
    expect(expenseReads).toBe(2);
  });

  it("made between the stream ending and the next one opening arrives once it has opened, asked for once", async () => {
    mount();
    await tick(10);
    endStreams();
    await tick(500);
    addExpense("Sushi");
    await tick(1_000);
    // Not before: an answer fetched now could miss what happens until the server has us subscribed.
    expect(expenseReads).toBe(1);
    await tick(5_000);
    expect(opened).toBe(2);
    expect(shown()).toBe("Hotel,Sushi");
    expect(expenseReads).toBe(2);
  });

  it("made while you were idle arrives when you're back", async () => {
    mount();
    await tick(16 * 60_000);
    addExpense("Sushi");
    fireEvent.pointerDown(window);
    await tick(50);
    expect(shown()).toBe("Hotel,Sushi");
  });

  it("made while the tab was hidden arrives when you're back, in a tab opened in the background too", async () => {
    show("hidden");
    mount();
    await tick(10);
    expect(opened).toBe(0);
    addExpense("Sushi");
    show("visible");
    await tick(50);
    expect(shown()).toBe("Hotel,Sushi");
    show("hidden");
    await tick(50);
    addExpense("Taxi");
    show("visible");
    await tick(50);
    expect(shown()).toBe("Hotel,Sushi,Taxi");
  });

  it("made while the server turned the stream down arrives once it opens", async () => {
    refuse = 503;
    mount();
    await tick(10);
    addExpense("Sushi");
    refuse = null;
    await tick(3_000);
    expect(shown()).toBe("Hotel,Sushi");
  });

  it("does not become a refetch every two seconds when the connection keeps dropping", async () => {
    mount();
    await tick(10);
    for (let s = 0; s < 120; s++) {
      endStreams();
      await tick(1_000);
    }
    // 2, 4, 8, 16, 30 and 30 seconds apart, each catching up once.
    expect(expenseReads).toBeLessThanOrEqual(8);
  });

  it("that deleted the trip leaves it, though it was never on this device's list", async () => {
    qc.removeQueries({ queryKey: keys.trips });
    mount();
    await tick(10);
    endStreams();
    refuse = 404;
    await tick(3_000);
    expect(replace).toHaveBeenCalledWith("/");
  });

  it("covers everything any live event refreshes", async () => {
    mount();
    await tick(10);
    const refreshed = vi.spyOn(qc, "invalidateQueries");
    const seen = () => refreshed.mock.calls.map(([f]) => f!.queryKey!);
    for (const change of [{ kind: "route", routeId: "r1" }, { kind: "trip" }, { kind: "activities" }, { kind: "members" }, { kind: "inbox" }, { kind: "expenses" }, { kind: "todos" }, { kind: "changeset" }])
      send({ ...change, by: "sam" });
    await tick(10);
    const live = seen();
    expect(live.length).toBeGreaterThan(10);
    refreshed.mockClear();
    endStreams();
    await tick(3_000);
    const caughtUp = seen().map((k) => JSON.stringify(k));
    // Every Route and its Ideas are asked for by name instead of in one sweep: only this trip's were missed.
    const swept = (k: readonly unknown[]) => k.length === 1 && (k[0] === "route" || k[0] === "library");
    for (const key of live.filter((k) => !swept(k))) expect(caughtUp).toContain(JSON.stringify(key));
    expect(caughtUp).toContain(JSON.stringify(keys.route("r1")));
  });
});

describe("your own Route edits still being saved", () => {
  it("are not caught up over: the Route waits until they have settled", async () => {
    let saved!: () => void;
    const reads = vi.fn(async () => ({ route: { id: "r1", tripId: "t1", version: 2 } }) as unknown as RouteView);
    qc.setQueryData(keys.route("r1"), { route: { id: "r1", tripId: "t1", version: 1, name: "Preview" } });
    const RouteOnScreen = () => {
      useQuery({ queryKey: keys.route("r1"), queryFn: reads, staleTime: Infinity });
      return null;
    };
    mount(
      <>
        <Page />
        <RouteOnScreen />
      </>,
    );
    await tick(10);
    const edit = qc.getMutationCache().build(qc, { scope: { id: routeQueue("r1") }, mutationFn: () => new Promise<void>((done) => (saved = done)) });
    void edit.execute(undefined);
    endStreams();
    addExpense("Sushi");
    await tick(3_000);
    expect(shown()).toBe("Hotel,Sushi");
    expect(reads).not.toHaveBeenCalled();
    saved();
    await tick(10);
    expect(reads).toHaveBeenCalledTimes(1);
  });
});

describe("the chat after a gap", () => {
  const msg = (n: number, over: Partial<ChatMessage> = {}) =>
    ({ id: `m${n}`, text: `m${n}`, createdAt: `2027-01-01T10:0${n}:00Z`, author: { id: "sam", name: "Sam" }, streaming: false, ...over }) as ChatMessage;
  const page = (messages: ChatMessage[], hasMore: boolean) => ({ messages, hasMore, unread: 0, readUpTo: null, agent: true, photos: true, members: [], canApply: true }) as ChatPage;
  const texts = () => qc.getQueryData<ChatPage>(keys.chat("t1"))!.messages.map((m) => m.text);
  let answer: (p: ChatPage) => void;
  let unreadReads = 0;

  function Chat() {
    useQuery({ queryKey: keys.chat("t1"), queryFn: () => new Promise<ChatPage>((done) => (answer = done)), staleTime: Infinity });
    return null;
  }
  function Badge() {
    useQuery({
      queryKey: keys.chatUnread("t1"),
      queryFn: async () => {
        unreadReads++;
        return { enabled: true, unread: 3 } as ChatUnread;
      },
      staleTime: Infinity,
    });
    return null;
  }
  const reopen = async () => {
    await tick(10);
    endStreams();
    await tick(3_000);
  };
  beforeEach(() => {
    unreadReads = 0;
    qc.setQueryData(keys.chatUnread("t1"), { enabled: true, unread: 0 });
  });

  it("gains what was missed, keeps the older messages loaded, and keeps what arrived during the refetch", async () => {
    CHAT_OPEN.add("t1");
    qc.setQueryData(keys.chat("t1"), page([msg(1), msg(2), msg(3)], false));
    mount(
      <>
        <Page />
        <Chat />
        <Badge />
      </>,
    );
    await reopen();
    // The server read its answer (the latest three) just before these two arrived.
    send({ kind: "chat", action: "new", message: msg(5), by: "sam" });
    send({ kind: "chat", action: "update", message: msg(3, { text: "m3 edited" }), by: "sam" });
    await tick(10);
    answer(page([msg(2), msg(3), msg(4)], true));
    await tick(10);
    expect(texts()).toEqual(["m1", "m2", "m3 edited", "m4", "m5"]);
    expect(qc.getQueryData<ChatPage>(keys.chat("t1"))!.hasMore).toBe(false);
    // On screen, so read: an unread count asked for now could only bring the badge back.
    expect(unreadReads).toBe(0);
  });

  it("starts from the latest page when more was missed than one page holds, leaving no hidden hole", async () => {
    CHAT_OPEN.add("t1");
    qc.setQueryData(keys.chat("t1"), page([msg(1), msg(2)], false));
    mount(
      <>
        <Page />
        <Chat />
      </>,
    );
    await reopen();
    answer(page([msg(6), msg(7)], true));
    await tick(10);
    expect(texts()).toEqual(["m6", "m7"]);
    expect(qc.getQueryData<ChatPage>(keys.chat("t1"))!.hasMore).toBe(true);
  });

  it("stays out of date while closed, whatever arrives after, and its badge is counted again", async () => {
    qc.setQueryData(keys.chat("t1"), page([msg(1)], false));
    mount(
      <>
        <Page />
        <Badge />
      </>,
    );
    await reopen();
    expect(qc.getQueryData<ChatUnread>(keys.chatUnread("t1"))!.unread).toBe(3);
    send({ kind: "chat", action: "new", message: msg(5), by: "sam" });
    await tick(10);
    // m2 to m4 are still missing, so opening the chat must ask for them.
    expect(texts()).toEqual(["m1", "m5"]);
    expect(qc.getQueryState(keys.chat("t1"))!.isInvalidated).toBe(true);
    expect(qc.getQueryData<ChatUnread>(keys.chatUnread("t1"))!.unread).toBe(4);
  });

  it("counts again when a message arrives while the unread count is on its way", async () => {
    let count = 3;
    const answers: (() => void)[] = [];
    const SlowBadge = () => {
      useQuery({
        queryKey: keys.chatUnread("t1"),
        // Counted when asked, answered later.
        queryFn: () => {
          const unread = count;
          return new Promise<ChatUnread>((done) => answers.push(() => done({ enabled: true, unread })));
        },
        staleTime: Infinity,
      });
      return null;
    };
    mount(
      <>
        <Page />
        <SlowBadge />
      </>,
    );
    await reopen();
    count = 4;
    send({ kind: "chat", action: "new", message: msg(5), by: "sam" });
    await tick(10);
    answers.forEach((a) => a());
    await tick(10);
    expect(qc.getQueryData<ChatUnread>(keys.chatUnread("t1"))!.unread).toBe(4);
  });
});
