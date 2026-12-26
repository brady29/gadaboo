import { MIN_AGE, TERMS_VERSION } from "@gadaboo/contracts";
import { REPO_URL, operatorName, supportContact } from "@/lib/public/site";
import type { ContentPage } from "./types";

/*
 * OWNER: have a lawyer read /privacy and /terms before relying on them. They describe what the code did on
 * 2026-12-25, in plain language, and were written by an AI. The law expects them to name who is responsible and a
 * private way to reach them: set NEXT_PUBLIC_OPERATOR_NAME and NEXT_PUBLIC_SUPPORT_EMAIL. When a service or a
 * retention period changes in the code, change it here in the same commit. When people should be asked to agree
 * again, move TERMS_VERSION (@gadaboo/contracts) on: it is the date on both pages.
 */

const contact = supportContact();
const WRITE_TO_US = contact.email ? `[${contact.label}](${contact.href})` : `[${contact.label}](${contact.href})`;
const PRIVATELY = contact.email ? `Write to ${WRITE_TO_US}.` : `Open an issue on ${WRITE_TO_US}. Issues are public, so don't put anything private in one: say you have a privacy question and leave the details out.`;

const page = (path: string, title: string, description: string, markdown: string, updated = "2026-12-25"): ContentPage => ({ path, title, description, published: "2026-12-25", updated, markdown: markdown.trim() });

const OPERATOR = operatorName();

