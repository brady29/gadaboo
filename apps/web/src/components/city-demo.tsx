"use client";

import { shortDate, addDays } from "@gadaboo/rules";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { dealIdeas, demoStart, draftFromDemo, MAX_DAYS, MIN_DAYS, planDays, searchDemoCities, type DemoCity, type DemoPick, type DemoVote } from "@/lib/city-demo";
import { countStep } from "@/lib/funnel";
import { localToday } from "@/lib/local-date";
import { EMPTY_DRAFT, loadDraft, saveDraft } from "@/lib/signup-draft";
import { ThumbDownIcon, ThumbUpIcon } from "./icons";
import { Button, Input } from "./ui";

/*
 * The homepage's demo: pick a city and dates, vote on a hand of ideas, and watch the liked ones take their days
 * (lib/city-demo). The city list and each city's ideas are fetched only when they are needed.
 */

const AI_LABEL = "Ideas picked and written by AI for Gadaboo's starter list; check details before you go.";

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as T;
}

function CityPicker({ city, onPick }: { city: DemoCity | null; onPick: (city: DemoCity) => void }) {
  const id = useId();
  const [text, setText] = useState<string | null>(null);
  const [cities, setCities] = useState<DemoCity[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(0);
  const options = cities && text ? searchDemoCities(cities, text) : [];
  const open = text !== null && options.length > 0;
  const at = Math.min(active, options.length - 1);
  const load = () => {
    if (cities) return;
    setFailed(false);
    getJson<DemoCity[]>("/places/data").then(setCities, () => setFailed(true));
  };
  const pick = (c: DemoCity | undefined) => {
    if (!c) return;
    setText(null);
    setActive(0);
    onPick(c);
  };
  return (
    <div className="relative min-w-0">
      <label htmlFor={id} className="mb-1 block text-xs font-semibold text-ink-soft">City</label>
      <Input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-activedescendant={open ? `${id}-${at}` : undefined}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder="Tokyo, Rome, Oaxaca…"
        value={text ?? city?.name ?? ""}
        data-testid="demo-city"
        onFocus={(e) => {
          load();
          e.currentTarget.select();
        }}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
        }}
        onBlur={() => setTimeout(() => setText(null), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            if (!open) return;
            e.preventDefault();
            setActive(e.key === "ArrowDown" ? Math.min(options.length - 1, at + 1) : Math.max(0, at - 1));
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (open) pick(options[at]);
          } else if (e.key === "Escape") setText(null);
        }}
      />
      {open ? (
        <ul role="listbox" id={`${id}-list`} aria-label="Cities" className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-line bg-card py-1 shadow-lg">
          {options.map((c, i) => (
            <li
              key={c.code}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === at}
              className={`cursor-pointer px-3 py-2 text-sm hover:bg-paper-2 ${i === at ? "bg-paper-2" : ""}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(c)}
            >
              <span className="font-semibold text-ink">{c.name}</span> <span className="text-ink-soft">{c.country}</span>
            </li>
          ))}
        </ul>
      ) : text && cities ? (
        <p role="status" className="absolute z-30 mt-1 w-full rounded-lg border border-line bg-card px-3 py-2 text-sm text-ink-soft">No ideas for that one yet. Try a big city nearby.</p>
      ) : failed && text !== null ? (
        <p role="alert" className="mt-1 text-sm text-err">The city list didn&apos;t load. Try again in a moment.</p>
      ) : null}
    </div>
  );
}

const voteButton = (pressed: boolean) =>
  `flex h-10 w-10 items-center justify-center rounded-lg border transition-colors ${pressed ? "border-accent bg-accent text-on-accent" : "border-line text-ink-soft hover:border-ink hover:text-ink"}`;

export function CityDemo({ initial, onSay, onPlan }: { initial: { city: DemoCity; picks: DemoPick[] } | null; onSay: (text: string) => void; /** The draft is saved: go on to plan the trip. */ onPlan: () => void }) {
  const ids = useId();
  const [city, setCity] = useState<DemoCity | null>(initial?.city ?? null);
  const [picks, setPicks] = useState<DemoPick[]>(initial?.picks ?? []);
  const [state, setState] = useState<"ready" | "loading" | "failed">("ready");
  const [start, setStart] = useState("");
  const [days, setDays] = useState(3);
  const [round, setRound] = useState(0);
  const [votes, setVotes] = useState<Record<string, DemoVote>>({});
  const asked = useRef("");
  const today = useRef("");
  // The visitor's own date, so only in the browser: the page itself was made when the site was built.
  useEffect(() => {
    today.current = localToday();
    setStart((s) => s || demoStart(today.current));
  }, []);

  const hand = useMemo(() => dealIdeas(picks, round), [picks, round]);
  const liked = useMemo(() => picks.filter((p) => votes[p.id] === 1), [picks, votes]);
  const plan = useMemo(() => planDays(liked, days), [liked, days]);

  const choose = async (next: DemoCity) => {
    asked.current = next.code;
    setCity(next);
    setPicks([]);
    setVotes({});
    setRound(0);
    setState("loading");
    try {
      const found = await getJson<DemoPick[]>(`/places/data/${next.code}`);
      if (asked.current !== next.code) return;
      setPicks(found);
      setState("ready");
      onSay(`Ideas for ${next.name} are ready to vote on.`);
    } catch {
      if (asked.current === next.code) setState("failed");
    }
  };

  const vote = (p: DemoPick, v: DemoVote) => {
    const now = votes[p.id] === v ? 0 : v;
    setVotes({ ...votes, [p.id]: now });
    countStep("demo_started");
    if (now === 1) onSay(`${p.title} is on the plan.`);
    else if (votes[p.id] === 1) onSay(`${p.title} is off the plan.`);
  };

  const planTrip = () => {
    if (!city) return;
    saveDraft(draftFromDemo(loadDraft() ?? EMPTY_DRAFT, { city, startDate: start, days, plan }));
    onPlan();
  };

  return (
    <div data-testid="city-demo">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_auto]">
        <div className="col-span-2 sm:col-span-1">
          <CityPicker city={city} onPick={(c) => void choose(c)} />
        </div>
        <div className="min-w-0">
          <label htmlFor={`${ids}-start`} className="mb-1 block text-xs font-semibold text-ink-soft">First day</label>
          <Input id={`${ids}-start`} type="date" value={start} min={today.current || undefined} onChange={(e) => setStart(e.target.value)} />
        </div>
        <div>
          <span id={`${ids}-days`} className="mb-1 block text-xs font-semibold text-ink-soft">Days</span>
          <div role="group" aria-labelledby={`${ids}-days`} className="flex h-10 items-center gap-1 rounded-lg border border-line bg-card px-1">
            <button type="button" aria-label="One day fewer" disabled={days <= MIN_DAYS} onClick={() => setDays(days - 1)} className="h-8 w-8 rounded-md text-lg text-ink hover:bg-paper-2 disabled:opacity-40">−</button>
            <output className="w-8 text-center font-mono text-sm font-semibold tabular-nums" data-testid="demo-days">{days}</output>
            <button type="button" aria-label="One day more" disabled={days >= MAX_DAYS} onClick={() => setDays(days + 1)} className="h-8 w-8 rounded-md text-lg text-ink hover:bg-paper-2 disabled:opacity-40">+</button>
          </div>
        </div>
      </div>

      <div className="mt-6 grid items-start gap-8 lg:grid-cols-2">
        <div>
          {state === "loading" ? <p role="status" className="py-6 text-ink-soft">Getting ideas for {city?.name}…</p> : null}
          {state === "failed" && city ? (
            <p role="alert" className="py-6 text-ink-soft">
              The ideas for {city.name} didn&apos;t load.{" "}
              <button type="button" className="font-semibold text-ink underline underline-offset-4" onClick={() => void choose(city)}>Try again</button>
            </p>
          ) : null}
          {!city ? <p className="py-6 text-ink-soft">Pick a city to see ideas for it.</p> : null}
          <ul aria-label={city ? `Ideas for ${city.name}` : "Ideas"} data-testid="demo-ideas">
            {hand.map((p) => (
              <li key={p.id} className="flex items-start gap-3 border-t border-line py-3.5 first:border-t-0 first:pt-0" data-testid="demo-idea">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-snug text-ink">{p.title}</span>
                  <span className="mt-0.5 line-clamp-2 text-sm leading-snug text-ink-soft">{p.summary}</span>
                </span>
                <span className="flex shrink-0 gap-1.5">
                  <button type="button" aria-pressed={votes[p.id] === 1} aria-label={`Vote for ${p.title}`} onClick={() => vote(p, 1)} className={voteButton(votes[p.id] === 1)}><ThumbUpIcon /></button>
                  <button type="button" aria-pressed={votes[p.id] === -1} aria-label={`Vote against ${p.title}`} onClick={() => vote(p, -1)} className={voteButton(votes[p.id] === -1)}><ThumbDownIcon /></button>
                </span>
              </li>
            ))}
          </ul>
          {picks.length > hand.length ? (
            <button type="button" className="mt-2 text-sm font-semibold text-ink underline underline-offset-4" onClick={() => setRound(round + 1)}>Show other ideas</button>
          ) : null}
          {hand.length ? <p className="mt-3 text-xs text-ink-faint" data-testid="ai-label">{AI_LABEL}</p> : null}
        </div>

        <div className="rounded-xl bg-[#1c1c1c] p-5 text-white lg:sticky lg:top-20" data-testid="demo-plan">
          <h3 className="title text-2xl leading-tight">{city ? `${days} ${days === 1 ? "day" : "days"} in ${city.name}` : "Your days"}</h3>
          {liked.length ? (
            <ol className="mt-4 space-y-4">
              {plan.days.map((d) => (
                <li key={d.day}>
                  <p className="text-sm font-semibold text-[#ffc71f]">Day {d.day}{start ? <span className="font-normal text-[#c4c4c4]"> · {shortDate(addDays(start, d.day - 1))}</span> : null}</p>
                  {d.picks.length ? (
                    <ul className="mt-1 space-y-1">{d.picks.map((p) => <li key={p.id} className="leading-snug">{p.title}</li>)}</ul>
                  ) : (
                    <p className="mt-1 text-sm text-[#a8a8a8]">Free</p>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-3 text-[#c4c4c4]">Vote for the ideas you like and they take their places here, near each other and in a sensible order.</p>
          )}
          {plan.left.length ? <p className="mt-4 text-sm text-[#c4c4c4]">{plan.left.length} more won&apos;t fit in {days} {days === 1 ? "day" : "days"}. They come along as ideas.</p> : null}
          <Button type="button" variant="primary" className="mt-6 h-12 w-full !text-base" disabled={!city} onClick={planTrip} data-testid="demo-plan-trip">
            {city ? `Plan this trip to ${city.name}` : "Plan this trip"}
          </Button>
          <p className="mt-2 text-sm text-[#c4c4c4]">{liked.length ? `Your dates and ${liked.length} liked idea${liked.length === 1 ? "" : "s"} come with you.` : "Your city and dates come with you."}</p>
        </div>
      </div>
    </div>
  );
}
