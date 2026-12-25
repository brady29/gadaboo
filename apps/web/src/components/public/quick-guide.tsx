import { isValidElement, type ReactNode } from "react";

/** The quick guide's words, shared by the page at /guide and its Markdown copy. */
export type Section = { id: string; title: string; minutes?: string; body: ReactNode };

export const K = ({ children }: { children: ReactNode }) => <span className="rounded bg-paper-2 px-1.5 py-0.5 text-[13px] font-medium text-ink">{children}</span>;

/** The first ten minutes with Gadaboo, in the order a new group does them. */
export const SECTIONS: Section[] = [
  {
    id: "get-in",
    title: "Get in",
    body: (
      <>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <b>New here</b>: on the welcome page, press <K>Draft our route</K>. Four questions, then your trip: you can plan as a guest where that&apos;s offered, or make a free account. Been here before? <K>Sign in</K> is in the menu at the top.
          </li>
          <li>
            <b>Just looking</b>: <K>Sample trip</K>, in the same menu, opens a made-up sample trip, read-only, with no account. When you&apos;re ready, press{" "}
            <K>Make my own account</K> on <K>My trips</K>.
          </li>
          <li>
            <b>Joining a friend&apos;s trip</b>: open the invite link they sent you, make an account or sign in on the same page, then press{" "}
            <K>Join as…</K>. You land on their trip. A link to one of the trip&apos;s pages isn&apos;t enough on its own: ask for the invite link.
          </li>
        </ul>
        <p>Every trip you&apos;re on, yours or a friend&apos;s, is then on <K>My trips</K>.</p>
      </>
    ),
  },
  {
    id: "start",
    title: "Start a trip",
    body: (
      <>
        <p>
          On <K>My trips</K>, press <K>Plan a new trip</K> and I&apos;ll ask about the trip in five steps:
        </p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            <b>The trip</b>: a name, the start date, the latest you can be home, and where you fly from (for flight estimates).
          </li>
          <li>
            <b>Where</b>: cities you have in mind, or just a country and I&apos;ll choose the cities. Add what you&apos;re into, the pace, and any
            must-dos on fixed dates (a festival, a match, a wedding).
          </li>
          <li>
            <b>Group and budget</b>: slide to the group size; give a budget per person or for the group, or say it&apos;s flexible or you&apos;re
            not sure yet.
          </li>
          <li>
            <b>Comfort</b>: flight cabin, where you sleep, what you eat and what you do. The box underneath shows what a day costs at those
            levels.
          </li>
          <li>
            <b>Review</b>: check it, then <K>Create trip and set it up</K>.
          </li>
        </ol>
        <p>Only the first step is required: press <K>Skip to review</K> whenever you&apos;ve said enough.</p>
      </>
    ),
  },
  {
    id: "setup",
    title: "Let Gadaboo set it up",
    body: (
      <>
        <p>With <K>Let Gadaboo set it up</K> ticked, I read your answers and, in about a minute, put together:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>a route with nights in each city, fitted to your dates, with every must-do on its day;</li>
          <li>neighbourhoods to stay in, chosen for what you&apos;re into;</li>
          <li>ideas in each city for the group to vote on;</li>
          <li>flight estimates there, between cities and home, in your cabin;</li>
          <li>a budget check, and tips when something doesn&apos;t fit.</li>
        </ul>
        <p>
          It&apos;s all a first draft for you to change. <K>Plan again</K> on the setup page drafts a fresh plan on a new route and keeps the old one.
          You&apos;ll always find the plan on the trip&apos;s home page, under the route.
        </p>
      </>
    ),
  },
  {
    id: "invite",
    title: "Invite the group",
    body: (
      <>
        <p>
          On the trip&apos;s <K>Home</K>, <K>Invite friends</K> makes a link. <b>Editors</b> can change routes and add things; <b>viewers</b> can vote and
          comment. Send the link in your group chat. Everyone sees changes live, and the dot at the bottom of the menu shows who else is looking.
        </p>
      </>
    ),
  },
  {
    id: "route",
    title: "Shape the route",
    body: (
      <>
        <p>
          Open <K>Route</K>. Each stop is a card: drag to reorder, change nights and how you travel. The strip at the top shows the whole trip; drag the
          line between two stops to move a night from one to the other.
        </p>
        <p>
          <b>Checks</b> appear on the card they&apos;re about (visa days, an event you&apos;d miss, a booking off its dates, a ticket left over from an
          older order of stops, getting home late), most with a one-click fix. <K>Add stop</K> suggests where a city fits and what it does to your
          bookings.
        </p>
        <p>
          Want to try another version? <K>New route</K>, in <K>All routes</K> on the trip home, or duplicate one, then <K>Compare routes</K> side by side.
        </p>
      </>
    ),
  },
  {
    id: "decide",
    title: "Decide what to do together",
    body: (
      <>
        <p>
          <K>Gadaboo Taste</K> is a feed of ideas from the whole trip (pick a city at the top to see only its ideas): scroll through them and vote each one up or down with the arrows on the right, which takes you to the next one, or press the star for <K>Must do</K>. Swipe sideways for more photos and clips; clips play with sound, and the speaker turns it off. Votes and short comments work everywhere an idea
          appears. <K>Explore</K> → <K>Activities</K> lists every idea with filters (<K>On the route</K> keeps it to the cities you&apos;re going to); tick
          one to plan it on a stop.
        </p>
        <p>
          Each person has three <K>Must do</K> votes in a city and one veto for the whole trip. A veto keeps an idea out of the plan, and nobody sees who
          used it. On the trip&apos;s <K>Home</K>, <K>Decide together</K> shows who has voted and lets an editor remind the rest or set a 24-hour
          deadline. The same card has a poll for dates everyone can do, a poll for where to go, and a private limit on what each person can spend.
        </p>
        <p>
          When the votes are in, open the <K>Itinerary</K> and press <K>Plan our days</K>. I put the favourites on days near each other, around opening
          hours, daylight and meals, and tell you why anything was left out. You look it over before it&apos;s saved, and I never move what you planned
          yourselves.
        </p>
        <p>
          Seen something on TikTok or Instagram? Share it to the trip&apos;s <K>Inbox</K> (send a Reel to Gadaboo&apos;s Instagram account, forward an email,
          upload a photo, or add the Telegram bot to the group chat) and it becomes an idea in the right city.
        </p>
      </>
    ),
  },
  {
    id: "money",
    title: "Know what it costs",
    body: (
      <>
        <p>
          The <K>What the trip will cost</K> panel on the route estimates the whole trip per person and for the group. Move the sliders (flights, stays,
          food, activities) to see the difference; the owner&apos;s choice is saved for everyone. Set a budget per person and I&apos;ll tell you when you&apos;re
          over and what would bring it back down.
        </p>
        <p>
          Once you&apos;re spending, <K>Bookings</K> → <K>Expenses</K> tracks who paid what in any currency and the fewest payments to settle up.{" "}
          <K>From a picture</K> splits a receipt by who had what, or lists the purchases on a bank screenshot for you to check. Say how you like to be paid on{" "}
          <a href="/me#pay" className="text-sky hover:underline">
            your account page
          </a>
          , and only the people who owe you see it.
        </p>
      </>
    ),
  },
  {
    id: "book",
    title: "Book it",
    body: (
      <>
        <p>
          <K>Bookings</K> → <K>To book</K> lists what&apos;s still to book, riskiest first, with search links already filled in with your cities, dates and group
          size. Once you&apos;ve booked, forward the confirmation to the Inbox, or press <K>Did you book it?</K>. Booked tickets and hotels hold their
          dates: if you change nights around them, I&apos;ll suggest a trade that keeps every booking.
        </p>
      </>
    ),
  },
  {
    id: "ready",
    title: "Get ready",
    body: (
      <>
        <p>
          <K>Getting ready</K> holds your <K>To-dos</K>, <K>Packing</K> (a list for the group and one only you can see) and <K>Documents</K> (tickets and visas,
          each seen by the people you choose). On <K>Home</K>, <K>Keep at hand</K> is for door codes, the wifi and the host&apos;s number, and <K>Good to know</K>{" "}
          has each country&apos;s money, plugs and emergency numbers.
        </p>
      </>
    ),
  },
  {
    id: "go",
    title: "On the trip",
    body: (
      <>
        <p>
          The trip&apos;s <K>Home</K> changes as the trip gets closer. <K>Next up</K> lists up to three things for you to do now. In the last week your
          first ticket is at the top; on the road it&apos;s today&apos;s tickets, today&apos;s plans and tonight&apos;s hotel; afterwards it&apos;s who pays
          whom.
        </p>
        <p>
          Below that are the <K>Itinerary</K> (day by day, with a calendar feed and a printable copy), <K>Today</K> (one whole day on a page, and in the menu while
          you&apos;re away), your bookings, <K>Expenses</K> and <K>Guides</K>. <K>Save for offline</K> keeps
          the itinerary, bookings and expenses on your phone: owners find it in <K>Trip settings</K> until the last week, when it moves out in front. In <K>Gadaboo agent</K> you can ask me anything about it, and I
          search the web and Google Flights and can suggest changes for you to approve. <K>Day by day</K> on the route opens the same itinerary, and
          the menu has <K>Today</K> and <K>To-dos</K> too. On a phone the main pages and the agent are on the bar along the bottom, and{" "}
          <K>Menu</K> there has the rest.
        </p>
        <p>
          When it&apos;s over, an owner can <K>Archive this trip</K> in <K>Trip settings</K> on the trip home. It moves to <K>Archived</K> on My trips with everything kept, and
          can be brought back.
        </p>
      </>
    ),
  },
];

