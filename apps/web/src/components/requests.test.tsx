import { deriveRoute, type AssistantThread, type AssistantTurn, type ChatMessage, type ChatPage, type City, type GraphNode, type RouteDraft, type StopDraft, type TripDetail } from "@gadaboo/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * What the components send where a request is put together with any logic: an optional query value, a loop, a body with
 * a part left out, an endpoint picked by a condition. The components are real and only api() and upload() are faked, so
 * each test pins the method, the path, the query (decoded, in order) and the body that reach them.
 */

interface Options {
  method?: string;
  body?: unknown;
}
const api = vi.fn<(path: string, options?: Options) => Promise<unknown>>();
const upload = vi.fn<(path: string, form: FormData) => Promise<unknown>>();
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  api: (path: string, options?: Options) => api(path, options),
  upload: (path: string, form: FormData) => upload(path, form),
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ status: "signedIn", me: { id: "ana", name: "Ana" }, config: null, offline: false }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, replace: () => undefined }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/" }));
vi.mock("@/lib/route-save", async (importOriginal) => ({ ...(await importOriginal<object>()), useRouteEdit: () => ({ mutate: () => undefined, isPending: false }) }));
vi.mock("@/lib/image-resize", () => ({ prepareUploads: async (files: File[]) => files }));
vi.mock("./line-map", () => ({ LineMap: () => null }));
// Holding the mic button gives a clip straight away.
vi.mock("./voice-button", () => ({
  VoiceButton: ({ onClip }: { onClip: (clip: { blob: Blob; name: string }) => void }) => <button onClick={() => onClip({ blob: new Blob(["la"]), name: "voice.webm" })}>Talk</button>,
}));

const { default: AssistantPanel } = await import("./assistant-panel");
const { AiApps } = await import("./ai-apps");
const { useBookings } = await import("./bookings-shared");
const { useChangeSets } = await import("./change-history");
const { ChatPanel } = await import("./chat-panel");
const { FirstTripAutoPlan } = await import("./first-trip");
const { DetailsPanel } = await import("./graph/DetailsPanel");
const { GroupTaste } = await import("./group-taste");
const { GuideEditor } = await import("./guide-editor");
const { NewTripWizard } = await import("./new-trip");
const { BetterOrder } = await import("./route-views");
const { HomeLegs } = await import("./stop-legs");
const { ToastProvider } = await import("./toast");
const { useTownLookup } = await import("./town-lookup");
const { TravelOptions } = await import("./travel-options");
const { AllRoutes } = await import("./trip-home/routes");
const { answersRequestId } = await import("@/lib/first-trip-once");

interface Sent {
  method: string;
  path: string;
  query: [string, string][];
  body: unknown;
}
/** Every request so far, as the API reads it. */
const requests = (): Sent[] =>
  api.mock.calls.map(([path, options]) => {
    const url = new URL(path, "http://x");
    return { method: options?.method ?? "GET", path: decodeURIComponent(url.pathname), query: [...url.searchParams], body: options?.body };
  });
const get = (path: string, ...query: [string, string][]): Sent => ({ method: "GET", path, query, body: undefined });
const to = (path: string) => requests().filter((r) => r.path === path);
const writes = () => requests().filter((r) => r.method !== "GET");
const forms = () => upload.mock.calls.map(([path, form]) => [path, [...form.entries()].map(([key, value]) => [key, typeof value === "string" ? value : value.name])]);

/** Answers by path, before the query. A path that isn't listed gets an empty object. */
function answer(answers: Record<string, unknown>) {
  api.mockImplementation(async (path) => answers[path.split("?")[0]!] ?? {});
}
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;
const show = (ui: ReactNode) => render(ui, { wrapper: wrapper as never });
const press = (element: HTMLElement) => act(async () => void fireEvent.click(element));

