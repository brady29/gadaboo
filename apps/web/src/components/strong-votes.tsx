import type { LibraryActivity } from "@gadaboo/contracts";

/** The votes that count for more: how many members made an idea a must do, and whether someone vetoed it (never who). */
export function StrongVotes({ activity: a }: { activity: Pick<LibraryActivity, "musts" | "vetoed"> }) {
  if (!a.musts && !a.vetoed) return null;
  return (
    <span className="flex flex-wrap gap-1 text-[11px] font-medium" data-testid="strong-votes">
      {a.musts ? <span className="rounded-full bg-ok/15 px-2 py-0.5 text-ok">Must do for {a.musts}</span> : null}
      {a.vetoed ? <span className="rounded-full bg-err/10 px-2 py-0.5 text-err">Vetoed</span> : null}
    </span>
  );
}
