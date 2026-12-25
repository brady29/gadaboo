/**
 * SAMPLE BRANCH ONLY, never merged. Stands in for the API in the browser, so the agent page can be tried on a Vercel
 * preview without a server, a database or a model. The trips are made up and the answers are scripted; dates, checks
 * and costs come from the app's own rules. What you do is kept for this tab.
 */
import {
  AGENT_CHAT_TITLE,
  deriveRoute,
  emptyRefs,
  FIRST_CHAT,
  PROPOSAL_STALE_MESSAGE,
  UNDO_CONFLICT_MESSAGE,
  type AgentChat,
  type AssistantAttachment,
  type AssistantChange,
  type AssistantChangeCard,
  type AssistantDiff,
  type AssistantDiffRow,
  type AssistantEvent,
  type AssistantProposal,
  type AssistantThread,
  type AssistantTurn,
  type ChangeSetUndoResult,
  type ChangeSetView,
  type City,
  type Country,
  type Me,
  type RouteDraft,
  type RouteSummary,
  type RouteView,
  type StopDraft,
  type TripDetail,
  type TripListItem,
} from "@gadaboo/contracts";
import { addDays, shortDate } from "@gadaboo/rules";
import { TOKEN_KEY } from "./session-hint";

const ME: Me = { id: "sample_ava", name: "Ava Lindqvist", email: null, username: null };
const DAILY = 40;
const STORE_KEY = "gadaboo.sample";

interface Chat extends AgentChat {
  turns: AssistantTurn[];
}
interface ChangeRecord {
  view: ChangeSetView;
  before: StopDraft[];
  /** The route's version just after the change: undo needs it unchanged. */
  version: number;
}
interface Store {
  routes: RouteDraft[];
  chats: Chat[];
  changes: ChangeRecord[];
  askFirst: boolean;
  used: number;
  seq: number;
}

const JAPAN: Country = { iso: "JP", name: "Japan", color: "#d94f4f", visaRule: { visaFreeDays: 90, kind: "visa-free", passport: "CA" } };
const PORTUGAL: Country = { iso: "PT", name: "Portugal", color: "#4f86d9", visaRule: { visaFreeDays: 90, kind: "visa-free", passport: "CA" } };
const place = (country: Country, code: string, name: string, lat: number, lon: number) => ({
  city: { code, name, lat, lon, countryIso: country.iso, countryName: country.name } satisfies City,
  country,
});
const CITIES = {
  osaka: place(JAPAN, "OSA", "Osaka", 34.6937, 135.5023),
  kyoto: place(JAPAN, "UKY", "Kyoto", 35.0116, 135.7681),
  hiroshima: place(JAPAN, "HIJ", "Hiroshima", 34.3853, 132.4553),
  fukuoka: place(JAPAN, "FUK", "Fukuoka", 33.5902, 130.4017),
  nagasaki: place(JAPAN, "NGS", "Nagasaki", 32.7503, 129.8777),
  tokyo: place(JAPAN, "TYO", "Tokyo", 35.6812, 139.7671),
  lisbon: place(PORTUGAL, "LIS", "Lisbon", 38.7251, -9.1498),
  porto: place(PORTUGAL, "OPO", "Porto", 41.1485, -8.611),
  coimbra: place(PORTUGAL, "CBP", "Coimbra", 40.2033, -8.4103),
};

const stop = (id: string, where: { city: City; country: Country }, nights: number, more: Partial<StopDraft> = {}): StopDraft => ({
  id,
  nights,
  arriveMode: "train",
  city: where.city,
  country: where.country,
  planned: [],
  legs: [],
  stays: [],
  ...more,
});
const booked = (id: string, name: string, arrive: string, depart: string): StopDraft["stays"] => [
  { status: "booked", rooms: 2, arrive, depart, hotel: { id, name, url: null, priceCadPerNight: 180, priceBasis: "room", sleeps: 2, areaId: `${id}-area`, areaName: "Centre", lat: null, lon: null } },
];

