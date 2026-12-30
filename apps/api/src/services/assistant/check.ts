import { deriveRoute, isPendingId, type RouteView } from "@gadaboo/contracts";
import { anchorStates, bookingNames, computeSchedule, editImpact, keepBookings, listNames, type AnchorState } from "@gadaboo/rules";
import { StaleChange } from "../changesets/ops";
import { previewChange } from "../changesets/preview";
import { checkFit, movesBookings, NIGHTS_MAX, type CheckedProposal, type ProposalFacts, type ProposalInput, type Refusal } from "./proposals";

/**
 * Checking a list of changes the way it runs: in order, each change against
 * the Route the ones before it leave, then what the list as a whole does to
 * booked tickets and hotels against the Route at the end. Nothing here writes.
 */

/** One change and its 1-based place in the model's list. */
export interface ChangeItem {
  n: number;
  proposal: ProposalInput;
}

/** A change that fits, with the route and library it was checked against and the route it leaves. */
export interface CheckedStep {
  n: number;
  proposal: ProposalInput;
  checked: CheckedProposal;
  facts: ProposalFacts;
  after: RouteView;
}

export interface CheckedList {
  /** The changes that can be made, in order. */
  steps: CheckedStep[];
  /** The changes that don't fit the route the ones before them leave. */
  refused: ({ n: number; kind: ProposalInput["kind"] } & Refusal)[];
  /** The changes that move a booking off its dates at the end of the list, when the member didn't ask for that. */
  faults: { n: number; kind: ProposalInput["kind"]; reason: string; moved: string[] }[];
}

const offDates = (moved: string[]) => `${listNames(moved)} off ${moved.length === 1 ? "its" : "their"} booked dates`;
const nightsWord = (n: number) => `${n} night${n === 1 ? "" : "s"}`;

/** The date a route gives each of these anchors. */
function datesOf(view: RouteView, anchors: AnchorState[]): Map<string, string> {
  return new Map(anchorStates(computeSchedule(view.trip.startDate, deriveRoute(view).rules.stops), anchors).map((a) => [a.id, a.planDate]));
}

/** What to do about bookings the list would move: a trade that keeps them all, when one other stop can make it. */
function tradeAdvice(step: CheckedStep, steps: CheckedStep[], original: RouteView): string {
  const p = step.proposal;
  if (steps.length === 1 && p.kind === "move_nights") return "";
  const final = steps.at(-1)!.after;
  const { stops: before, home } = deriveRoute(original).rules;
  const nightsSet = steps.flatMap(({ checked: { change: c } }) => (c.kind === "set_nights" ? [c.stopId] : c.kind === "move_nights" ? [c.fromStopId, c.toStopId] : []));
  const near = p.kind === "set_nights" ? p.stopId : final.stops.find((s) => !step.facts.view.stops.some((was) => was.id === s.id))?.id;
  const trade = keepBookings(
    original.trip.startDate,
    before,
    deriveRoute(final).rules.stops,
    { nearStopId: near, except: [...nightsSet, ...final.stops.filter((s) => isPendingId(s.id)).map((s) => s.id)] },
    home,
  ).find((t) => t.nights <= NIGHTS_MAX);
  if (!trade) return "No single other stop can make up the nights without moving a booking. ";
  const name = (id: string) => `${final.stops.find((s) => s.id === id)!.city.name} (${id})`;
  if (steps.length === 1 && p.kind === "set_nights") {
    // One change that is the whole trade, so it works as a single card too.
    const more = p.nights - step.facts.view.stops.find((s) => s.id === p.stopId)!.nights;
    const [from, to] = more > 0 ? [trade.stopId, p.stopId] : [p.stopId, trade.stopId];
    if (Math.abs(more) <= 60) return `To keep every booking, give move_nights instead: ${nightsWord(Math.abs(more))} from ${name(from)} to ${name(to)}. `;
  }
  return `To keep every booking, also give set_nights for ${name(trade.stopId)} to ${trade.nights}, at the end of the same list. `;
}

