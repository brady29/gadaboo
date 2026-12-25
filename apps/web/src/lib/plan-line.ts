import type { AssistantTurn, RouteView } from "@gadaboo/contracts";

// The titles and rows the API writes for a change's before and after (services/assistant/diff.ts).
const STOPS = /^Route stops · /;
const ABOUT = /^(?:Hotels in|Planned in|Notes for|Getting to) (.+)$/;
const city = (row: string) => row.split(" · ")[0]!;
const nights = (row: string) => row.split(" · ").at(-1);

/** The stops on this route that a chat's changes touched, by id. Undone changes don't count. */
export function changedStops(turns: readonly AssistantTurn[], view: RouteView): Set<string> {
  const names = new Set<string>();
  for (const change of turns.flatMap((t) => t.changes ?? [])) {
    if (change.status !== "applied" || (change.routeId && change.routeId !== view.route.id)) continue;
    for (const diff of change.diffs) {
      const about = ABOUT.exec(diff.title)?.[1];
      if (about) names.add(about);
      if (!STOPS.test(diff.title)) continue;
      // A stop whose dates only moved along with another's isn't a change to it.
      for (const { before, after } of diff.rows) if (after && (!before || city(before) !== city(after) || nights(before) !== nights(after)) && !after.startsWith("Home · ")) names.add(city(after));
    }
  }
  return new Set(view.stops.filter((s) => names.has(s.city.name)).map((s) => s.id));
}
