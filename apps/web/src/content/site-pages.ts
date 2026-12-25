import { REPO_URL, supportContact } from "@/lib/public/site";
import type { ContentPage } from "./types";

/*
 * OWNER: please review /privacy and /terms before relying on them. They were written from what the code does on
 * 2026-12-25, in plain language, by an AI, not by a lawyer. They deliberately name no company, address, governing law
 * or certification, because the repository has none: add those yourself if they apply. When a service or a retention
 * period changes in the code, change it here in the same commit.
 */

const contact = supportContact();
const WRITE_TO_US = contact.email ? `[${contact.label}](${contact.href})` : `[${contact.label}](${contact.href})`;
const PRIVATELY = contact.email ? `Write to ${WRITE_TO_US}.` : `Open an issue on ${WRITE_TO_US}. Issues are public, so don't put anything private in one: say you have a privacy question and leave the details out.`;

const page = (path: string, title: string, description: string, markdown: string, updated = "2026-12-25"): ContentPage => ({ path, title, description, published: "2026-12-25", updated, markdown: markdown.trim() });

export const PRIVACY = page("/privacy", "Privacy", "What Gadaboo keeps about you and your trips, who else handles it, how long it stays, and how to delete it.", `
Gadaboo keeps what a group needs to plan a trip together. It shows no ads, doesn't sell your information, and has no advertising or analytics trackers. This page says what is kept, where it goes and how to remove it.

## What Gadaboo keeps

- **Your account**: your name, your email address, when you joined and when you were last here. If you set them, also your travel tastes, diet and allergies from the taste quiz, and your notification choices.
- **Your trips**: routes, dates, ideas, votes, comments, chat messages, to-dos, guides, expenses, poll answers, the spending limit you give, hotels, tickets and booking references.
- **What you send to a trip**: emails forwarded to the trip's address are kept on the trip, up to the newest 300. So are links and text you paste, and what was read from files you upload.
- **Photos in trip chat**, with the location and camera details removed first.
- **Notification addresses**: your browser's push address if you turn on push, and the link to your Telegram chat if you connect it.

If you plan without an account, the trip belongs to a guest account that has no name or email on it.

## Who on a trip sees what

Everyone on a trip can see its route, ideas, comments, chat, expenses and inbox. Votes on ideas are shown as counts, with who has voted but not how; answers to a poll on dates show who can't come. The most you say you can spend is shown to nobody else: the group sees one rounded number, once at least three people have answered. In a small group, people may still guess who voted for what. Booking references and seats are shown to owners and editors, not viewers. A route shared by link can be opened by anyone who has the link; it leaves out tickets, hotels, bookings, expenses, comments and chat, and shows names only if the person sharing turns that on. Trips listed under Popular trips are public.

## What the AI features send

When you ask the Gadaboo agent something, set up a trip, start from a link, upload a file, use the camera or forward an email, the text or file goes to an AI provider to be read. That is Google (Gemini) or Anthropic (Claude), depending on how this site is set up; the [data page](/data) says which is in use. For questions about your trip, details of the trip go with it.

Photos taken with the camera page, voice clips and files sent to the inbox are passed on to be read and aren't kept as files by Gadaboo.

## Other services involved

- **Clerk** handles sign-up and sign-in, and holds your email address and sign-in details.
- **Vercel** serves the website, and **Google Cloud** runs the API, the database, file storage and backups.
- **Cloudflare Turnstile** may check that a new guest is a person.
- **Postmark** carries email to and from Gadaboo.
- **Telegram** and **Instagram** pass on messages, only if you connect them or write to Gadaboo there.
- **Sentry** may receive error reports. They are set up to leave out who you are, page contents and form data.
- **Map, photo and video services** (OpenFreeMap, Wikimedia, Flickr, YouTube, TikTok and Instagram) are contacted by your browser when it shows a map, a photo or a clip, so they see your IP address like any website you visit.
- **Place and flight price services** receive the city, place or route being looked up, not your name.

These companies have privacy policies of their own.

## Your location

Gadaboo asks for it only when you use something nearby, and your browser asks you first. It is rounded to about 100 metres before it is sent, and the app's own request log leaves it out.

## What stays on your device

Gadaboo uses your browser's storage to keep you signed in, remember display choices, hold a trip you started on the homepage for up to seven days, and save a trip for offline use if you ask. If this site uses Clerk, Clerk sets the cookies it needs to keep you signed in. There are no advertising cookies. Signing out clears the sign-in, and clearing the site's data in your browser clears the rest.

## Booking links

Links to booking sites open on those sites, with the search filled in: cities, dates and group size. If this site earns a commission from a link, a line beside it says so. Clicks are counted by day, site and trip, never by person.

## How long things are kept

- **Trips** stay until an owner deletes them. That removes the trip for everyone on it, along with its chat photos.
- **Guest accounts** are deleted after 30 days without a visit, with the trips only they are on.
- **Request logs** include IP addresses and are kept for as long as the hosting service's log settings say.
- **Backups** of the database are made daily and thinned out over time. A deleted trip can remain in one for up to about 12 months.

## Deleting your information

You can delete your account from your account settings.

You can also delete an idea, a message, an expense or a whole trip you own at any time, or leave a trip you are on. Things you added to someone else's trip can stay on it after you leave.

## Questions

${PRIVATELY}

If this page changes in a way that matters, the change will be on the [changelog](/changelog).
`);