/** Checks a list of changes as one plan (see above). */
export function checkChanges(items: ChangeItem[], facts: ProposalFacts): CheckedList {
  const original = deriveRoute(facts.view).view;
  let now: ProposalFacts = { ...facts, view: original };
  const steps: CheckedStep[] = [];
  const refused: CheckedList["refused"] = [];
  for (const { n, proposal } of items) {
    let checked = checkFit(proposal, now);
    let after = now.view;
    if (!("reason" in checked)) {
      try {
        after = previewChange(now.view, checked.change, now);
      } catch (e) {
        if (!(e instanceof StaleChange)) throw e;
        checked = { reason: e.message };
      }
    }
    if ("reason" in checked) {
      // Say so when it is only the changes before it that leave no room for this one.
      const alone = steps.length && !checked.already && !("reason" in checkFit(proposal, facts));
      refused.push({ ...checked, n, kind: proposal.kind, reason: alone ? `After the changes before it in the list: ${checked.reason}` : checked.reason });
      continue;
    }
    steps.push({ n, proposal, checked, facts: now, after });
    const change = checked.change;
    const idea =
      change.kind === "add_activity"
        ? [{ id: `pending-idea-${n}`, title: change.title, url: change.url, tags: change.tags, cityCode: change.cityCode, cityName: now.cities.get(change.cityCode)?.name ?? change.cityCode }]
        : [];
    now = { ...now, view: after, activities: [...now.activities, ...idea] };
  }

  // Booked tickets and hotels fix their dates: protect them at the end of the list, unless the member asked to move them.
  const { stops: before, home } = deriveRoute(original).rules;
  const { breaks } = editImpact(original.trip.startDate, before, deriveRoute(now.view).rules.stops, home);
  const faults: CheckedList["faults"] = [];
  if (breaks.length) {
    for (const step of steps) {
      const [was, is] = [datesOf(step.facts.view, breaks), datesOf(step.after, breaks)];
      const moved = bookingNames(breaks.filter((a) => was.get(a.id) !== is.get(a.id)));
      if (!moved.length) continue;
      const p = step.proposal;
      if ((p.kind === "set_nights" || p.kind === "add_stop" || p.kind === "move_nights") && !p.moveBookings) {
        const city = p.kind === "add_stop" ? `Adding ${nightsWord(p.nights)} in ${facts.cities.get(p.cityCode.toUpperCase())!.name} there` : "That";
        faults.push({
          n: step.n,
          kind: p.kind,
          moved,
          reason:
            `${city} would move ${offDates(moved)}${steps.length > 1 ? ", even with the rest of the list" : ""}. ` +
            tradeAdvice(step, steps, original) +
            "Only move the booking if the member asked for that, and then set moveBookings: true.",
        });
      } else {
        step.checked = { ...step.checked, summary: `${step.checked.summary} (moves ${offDates(moved)})`, risk: step.checked.risk ?? movesBookings(moved) };
      }
    }
  }
  return { steps, refused, faults };
}

/** Checks one change on its own. */
export function checkProposal(proposal: ProposalInput, facts: ProposalFacts): CheckedProposal | { reason: string } {
  const { steps, refused, faults } = checkChanges([{ n: 1, proposal }], facts);
  const no = refused[0] ?? faults[0];
  return no ? { reason: no.reason } : steps[0]!.checked;
}

/** A change to show as a card. */
export interface CardCheck {
  n: number;
  checked: CheckedProposal;
  /** What its before and after are worked out from. */
  facts: ProposalFacts;
  /** What else has to be applied for this one to work out as meant; null when it stands on its own. */
  needs: string | null;
  /** It can't be made at all until that is applied. */
  waits: boolean;
}

/**
 * Checks changes that become cards. The member applies each card or not, so
 * each is checked on its own. One that only works with others in the list
 * (half of a trade that keeps a booking, a plan for a day the list adds) is
 * kept when the list as a whole works, and its card names what it needs.
 */
export function checkCards(items: ChangeItem[], facts: ProposalFacts): { cards: CardCheck[]; dropped: { n: number; kind: ProposalInput["kind"]; reason: string }[] } {
  const whole = checkChanges(items, facts);
  const cards: CardCheck[] = [];
  const dropped: { n: number; kind: ProposalInput["kind"]; reason: string }[] = [];
  for (const item of items) {
    const alone = checkChanges([item], facts);
    const [fault] = alone.faults;
    const own = alone.refused[0] ?? fault;
    const step = whole.faults.length ? undefined : whole.steps.find((s) => s.n === item.n);
    if (!own) {
      cards.push({ n: item.n, checked: alone.steps[0]!.checked, facts, needs: null, waits: false });
    } else if (!step) {
      dropped.push({ n: item.n, kind: item.proposal.kind, reason: own.reason });
    } else {
      // The one other change that is enough, or else all of them.
      const partner = whole.steps.find((other) => {
        if (other.n === item.n || (!fault && other.n > item.n)) return false;
        const pair = checkChanges(items.filter((i) => i.n === item.n || i.n === other.n), facts);
        return pair.steps.length === 2 && !pair.faults.length;
      });
      const what = partner ? `"${partner.checked.summary}"` : null;
      cards.push({
        n: item.n,
        checked: step.checked,
        facts: fault ? facts : step.facts,
        needs: fault
          ? `On its own this moves ${offDates(fault.moved)}. Apply it together with ${what ?? "the other changes here"}.`
          : `Apply ${what ?? "the changes above it"} first.`,
        waits: !fault,
      });
    }
  }
  return { cards, dropped };
}
