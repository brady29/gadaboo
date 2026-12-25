"use client";

import Link from "next/link";
import type { TripNow } from "./now";

/** The Trip's pages, each with a line saying what is in it now. */
export function TripTiles({ tripId, now }: { tripId: string; now: TripNow }) {
  const { stage, balance } = now;
  const count = (n: number | undefined, some: string, none: string) => (n === undefined ? "" : n ? `${n} ${some}` : none);
  const tiles: [seg: string, label: string, line: string][] = [
    ["itinerary", "Itinerary", now.totalDays ? `${now.totalDays} day${now.totalDays === 1 ? "" : "s"}` : "Day by day"],
    ["today", "Today", stage === "on" ? "Tickets and plans" : stage === "after" ? "The last day" : "How day 1 looks"],
    ["todos", "To-dos", count(now.openTodos, "open for you", "None open")],
    // While there is booking to do this is the list of what is left; from the last week on it is where the tickets are.
    stage === "planning" || stage === "booking"
      ? ["to-book", "To book", count(now.leftToBook, "left", "All booked")]
      : ["bookings", "Booked", "Tickets and hotels"],
    ["packing", "Packing", "The group's list and yours"],
    ["documents", "Documents", "Tickets and visas"],
    ["expenses", "Expenses", balance ? `${balance.iOwe ? "You owe" : "You're owed"} ${balance.amount}` : now.ledgerKnown ? (now.spent ? "Settled up" : "Nothing yet") : ""],
    ["guides", "Guides", "To your cities"],
  ];
  return (
    <nav aria-label="More for this trip">
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="more-pages">
        {tiles.map(([seg, label, line]) => (
          <li key={seg}>
            <Link href={`/trips/${tripId}/${seg}`} className="block h-full min-h-16 rounded-xl border border-line bg-card px-3 py-2.5 hover:border-ink-faint">
              <span className="block text-sm font-semibold">{label}</span>
              <span className="mt-0.5 block text-xs leading-snug text-ink-soft">{line}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
