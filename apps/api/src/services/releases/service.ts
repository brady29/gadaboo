import type { SourceReleaseView } from "@gadaboo/contracts";
import type { Repositories } from "../../repositories";
import type { Fx } from "../fx/service";
import { fetchOverture } from "./overture";

const DAY = 24 * 60 * 60 * 1000;
const MEMO = 60 * 60 * 1000;

/**
 * What the publishers behind the catalogue have now, for the Data page. Overture is asked at most once a day (when
 * someone opens the page), the answer is kept in the graph so every instance shares it, and remembered in this
 * process for an hour; so is a failure, so a publisher that is down isn't asked on every visit. The Bank of Canada's
 * day comes from the rates expenses already use. A source that isn't asked isn't listed.
 */
export function createReleases(deps: {
  repos: Repositories;
  /** Null: Overture is never asked. */
  fetch: typeof fetch | null;
  /** Null: the bank's rates are off. */
  fx: Fx | null;
  now?: () => number;
  log?: { warn(obj: unknown, msg?: string): void };
}) {
  const now = deps.now ?? Date.now;
  let memo: { view: SourceReleaseView; at: number } | null = null;
  let asking: Promise<SourceReleaseView> | null = null;

  async function ask(fetchImpl: typeof fetch): Promise<SourceReleaseView> {
    const source = "overture";
    const stored = await deps.repos.data.release(source).catch(() => null);
    if (stored && now() - Date.parse(stored.checkedAt) < DAY) return { source, kind: "release", ...stored, ok: true };
    try {
      const fresh = { latest: await fetchOverture(fetchImpl), checkedAt: new Date(now()).toISOString() };
      await deps.repos.data.setRelease(source, fresh.latest, fresh.checkedAt).catch(() => {});
      return { source, kind: "release", ...fresh, ok: true };
    } catch (error) {
      deps.log?.warn({ err: String(error) }, "data releases: Overture couldn't be checked");
      return { source, kind: "release", latest: stored?.latest ?? null, checkedAt: stored?.checkedAt ?? null, ok: false };
    }
  }

  async function overture(fetchImpl: typeof fetch): Promise<SourceReleaseView> {
    if (memo && now() - memo.at < MEMO) return memo.view;
    asking ??= ask(fetchImpl).finally(() => {
      asking = null;
    });
    const view = await asking;
    memo = { view, at: now() };
    return view;
  }

  async function bank(fx: Fx): Promise<SourceReleaseView> {
    const rates = await fx.current();
    return { source: "boc_fx", kind: "live", latest: rates.date, checkedAt: null, ok: rates.source === "boc" };
  }

  return {
    current: (): Promise<SourceReleaseView[]> => Promise.all([...(deps.fetch ? [overture(deps.fetch)] : []), ...(deps.fx ? [bank(deps.fx)] : [])]),
  };
}

export type Releases = ReturnType<typeof createReleases>;
