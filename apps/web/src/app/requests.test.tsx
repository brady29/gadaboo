import { deriveRoute, type City, type InboxItem, type RouteDraft, type StopDraft } from "@gadaboo/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localToday } from "@/lib/local-date";

/**
 * What the pages send where a request is put together with any logic: an optional query value, a body with a part left
 * out, a form, an endpoint picked by a condition. The pages are real and only api(), upload() and download() are faked,
 * so each test pins the method, the path, the query (decoded, in order) and the body that reach them.
 */

interface Options {
  method?: string;
  body?: unknown;
}
const api = vi.fn<(path: string, options?: Options) => Promise<unknown>>();
const upload = vi.fn<(path: string, form: FormData) => Promise<unknown>>();
const download = vi.fn<(path: string, fallbackName: string) => Promise<void>>();
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  api: (path: string, options?: Options) => api(path, options),
  upload: (path: string, form: FormData) => upload(path, form),
  download: (path: string, fallbackName: string) => download(path, fallbackName),
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ status: "signedIn", me: { id: "ana", name: "Ana" }, config: null, offline: false, isGuest: false }) }));
const search = { params: "" };
const invite = { token: "our%20trip%2F1" };
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined }),
  useParams: () => ({ tripId: "t1", routeId: "r1", token: invite.token }),
  useSearchParams: () => new URLSearchParams(search.params),
  usePathname: () => "/",
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/lib/image-resize", () => ({ prepareUploads: async (files: File[]) => files }));
const position = vi.fn<() => Promise<{ lat: number; lon: number } | null>>();
vi.mock("@/lib/native", async (importOriginal) => ({ ...(await importOriginal<object>()), currentPosition: () => position() }));
// The page's own frame, and the parts of the Route page that only hand it a value to save.
vi.mock("@/components/shell", () => ({
  RequireAuth: ({ children }: { children: ReactNode }) => children,
  BoardHeader: ({ actions, meta }: { actions?: ReactNode; meta?: ReactNode }) => (
    <header>
      {meta}
      {actions}
    </header>
  ),
  BoardStat: () => null,
  Flaps: () => null,
}));
vi.mock("@/components/budget-panel", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  BudgetPanel: ({ onStyle }: { onStyle: (style: object) => void }) => (
    <>
      <button onClick={() => onStyle({ stay: 2, food: 3, activities: 4, flight: 1 })}>A style</button>
      <button onClick={() => onStyle({ stay: 5, food: 3, activities: 4, flight: 2 })}>Another style</button>
    </>
  ),
}));
vi.mock("@/components/budget-flow", () => ({
  BudgetFlow: ({ onTarget }: { onTarget: (budget: number | null) => void }) => (
    <>
      <button onClick={() => onTarget(4000)}>Set a target</button>
      <button onClick={() => onTarget(null)}>Clear the target</button>
    </>
  ),
}));
vi.mock("@/components/line-map", () => ({ LineMap: () => null }));

const { ApiError } = await import("@/lib/api");
const { ToastProvider } = await import("@/components/toast");
const { default: CameraPage } = await import("./camera/page");
const { default: InvitePage } = await import("./invite/[token]/page");
const { default: SharePage } = await import("./share/page");
const { default: InboxPage } = await import("./trips/[tripId]/inbox/page");
const { default: RoutePage } = await import("./trips/[tripId]/routes/[routeId]/page");
const { default: TastePage } = await import("./trips/[tripId]/swipe/page");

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
const to = (path: string) => requests().filter((r) => r.path === path);
const writes = () => requests().filter((r) => r.method !== "GET");
const post = (path: string, body?: unknown): Sent => ({ method: "POST", path, query: [], body });
const forms = () => upload.mock.calls.map(([path, form]) => [path, [...form.entries()].map(([key, value]) => [key, typeof value === "string" ? value : value.name])]);

const city = (code: string, name: string): City => ({ code, name, lat: 35, lon: 135, countryIso: "JP", countryName: "Japan" });
const stop = (id: string, c: City): StopDraft => ({ id, nights: 3, arriveMode: "train", stayCadPerNight: null, arriveCostCad: null, city: c, country: { iso: "JP", name: "Japan" }, planned: [], legs: [], stays: [] }) as StopDraft;
const draft: RouteDraft = {
  route: { id: "r1", tripId: "t1", name: "Main", tags: [], isCurrent: true, version: 7, createdAt: "2026-01-01T00:00:00Z" },
  trip: { id: "t1", name: "Japan", startDate: localToday(), travellers: 2 },
  role: "owner",
  stops: [stop("s1", city("TYO", "Tokyo")), stop("s2", city("OSA", "Osaka"))],
  homeLegs: [],
};
const view = deriveRoute(draft).view;
const TRIP = { "/trips/t1": { trip: draft.trip, role: "owner", members: [], routes: [draft.route] }, "/routes/r1": view, "/trips": [{ ...draft.trip, role: "owner", routeCount: 1 }] };

