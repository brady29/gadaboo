"use client";

import Link from "next/link";
import { useState } from "react";
import { fold } from "@/lib/home-airports";
import { Input, Label } from "../ui";

export interface PlacesGroup {
  iso: string;
  name: string;
  places: { name: string; slug: string }[];
}

/** Every city by country, with a box to narrow it. The whole list is in the page, so it works without JavaScript. */
export function PlacesList({ groups }: { groups: PlacesGroup[] }) {
  const [text, setText] = useState("");
  const q = fold(text);
  const shown = groups
    .map((g) => ({ ...g, places: fold(g.name).includes(q) ? g.places : g.places.filter((p) => fold(p.name).includes(q)) }))
    .filter((g) => g.places.length);
  return (
    <div>
      <div className="max-w-sm">
        <Label htmlFor="places-search">Find a city or country</Label>
        <Input id="places-search" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Lisbon, Japan…" />
      </div>
      <p className="sr-only" aria-live="polite">{q ? `${shown.reduce((n, g) => n + g.places.length, 0)} cities` : ""}</p>
      {shown.length ? (
        <div className="mt-8 gap-x-8 sm:columns-2 lg:columns-3" data-testid="places-list">
          {shown.map((g) => (
            <section key={g.iso} className="mb-6 break-inside-avoid">
              <h2 className="font-semibold">{g.name}</h2>
              <ul className="mt-1">
                {g.places.map((p) => (
                  <li key={p.slug}>
                    <Link href={`/places/${p.slug}`} prefetch={false} className="inline-block py-1 text-sky underline-offset-4 hover:underline">{p.name}</Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <p className="mt-6 text-ink-soft">No page for “{text.trim()}” yet. You can still plan a trip there: Gadaboo knows thousands more cities.</p>
      )}
    </div>
  );
}