export const TERMS = page("/terms", "Terms", "The plain-language terms for using Gadaboo: what it is for, what to check yourself, and what isn't allowed.", `
Gadaboo is a free tool for planning trips with other people. By using it you agree to what is on this page.

## What Gadaboo is, and isn't

Gadaboo helps a group draft a route, choose what to do, keep bookings together and work out who owes whom. It isn't a travel agent, an airline, an insurer or a source of legal advice. When you book something, your agreement is with the company you book from.

## Check before you rely on it

- **Visa and entry rules** are for the passports and dates shown and can be out of date. Check with the government concerned before you book or travel.
- **Prices, times and costs** are estimates unless they come from your own booking.
- **AI makes mistakes.** Ideas, descriptions, translations and answers written by AI are labelled, and can be wrong. For allergies, always ask the staff.
- **Opening hours and places** change.

You are responsible for your own bookings, documents, insurance and safety.

## Your account

Keep your sign-in to yourself, and give an email address you can be reached at. You may plan as a guest without an account. A guest trip lives on that one device, and is deleted after 30 days without a visit unless you sign up.

## What you add

What you write and upload stays yours. You let Gadaboo store it, show it to the people on your trip, and send it to the services listed under [privacy](/privacy), so that the features you use can work. If you list a trip under Popular trips, anyone can see it and copy it.

Only add things you have the right to share. That includes other people's details: ask before you put a friend's booking on a trip.

## What isn't allowed

- Breaking into other people's trips or accounts, or trying to.
- Overloading the site, scraping it in a way that slows it down, or getting around its limits.
- Sending spam through invites, email or chat.
- Uploading anything illegal, or that harms or harasses someone.

Trips and accounts used this way may be removed.

## Money between friends

Balances are sums based on what your group typed in. Gadaboo doesn't hold or move money and can't settle a disagreement about it.

## No guarantees

Gadaboo is provided as it is. It may have faults, be unavailable, lose data or change, and features may be added or removed. Keep your own copy of anything you can't afford to lose, such as tickets and confirmations. As far as the law allows, the people who make Gadaboo aren't liable for losses that come from using it. Nothing here takes away rights that the law where you live gives you.

## The code

Gadaboo's source code is [public](${REPO_URL}), under the licence in that repository. The licence covers the code, and this page covers using the site.

## Changes and contact

If these terms change, the date on this page changes with them. For questions, see [support](/support).
`);

export const SUPPORT = page("/support", "Support", "How to get help with Gadaboo, report a problem, or ask for your data to be removed.", `
## Get in touch

${contact.email ? `Write to ${WRITE_TO_US}. Say what you were doing and what happened instead. A screenshot helps.` : `Open an issue on ${WRITE_TO_US}. Say what you were doing and what happened instead. Issues are public, so leave out booking references, email addresses and invite links.`}

## Things people ask

### I followed a link and can't see the trip

A link to a page inside a trip only works for people on it. Ask whoever sent it for the trip's **invite link**, which an owner makes on the trip's Home page.

### My guest trip has gone

Guest trips live on the device they were made on, and are deleted after 30 days without a visit. Signing up before then keeps the trip.

### An email I forwarded isn't on the trip

Look at the trip's **Inbox**. An email from an address that isn't on a member's account waits there for an editor to add it.

### A place, price or visa rule is wrong

Tell us which one, with a link to a page that has it right if you can.

### I want to delete a trip

An owner can do it from My trips, in the menu on the trip's card. It goes for everyone on the trip and can't be undone. To put a trip away and keep it, archive it instead.

## Security problems

Please report these privately, with **Report a vulnerability** on the [repository's security page](${REPO_URL}/security), not in a public issue.

## More help

The [quick guide](/guide) walks through the app in about three minutes. [Privacy](/privacy) says what is kept and how to remove it.
`);

