import { PLACEHOLDER_NAME, TERMS_VERSION, type Me } from "@gadaboo/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ClerkState } from "./auth";
import { TOKEN_KEY } from "./session-hint";

/** What signing in sends: the method, the path, the body and whose token. The provider is real, and only api() is faked. */

interface Options {
  method?: string;
  body?: unknown;
  token?: string;
}
const api = vi.fn<(path: string, options?: Options) => Promise<unknown>>();
vi.mock("./api", async (importOriginal) => ({ ...(await importOriginal<object>()), api: (path: string, options?: Options) => api(path, options) }));
vi.mock("./push", () => ({ unsubscribe: async () => undefined }));
vi.mock("./persist", () => ({ forgetDevice: async () => undefined }));
const draft = vi.hoisted(() => ({ kept: null as object | null }));
vi.mock("./signup-draft", () => ({ loadDraft: () => draft.kept }));

const { AuthProvider, useAuth } = await import("./auth");

let me: Me;
beforeEach(() => {
  window.localStorage.clear();
  draft.kept = null;
  me = { id: "ana", name: "Ana", email: "ana@example.com" };
  api.mockReset();
  api.mockImplementation(async (path) => {
    if (path === "/me") return me;
    if (path === "/auth/config") return { devLogin: true, demo: true, external: false };
    if (path === "/trips") return [];
    return { token: "new-token", user: me };
  });
});
afterEach(cleanup);

/** Every request but the sign-in options, which are always asked for. */
const sent = () =>
  api.mock.calls
    .filter(([path]) => path !== "/auth/config")
    .map(([path, options]) => ({ request: `${options?.method ?? "GET"} ${path}`, body: options?.body, ...(options?.token !== undefined ? { token: options.token } : {}) }));

async function open(clerkEnabled = false) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>
      <AuthProvider clerkEnabled={clerkEnabled}>{children}</AuthProvider>
    </QueryClientProvider>
  );
  const { result } = renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(result.current.config).toBeDefined());
  return result;
}

const readMe = { request: "GET /me", body: undefined };

it("asks for the sign-in options, and for nothing else without a token", async () => {
  const auth = await open();
  expect(auth.current.status).toBe("signedOut");
  expect(api.mock.calls.map(([path, options]) => [options?.method ?? "GET", path, options?.body])).toEqual([["GET", "/auth/config", undefined]]);
});

it("asks for the account, and for the trips beside it while a welcome draft is kept", async () => {
  window.localStorage.setItem(TOKEN_KEY, "tok");
  draft.kept = {};
  const auth = await open();
  await waitFor(() => expect(auth.current.status).toBe("signedIn"));
  expect(sent()).toEqual([{ request: "GET /trips", body: undefined }, readMe]);
});

it("signs in by name, with an email only when one is given", async () => {
  for (const [email, body] of [
    [undefined, { name: "Ana" }],
    ["", { name: "Ana" }],
    ["ana@example.com", { name: "Ana", email: "ana@example.com" }],
  ] as const) {
    window.localStorage.clear();
    api.mockClear();
    const auth = await open();
    await act(() => auth.current.signInDev("Ana", email));
    expect(sent()[0]).toStrictEqual({ request: "POST /auth/dev-login", body });
    expect(sent().some((s) => s.request === "POST /auth/claim")).toBe(false);
    cleanup();
  }
});

it("a guest who signs in by name brings their trips, asked for as the new account", async () => {
  window.localStorage.setItem(TOKEN_KEY, "guest-token");
  me = { id: "guest_1", name: "Guest", guest: true };
  const auth = await open();
  await waitFor(() => expect(auth.current.isGuest).toBe(true));
  api.mockClear();
  await act(() => auth.current.signInDev("Ana"));
  expect(sent().slice(0, 2)).toEqual([
    { request: "POST /auth/dev-login", body: { name: "Ana" } },
    { request: "POST /auth/claim", body: { guestToken: "guest-token" }, token: "new-token" },
  ]);
});

it("starts as a guest who agreed to the terms, with Turnstile's token only when there is one", async () => {
  for (const [token, body] of [
    [undefined, { agreed: TERMS_VERSION }],
    ["", { agreed: TERMS_VERSION }],
    ["turn", { agreed: TERMS_VERSION, turnstileToken: "turn" }],
  ] as const) {
    window.localStorage.clear();
    api.mockClear();
    const auth = await open();
    await act(() => auth.current.startAsGuest(token));
    expect(sent()[0]).toStrictEqual({ request: "POST /auth/guest", body });
    cleanup();
  }
});

it("opens the demo with no body", async () => {
  const auth = await open();
  await act(() => auth.current.signInDemo());
  expect(sent()[0]).toStrictEqual({ request: "POST /auth/demo", body: undefined });
});

async function withClerk(clerk: Partial<ClerkState>) {
  const auth = await open(true);
  await act(async () => auth.current.setClerkState({ loaded: true, signedIn: true, getToken: async () => "clerk-token", ...clerk }));
  await waitFor(() => expect(auth.current.status).toBe("signedIn"));
  return auth;
}

it("copies the name and email from Clerk only where the account has none", async () => {
  const profile = { name: "Ana Lima", email: "ana@clerk.example" };
  for (const [account, body] of [
    [{ id: "u1", name: PLACEHOLDER_NAME, email: null }, { name: "Ana Lima", email: "ana@clerk.example" }],
    [{ id: "u1", name: "Ana", email: null }, { email: "ana@clerk.example" }],
    [{ id: "u1", name: PLACEHOLDER_NAME, email: "a@b.example" }, { name: "Ana Lima" }],
    [{ id: "u1", name: "Ana", email: "a@b.example" }, null],
  ] as const) {
    window.localStorage.clear();
    api.mockClear();
    me = account;
    await withClerk({ profile });
    expect(sent()).toStrictEqual([readMe, ...(body ? [{ request: "PATCH /me", body }] : [])]);
    cleanup();
  }
});

it("a guest who signs up with Clerk brings their trips, asked for with Clerk's token", async () => {
  window.localStorage.setItem(TOKEN_KEY, "guest-token");
  me = { id: "guest_1", name: "Guest", guest: true };
  await withClerk({});
  await waitFor(() => expect(sent()).toContainEqual({ request: "POST /auth/claim", body: { guestToken: "guest-token" }, token: "clerk-token" }));
});
