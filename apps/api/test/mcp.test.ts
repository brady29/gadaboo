/**
 * Gadaboo for AI apps, against the real API and graph: an AI app's token, an MCP client over HTTP, and a suggestion
 * that becomes a card the member applies in Gadaboo.
 */
import type { AssistantThread, RouteView } from "@gadaboo/contracts";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signIn, startHarness, type Harness } from "./harness";

const TRIP = "asia-2027";
const MAIN = "route-main";

let h: Harness;
let url: URL;
let owner: Awaited<ReturnType<typeof signIn>>;
let viewer: Awaited<ReturnType<typeof signIn>>;
const clients: Client[] = [];

async function connect(token: string) {
  const client = new Client({ name: "mcp-test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  clients.push(client);
  return client;
}
const textOf = (result: Awaited<ReturnType<Client["callTool"]>>) => (result.content as { text: string }[])[0]!.text;

describe("Gadaboo for AI apps (MCP)", () => {
  beforeAll(async () => {
    h = await startHarness({ env: { AGENT_DIRECT_CHANGES: "off" } });
    owner = await signIn(h.app, "MCP Owner");
    viewer = await signIn(h.app, "MCP Viewer");
    await owner.api.post(`/invites/${h.ownerInvite}/accept`);
    const asViewer = await owner.api.post(`/trips/${TRIP}/invites`, { role: "viewer" });
    await viewer.api.post(`/invites/${asViewer.body.token}/accept`);
    url = new URL(`${await h.app.listen({ port: 0, host: "127.0.0.1" })}/mcp`);
  });

  afterAll(async () => {
    await Promise.all(clients.map((c) => c.close().catch(() => undefined)));
    await h?.close();
  });

  it("makes an AI app's token that opens /mcp and nothing else", async () => {
    const made = await owner.api.post<{ token: string; url: string; expiresAt: string }>("/me/ai-apps", { app: "Claude" });
    expect(made.status).toBe(200);
    expect(made.body.url).toMatch(/\/mcp$/);
    const res = await h.app.inject({ method: "GET", url: "/trips", headers: { authorization: `Bearer ${made.body.token}` } });
    expect(res.statusCode).toBe(401);
    // An AI app can't make more tokens either.
    const again = await h.app.inject({ method: "POST", url: "/me/ai-apps", payload: {}, headers: { authorization: `Bearer ${made.body.token}` } });
    expect(again.statusCode).toBe(401);
  });

  it("answers each kind of caller on /mcp itself: no token, a sign-in token, and an AI app's token", async () => {
    const { token: appToken } = (await owner.api.post<{ token: string }>("/me/ai-apps", { app: "Claude" })).body;
    const ask = async (method: "GET" | "POST" | "DELETE", token: string | null) => {
      const res = await fetch(url, {
        method,
        headers: {
          accept: "application/json, text/event-stream",
          ...(method === "POST" ? { "content-type": "application/json" } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        ...(method === "POST" ? { body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) } : {}),
      });
      return { status: res.status, headers: res.headers, body: (await res.json()) as { error?: { message: string }; result?: { tools: unknown[] } } };
    };
    // AI apps read the header and the message to learn how to sign in.
    const none = await ask("POST", null);
    expect([none.status, none.body.error!.message]).toEqual([401, "Sign in: send an AI app token from Gadaboo as a Bearer token."]);
    expect(none.headers.get("www-authenticate")).toBe('Bearer realm="gadaboo", error="invalid_token"');
    for (const token of [owner.token, appToken]) {
      const res = await ask("POST", token);
      expect(res.status).toBe(200);
      expect(res.body.result!.tools.length).toBeGreaterThan(5);
    }
    for (const method of ["GET", "DELETE"] as const) {
      for (const token of [null, owner.token, appToken]) {
        const res = await ask(method, token);
        expect([res.status, res.headers.get("allow"), res.body.error!.message]).toEqual([405, "POST", "Method not allowed."]);
      }
    }
  });

  it("reads the trip as the member: list_trips, get_trip and the agent's lookups", async () => {
    const { token } = (await owner.api.post<{ token: string }>("/me/ai-apps", { app: "Claude" })).body;
    const client = await connect(token);
    const trips = JSON.parse(textOf(await client.callTool({ name: "list_trips", arguments: {} }))) as { id: string; role: string }[];
    expect(trips).toEqual(expect.arrayContaining([expect.objectContaining({ id: TRIP, role: "owner" })]));
    expect(textOf(await client.callTool({ name: "get_trip", arguments: { tripId: TRIP } }))).toContain(MAIN);
    const route = await client.callTool({ name: "get_route", arguments: { tripId: TRIP } });
    expect(route.isError).toBeFalsy();
    expect(textOf(route)).toContain("stops");
    // Someone else's trip is refused like any request.
    const other = await client.callTool({ name: "get_trip", arguments: { tripId: "no-such-trip" } });
    expect(other.isError).toBe(true);
  });

  it("suggests a change as a card in the member's thread, which they apply in Gadaboo", async () => {
    const { token } = (await owner.api.post<{ token: string }>("/me/ai-apps", { app: "Claude" })).body;
    const client = await connect(token);
    const before = (await owner.api.get<RouteView>(`/routes/${MAIN}`)).body;
    const stop = before.stops[0]!;
    const result = await client.callTool({
      name: "suggest_changes",
      arguments: { tripId: TRIP, proposals: [{ kind: "set_nights", stopId: stop.id, nights: stop.nights + 1 }] },
    });
    expect(result.isError).toBeFalsy();
    expect(JSON.parse(textOf(result)).suggested).toHaveLength(1);
    // Nothing has changed yet.
    expect((await owner.api.get<RouteView>(`/routes/${MAIN}`)).body.route.version).toBe(before.route.version);

    const thread = (await owner.api.get<AssistantThread>(`/trips/${TRIP}/assistant`)).body;
    const turn = thread.turns.at(-1)!;
    expect(turn.text).toMatch(/^Claude suggested these changes/);
    const card = turn.proposals![0]!;
    expect(card.status).toBe("open");
    const applied = await owner.api.post(`/trips/${TRIP}/assistant/proposals/${card.id}/apply`);
    expect(applied.status).toBe(200);
    const after = (await owner.api.get<RouteView>(`/routes/${MAIN}`)).body;
    expect(after.stops.find((s) => s.id === stop.id)!.nights).toBe(stop.nights + 1);
  });

  it("lets a viewer write suggestions for the editors, not cards to apply", async () => {
    const { token } = (await viewer.api.post<{ token: string }>("/me/ai-apps", {})).body;
    const client = await connect(token);
    const stop = (await viewer.api.get<RouteView>(`/routes/${MAIN}`)).body.stops[0]!;
    await client.callTool({ name: "suggest_changes", arguments: { tripId: TRIP, proposals: [{ kind: "set_nights", stopId: stop.id, nights: 1 }] } });
    const turn = (await viewer.api.get<AssistantThread>(`/trips/${TRIP}/assistant`)).body.turns.at(-1)!;
    expect(turn.text).toMatch(/^An AI app wrote up these changes for the editors/);
    expect(turn.suggestions).toHaveLength(1);
    expect(turn.proposals).toBeUndefined();
  });

  it("disconnects every AI app at once", async () => {
    const { token } = (await owner.api.post<{ token: string }>("/me/ai-apps", { app: "Claude" })).body;
    expect((await owner.api.del("/me/ai-apps")).status).toBe(204);
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(res.status).toBe(401);
    // A new token works again.
    const fresh = (await owner.api.post<{ token: string }>("/me/ai-apps", {})).body.token;
    expect((await (await connect(fresh)).listTools()).tools.length).toBeGreaterThan(5);
  });
});
