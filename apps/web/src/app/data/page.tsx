import type { CheckStatus, DataCheckView, DataLoadView, DataReleasesResponse, DataSourcesResponse } from "@gadaboo/contracts";
import { Suspense } from "react";
import { DataAi } from "@/components/data-ai";
import { DataFooter } from "@/components/data-footer";
import { DataMedia } from "@/components/data-media";
import { DataPlaces } from "@/components/data-places";
import { DataRecommendations } from "@/components/data-recommendations";
import { EnrichmentStats } from "@/components/data-enrichment";
import { DataSources, SourcesLine } from "@/components/data-sources";
import { DataStay } from "@/components/data-stay";
import { BoardHeader, BoardStat } from "@/components/shell";
import { Fold, Panel, Tag } from "@/components/static";
import { PublicFooter } from "@/components/public/footer";
import { publicMetadata } from "@/lib/public/metadata";
import { DATA_PAGE } from "@/lib/public/pages";
import { ago, dateIn } from "@/lib/data-sources";
import { fetchPublic } from "@/lib/public-api";

/**
 * The Data page, drawn on the server: it is public, it only reads, and its numbers change when a bundle is loaded,
 * so the HTML arrives with the content and the browser downloads no data-fetching code. How current the sources are
 * comes first; what their publishers have now, and the usage folds below, stream in as their reads finish. Rendered per request, from reads cached for five minutes.
 */
export const dynamic = "force-dynamic";
export const metadata = publicMetadata(DATA_PAGE);

/** A fold's place while its read is on the way. */
function Pending({ title }: { title: string }) {
  return (
    <div className="flex min-h-14 flex-col justify-center rounded-2xl border border-line bg-card px-4 py-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="text-xs text-ink-faint">Loading…</p>
    </div>
  );
}

const STATUS_STYLE: Record<CheckStatus, string> = {
  pass: "bg-ok/10 text-ok",
  fail: "bg-err/10 text-err",
  warn: "bg-warn/10 text-warn",
  info: "bg-info/10 text-info",
};
const STATUS_LABEL: Record<CheckStatus, string> = { pass: "pass", fail: "FAIL", warn: "warn", info: "info" };

const STAGES = [
  { name: "Extract", note: "five open datasets", built: true },
  { name: "Stage", note: "one schema, one taxonomy", built: true },
  { name: "Match", note: "entity resolution", built: true },
  { name: "Curate", note: "rank, budget, mix", built: true },
  { name: "Enrich", note: "AI summaries", built: true },
  { name: "Embed", note: "search vectors", built: true },
  { name: "Bundle", note: "checked seed bundle", built: true },
  { name: "Load", note: "idempotent job into the graph", built: true },
] as const;

function Pipeline() {
  return (
    <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8" aria-label="Pipeline stages" data-testid="pipeline">
      {STAGES.map((s, i) => (
        <li
          key={s.name}
          className={`relative rounded-lg border px-3 py-2.5 ${s.built ? "border-line bg-paper" : "border-dashed border-line bg-card text-ink-faint"}`}
        >
          <div className="font-mono text-[10px] text-ink-faint">{String(i + 1).padStart(2, "0")}</div>
          <div className="text-sm font-semibold">{s.name}</div>
          <div className="text-[11px] leading-snug text-ink-soft">{s.built ? s.note : `${s.note} (not built yet)`}</div>
        </li>
      ))}
    </ol>
  );
}

function Checks({ load }: { load: DataLoadView }) {
  const results: DataCheckView[] = load.checks.results;
  const important = results.filter((r) => r.status !== "info");
  return (
    <Fold
      title="Quality checks"
      testId="fold-checks"
      line={`${results.filter((r) => r.status === "pass").length} passed, ${results.filter((r) => r.status === "warn").length} with a warning, ${results.filter((r) => r.status === "fail").length} failed`}
      open={!load.checks.passed}
      badge={
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${load.checks.passed ? STATUS_STYLE.pass : STATUS_STYLE.fail}`} data-testid="checks-status">
          {load.checks.passed ? "All checks passed" : "A check failed"}
        </span>
      }
    >
      <p className="mb-3 text-sm text-ink-soft">
        Every bundle runs these before it can be loaded. A failure stops the bundle, so the app keeps its last good data.
      </p>
      <ul className="divide-y divide-line text-sm" data-testid="checks-list">
        {(important.length ? important : results).map((r) => (
          <li key={r.name} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
            <span className={`w-12 shrink-0 rounded px-1.5 py-0.5 text-center text-[11px] font-semibold ${STATUS_STYLE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
            <code className="min-w-0 break-all font-mono text-xs">{r.name}</code>
            <span className="min-w-0 flex-1 basis-56 [overflow-wrap:anywhere] text-ink-soft">{r.detail}</span>
          </li>
        ))}
      </ul>
      {results.length > important.length && important.length ? (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-ink-soft">{results.length - important.length} informational results</summary>
          <ul className="mt-2 space-y-1 text-ink-soft">
            {results
              .filter((r) => r.status === "info")
              .map((r) => (
                <li key={r.name}>
                  <code className="min-w-0 break-all font-mono text-xs">{r.name}</code> {r.detail}
                </li>
              ))}
          </ul>
        </details>
      ) : null}
    </Fold>
  );
}