function firstStore(): Store {
  const at = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 3_600_000).toISOString();
  const route = (tripId: string, trip: RouteDraft["trip"], stops: StopDraft[]): RouteDraft => ({
    route: { id: `${tripId}-main`, tripId, name: "Main", tags: [], isCurrent: true, version: 1, createdAt: at(400) },
    trip,
    role: "owner",
    stops,
    homeLegs: [],
  });
  return {
    routes: [
      route("japan", { id: "japan", name: "Japan in October", startDate: "2027-10-04", homeCity: "Vancouver", travellers: 4 }, [
        stop("jp-osaka", CITIES.osaka, 4, {
          arriveMode: "flight",
          stays: booked("h-osaka", "Namba Canal Hotel", "2027-10-04", "2027-10-08"),
          planned: [
            { id: "a1", title: "Dotonbori street food", day: 1, startTime: "19:00" },
            { id: "a2", title: "Osaka Castle", day: 2, costCad: 6 },
          ],
        }),
        stop("jp-kyoto", CITIES.kyoto, 4, {
          stays: booked("h-kyoto", "Higashiyama Guesthouse", "2027-10-08", "2027-10-12"),
          planned: [
            { id: "a3", title: "Fushimi Inari Taisha", day: 2, startTime: "07:30" },
            { id: "a4", title: "Arashiyama Bamboo Grove", day: 3 },
          ],
        }),
        stop("jp-hiroshima", CITIES.hiroshima, 2, { planned: [{ id: "a5", title: "Miyajima and Itsukushima Shrine", day: 2, costCad: 10 }] }),
        stop("jp-fukuoka", CITIES.fukuoka, 3, { planned: [{ id: "a6", title: "Nakasu yatai food stalls", day: 1, startTime: "20:00", costCad: 25 }] }),
      ]),
      route("portugal", { id: "portugal", name: "Portugal long weekend", startDate: "2027-05-20", homeCity: "Toronto", travellers: 2 }, [
        stop("pt-lisbon", CITIES.lisbon, 3, { arriveMode: "flight", planned: [{ id: "b1", title: "Tram 28 and Alfama", day: 1 }] }),
        stop("pt-porto", CITIES.porto, 2),
      ]),
    ],
    chats: [
      {
        id: "hiroshimaday",
        tripId: "japan",
        title: "Is a day enough for Miyajima?",
        updatedAt: at(3),
        turns: [
          { role: "user", text: "Is a day enough for Miyajima?", at: at(3) },
          {
            role: "assistant",
            at: at(3),
            text: "**Yes, one full day covers it.** You have it on day 2 in Hiroshima:\n\n- Go early and see the shrine at high tide\n- Take the ropeway up Mount Misen before lunch\n- Stay for low tide, when you can walk out to the gate\n\nYou'd be back in Hiroshima for dinner.",
            refs: emptyRefs(),
            labels: [],
            tools: ["Read the plan…", "Looked at Hiroshima's ideas…"],
          },
        ],
      },
      {
        id: "foodinosaka",
        tripId: "japan",
        title: "Where to eat on the first night",
        updatedAt: at(50),
        turns: [
          { role: "user", text: "Where should we eat on the first night?", at: at(50) },
          { role: "assistant", at: at(50), text: "You already have **Dotonbori street food** at 7 pm on day 1. It's a short walk from your hotel, so keep it easy after the flight.", refs: emptyRefs(), labels: [], tools: ["Read the plan…"] },
        ],
      },
    ],
    changes: [],
    askFirst: false,
    used: 2,
    seq: 1,
  };
}

let memory: Store | null = null;
function store(): Store {
  if (memory) return memory;
  try {
    const saved = window.sessionStorage.getItem(STORE_KEY);
    if (saved) memory = JSON.parse(saved) as Store;
  } catch {
    // Storage is blocked: kept until the page is reloaded.
  }
  return (memory ??= firstStore());
}
function save() {
  try {
    window.sessionStorage.setItem(STORE_KEY, JSON.stringify(store()));
  } catch {
    // As above.
  }
}
/** Files sent in this tab, by id. They go nowhere: only this page can read them. */
const files = new Map<string, File>();