export const ABOUT = page("/about", "About", "What Gadaboo is, why it exists, how it treats AI and data, and who makes it.", `
Gadaboo is a trip planner for groups. You say where and when, it drafts a route, and your group votes on what to do, keeps the bookings together and splits the costs.

## Why it exists

It was made first for one group's month-long trip. A trip with many stops has parts that depend on each other: move one night and a train, a hotel and a visa count can all be wrong. Gadaboo keeps those parts connected, so a change in one place shows what it does to the others.

## How it works

- Every route is **checked** as you edit it: visa days, events on fixed dates, bookings that no longer fit, and getting home on time.
- Everything on a trip is **shared**: one route, one list of ideas, one set of costs.
- You can **look first**. Open the [sample trip](/sample), or start planning without an account where the site offers it.

## What we say about AI

AI drafts plans, reads links and confirmations, and wrote the starter list of ideas for each city. What it wrote is labelled, and suggestions are yours to accept or undo. Visa checks and money sums are worked out by ordinary code, not by a model.

## Where the information comes from

Places come from open datasets and a starter list, with sources and licences on the [data page](/data). Entry rules link to the government page they were read from, with the date.

## Who makes it

Made by [Brady Walintschek](https://github.com/brady29). The code is [public on GitHub](${REPO_URL}).

Questions or problems: [support](/support).
`);

export const AGOROAM_CHECKED = "2026-12-25";

export const COMPARE = page("/compare/agoroam", "Gadaboo and Agoroam compared", "Two planners for group trips side by side: what each does, what they cost, and which suits which trip.", `
Both are web apps for planning a trip with other people. We make Gadaboo, so read this knowing that. What it says about Agoroam comes only from agoroam.com, [its homepage summary](https://agoroam.com/index.md) and [its pricing page](https://agoroam.com/pricing), read on December 25, 2026. Details may have changed since, so check there before you decide.

## The short version

- **Agoroam** suits a group that wants a day-by-day plan quickly: everyone swipes on a deck of ideas and the plan is built from the votes.
- **Gadaboo** suits a trip with several stops: it starts from the route, and checks nights, visa days, fixed dates and bookings against each other.

## Side by side

| | Gadaboo | Agoroam |
|---|---|---|
| Price | Free. There is no paid plan | Free plan, and paid plans below |
| Trips | No limit with an account; a guest can have two | 1 active trip on Free, unlimited on Pioneer |
| People | No limit on members. The planner sizes a trip for up to 20 travellers | Up to 6 a trip on Free, unlimited on Pioneer |
| AI | Daily allowances for each person | 1 AI itinerary plan a trip on Free, up to 5 on Pioneer |
| Expenses | Any currency, fewest payments to settle | Unlimited on every plan, any currency |
| Voting | Yes or no on ideas, areas and hotels, with three must dos a city and one veto a trip on ideas | Like, dislike, super like and veto on a deck of 18 cards |
| Visa and entry checks | On every route, for Canadian passports, with sources | Not mentioned on the pages we read |
| Try without an account | Yes, where guest planning is on | Yes |
| Bookings | Search links; confirmations by email or upload | Not booked there; confirmations by email or upload |

## Agoroam's plans

| Plan | Price | What it adds |
|---|---|---|
| Free | €0 | 1 active trip, 6 members, 1 AI itinerary plan a trip, unlimited expenses, packing lists |
| Pioneer | €2.99 a week, €5.99 a month or €49.99 a year | Unlimited trips and members, up to 5 AI plans a trip, lunch, dinner and bars planned by AI |
| Expedition | €14.99 a month or €149.99 a year | Everything in Pioneer, and every trip you are on gets Pioneer limits for all its members |

Its pricing page says Pioneer starts with a 7-day free trial that needs a card, and that people whose units are set to miles and Fahrenheit pay the same amounts in US dollars.

## What Agoroam does better

- **Speed to a day plan.** Its flow goes from a short form to swiping to a finished day-by-day plan, and you can try it without an account.
- **More to read.** It lists hundreds of guides. We have a few.
- **Automatic days, for longer.** Both turn the group's votes into a timed plan with meals and can shorten the walking in a day. Ours is new, and its is what the app is built around.
- **Where data is kept.** It says it is an EU company that stores data in Switzerland. Ours runs on Google Cloud and Vercel.

## What Gadaboo does better

- **Routes with many stops.** Compare several routes for one trip, move nights around, and see what breaks.
- **Checks.** Visa days, events on set dates, tickets off their dates and getting home late are flagged as you edit.
- **No paid plan.** Everyone on the trip has the same features.
- **Open code.** You can [read how it works](${REPO_URL}).

## New in this release of Gadaboo

| Feature | In Gadaboo |
|---|---|
| Packing lists | Yes |
| Trip documents | Yes |
| A day plan made from the group's votes | Yes |
| Veto | Yes |
| Voting deadline | Yes |

## Which to choose

For a long weekend in one city with a group that wants to be handed a plan, try Agoroam. For two weeks across four countries, try Gadaboo. Both can be tried without paying.

Agoroam is a name belonging to its owners. We aren't connected with them. If something here is wrong, [tell us](/support) and we'll fix it.
`);