/** Answers by path, before the query. A path that isn't listed never answers, as if it were still on its way. */
function answer(answers: Record<string, unknown>) {
  api.mockImplementation((path) => {
    const found = { ...TRIP, ...answers }[path.split("?")[0]!];
    return found === undefined ? new Promise(() => undefined) : Promise.resolve(found);
  });
}
const show = (ui: ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
const press = (element: HTMLElement) => act(async () => void fireEvent.click(element));
const choose = (input: HTMLElement, ...names: string[]) => act(async () => void fireEvent.change(input, { target: { files: names.map((n) => new File(["x"], n, { type: "image/png" })) } }));

beforeEach(() => {
  api.mockReset();
  upload.mockReset();
  download.mockReset();
  download.mockResolvedValue(undefined);
  position.mockReset();
  answer({});
  search.params = "";
  invite.token = "our%20trip%2F1";
  Element.prototype.scrollIntoView = () => undefined;
  Element.prototype.scrollTo = () => undefined;
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
  let photos = 0;
  URL.createObjectURL = () => `blob:photo-${++photos}`;
  URL.revokeObjectURL = () => undefined;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("a trip's Inbox", () => {
  const item = (over: Partial<InboxItem>): InboxItem =>
    ({ id: "i1", tripId: "t1", messageId: "msg/1", kind: "leg", status: "pending", summary: "Something", source: "email", receivedAt: "2027-01-01T00:00:00Z", suggestion: null, stopId: null, ...over }) as InboxItem;
  const message = { id: "msg/1", source: "email", from: "a@example.test", fromName: "Ana", subject: "Booking", receivedAt: "2027-01-01T00:00:00Z", attachments: [] };
  const open = async (items: InboxItem[]) => {
    answer({
      "/inbox/i2/accept": item({ id: "i2", status: "applied" }),
      "/trips/t1/inbox": { items, messages: [message], address: "t1@example.test", canEdit: true, canReadMessages: true, canSeePrivate: true, reader: "gemini", lookup: true },
      "/trips/t1/chat/unread": { enabled: true, unread: 0 },
      "/trips/t1/telegram": { enabled: true, code: "abc", chats: [{ chatId: "-100/1", kind: "group", title: "Us", linkedBy: "Ana", mirror: false }] },
      "/trips/t1/instagram": { enabled: true, code: "abc", username: "gadaboo", accounts: [{ igsid: "ig/1", username: "ana", linkedBy: "Ana" }] },
    });
    show(<InboxPage />);
    await screen.findByTestId("telegram-chat");
    await waitFor(() => expect(to("/routes/r1")).toHaveLength(1));
    if (items.length) await screen.findAllByTestId("inbox-item");
  };

  it("accepts an Idea with its city, and anything else with its Stop", async () => {
    await open([item({ id: "i1", kind: "activity", suggestion: { kind: "activity", title: "Tea", cityCode: "OSA", tags: [] } as never }), item({ id: "i2", kind: "leg", stopId: "s2" })]);
    const add = () => screen.getAllByRole("button", { name: /Add to trip|Adding/ });
    await press(add()[0]!);
    await press(add()[1]!);
    fireEvent.change(screen.getByLabelText("Stop to add it to"), { target: { value: "s1" } });
    await press(add()[1]!);
    expect(writes()).toStrictEqual([post("/inbox/i1/accept", { cityCode: "OSA" }), post("/inbox/i2/accept", { stopId: "s2" }), post("/inbox/i2/accept", { stopId: "s1" })]);
  });

  it("opens a message by its id, encoded once", async () => {
    await open([item({})]);
    await press(screen.getByTestId("inbox-read-message"));
    expect(to("/trips/t1/inbox/messages/msg/1")).toEqual([{ method: "GET", path: "/trips/t1/inbox/messages/msg/1", query: [], body: undefined }]);
    expect(api.mock.calls.some(([path]) => path === "/trips/t1/inbox/messages/msg%2F1")).toBe(true);
  });

  it("sends pasted text as it is typed, and a file with the text only when there is some", async () => {
    await open([]);
    const box = screen.getByLabelText("Paste a confirmation or a link");
    upload.mockResolvedValue([]);
    await choose(screen.getByLabelText("Upload photos or PDFs"), "a.png", "b.png");
    fireEvent.change(box, { target: { value: " note " } });
    await choose(screen.getByLabelText("Upload photos or PDFs"), "c.png");
    expect(forms()).toEqual([
      ["/trips/t1/inbox/upload", [["files", "a.png"], ["files", "b.png"]]],
      ["/trips/t1/inbox/upload", [["files", "c.png"], ["text", " note "]]],
    ]);
    fireEvent.change(box, { target: { value: " https://example.com/a " } });
    await press(screen.getByRole("button", { name: "Read it" }));
    expect(writes()).toEqual([post("/trips/t1/inbox", { text: " https://example.com/a " })]);
  });

  it("mirrors and unlinks a chat, and unlinks an Instagram account, with the id encoded once", async () => {
    await open([]);
    await press(screen.getByTestId("telegram-mirror"));
    const [instagram, telegram] = screen.getAllByRole("button", { name: "Unlink" });
    await press(instagram!);
    await press(telegram!);
    expect(writes()).toEqual([
      { method: "PUT", path: "/trips/t1/telegram/chats/-100/1/mirror", query: [], body: { on: true } },
      { method: "DELETE", path: "/trips/t1/instagram/accounts/ig/1", query: [], body: undefined },
      { method: "DELETE", path: "/trips/t1/telegram/chats/-100/1", query: [], body: undefined },
    ]);
    expect(api.mock.calls.map(([path]) => path).filter((path) => path.includes("%2F"))).toEqual([
      "/trips/t1/telegram/chats/-100%2F1/mirror",
      "/trips/t1/instagram/accounts/ig%2F1",
      "/trips/t1/telegram/chats/-100%2F1",
    ]);
  });
});

describe("a share from another app", () => {
  it("goes to the trip's Inbox as text, or as files with the text beside them", async () => {
    window.history.replaceState(null, "", "/share?title=Hot%20pot&url=https%3A%2F%2Fexample.com%2F1");
    show(<SharePage />);
    await press(await screen.findByTestId("share-send"));
    expect(writes()).toEqual([post("/trips/t1/inbox", { text: "Hot pot\nhttps://example.com/1" })]);
    cleanup();

    upload.mockResolvedValue([]);
    window.history.replaceState(null, "", "/share?text=Look");
    show(<SharePage />);
    await screen.findByTestId("share-send");
    await choose(screen.getByLabelText("Add photos or PDFs"), "a.png", "b.png");
    await press(screen.getByTestId("share-send"));
    fireEvent.change(screen.getByTestId("share-text"), { target: { value: " " } });
    await press(screen.getByTestId("share-send"));
    expect(forms()).toEqual([
      ["/trips/t1/inbox/upload", [["files", "a.png"], ["files", "b.png"], ["text", "Look"]]],
      ["/trips/t1/inbox/upload", [["files", "a.png"], ["files", "b.png"]]],
    ]);
  });
});

describe("the camera", () => {
  const open = async (result: object, answers: Record<string, unknown> = {}) => {
    answer({ "/activities": { id: "a/1" }, "/activities/a%2F1/place": { id: "a/1" }, "/activities/a/1/place": { id: "a/1" }, ...answers });
    upload.mockResolvedValue({ mode: "whats_this", summary: "", ...result });
    search.params = "trip=t1";
    show(
      <ToastProvider>
        <CameraPage />
      </ToastProvider>,
    );
    await screen.findByText(/Today: Tokyo/);
    await press(screen.getByTestId("camera-mode-whats_this"));
    await choose(screen.getByTestId("camera-input"), "temple.png");
    await screen.findByTestId("camera-identification");
  };

  it("sends the photo with what to do, the language and where it was taken", async () => {
    vi.stubGlobal("navigator", { languages: ["fr-CA"], language: "fr-CA" });
    await open({ name: "Temple", kind: "building", source: null });
    expect(forms()).toEqual([["/camera", [["mode", "whats_this"], ["to", "fr-CA"], ["place", "Tokyo, Japan"], ["photo", "temple.png"]]]]);
  });

  it("adds a dish as a food Idea with no link and no pin", async () => {
    await open({ name: "Ramen", kind: "dish", source: null });
    await press(screen.getByRole("button", { name: "Add as idea" }));
    expect(writes()).toStrictEqual([post("/activities", { tripId: "t1", cityCode: "TYO", title: "Ramen", tags: ["food"] })]);
  });

  it("adds a place with its source, and pins it only when the phone says where it is", async () => {
    const place = { name: "T".repeat(130), kind: "building", source: { url: "https://example.com/t", title: "T" } };
    const idea = post("/activities", { tripId: "t1", cityCode: "TYO", title: "T".repeat(120), tags: [], url: "https://example.com/t" });
    for (const [where, more] of [[{ lat: 35.6, lon: 139.7 }, [{ method: "PATCH", path: "/activities/a/1/place", query: [], body: { lat: 35.6, lon: 139.7 } }]], [null, []]] as const) {
      api.mockClear();
      position.mockResolvedValue(where);
      await open(place);
      await press(screen.getByLabelText("Pin it where I am"));
      await press(screen.getByRole("button", { name: "Add as idea" }));
      await waitFor(() => expect(writes()).toEqual([idea, ...more]));
      cleanup();
    }
  });

  it("says so when the Idea was deleted before its pin was read back", async () => {
    position.mockResolvedValue({ lat: 35.6, lon: 139.7 });
    await open({ name: "Temple", kind: "building", source: null }, { "/activities/a%2F1/place": null });
    await press(screen.getByLabelText("Pin it where I am"));
    await press(screen.getByRole("button", { name: "Add as idea" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Activity not found");
    expect(screen.queryByText("Added as an idea")).toBeNull();
  });
});

describe("the invite page", () => {
  it("asks for the token as it is, since Next hands it over encoded", async () => {
    answer({});
    show(<InvitePage />);
    await waitFor(() => expect(api.mock.calls.map(([path]) => path)).toContain("/invites/our%20trip%2F1"));
  });

  it("asks with a token that won't decode as it came, and says the link is gone", async () => {
    invite.token = "abc%zz";
    api.mockRejectedValue(new ApiError(404, "not_found", "Invite not found"));
    show(<InvitePage />);
    expect(await screen.findByTestId("invite-gone")).toBeTruthy();
    expect(api.mock.calls.map(([path]) => path)).toEqual(["/invites/abc%25zz"]);
  });
});

describe("Gadaboo Taste", () => {
  it("asks for Ideas not voted on yet, in one city when it is picked", async () => {
    answer({ "/trips/t1/activities/page": { items: [], total: 0, nextOffset: null } });
    show(<TastePage />);
    await press(await screen.findByRole("button", { name: "Osaka" }));
    const page = (...more: [string, string][]) => ({ method: "GET", path: "/trips/t1/activities/page", query: [["unvoted", "true"], ["limit", "30"], ["offset", "0"], ["sort", "relevance"], ...more], body: undefined });
    await waitFor(() => expect(to("/trips/t1/activities/page")).toEqual([page(), page(["city", "OSA"])]));
  });
});

describe("the Route page", () => {
  const patch = (body: object): Sent => ({ method: "PATCH", path: "/trips/t1", query: [], body });
  const open = async () => {
    show(<RoutePage />);
    await screen.findByRole("button", { name: "A style" });
  };

  it("saves the last Comfort style picked, once", async () => {
    await open();
    await press(screen.getByRole("button", { name: "A style" }));
    await press(screen.getByRole("button", { name: "Another style" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()).toEqual([patch({ styleStay: 5, styleFood: 3, styleActivities: 4, styleFlight: 2 })]);
  });

  it("sets and clears the target, and exports the Route", async () => {
    await open();
    await press(screen.getByRole("button", { name: "Set a target" }));
    await press(screen.getByRole("button", { name: "Clear the target" }));
    expect(writes()).toStrictEqual([patch({ budgetPerPerson: 4000 }), patch({ budgetPerPerson: null })]);
    for (const name of [/As text/, /As a calendar/]) {
      await press(screen.getByRole("button", { name: "Export" }));
      await press(screen.getByRole("menuitem", { name }));
    }
    expect(download.mock.calls).toEqual([["/routes/r1/export.txt", "itinerary.txt"], ["/routes/r1/export.ics", "itinerary.ics"]]);
  });
});