// Signed in from the start, as the made-up owner of both trips.
if (typeof window !== "undefined") {
  try {
    window.localStorage.setItem(TOKEN_KEY, "sample");
  } catch {
    // Without storage the page stays signed out.
  }
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const refuse = (status: number, code: string, message: string, details?: unknown) => json({ error: { code, message, ...(details ? { details } : {}) } }, status);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
const newId = (kind: string) => `${kind}-${store().seq++}`;

const viewOf = (draft: RouteDraft): RouteView => deriveRoute(draft).view;

function tripDetail(draft: RouteDraft): TripDetail {
  const view = viewOf(draft);
  const { tripId: _tripId, ...ref } = view.route;
  const route: RouteSummary = {
    ...ref,
    stopCount: view.stops.length,
    totalNights: view.checks.totalNights,
    returnDate: view.checks.returnDate,
    checksLevel: view.checks.level,
    cities: view.stops.map((s) => s.city.name),
    perPersonCad: view.budget.perPerson.total,
    estimatePerPersonCad: view.estimate.perPerson.total,
  };
  return { trip: draft.trip, role: "owner", members: [{ id: ME.id, name: ME.name, role: "owner" }, { id: "sample_jonah", name: "Jonah Mensah", role: "editor" }], routes: [route] };
}

// --- changes to the plan -----------------------------------------------------

function changed(stops: StopDraft[], change: AssistantChange): StopDraft[] {
  switch (change.kind) {
    case "move_nights":
      return stops.map((s) => (s.id === change.fromStopId ? { ...s, nights: s.nights - change.nights } : s.id === change.toStopId ? { ...s, nights: s.nights + change.nights } : s));
    case "remove_stop":
      return stops.filter((s) => s.id !== change.stopId);
    case "add_stop": {
      const where = Object.values(CITIES).find((c) => c.city.code === change.cityCode);
      return where ? [...stops, stop(newId("stop"), where, change.nights)] : stops;
    }
    default:
      return stops;
  }
}

/** The stops before and after, in the words the API uses (the plan panel reads them to mark what changed). */
function stopsDiff(before: RouteView, after: RouteView): AssistantDiff {
  const line = (s: RouteView["stops"][number]) => `${s.city.name} · ${shortDate(s.arrive)} – ${shortDate(s.depart)} · ${plural(s.nights, "night")}`;
  const was = new Map(before.stops.map((s) => [s.id, line(s)]));
  const rows: AssistantDiffRow[] = after.stops.map((s) => ({ before: was.get(s.id) ?? null, after: line(s) }));
  before.stops.forEach((s, i) => {
    if (!after.stops.some((a) => a.id === s.id)) rows.splice(Math.min(i, rows.length), 0, { before: line(s), after: null });
  });
  rows.push({ before: `Home · ${shortDate(before.checks.returnDate)}`, after: `Home · ${shortDate(after.checks.returnDate)}` });
  return { title: `Route stops · ${before.route.name}`, rows };
}

const diffOf = (draft: RouteDraft, change: AssistantChange) => stopsDiff(viewOf(draft), viewOf({ ...draft, stops: changed(draft.stops, change) }));

function make(draft: RouteDraft, change: AssistantChange, summary: string): AssistantChangeCard {
  const before = draft.stops;
  const was = viewOf(draft);
  draft.stops = changed(before, change);
  draft.route = { ...draft.route, version: draft.route.version + 1 };
  const now = viewOf(draft);
  const moved = was.checks.returnDate === now.checks.returnDate ? "" : ` You're now home on ${shortDate(now.checks.returnDate)}.`;
  const id = newId("change");
  const text = `${summary}${moved}`;
  store().changes.unshift({
    before,
    version: draft.route.version,
    view: {
      id,
      tripId: draft.trip.id,
      routeId: draft.route.id,
      routeName: draft.route.name,
      actor: { id: ME.id, name: ME.name },
      via: "agent",
      summary: text,
      lines: [summary],
      createdAt: new Date().toISOString(),
      undoneAt: null,
      undoneBy: null,
      canUndo: true,
      blocked: null,
    },
  });
  return { changeSetId: id, routeId: draft.route.id, summary: text, lines: [summary], diffs: [stopsDiff(was, now)], status: "applied", via: "agent" };
}

function undo(id: string): Response {
  const record = store().changes.find((c) => c.view.id === id);
  const draft = store().routes.find((r) => r.route.id === record?.view.routeId);
  if (!record || !draft) return refuse(404, "not_found", "That change isn't here any more.");
  if (!record.view.undoneAt) {
    if (draft.route.version !== record.version) return refuse(409, "conflict", UNDO_CONFLICT_MESSAGE);
    draft.stops = record.before;
    draft.route = { ...draft.route, version: draft.route.version + 1 };
    const undoneAt = new Date().toISOString();
    record.view = { ...record.view, undoneAt, undoneBy: { id: ME.id, name: ME.name }, canUndo: false };
    // An earlier change can be undone again now that the plan is as it left it.
    const earlier = store().changes.find((c) => !c.view.undoneAt && c.view.routeId === draft.route.id);
    if (earlier) earlier.version = draft.route.version;
    for (const turn of store().chats.flatMap((c) => c.turns)) {
      turn.changes = turn.changes?.map((c) => (c.changeSetId === id ? { ...c, status: "undone" as const, undoneAt } : c));
    }
  }
  save();
  return json({ changeSet: record.view, route: viewOf(draft), note: `Undone: ${record.view.summary}` } satisfies ChangeSetUndoResult);
}

function decide(tripId: string, proposalId: string, action: string): Response {
  const draft = store().routes.find((r) => r.trip.id === tripId);
  const proposal = store()
    .chats.filter((c) => c.tripId === tripId)
    .flatMap((c) => c.turns)
    .flatMap((t) => t.proposals ?? [])
    .find((p) => p.id === proposalId);
  if (!draft || !proposal) return refuse(404, "not_found", "That suggestion isn't here any more.");
  if (proposal.status === "open") {
    if (action === "dismiss") proposal.status = "dismissed";
    else if (proposal.version !== draft.route.version) {
      Object.assign(proposal, { status: "stale", note: PROPOSAL_STALE_MESSAGE });
      save();
      return refuse(409, "version_conflict", PROPOSAL_STALE_MESSAGE, { proposal });
    } else {
      const card = make(draft, proposal.change, proposal.summary);
      Object.assign(proposal, { status: "applied", appliedAt: new Date().toISOString(), changeSetId: card.changeSetId, target: { kind: "route", routeId: draft.route.id } });
    }
  }
  save();
  return json({ proposal });
}

// --- the scripted agent --------------------------------------------------------

interface Script {
  tools: string[];
  text: string;
  /** Milliseconds between words. */
  pace?: number;
  /** Runs when the words are out, so a stopped answer changes nothing. */
  change?: { change: AssistantChange; summary: string; proposed: string; ask?: string };
}

const NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4 };
const amount = (word: string | undefined, or: number) => (word ? (NUMBERS[word.toLowerCase()] ?? (Number(word) || or)) : or);
const HELP = "Try one of these:\n\n- What's still unbooked?\n- Which days are free?\n- Move a night from Fukuoka to Hiroshima\n- Add Nagasaki for 2 nights\n- Remove Hiroshima\n- Take your time (a long answer, to try Stop)";