export const WORDS: [string, string][] = [
  ["Route", "One version of the trip: stops in order with nights. A trip can have several; one is current."],
  ["Stop", "A city on the route, with its nights, how you get there, where you stay and what you plan."],
  ["Must-do", "Something on a fixed date that the route is built around."],
  ["Home by", "The latest the group can be home. Routes that end later get a check."],
  ["Idea", "A place or activity anyone can vote on. Planned ideas show on the itinerary."],
  ["Check", "A problem I've spotted (visa days, a missed event, a booking off its dates), with ways to fix it."],
];


export const GUIDE_INTRO =
  "I'm Gadaboo, a planner for group trips. You answer a few questions, I draft a route, and your group shapes it together: voting on ideas, moving nights around, booking, and keeping track of the money. This page takes about four minutes to read.";

/** The few elements the sections use, as Markdown. */
function toMarkdown(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(toMarkdown).join("");
  if (!isValidElement<{ children?: ReactNode }>(node)) return "";
  const inner = toMarkdown(node.props.children);
  if (node.type === K || node.type === "b") return `**${inner}**`;
  if (node.type === "li") return `- ${inner.trim()}\n`;
  if (node.type === "p") return `${inner.trim()}\n\n`;
  if (node.type === "ul" || node.type === "ol") return `${inner}\n`;
  return inner;
}

export const quickGuideMarkdown = () =>
  [
    "# Quick guide to Gadaboo",
    GUIDE_INTRO,
    ...SECTIONS.map((s, i) => `## ${i + 1}. ${s.title}\n\n${toMarkdown(s.body).trim()}`),
    `## Words you'll see\n\n${WORDS.map(([w, d]) => `- **${w}**: ${d}`).join("\n")}`,
  ].join("\n\n");
