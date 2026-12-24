import type { DataReleasesResponse, DataSourceView } from "@gadaboo/contracts";
import { Suspense } from "react";
import { ago, dateIn, givesOf, sourcesLine, sourceStatus, type SourceStatus } from "@/lib/data-sources";
import { Tag } from "./static";

/** What the publishers have now, still on its way: the page is drawn around it (see app/data/page.tsx). */
export type ReleasesRead = Promise<DataReleasesResponse | null>;

const TONE: Record<SourceStatus["state"], string> = {
  newer: "text-warn",
  current: "text-ok",
  live: "text-ok",
  failed: "text-err",
  unchecked: "text-ink-soft",
};
const MARK: Record<SourceStatus["state"], string> = { newer: "↑", current: "✓", live: "✓", failed: "!", unchecked: "" };

function Status({ status, testId }: { status: SourceStatus; testId: string }) {
  return (
    <span className={TONE[status.state]} data-testid={testId} data-state={status.state}>
      {MARK[status.state] ? (
        <span aria-hidden className="font-semibold">
          {MARK[status.state]}{" "}
        </span>
      ) : null}
      {status.text}
    </span>
  );
}

async function RowStatus({ source, releases }: { source: DataSourceView; releases: ReleasesRead }) {
  const status = sourceStatus(source, (await releases)?.releases ?? null);
  return status.text ? <Status status={status} testId="source-status" /> : null;
}

async function Line({ sources, releases }: { sources: DataSourceView[]; releases: ReleasesRead }) {
  return <Status status={sourcesLine(sources, (await releases)?.releases ?? null)} testId="sources-line" />;
}

/** Whether any publisher has something newer than what is loaded, in one line. */
export function SourcesLine({ sources, releases }: { sources: DataSourceView[]; releases: ReleasesRead }) {
  return (
    <Suspense fallback={<span className="text-ink-soft">Checking the publishers…</span>}>
      <Line sources={sources} releases={releases} />
    </Suspense>
  );
}

const count = (n: number, one: string, many: string) => `${n.toLocaleString("en-CA")} ${n === 1 ? one : many}`;

/** How much of the app rests on this source; a source of prices or rates has no places, so its records count. */
function Uses({ source }: { source: DataSourceView }) {
  if (!source.activities && !source.hotels) {
    return <>{source.stagedRows ? `${count(source.stagedRows, "record", "records")} read` : "Nothing in use now"}</>;
  }
  return (
    <>
      {source.activities ? <span data-testid="source-activities">{count(source.activities, "place", "places")}</span> : null}
      {source.activities && source.hotels ? " · " : null}
      {source.hotels ? <span data-testid="source-hotels">{count(source.hotels, "hotel", "hotels")}</span> : null}
    </>
  );
}

function SourceRow({ source, releases }: { source: DataSourceView; releases: ReleasesRead }) {
  const gives = givesOf(source.id);
  const version = dateIn(source.version);
  return (
    <li className="px-4 py-3.5" data-testid="source-card" data-source={source.id}>
      <div className="grid gap-x-6 gap-y-1.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,17rem)]">
        <div className="min-w-0">
          <h3 className="text-base font-semibold leading-snug">
            <a href={source.url} target="_blank" rel="noreferrer" className="hover:underline">
              {source.name.replace(/ \(tourism=.*\)$/, "")}
            </a>
            {!source.enabled ? (
              <>
                {" "}
                <Tag>off</Tag>
              </>
            ) : null}
          </h3>
          {gives ? <p className="text-sm text-ink-soft">{gives}</p> : null}
        </div>
        <div className="text-sm sm:text-right">
          <p className="font-semibold tabular-nums">
            <Uses source={source} />
          </p>
          <p className="text-xs text-ink-soft">
            {source.fetchedAt ? `${version ? `Version of ${version}, fetched` : "Fetched"} ${ago(source.fetchedAt)}` : source.id === "picks" ? "Kept with the app, not fetched" : "No fetch date recorded"}
          </p>
          <p className="text-xs">
            <Suspense fallback={null}>
              <RowStatus source={source} releases={releases} />
            </Suspense>
          </p>
        </div>
      </div>
      <p className="mt-2 max-w-3xl break-words text-xs leading-relaxed text-ink-faint" data-testid="source-attribution">
        {source.attribution}
      </p>
      <details className="mt-1 text-sm">
        <summary className="cursor-pointer py-1 text-xs text-ink-soft">
          Licence: <span className="font-medium text-ink">{source.licence}</span>
        </summary>
        <div className="space-y-2 pb-1 pt-1 text-ink-soft">
          {source.licenceDetail ? <p>{source.licenceDetail}</p> : null}
          <ul className="list-disc space-y-1 pl-5">
            {source.allowedUses.map((u) => (
              <li key={u}>{u}</li>
            ))}
          </ul>
          <p className="flex flex-wrap gap-x-3">
            {source.licenceUrls.map((u) => (
              <a key={u} href={u} target="_blank" rel="noreferrer" className="text-sky hover:underline">
                {new URL(u).hostname}
              </a>
            ))}
            <span>Terms checked {dateIn(source.termsCheckedOn) ?? source.termsCheckedOn}</span>
          </p>
        </div>
      </details>
    </li>
  );
}

/** Every source, the ones most places rest on first. */
export function DataSources({ sources, releases }: { sources: DataSourceView[]; releases: ReleasesRead }) {
  const used = (s: DataSourceView) => s.activities + (s.hotels ?? 0);
  return (
    <section aria-labelledby="sources-heading">
      <h2 id="sources-heading" className="text-lg font-semibold">
        Sources
      </h2>
      <p className="mb-2 text-sm text-ink-soft">We check Overture and the Bank of Canada for newer data. The others show when we last fetched them.</p>
      {sources.length ? (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
          {[...sources]
            .sort((a, b) => used(b) - used(a) || a.name.localeCompare(b.name))
            .map((s) => (
              <SourceRow key={s.id} source={s} releases={releases} />
            ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-soft">No sources recorded yet.</p>
      )}
    </section>
  );
}