function Evals({ load }: { load: DataLoadView }) {
  // The enrichment scores have their own panel above.
  const entries = Object.entries(load.evals).filter(([name]) => name !== "enrich");
  if (!entries.length && "enrich" in load.evals) return null;
  return (
    <Fold title="Evaluation results" line={entries.length ? `${entries.length} recorded with this load` : "None recorded yet"}>
      {entries.length ? (
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          {entries.map(([name, value]) => (
            <div key={name}>
              <dt className="text-xs text-ink-faint">{name.replace(/_/g, " ")}</dt>
              <dd>
                <code className="font-mono text-xs">{JSON.stringify(value)}</code>
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-sm text-ink-soft">
          No evaluation scores yet. Entity-matching precision and recall, enrichment accuracy and search relevance are reported here as those
          stages arrive.
        </p>
      )}
    </Fold>
  );
}

/** How the places get here, and what the last load changed. */
function HowPlacesGetHere({ load }: { load: DataLoadView | null }) {
  return (
    <Fold title="How the places get here" testId="fold-pipeline" line={load ? `Eight steps, last loaded ${ago(load.loadedAt)}` : "Eight steps, nothing loaded yet"}>
      <Pipeline />
      <p className="mt-3 text-sm text-ink-soft">
        A pipeline reads open datasets, cleans and ranks the places for each city, checks the result and writes a bundle. A load job puts the
        newest bundle that passed its checks into the graph without touching votes, plans or anything the group edited.
      </p>
      {load ? (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4" data-testid="latest-load">
            <div>
              <dt className="text-xs text-ink-faint">Bundle</dt>
              <dd>{load.bundleDate}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-faint">Places in the bundle</dt>
              <dd>{load.counts.places.toLocaleString("en-CA")}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-faint">Last run: added / updated</dt>
              <dd>
                {load.counts.created} / {load.counts.updated}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-faint">Last run: matched to our ideas</dt>
              <dd>{load.counts.adopted}</dd>
            </div>
          </dl>
          <div className="mt-4 flex flex-wrap gap-2" aria-label="Places by colour tag">
            {Object.entries(load.counts.byTag)
              .sort((a, b) => b[1] - a[1])
              .map(([tag, n]) => (
                <Tag key={tag}>
                  {tag} {n}
                </Tag>
              ))}
          </div>
        </>
      ) : null}
    </Fold>
  );
}

export default async function DataPage() {
  // Not awaited: a slow publisher holds up its own lines, never the page.
  const releases = fetchPublic<DataReleasesResponse>("/data/releases");
  const sources = await fetchPublic<DataSourcesResponse>("/data/sources");
  const load = sources?.latestLoad ?? null;
  const listed = sources?.totals.listed ?? 0;
  const cities = sources?.places?.byCity.length ?? load?.counts.cities ?? 0;
  return (
    <>
      <BoardHeader
        title="Data"
        doc="Data sources"
        meta={
          load ? (
            <>
              <BoardStat label="Data from" value={dateIn(load.bundleDate) ?? load.bundleDate} />
              <BoardStat label="Loaded" value={ago(load.loadedAt)} />
            </>
          ) : null
        }
      />
      <main className="mx-auto max-w-6xl space-y-8 px-4 py-6" data-testid="data-page">
        {!sources ? (
          <div role="alert" className="rounded-lg border border-err/30 bg-err/5 px-4 py-3 text-sm text-err">
            The data sources couldn&apos;t be read just now. Try again in a minute.
          </div>
        ) : (
          <>
            {load ? (
              <section aria-label="In short" className="space-y-1" data-testid="data-summary">
                <p className="text-xl font-semibold leading-snug sm:text-2xl">
                  {listed.toLocaleString("en-CA")} places in {cities.toLocaleString("en-CA")} {cities === 1 ? "city" : "cities"}
                </p>
                <p className="text-sm">
                  <SourcesLine sources={sources.sources} releases={releases} />
                </p>
                {load.checks.passed ? null : (
                  <p role="alert" className="text-sm text-err">
                    <span aria-hidden className="font-semibold">
                      !{" "}
                    </span>
                    A quality check failed. The results are under Behind the scenes.
                  </p>
                )}
              </section>
            ) : (
              <p className="rounded-xl border border-dashed border-line p-4 text-sm text-ink-soft" data-testid="no-load">
                No catalogue has been loaded yet. The Activities page shows only the group&apos;s own ideas until the first bundle is loaded.
              </p>
            )}

            <DataSources sources={sources.sources} releases={releases} />
            {sources.places ? <DataPlaces places={sources.places} listed={listed} /> : null}

            <section aria-labelledby="behind-heading" className="space-y-2">
              <h2 id="behind-heading" className="text-lg font-semibold">
                Behind the scenes
              </h2>
              <HowPlacesGetHere load={load} />
              {load ? <Checks load={load} /> : null}
              {load ? <EnrichmentStats load={load} /> : null}
              {load ? <Evals load={load} /> : null}
              <DataStay stay={sources.stay} />
              <Suspense fallback={<Pending title="Photos on idea cards" />}>
                <DataMedia />
              </Suspense>
              <Suspense fallback={<Pending title="Recommendations in use" />}>
                <DataRecommendations />
              </Suspense>
              <Suspense fallback={<Pending title="AI in use" />}>
                <DataAi />
              </Suspense>
            </section>

            <Panel title="Licences and attribution">
              <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-soft" data-testid="licence-notes">
                {sources.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
              <DataFooter />
            </Panel>
          </>
        )}
      </main>
      <PublicFooter width="max-w-6xl" />
    </>
  );
}