function answerTo(question: string, attached: readonly AssistantAttachment[], draft: RouteDraft): Script {
  const view = viewOf(draft);
  const { stops } = view;
  const READ = "Read the plan…";
  if (attached.length) {
    const what = attached.map((f) => f.name);
    return { tools: ["Opened your files…"], text: `I got **${list(what)}**. This sample can't read files, so nothing was looked up and nothing left your browser.\n\nThe real agent reads a booking and offers to save it to the trip.` };
  }
  if (/take your time|long answer/i.test(question)) {
    return { tools: [READ], pace: 90, text: stops.map((s) => `**${s.city.name}**, ${shortDate(s.arrive)} to ${shortDate(s.depart)}. Start slowly on the first day, keep one afternoon with nothing planned, and pick one place for dinner that everyone agrees on before you go.`).join("\n\n") + "\n\nPress Stop at any point: what has been written so far stays in the chat." };
  }
  const named = stops.filter((s) => new RegExp(`\\b${s.city.name}\\b`, "i").test(question));
  if (/\bmove\b.*\bnights?\b/i.test(question)) {
    const at = (word: string) => stops.find((s) => new RegExp(`\\b${word}\\s+${s.city.name}\\b`, "i").test(question));
    const open = stops.filter((s) => !s.stays.some((st) => st.status === "booked"));
    const pool = open.length > 1 ? open : stops;
    const longest = [...pool].sort((a, b) => b.nights - a.nights)[0];
    const from = at("from") ?? (named.length ? undefined : longest);
    const to = at("to") ?? (named.length ? undefined : pool.find((s) => s.id !== from?.id));
    const nights = amount(/\bmove\s+(\w+)\s+nights?/i.exec(question)?.[1], 1);
    if (!from || !to || from.id === to.id) return { tools: [READ], text: `Which two stops? This trip has ${list(stops.map((s) => s.city.name))}.` };
    if (from.nights <= nights) return { tools: [READ], text: `${from.city.name} only has ${plural(from.nights, "night")}, so that would leave nothing there. Ask me to remove the stop if that's what you want.` };
    const many = nights === 1 ? "a night" : plural(nights, "night");
    return {
      tools: [READ, "Checked the dates…"],
      text: `${to.city.name} goes to **${plural(to.nights + nights, "night")}** and ${from.city.name} to ${from.nights - nights}. The day you fly home stays the same.`,
      change: { change: { kind: "move_nights", fromStopId: from.id, toStopId: to.id, nights }, summary: `Moved ${many} from ${from.city.name} to ${to.city.name}.`, proposed: `Move ${many} from ${from.city.name} to ${to.city.name}` },
    };
  }
  if (/\b(remove|drop|skip)\b/i.test(question)) {
    const gone = named[0];
    if (!gone) return { tools: [READ], text: `Which stop? This trip has ${list(stops.map((s) => s.city.name))}.` };
    if (stops.length < 2) return { tools: [READ], text: "That's the only stop left, so I've kept it." };
    return {
      tools: [READ, "Checked what's booked there…"],
      text: `Taking out ${gone.city.name} brings you home ${plural(gone.nights, "day")} earlier. I ask before removing a stop, so here is how it would look.`,
      change: { change: { kind: "remove_stop", stopId: gone.id }, summary: `Removed ${gone.city.name}.`, proposed: `Remove ${gone.city.name}`, ask: "It removes a stop." },
    };
  }
  if (/\badd\b/i.test(question)) {
    const iso = stops[0]?.country.iso;
    const fits = Object.values(CITIES).filter((c) => c.country.iso === iso && !stops.some((s) => s.city.code === c.city.code));
    const pick = fits.find((c) => new RegExp(`\\b${c.city.name}\\b`, "i").test(question));
    if (!pick) return { tools: [READ], text: fits.length ? `In this sample I can add ${list(fits.map((c) => c.city.name))}.` : "This sample has no more cities to add here." };
    const nights = Math.min(Math.max(amount(/\bfor\s+(\w+)\s+nights?/i.exec(question)?.[1], 2), 1), 7);
    return {
      tools: [READ, `Looked up ${pick.city.name}…`],
      text: `${pick.city.name} fits best at the end, after ${stops.at(-1)!.city.name}.`,
      change: { change: { kind: "add_stop", cityCode: pick.city.code, afterStopId: stops.at(-1)!.id, nights }, summary: `Added ${pick.city.name} for ${plural(nights, "night")}.`, proposed: `Add ${pick.city.name} for ${plural(nights, "night")}` },
    };
  }
  if (/unbooked|\bbook|hotel/i.test(question)) {
    const open = stops.filter((s) => s.nights && !s.stays.some((st) => st.status === "booked"));
    if (!open.length) return { tools: [READ, "Checked your bookings…"], text: "Every stop has a hotel booked." };
    return { tools: [READ, "Checked your bookings…"], text: `**${plural(open.length, "stop")} still ${open.length === 1 ? "needs" : "need"} a hotel:**\n\n${open.map((s) => `- ${s.city.name}, ${shortDate(s.arrive)} to ${shortDate(s.depart)} (${plural(s.nights, "night")})`).join("\n")}` };
  }
  if (/\bfree\b|\bempty\b/i.test(question)) {
    const free = stops.map((s) => {
      const days = Array.from({ length: s.nights }, (_, i) => i + 1).filter((d) => !s.planned.some((a) => a.day === d));
      return days.length ? `- ${s.city.name}: ${list(days.map((d) => shortDate(addDays(s.arrive, d - 1))))}` : null;
    });
    return { tools: [READ, "Went through each day…"], text: `**Nothing is planned on these days:**\n\n${free.filter(Boolean).join("\n")}` };
  }
  return { tools: [READ], text: `This is a sample with scripted answers, so I can't take that one. ${HELP}` };
}

