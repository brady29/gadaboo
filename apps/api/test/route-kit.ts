import type { EditRequest, RouteView } from "@gadaboo/contracts";
import { vi } from "vitest";
import type { Harness, signIn } from "./harness";

/** Helpers for tests that edit a Route. `harness` is asked each time, as a test file starts its own in `beforeAll`. */
export function routeKit(harness: () => Harness) {
  /** Listens to the trip's live changes, as a browser would. */
  function listen(tripId: string) {
    const changes: { kind: string }[] = [];
    const stop = harness().live.connect(tripId, { id: "listener", name: "Listener" }, {
      write(chunk) {
        const event = /^event: (.+)$/m.exec(chunk)?.[1];
        const data = /^data: (.+)$/m.exec(chunk)?.[1];
        if (event === "change" && data) changes.push(JSON.parse(data));
      },
      end() {},
    }, { silent: true });
    return { changes, stop };
  }

  /**
   * Lands `other` right after the first query `when` picks, as another Member's save at that moment would. It is started
   * outside the request it interrupts, so it runs as a request of its own. `landed()` says whether it did.
   */
  function landAfter(when: (query: string, params: Record<string, unknown>) => boolean, other: () => Promise<unknown>) {
    const h = harness();
    const real = h.db.query.bind(h.db);
    let open = () => {};
    const landing = new Promise<void>((resolve) => (open = resolve)).then(other);
    let landed = false;
    const spy = vi.spyOn(h.db, "query").mockImplementation(async (query, params, options) => {
      const rows = await real(query, params, options);
      if (!landed && when(query, params ?? {})) {
        landed = true;
        open();
        await landing;
      }
      return rows as never[];
    });
    return { landed: () => landed, stop: () => spy.mockRestore() };
  }

  return { listen, landAfter };
}

/** Sends a Route write over HTTP, as the web app does. */
export function sendEdit(api: Awaited<ReturnType<typeof signIn>>["api"], { method, path, body }: EditRequest) {
  const call = { POST: api.post, PUT: api.put, PATCH: api.patch, DELETE: api.del }[method];
  return call<RouteView>(path, body);
}