beforeEach(() => {
  api.mockReset();
  upload.mockReset();
  answer({});
  window.localStorage.clear();
  Element.prototype.scrollIntoView = () => undefined;
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
  let photos = 0;
  URL.createObjectURL = () => `blob:photo-${++photos}`;
  URL.revokeObjectURL = () => undefined;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const city = (code: string, name: string): City => ({ code, name, lat: 35, lon: 135, countryIso: "JP", countryName: "Japan" });
const stop = (id: string, c: City): StopDraft => ({ id, nights: 3, arriveMode: "train", stayCadPerNight: null, arriveCostCad: null, city: c, country: { iso: "JP", name: "Japan" }, planned: [], legs: [], stays: [] }) as StopDraft;
const draft: RouteDraft = {
  route: { id: "r1", tripId: "t1", name: "Main", tags: [], isCurrent: true, version: 7, createdAt: "2026-01-01T00:00:00Z" },
  trip: { id: "t1", name: "Japan", startDate: "2027-05-10", travellers: 2 },
  role: "owner",
  stops: [stop("s1", city("TYO", "Tokyo")), stop("s2", city("OSA", "Osaka")), stop("s3", city("TYO", "Tokyo"))],
  homeLegs: [],
};
const { view } = deriveRoute(draft);

describe("a value sent only when there is one", () => {
  it("useBookings asks about one Route, or the Current route", async () => {
    for (const [routeId, query] of [["r 1", [["routeId", "r 1"]]], [null, []], ["", []]] as const) {
      api.mockClear();
      renderHook(() => useBookings("t1", routeId), { wrapper });
      await waitFor(() => expect(requests()).toEqual([{ ...get("/trips/t1/bookings"), query }]));
    }
  });

  it("useChangeSets asks for the last 20", async () => {
    renderHook(() => useChangeSets("t1"), { wrapper });
    await waitFor(() => expect(requests()).toEqual([get("/trips/t1/changesets", ["limit", "20"])]));
  });

  const [first, second] = view.stops;
  const ways = { distanceKm: 400, options: [] };

  it("TravelOptions leaves on the day the Stop before ends, ranked as asked", async () => {
    answer({ "/travel-options": ways });
    show(<TravelOptions stop={second!} prev={first!} travellers={2} cabin={3} canEdit={false} onUse={() => undefined} />);
    expect(api).not.toHaveBeenCalled();
    await press(screen.getByRole("button", { name: /Best way here/ }));
    await press(screen.getByRole("button", { name: "Fastest" }));
    const asked = (priority: string) =>
      get("/travel-options", ["from", "TYO"], ["to", "OSA"], ["travellers", "2"], ["priority", priority], ["cabin", "3"], ["date", "2027-05-13"]);
    expect(requests()).toEqual([asked("balanced"), asked("fastest")]);
  });

  it("TravelOptions says ownCar only for the group's own car, and leaves out a date it hasn't got", async () => {
    answer({ "/travel-options": ways });
    show(<TravelOptions stop={{ ...second!, arrive: "" }} home={{ code: "YYZ", name: "Toronto", countryIso: "CA" }} ownCar travellers={1} cabin={1} canEdit={false} onUse={() => undefined} />);
    await press(screen.getByRole("button", { name: /Best way here/ }));
    expect(requests()).toEqual([get("/travel-options", ["from", "YYZ"], ["to", "OSA"], ["travellers", "1"], ["priority", "balanced"], ["cabin", "1"], ["ownCar", "true"])]);
  });

  it("Return home asks for the ways, then each city's Hubs of the kind the way needs", async () => {
    const hub = (id: string) => ({ id, kind: "station", name: id, cityCode: id });
    const option = (mode: string, recommended: boolean) => ({ mode, recommended, rideMinutes: 60 });
    answer({ "/travel-options": { options: [option("boat", false), option("flight", true)] }, "/hubs": [hub("same")] });
    show(<HomeLegs routeId="r1" legs={[]} lastCityCode="OSA" homeCityCode="YYZ" travellers={2} canEdit />);
    await press(screen.getByTestId("return-home"));
    // With no way home found, the form opens and searches Hubs of its own.
    await waitFor(() => expect(requests().length).toBeGreaterThanOrEqual(5));
    expect(requests().slice(0, 5)).toEqual([
      get("/travel-options", ["from", "OSA"], ["to", "YYZ"], ["travellers", "2"], ["priority", "balanced"]),
      get("/hubs", ["q", ""], ["city", "OSA"], ["limit", "50"], ["kind", "airport"]),
      get("/hubs", ["q", ""], ["city", "YYZ"], ["limit", "50"], ["kind", "airport"]),
      get("/hubs", ["q", ""], ["city", "OSA"], ["limit", "50"]),
      get("/hubs", ["q", ""], ["city", "YYZ"], ["limit", "50"]),
    ]);
  });

  it("GuideEditor looks for a city's Ideas, by name once something is typed after the @", async () => {
    answer({ "/trips/t1/activities/page": { items: [], total: 0, nextOffset: null } });
    show(
      <GuideEditor tripId="t1" cities={[{ code: "OSA", name: "Osaka" }]} initial={{ title: "", cityCode: "", bodyMd: "", visibility: "trip", status: "draft" }} pending={false} onSave={() => undefined} />,
    );
    const box = screen.getByLabelText("Guide text");
    fireEvent.change(box, { target: { value: "@" } });
    await waitFor(() => expect(requests()).toEqual([get("/trips/t1/activities/page", ["limit", "8"], ["city", "OSA"])]));
    fireEvent.change(box, { target: { value: "@tea & cake" } });
    await waitFor(() => expect(requests()).toHaveLength(2));
    expect(requests()[1]).toEqual(get("/trips/t1/activities/page", ["limit", "8"], ["city", "OSA"], ["q", "tea & cake"]));
  });

  it("AiApps names the app only when it is given", async () => {
    answer({ "/me/ai-apps": { token: "tok", url: "https://x/mcp", expiresAt: "2027-01-01T00:00:00Z" } });
    show(<AiApps />);
    await press(screen.getByRole("button", { name: "Connect an AI app" }));
    await press(screen.getByRole("button", { name: "Done" }));
    fireEvent.change(screen.getByPlaceholderText("Claude"), { target: { value: "  My editor " } });
    await press(screen.getByRole("button", { name: "Connect an AI app" }));
    await press(screen.getByRole("button", { name: "Disconnect every AI app" }));
    expect(requests()).toStrictEqual([
      { method: "POST", path: "/me/ai-apps", query: [], body: {} },
      { method: "POST", path: "/me/ai-apps", query: [], body: { app: "My editor" } },
      { method: "DELETE", path: "/me/ai-apps", query: [], body: undefined },
    ]);
  });
});

describe("searches and lists", () => {
  it("GroupTaste reads every page of voted Ideas", async () => {
    api.mockResolvedValueOnce({ items: [], nextOffset: 100 }).mockResolvedValueOnce({ items: [], nextOffset: null });
    show(<GroupTaste tripId="t1" />);
    await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
    const page = (offset: string) => get("/trips/t1/activities/page", ["voted", "true"], ["limit", "100"], ["offset", offset]);
    expect(requests()).toEqual([page("0"), page("100")]);
  });

  it("BetterOrder asks for each city of the Route once, as one list", async () => {
    show(<BetterOrder view={view} rules={view.stops.map((s) => ({ id: s.id, nights: 3, cityName: s.city.name, countryIso: "JP", countryName: "Japan" }))} home={[]} canEdit onApply={() => undefined} />);
    answer({ "/travel-matrix": { places: [], links: [] } });
    api.mockRejectedValueOnce(new Error("offline"));
    await press(screen.getByTestId("suggest-order"));
    expect(requests()).toEqual([get("/travel-matrix", ["codes", "TYO,OSA"])]);
  });

  it("useTownLookup searches by name, and adds the town with only what the API takes", async () => {
    const town = { name: "São Vicente", lat: 1, lon: 2, countryIso: "PT", countryName: "Portugal", region: "Madeira", population: null, osmId: "n1", cityCode: null };
    api.mockResolvedValueOnce([town]).mockResolvedValueOnce(city("SVI", "São Vicente"));
    const { result } = renderHook(() => useTownLookup());
    await act(() => result.current.search("São V & co"));
    await act(async () => void (await result.current.add(town)));
    expect(requests()).toEqual([
      get("/cities/towns", ["q", "São V & co"]),
      { method: "POST", path: "/cities", query: [], body: { name: "São Vicente", lat: 1, lon: 2, countryIso: "PT", population: null, osmId: "n1" } },
    ]);
  });
});

describe("a new Trip", () => {
  const answers = { home: null, places: [{ kind: "country", country: { iso: "JP", name: "Japan", cities: 20 } }], startDate: "2099-04-01", latestReturn: "2099-04-15", travellers: 2, shape: null, savedAt: Date.now() } as const;
  const trip = {
    name: "Japan trip",
    startDate: "2099-04-01",
    shape: "tour",
    travellers: 2,
    latestReturn: "2099-04-15",
    styleStay: 3,
    styleFood: 3,
    styleActivities: 3,
    styleFlight: 1,
    setup: expect.objectContaining({ countries: ["JP"], cityCodes: [], plan: true }) as unknown,
  };
  const made = { id: "t9", routeId: "r9", missed: [] };
  const signup = () => JSON.parse(JSON.stringify(answers)) as Parameters<typeof FirstTripAutoPlan>[0]["draft"];

  it("is sent by the auto-plan with the id of the answers", async () => {
    answer({ "/trips": made });
    window.localStorage.setItem("trippr.signup-draft", JSON.stringify(answers));
    show(<FirstTripAutoPlan draft={signup()} onFailed={() => undefined} onTaken={() => undefined} />);
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()).toEqual([{ method: "POST", path: "/trips", query: [], body: { ...trip, requestId: answersRequestId(signup()) } }]);
  });

  it("is sent by the form, which searches countries and cities as someone types", async () => {
    answer({ "/trips": made, "/countries": [], "/cities": [] });
    show(<NewTripWizard startOpen draft={signup()} launcher={false} />);
    await press(screen.getByRole("button", { name: "Next: Where" }));
    api.mockClear();
    const where = screen.getByLabelText("Places you want to go");
    fireEvent.change(where, { target: { value: " S" } });
    await waitFor(() => expect(requests()).toEqual([get("/cities", ["q", "S"], ["limit", "8"])]));
    fireEvent.change(where, { target: { value: " São P" } });
    await waitFor(() => expect(requests()).toHaveLength(3));
    expect(requests().slice(1)).toEqual([get("/countries", ["q", "São P"]), get("/cities", ["q", "São P"], ["limit", "8"])]);

    await press(screen.getByRole("button", { name: "Skip to review" }));
    await press(screen.getByRole("button", { name: /^Create/ }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()).toEqual([{ method: "POST", path: "/trips", query: [], body: { ...trip, requestId: answersRequestId(signup()) } }]);
  });
});

describe("one Route, one Idea", () => {
  it("AllRoutes sends a rename or a new Current route with the Route's version", async () => {
    const summary = { ...draft.route, isCurrent: false, cities: [], totalNights: 0, returnDate: "2027-05-20", perPersonCad: 0, checksLevel: "ok" };
    const detail = { trip: draft.trip, role: "owner", members: [], routes: [summary] } as unknown as TripDetail;
    answer({ "/routes/r1": view });
    show(<AllRoutes trip={detail} folded={false} />);
    const menu = async (name: string) => {
      await press(screen.getByRole("button", { name: "More actions for Main" }));
      await press(screen.getByRole("menuitem", { name }));
    };
    await menu("Set as current");
    await menu("Rename or tag");
    fireEvent.change(screen.getByLabelText("Route name"), { target: { value: " Slow " } });
    fireEvent.change(screen.getByLabelText("Tags, comma separated"), { target: { value: "Budget, , older" } });
    await press(screen.getByRole("button", { name: "Save" }));
    expect(writes()).toStrictEqual([
      { method: "PATCH", path: "/routes/r1", query: [], body: { isCurrent: true, version: 7 } },
      { method: "PATCH", path: "/routes/r1", query: [], body: { name: "Slow", tags: ["budget", "older"], version: 7 } },
    ]);
  });

  it("DetailsPanel votes on the Idea behind a node, and takes the vote back", async () => {
    const node = (myVote: number) => ({ id: "act:a 1", type: "activity", label: "Tea", attrs: { myVote }, style: {} }) as unknown as GraphNode;
    const index = { out: new Map(), in: new Map(), byId: new Map() } as never;
    const nothing = () => undefined;
    for (const [myVote, value] of [[0, 1], [1, 0]] as const) {
      show(<DetailsPanel node={node(myVote)} index={index} tripId="t1" canVote onSelect={nothing} onClose={nothing} onExpand={nothing} onCityScope={nothing} />);
      api.mockClear();
      await press(screen.getByRole("button", { name: "Vote up Tea" }));
      expect(writes()).toEqual([{ method: "PUT", path: "/activities/a 1/vote", query: [], body: { value } }]);
      cleanup();
    }
  });

  it("DetailsPanel says so when the Idea was deleted before its vote was read back", async () => {
    const node = { id: "act:a1", type: "activity", label: "Tea", attrs: { myVote: 0 }, style: {} } as unknown as GraphNode;
    const index = { out: new Map(), in: new Map(), byId: new Map() } as never;
    const nothing = () => undefined;
    api.mockResolvedValue(null);
    show(
      <ToastProvider>
        <DetailsPanel node={node} index={index} tripId="t1" canVote onSelect={nothing} onClose={nothing} onExpand={nothing} onCityScope={nothing} />
      </ToastProvider>,
    );
    await press(screen.getByRole("button", { name: "Vote up Tea" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Activity not found");
  });
});

describe("the Assistant", () => {
  const turn = (over: Partial<AssistantTurn>): AssistantTurn => ({ role: "assistant", text: "Here.", at: "2027-01-01T00:00:00Z", ...over });
  const thread = (over: Partial<AssistantThread>) => ({ enabled: true, reason: null, dailyLimit: 20, usedToday: 0, turns: [], ...over });
  const open = async (over: Partial<AssistantThread>) => {
    answer({ "/trips/t1/assistant": thread(over), "/trips/t1/chat/unread": { enabled: true, unread: 0 } });
    show(<AssistantPanel tripId="t1" onClose={() => undefined} />);
    await screen.findByTestId("assistant-answer");
  };

  it.each([["Save as booking", "accept"], ["Not now", "dismiss"]])("%s on a booking read from a photo", async (button, action) => {
    await open({ canPropose: true, turns: [turn({ bookings: [{ inboxItemId: "in/1", kind: "leg", summary: "Flight CA123", status: "open" }] })] });
    await press(screen.getByRole("button", { name: button }));
    expect(writes()).toEqual([{ method: "POST", path: `/inbox/in/1/${action}`, query: [], body: undefined }]);
    expect(api.mock.calls.some(([path]) => path === `/inbox/in%2F1/${action}`)).toBe(true);
  });

  it("posts a viewer's suggestions to the chat by id", async () => {
    const suggestion = (id: string) => ({ id, summary: id }) as never;
    await open({ canPropose: false, turns: [turn({ suggestions: [suggestion("p1"), suggestion("p2")] })] });
    await press(await screen.findByTestId("ask-editors"));
    expect(writes()).toEqual([{ method: "POST", path: "/trips/t1/chat/suggestions", query: [], body: { proposalIds: ["p1", "p2"] } }]);
  });

  it.each([true, false])("turns Ask me first round when it is %s, and clears the thread", async (askFirst) => {
    await open({ canPropose: true, askFirst, turns: [turn({})] });
    await press(screen.getByTestId("assistant-ask-first"));
    await press(screen.getByRole("button", { name: "Clear" }));
    expect(writes()).toEqual([
      { method: "PUT", path: "/trips/t1/assistant/settings", query: [], body: { askFirst: !askFirst } },
      { method: "DELETE", path: "/trips/t1/assistant", query: [], body: undefined },
    ]);
  });
});

describe("the chat", () => {
  const message = (id: string, over: Partial<ChatMessage> = {}): ChatMessage =>
    ({ id, tripId: "t1", kind: "member", text: "Hi", author: { id: "ana", name: "Ana" }, createdAt: "2027-01-01T00:00:00Z", refs: [], attachments: [], proposals: [], changes: [], ...over }) as ChatMessage;
  const page = { messages: [message("m 1", { attachments: [{ fileId: "f1" }] as never })], hasMore: true, unread: 0, readUpTo: null, agent: true, photos: true, members: [], canApply: true } as unknown as ChatPage;
  const open = async () => {
    answer({
      "/trips/t1/chat": page,
      "/trips/t1": { trip: draft.trip, role: "owner", members: [], routes: [draft.route] },
      "/routes/r1": view,
      "/files/f1": { url: "https://files.example/1" },
      "/messages/m%201": message("m 1"),
      "/messages/m 1": message("m 1"),
    });
    show(<ChatPanel tripId="t1" />);
    await screen.findByTestId("chat-message");
    await waitFor(() => expect(to("/routes/r1")).toHaveLength(1));
  };
  const type = (text: string) => fireEvent.change(screen.getByTestId("chat-input"), { target: { value: text } });

  it("is read on opening, with its photos, and older messages come before the first one", async () => {
    await open();
    expect(to("/files/f1")).toEqual([get("/files/f1")]);
    expect(writes()).toEqual([{ method: "PUT", path: "/trips/t1/chat/read", query: [], body: undefined }]);
    await press(screen.getByRole("button", { name: "Show earlier messages" }));
    expect(to("/trips/t1/chat")).toEqual([get("/trips/t1/chat"), get("/trips/t1/chat", ["before", "m 1"])]);
  });

  it("sends the text trimmed, with only the references still in it", async () => {
    await open();
    api.mockClear();
    type("#Osa");
    fireEvent.mouseDown(await screen.findByRole("option", { name: "#Osaka" }));
    const typed = screen.getByTestId<HTMLTextAreaElement>("chat-input").value;
    type(`${typed} is next  `);
    api.mockResolvedValueOnce(message("m2"));
    await press(screen.getByTestId("chat-send"));
    api.mockResolvedValueOnce(message("m3"));
    type("ok");
    await press(screen.getByTestId("chat-send"));
    const sent = to("/trips/t1/chat");
    expect(sent).toEqual([
      { method: "POST", path: "/trips/t1/chat", query: [], body: { text: `${typed} is next`, refs: [{ kind: "stop", id: "s2", label: "Osaka" }] } },
      { method: "POST", path: "/trips/t1/chat", query: [], body: { text: "ok", refs: [] } },
    ]);
    expect(upload).not.toHaveBeenCalled();
  });

  it("sends photos as a form with the text and references beside them", async () => {
    await open();
    upload.mockResolvedValue(message("m2"));
    await act(async () => void fireEvent.change(screen.getByTestId("chat-photo-input"), { target: { files: [new File(["a"], "a.png"), new File(["b"], "b.png")] } }));
    type(" look ");
    await press(screen.getByTestId("chat-send"));
    expect(forms()).toEqual([["/trips/t1/chat", [["text", "look"], ["refs", "[]"], ["photo", "a.png"], ["photo", "b.png"]]]]);
  });

  it("sends a voice clip to be written out", async () => {
    await open();
    upload.mockResolvedValue({ text: "hello" });
    await press(screen.getByRole("button", { name: "Talk" }));
    expect(forms()).toEqual([["/trips/t1/chat/transcribe", [["audio", "voice.webm"]]]]);
  });

  it("edits and deletes a message", async () => {
    await open();
    api.mockClear();
    await press(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Edit your message"), { target: { value: " Hello " } });
    await press(screen.getByRole("button", { name: "Save" }));
    vi.stubGlobal("confirm", () => true);
    await press(screen.getByRole("button", { name: "Delete" }));
    expect(writes()).toEqual([
      { method: "PATCH", path: "/messages/m 1", query: [], body: { text: "Hello" } },
      { method: "DELETE", path: "/messages/m 1", query: [], body: undefined },
    ]);
  });
});
