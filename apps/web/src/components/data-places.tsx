import type { DataSourcesResponse } from "@gadaboo/contracts";

type Row = { key: string; label: string; n: number };

const TOP = 8;

/** "temple_shrine" as "Temple shrine", the way the Activities page names kinds. */
const words = (category: string) => {
  const text = category.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** Bars against the longest one, each with its number; the rest of the list opens below. */
function Bars({ title, rows, more, testId }: { title: string; rows: Row[]; more: string; testId: string }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  const list = (some: Row[]) => (
    <ul className="space-y-2">
      {some.map((r) => (
        <li key={r.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{r.label}</span>
            <span className="shrink-0 tabular-nums text-ink-soft">{r.n.toLocaleString("en-CA")}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-r bg-sky" style={{ width: `${Math.max(1, (r.n / max) * 100)}%` }} aria-hidden />
        </li>
      ))}
    </ul>
  );
  return (
    <div data-testid={testId}>
      <h3 className="mb-3 text-sm font-semibold">{title}</h3>
      {list(rows.slice(0, TOP))}
      {rows.length > TOP ? (
        <details className="mt-3">
          <summary className="cursor-pointer py-1 text-sm text-ink-soft">{more}</summary>
          <div className="mt-2">{list(rows.slice(TOP))}</div>
        </details>
      ) : null}
    </div>
  );
}

/** Where the catalogue's places are and what they are, counted in the graph as the page is read. */
export function DataPlaces({ places, listed }: { places: NonNullable<DataSourcesResponse["places"]>; listed: number }) {
  if (!listed) return null;
  const { byCity, byCategory, confirmed } = places;
  return (
    <section aria-labelledby="places-heading">
      <h2 id="places-heading" className="text-lg font-semibold">
        Places
      </h2>
      <p className="mb-2 text-sm text-ink-soft" data-testid="places-confirmed">
        {confirmed.toLocaleString("en-CA")} of {listed.toLocaleString("en-CA")} ({Math.round((confirmed / listed) * 100)}%) are listed by more than one source.
      </p>
      <div className="grid gap-x-10 gap-y-8 rounded-2xl border border-line bg-card p-4 md:grid-cols-2">
        <Bars title="By city" testId="places-by-city" rows={byCity.map((c) => ({ key: c.code, label: c.name, n: c.n }))} more={`All ${byCity.length} cities`} />
        <Bars title="By kind" testId="places-by-kind" rows={byCategory.map((c) => ({ key: c.category, label: words(c.category), n: c.n }))} more={`All ${byCategory.length} kinds`} />
      </div>
    </section>
  );
}