const wait = (ms: number, signal: AbortSignal | null | undefined) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(done, ms);
    function done() {
      signal?.removeEventListener("abort", stop);
      resolve();
    }
    function stop() {
      clearTimeout(timer);
      reject(signal!.reason);
    }
    signal?.addEventListener("abort", stop, { once: true });
  });

const SSE = { status: 200, headers: { "content-type": "text/event-stream" } };

function ask(draft: RouteDraft, init: RequestInit): Response {
  const tripId = draft.trip.id;
  const form = init.body instanceof FormData ? init.body : null;
  const body = form
    ? { message: String(form.get("message") ?? ""), chatId: String(form.get("chatId") ?? "") || undefined, retry: false }
    : (JSON.parse(String(init.body ?? "{}")) as { message?: string; chatId?: string; retry?: boolean });
  const chatId = body.chatId ?? FIRST_CHAT;
  const known = store().chats.find((c) => c.tripId === tripId && c.id === chatId);
  const again = body.retry ? known?.turns.at(-2) : undefined;
  if (body.retry && !again) return refuse(409, "conflict", "There's nothing to ask again.");
  const attachments = again?.attachments ?? (form?.getAll("file") ?? []).filter((f): f is File => f instanceof File).map((f): AssistantAttachment => {
    const fileId = newId("file");
    files.set(fileId, f);
    return { fileId, name: f.name, kind: f.type === "application/pdf" ? "pdf" : "image", bytes: f.size };
  });
  const voice = Boolean(form?.get("audio"));
  const text = again?.text ?? (body.message || (voice ? "What's still unbooked?" : ""));
  const question: AssistantTurn = again ?? { role: "user", text, at: new Date().toISOString(), ...(voice ? { input: "voice" as const } : {}), ...(attachments.length ? { attachments } : {}) };
  store().used += 1;

  const keep = (turn: AssistantTurn) => {
    const title = (text || attachments[0]?.name || "New chat").slice(0, AGENT_CHAT_TITLE);
    let chat = store().chats.find((c) => c.tripId === tripId && c.id === chatId);
    if (!chat) store().chats.push((chat = { id: chatId, tripId, title, updatedAt: turn.at, turns: [] }));
    chat.turns = [...(again ? chat.turns.slice(0, -2) : chat.turns), question, turn];
    chat.updatedAt = turn.at;
    save();
  };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      const send = (event: AssistantEvent) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      const script = answerTo(text, attachments, draft);
      const tools: string[] = [];
      let said = "";
      const turn = (more: Partial<AssistantTurn> = {}): AssistantTurn => ({ role: "assistant", text: said, at: new Date().toISOString(), refs: emptyRefs(), labels: [], tools, ...more });
      try {
        await wait(350, init.signal);
        if (voice) send({ type: "transcript", text });
        for (const label of script.tools) {
          tools.push(label);
          send({ type: "tool", name: "sample", label });
          await wait(550, init.signal);
        }
        for (const word of script.text.match(/\S+\s*/g) ?? []) {
          said += word;
          send({ type: "text", text: word });
          await wait(script.pace ?? 28, init.signal);
        }
        const done = turn();
        if (script.change) {
          const { change, summary, proposed, ask: why } = script.change;
          if (why || store().askFirst) {
            const proposal: AssistantProposal = { id: newId("proposal"), kind: change.kind, routeId: draft.route.id, version: draft.route.version, summary: proposed, diff: diffOf(draft, change), status: "open", change, ask: why ?? null };
            done.proposals = [proposal];
          } else done.changes = [make(draft, change, summary)];
        }
        keep(done);
        send({ type: "done", turn: done, question, usedToday: store().used });
        controller.close();
      } catch (e) {
        if (init.signal?.aborted) keep(turn({ error: "Stopped." }));
        controller.error(e);
      }
    },
  });
  return new Response(stream, SSE);
}