export const PRIVACY = page("/privacy", "Privacy policy", "What Gadaboo keeps about you and your trips, why, who else handles it, how long it stays, and how to see, correct or delete it.", `
Gadaboo keeps what a group needs to plan a trip together. It shows no ads and doesn't sell your information. This policy says what is kept, why, who else handles it, and what you can do about it.

## The short version

- **What**: your name, your email address, and what you add to your trips.
- **Why**: so you and your group can plan the trip, and so the site stays up and safe.
- **Who else**: the people on your trips, and the companies that run parts of the site, listed below. AI features send what they need to Google or Anthropic.
- **Risks**: a friend on your trip can copy or pass on what they can see. The companies that run the site are mostly in the United States, where the authorities can ask for information under their laws. No online service can promise that nothing will ever leak.
- **Your choice**: you can say no to clips, food notes, location and notifications and still use the rest, and you can delete your account at any time.

## Who is responsible

${OPERATOR ? `${OPERATOR} runs Gadaboo and is the person or company responsible for your information, including for questions under Canadian, Quebec, UK and EU privacy law.` : `Gadaboo is run by the owner of [its project on GitHub](${REPO_URL}), who is responsible for your information.`} ${PRIVATELY}

## What Gadaboo keeps

- **Your account**: your name, your email address, a username if you choose one, when you joined, when you were last here, and which version of the terms you agreed to and when.
- **Your tastes**, if you take the quiz: pace, interests and what you like to spend on.
- **Your food notes**, only if you tick the box that asks: what you don't eat, and your allergies.
- **Your trips**: routes, dates, ideas, votes, poll answers, comments, chat, to-dos, guides, packing lists, hotels, tickets and booking references, and notes such as door codes and wifi passwords.
- **Your passport country**, if you choose one or two for entry checks: the country only, never the number.
- **Money**: expenses, who owes whom, the spending limit you give, the currency you like to see, and how you'd like to be paid back if you add it: an Interac email or a PayPal, Wise or Revolut name. Gadaboo doesn't ask for card or bank account numbers.
- **Documents** you upload to a trip, such as tickets, insurance, or a photo of a passport. You choose who on the trip can open each one. Passports and visas start as yours alone.
- **What you send to a trip**: emails forwarded to its address, up to the newest 300, links and text you paste, and what was read from files you upload.
- **Photos in trip chat**, with the location and camera details removed first.
- **Notification addresses**: your browser's or phone's push address if you turn on push, and the link to your Telegram or Instagram account if you connect it.
- **Technical records**: requests to the site with your IP address, and how much you use the AI features, to keep limits fair.

A guest account has no name or email address on it unless you add one.

Some of this can be sensitive, such as allergies, a diet that follows a religion, or a passport. Add only what you want kept.

## Where it comes from

Mostly from you. Some comes from other people on your trip, who may add your name, a booking or an expense you're part of. Your name and email address come from the sign-in service. If a friend added something about you that you don't want there, ask them to remove it, or ask us.

## Why it's used, and what allows it

| What for | What it uses | What allows it |
|---|---|---|
| Running your account and trips | Account, trips, money, documents, messages | It's what you signed up for (our contract with you) |
| Answering and planning with AI | Your question and the trip details, file or photo it needs | You asked for it (our contract with you) |
| Food warnings and suggestions | Food notes | Your consent, from the box you ticked |
| Playing clips from YouTube, TikTok and Instagram | What those sites collect when their player loads | Your consent, asked before the first clip on each device |
| Places near you | Your location, rounded to about 100 metres | Your consent, through your browser or phone |
| Push notifications | Your device's push address | Your consent, through your browser or phone |
| Emails about your trips | Email address, trip details | It's part of planning the trip; turn each kind off in your account |
| Keeping the site safe, finding faults and limiting abuse | IP address, error reports, use of AI features | Our legitimate interest in a site that works and isn't abused |
| Seeing how many people get through each step | A count for each day and step, with nothing about who. Your account keeps a yes once you've voted on a friend's trip, so it counts once. A browser set to Do Not Track isn't counted | Our legitimate interest in seeing where people get stuck |

Gadaboo doesn't make decisions about you by computer alone that affect your rights, and your information isn't used to build advertising profiles.

## Who on a trip sees what

Everyone on a trip can see its route, ideas, comments, chat, expenses and inbox.

- **Votes** on ideas are shown as counts, with who has voted but not how. In a small group, people may still guess. Answers to a poll on dates show who can't come.
- **Your spending limit** is shown to nobody else. The group sees one rounded number, once at least three people have answered.
- **Food notes** aren't shown to the group. The agent uses them when it suggests food to everyone, so a suggestion could hint at them.
- **Booking references and seats** are shown to owners and editors, not viewers.
- **Documents** are shown to everyone on the trip or only to the people picked, whichever the person who added them chose.
- **Your own packing list** is shown only to you. The shared one is for everyone.
- **How to pay you back** is shown only to people on the trip who owe you money. A debt that only they wrote down doesn't count.
- **Your passport country** is shown to nobody else. If you add a photo of a passport as a document, the people you pick can open it.
- **Door codes and other notes to keep at hand** are for everyone on the trip, and never part of a shared link.

A route shared by link can be opened by anyone who has the link. It leaves out tickets, hotels, bookings, expenses, comments and chat, and shows names only if the person sharing turns that on. Trips listed under Popular trips are public.

If you connect Gadaboo to an AI app such as Claude or ChatGPT, that app can read the trips you can read, under its own policy.

## What the AI features send

When you ask the Gadaboo agent something, set up a trip, start from a link, upload a file to be read, use the camera or forward an email, the text or file goes to an AI provider. That is Google (Gemini) or Anthropic (Claude), depending on how this site is set up; the [data page](/data) says which is in use. For questions about your trip, details of the trip and of the people on it go too.

Photos taken with the camera page, voice clips, files sent to the inbox, and pictures of receipts and bank statements are passed on to be read and aren't kept as files by Gadaboo. Numbers that look like cards or accounts are taken out of what was read from a statement, but the picture itself goes to the AI provider as you send it, so crop out what it doesn't need. Trip documents aren't sent to the AI. AI can be wrong, so check what matters.

## Who else handles it

These companies do work for Gadaboo or are used by a feature. They get what that work needs.

| Company | What for |
|---|---|
| Clerk | Sign-up and sign-in: your email address and sign-in details |
| Vercel | Serving the website |
| Google Cloud | The API, database, files and backups |
| Google or Anthropic | Reading and answering with AI |
| Cloudflare | Checking that a new guest is a person (Turnstile), and matching searches by meaning |
| Postmark | Email to and from Gadaboo |
| Telegram, Instagram | Messages, only if you connect them or write to Gadaboo there |
| Google, Apple and your browser's maker | Delivering push notifications, if you turn them on |
| Sentry, Grafana | Error reports and performance records, set up to leave out who you are, page contents and form data |
| OpenFreeMap, Wikimedia, Flickr | Maps and photos. Your browser asks them directly, so they see your IP address |
| YouTube, TikTok, Instagram | Clips, after you say they may play |
| Google Maps | A place's rating, when you open the place, if this site has ratings on: the name, city and position of the place, not your name |
| Weather, place and flight price services | The city, place or route being looked up, not your name |

Not every one is switched on all the time. They have privacy policies of their own. Gadaboo may also give information to the authorities when the law requires it, or to protect someone from serious harm. If Gadaboo passes to someone else, your information would go with it under this policy, and you would be told first.

## Where it's kept

The API, database and files run on Google Cloud, in the United States by default. Most of the other companies above are there too, and some handle data in other countries. That means your information is kept outside Canada, Quebec, the UK and the European Union, where privacy laws differ.

## Cookies and what stays on your device

There are no advertising or analytics cookies, so there is no cookie banner. What is stored:

| What | Why | For how long |
|---|---|---|
| Clerk's cookies, or a sign-in token | Keeping you signed in | Until you sign out or it runs out |
| Display choices, such as light or dark | Showing the site the way you left it | Until you clear them |
| A trip you started on the homepage, and votes on an invite | So nothing is lost when you sign up | Up to seven days for the trip |
| Copies of your trips | Reading them offline | Until you sign out |
| Expenses you added offline | Sending them when you're back online | Until they are sent, or you delete your account |
| Your answer about clips | So you're asked once | Until you change it |
| Cookies from YouTube, TikTok or Instagram | Set by them when a clip plays | They decide |

Cloudflare may use a cookie for its check when you start as a guest.

## Your location

Gadaboo asks for it only when you use something nearby, and your browser or phone asks you first. It is rounded to about 100 metres before it is sent, and the app's own request log leaves it out.

## Booking links

Links to booking sites open on those sites, with the search filled in: cities, dates and group size. If this site earns a commission from a link, a line beside it says so. Clicks are counted by day, site and trip, never by person.

## How long things are kept

- **Your account** stays until you delete it.
- **Trips** stay until an owner deletes them. That removes the trip for everyone on it, along with its files.
- **Guest accounts** are deleted after 30 days without a visit, with the trips only they are on.
- **Request logs** include IP addresses and are kept for as long as the hosting service's log settings say.
- **A deleted account** leaves a scrambled code and a date, so an old sign-in can't bring it back.
- **Backups** of the database are made daily and thinned out over time. Something you deleted can remain in one for up to about 12 months.

## Your rights and choices

You can:

- **See and correct** most of it yourself, on your trips and your [account page](/me).
- **Take back a yes** under Privacy choices on your [account page](/me): stop clips playing and delete your food notes. Location, camera, microphone and push are switched off in your browser's or phone's settings.
- **Turn off emails** on the same page, one kind at a time.
- **Delete your account** on your [account page](/me#delete). Trips only you are on go with it, and so do your votes, comments, chat messages and photos, private packing lists and private documents everywhere. On other trips, what else you added for the group stays without your name, except where someone typed it or it is inside a forwarded email, and your part of the expenses stays under "Former member" so the sums still work. If your sign-in at Clerk can't be removed at the same moment, the page tells you, and we remove it when you ask.
- **Ask for a copy** of your information in a form you can take elsewhere, ask what is kept, ask for a mistake to be fixed, or object to a use.

${PRIVATELY} We'll answer within 30 days. We may first need to check that it's you. Asking is free, and nothing gets worse for you because you asked.

If you aren't happy with the answer, you can complain to the [Privacy Commissioner of Canada](https://www.priv.gc.ca/en/), in Quebec to the [Commission d'accès à l'information](https://www.cai.gouv.qc.ca/), or where you live to your own [EU](https://www.edpb.europa.eu/about-edpb/about-edpb/members_en) or [UK](https://ico.org.uk/make-a-complaint/) authority.

## Age

Gadaboo is for people ${MIN_AGE} and over, and asks for that when you start. If you think someone younger has an account, tell us and it will be deleted. A parent can be on a trip and add a child as a traveller by first name; please don't add more about them than the trip needs.

## Keeping it safe

Connections are encrypted, access to a trip is checked on every request, uploaded files open only through links that run out, and backups are private. If something goes wrong that could seriously harm you, we'll tell you and the authorities as the law requires.

## Changes

The date on this page is the date of the version in force. If it changes in a way that matters, you'll be asked to read it again before you carry on, and it will be on the [changelog](/changelog).
`, TERMS_VERSION);

export const TERMS = page("/terms", "Terms", "The plain-language terms for using Gadaboo: what it is for, what to check yourself, and what isn't allowed.", `
Gadaboo is a free tool for planning trips with other people. You agree to this page when you start as a guest or make an account.${OPERATOR ? ` It is an agreement between you and ${OPERATOR}, who runs Gadaboo.` : ""}

## Who can use it

You have to be ${MIN_AGE} or over. If the law where you live asks for a parent's permission at your age, you need that too.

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

Only add things you have the right to share. That includes other people's details: ask before you put a friend's booking, passport or phone number on a trip.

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

If these terms change in a way that matters, you'll be asked to agree again before you carry on. The date on this page is the date of the version in force. You can stop using Gadaboo and delete your account at any time. For questions, see [support](/support).
`, TERMS_VERSION);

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

### I want to delete my account, or get a copy of my data

Delete your account from your [account page](/me). For a copy of your data, write to us as above; the [privacy policy](/privacy) says how it works.

### I want to delete a trip

An owner can do it from My trips, in the menu on the trip's card. It goes for everyone on the trip and can't be undone. To put a trip away and keep it, archive it instead.

## Security problems

Please report these privately, with **Report a vulnerability** on the [repository's security page](${REPO_URL}/security), not in a public issue.

## More help

The [quick guide](/guide) walks through the app in about four minutes. [Privacy](/privacy) says what is kept and how to remove it.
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
Both are web apps for planning a trip with other people. We make Gadaboo, so read this knowing that. What it says about Agoroam comes from agoroam.com, [its homepage summary](https://agoroam.com/index.md) and [its pricing page](https://agoroam.com/pricing), read on December 25, 2026, and from trying its free plan the day before. Details may have changed since, so check there before you decide.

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
| Expenses | Any currency, split by item from a receipt, fewest payments to settle | Unlimited on every plan, any currency, five ways to split, several payers, CSV export |
| Packing lists | A shared list and a private one | Shared and private lists, suggested by AI |
| Trip documents | Each seen by everyone or the people picked | Read when you upload them, each seen by the people picked |
| Voting | Yes or no on ideas, areas and hotels, with three must dos a city and one veto a trip on ideas | Like, dislike, super like and veto on a deck of 18 cards |
| Visa and entry checks | On every route: checked by hand with sources for Canadian passports, from an open dataset for others | Not mentioned on the pages we read |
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
| Splitting a receipt by item | Yes |
| A day plan made from the group's votes | Yes |
| Veto | Yes |
| Voting deadline | Yes |

## Which to choose

For a long weekend in one city with a group that wants to be handed a plan, try Agoroam. For two weeks across four countries, try Gadaboo. Both can be tried without paying.

Agoroam is a name belonging to its owners. We aren't connected with them. If something here is wrong, [tell us](/support) and we'll fix it.
`);