/** Nobody else is here: a stream that stays open and says nothing. */
function live(signal: AbortSignal | null | undefined): Response {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("event: presence\ndata: []\n\n"));
        signal?.addEventListener("abort", () => controller.error(signal.reason), { once: true });
      },
    }),
    SSE,
  );
}

// --- the requests -----------------------------------------------------------------

export async function sampleFetch(address: string, init: RequestInit): Promise<Response> {
  const url = new URL(address, "https://sample.invalid");
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const method = init.method ?? "GET";
  const [area, id = "", what, more, last] = parts;
  await wait(80, init.signal);
  const missing = () => refuse(404, "not_found", "This isn't part of the sample.");

  if (area === "auth" && id === "config") return json({ devLogin: false, demo: false, external: false, affiliates: false, guests: false, seed: false, booking: null, inboxDomain: null });
  if (area === "me" && !id) return json(ME);
  if (area === "assistant" && id === "chats") {
    const chats: AgentChat[] = store()
      .chats.map(({ turns: _turns, ...c }) => c)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return json({ chats });
  }
  if (area === "changesets" && what === "undo") return undo(id);
  if (area === "files") {
    const file = files.get(id);
    return file ? json({ url: URL.createObjectURL(file), expiresAt: new Date(Date.now() + 300_000).toISOString(), contentType: file.type }) : missing();
  }
  if (area === "routes") {
    const draft = store().routes.find((r) => r.route.id === id);
    if (!draft || method !== "GET") return missing();
    return what ? (what === "library" ? json([]) : missing()) : json(viewOf(draft));
  }
  if (area !== "trips") return missing();
  if (!id) return json(store().routes.map((r): TripListItem => ({ ...r.trip, role: "owner", routeCount: 1 })));
  const draft = store().routes.find((r) => r.trip.id === id);
  if (!draft) return missing();
  if (!what) return method === "GET" ? json(tripDetail(draft)) : missing();
  if (what === "live") return live(init.signal);
  if (what === "chat" && more === "unread") return json({ enabled: false, unread: 0 });
  if (what === "activities" && !more) return json([]);
  if (what === "changesets") return json({ changeSets: store().changes.map((c) => c.view).filter((c) => c.tripId === id) });
  if (what !== "assistant") return missing();

  if (more === "settings") {
    store().askFirst = Boolean((JSON.parse(String(init.body)) as { askFirst: boolean }).askFirst);
    save();
    return json({ askFirst: store().askFirst, directChanges: !store().askFirst });
  }
  if (more === "proposals") return decide(id, last ?? "", parts[5] ?? "");
  if (more === "chats") {
    const chat = store().chats.find((c) => c.tripId === id && c.id === last);
    if (method === "DELETE") {
      store().chats = store().chats.filter((c) => c !== chat);
      save();
      return new Response(null, { status: 204 });
    }
    if (!chat) return missing();
    chat.title = (JSON.parse(String(init.body)) as { title: string }).title;
    save();
    const { turns: _turns, ...saved } = chat;
    return json(saved);
  }
  if (method === "POST") return ask(draft, init);
  const mine = store()
    .chats.filter((c) => c.tripId === id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const wanted = url.searchParams.get("chat");
  const chat = wanted ? mine.find((c) => c.id === wanted) : mine[0];
  return json({
    chatId: chat?.id ?? wanted ?? FIRST_CHAT,
    title: chat?.title ?? null,
    enabled: true,
    reason: null,
    dailyLimit: DAILY,
    usedToday: store().used,
    turns: chat?.turns ?? [],
    canPropose: true,
    askFirst: store().askFirst,
    directChanges: !store().askFirst,
  } satisfies AssistantThread);
}
