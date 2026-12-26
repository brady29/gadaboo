import type { PlanningGuide } from "./types";

/*
 * The public planning guides at /guides (not the quick guide to the app at /guide, nor the guides members write on a
 * trip). Advice only: no statistics, prices or first-hand claims, since nobody here ran a test to back them. Anything
 * said about Gadaboo must be something it does today.
 */

const g = (slug: string, title: string, description: string, markdown: string): PlanningGuide => ({
  slug,
  path: `/guides/${slug}`,
  topic: "Planning together",
  title,
  description,
  published: "2026-12-25",
  updated: "2026-12-25",
  markdown: markdown.trim(),
});

export const PLANNING_GUIDES: readonly PlanningGuide[] = [
  g("how-to-plan-a-group-trip", "How to plan a group trip, step by step", "The order to decide things in, who decides what, and what to settle before anyone books.", `
Group trips stall when everything is open at once. Settle things in an order where each answer narrows the next one, and give each step a date.

## Start with who and when

Ask for a firm yes or no by a set day. "Interested" isn't a yes. Dates come straight after, because they decide who can really come and what flights cost.

Ask each person for the dates they can't do, not the dates they can. A short list of clashes is easier to compare than eight calendars.

## Agree on a money range before a place

Have everyone send one person a private upper limit for the whole trip, flights included. Plan to the lowest limit, or say openly that some parts are optional. Finding out after the hotel is booked is how people drop out. There is more on this in [setting a budget everyone can live with](/guides/group-trip-budget).

## Choose the place from a short list

Three options, one vote, one deadline. For each option write down the travel time, a rough daily cost, and the one reason to go. More than three and the vote splits.

## Draft the route, then argue about it

A bad draft gets better answers than a blank page. Put cities in order with nights in each and ask "what would you change?" Keep [the pace](/guides/how-many-nights-per-city) honest: every move uses up a good part of a day.

## Book in order of risk

- Whatever is on a fixed date: a festival, a match, a wedding.
- Long flights, once everyone has said yes in writing.
- Beds for the whole group in small towns or busy weeks.
- Trains and short flights between cities.
- Restaurants and tours that sell out.

## Leave gaps

Plan one thing a day that everyone does, and leave the rest open. People need an afternoon apart by about the fourth day, and a plan with room in it survives rain.

## Where Gadaboo fits

You give it places, dates and a group size, and it drafts a route with nights in each city, checks it for visa days and fixed dates, and collects ideas for the group to vote on. You can [start without the group](/) and invite them when there is something to look at.
`),
  g("group-trip-budget", "Set a group budget everyone can live with", "How to ask about money without embarrassing anyone, and plan so nobody is priced out.", `
Friends often have very different ideas of what a trip should cost, and nobody likes to say so first. Talk about it early, privately and in totals.

## Ask for a ceiling, in private

Send each person the same message: "What's the most you want this whole trip to cost you, flights included?" One person collects the answers and shares only the lowest figure, without a name.

## Talk in whole-trip totals

A nightly room price hides flights, food and the taxi at midnight. Work out one figure per person that covers:

- getting there and home
- beds
- food and drink
- getting around
- things to do
- a cushion for surprises

## Split the trip into shared and optional

Everyone pays for the shared part: the place to stay, the car, the groceries. The expensive dinner and the boat day are optional, announced early, with something free happening at the same time. Nobody should have to explain why they are skipping.

## Decide the split before booking

If rooms differ, say how before anyone picks one. Common ways are an even split, by room, or by bed. Couples sharing a room and one person alone in another is the case to settle out loud.

## Write down who pays the deposit

One person fronting everything is a loan. Pay people back within a few days, or have each person book their own part where the site allows it. See [splitting costs](/guides/splitting-group-travel-costs).

## In Gadaboo

A trip has a comfort style with separate levels for stays, food, activities and flights, and an estimate per person that changes as you move them. You can set a budget per person and see when the route goes over. The figures are rough estimates, there to compare options with rather than to hold anyone to. Each [city page](/places) shows what a day might cost at three levels.
`),
  g("splitting-group-travel-costs", "Splitting travel costs without the awkward maths", "What to record, how to handle different currencies and rooms, and how to settle up in few payments.", `
The arguments are rarely about the amount. They are about not knowing. Record things as they happen and most of the trouble goes away.

## Pick rules on day one

- What is shared: transport, groceries, group meals, the place to stay.
- What isn't: souvenirs, solo coffees, the spa.
- Drinks: decide whether the people who don't drink are paying for them.
- Whether small amounts are worth recording at all.

## Record who it was for, as well as who paid

"Dinner, paid by Sam, for six of us" can be split fairly. "Dinner, Sam" can't. Do it at the table, before the receipt goes missing.

## Keep the currency it was paid in

Write down the amount on the receipt in the local currency and convert later. Converting in your head at different rates is where the small errors come from.

## Settle in few payments

Work out each person's balance: what they paid minus their share. Then the people who owe pay the people who are owed, biggest amounts first. Eight people don't need everyone paying everyone.

A small example. Ana paid 90 for three people, Ben paid 30, Cleo paid nothing. The total is 120, so each share is 40. Ana is owed 50, Ben owes 10, Cleo owes 40. Two payments finish it.

## Agree when to settle

Before a long trip ends, or within a week of getting home. After that, people forget and reminders feel like nagging.

## In Gadaboo

Expenses take any currency, split between whoever you tick, and show the fewest payments to settle up. Gadaboo works out who owes whom, but it doesn't move money: you pay each other the way you normally would. You can try the split on [the homepage](/#try-it).
`),
  g("choose-dates-for-a-group-trip", "Pick dates when nobody's calendar matches", "A quick way to find a window for the trip, and what to do when there isn't one.", `
You are looking for the dates that lose the fewest people, not dates that are perfect for everyone.

## Fix the length first

Four nights and ten nights are different trips. Ask how much time off people will really use, and take the smaller answer.

## Collect clashes, not availability

Offer two or three windows. For each one, ask everyone for "yes", "no" or "only if I must". Give it three days. Silence counts as yes, and say so when you ask.

## Look at what the dates do to the trip

- School holidays and long weekends fill places up and push prices up.
- Public holidays at the destination can close shops, or make trains very hard to book.
- Weather can rule a month out for a beach and make it the best one for a city.
- Flying midweek often gives more choice than Friday to Sunday.

## Let people join for part of it

If two people can only do the second half, plan a route where the middle stop has a good airport. Put the thing everyone wants to do together on the days everyone is there.

## When no window works

Choose between fewer people now and everyone later, and decide it in one conversation. A trip for five that happens beats a trip for nine that doesn't.

## Then lock it

Say the dates back to the group in one message: first night away, last night away, and the latest everyone must be home. Overnight flights confuse people, so name the day you leave home too.

In Gadaboo that last date is **Home by**, and a route that runs past it gets a check.
`),
  g("how-many-nights-per-city", "How many nights should you spend in each city?", "A simple way to set the pace of a multi-stop route, and the signs that it is too tight.", `
Most first drafts have too many cities. Counting full days, rather than nights, shows it quickly.

## Count full days

Two nights somewhere gives you one full day. Three nights gives you two. The days you travel on are half days at best once you have packed, checked out, travelled and found the next bed.

## A place to start from

- One night: only to break a long journey.
- Two nights: a small town, or one big sight.
- Three nights: a city you want to see properly.
- Four or more: a big city, or a base for day trips.

Groups are slower than couples. Eight people take longer to leave a hotel, find a table and get on a train, so add a night where you would have cut one.

## Take day trips instead of moving

If two places are an hour or so apart, sleep in one and visit the other. You keep the room, and only the people who want to go have to go.

## Signs the route is too tight

- Two moves in three days.
- A flight on the same day as something with a start time.
- Every morning begins with checking out.
- The only free evening is the last one.

## Cut from the middle

People defend the first and last stops. The one to drop is usually the middle city nobody would name if you asked what they were looking forward to. Ask exactly that.

## In Gadaboo

Dates are worked out from the nights at each stop, so you can move a night from one city to another and see what it does to the rest of the trip, including any bookings that no longer fit.
`),
  g("group-decisions-voting", "Decide as a group without endless messages", "What to vote on, what to leave to one person, and how to run a vote that ends.", `
Chats are good for ideas and bad for decisions, because the loudest message is the last one. Move the decision somewhere it can be counted.

## Sort decisions into three piles

- **Everyone decides**: dates, budget, destination.
- **A vote decides**: neighbourhood, the big activities, the splurge dinner.
- **One person decides**: which train, which airport transfer, where to have lunch.

The third pile should be the biggest. Name the person, thank them, and don't reopen it.

## Run votes that end

Say what is being decided, list the options, and give a time it closes. Say what happens to people who don't vote. "Closes Sunday at 8, no vote means you're happy either way" works.

## Vote on real options

"Do we want culture or food?" gets shrugs. "Fado in a small bar, or the tile museum?" gets answers.

## Let one person hate something

A plain majority can leave the same two people unhappy every day. If someone is strongly against an idea, make it optional rather than cancelling it. Then check that everyone has at least one thing they picked on the plan.

## Splitting up is allowed

A group of eight almost never wants the same afternoon. Plan the shared parts, say where to meet for dinner, and let people go.

## In Gadaboo

Everyone on the trip votes ideas up or down, or marks one as a must do, and the list sorts itself. Viewers can vote too, so inviting someone doesn't mean handing them the whole plan.
`),
  g("where-to-stay-with-a-group", "Where to stay with a group", "One house or several rooms, how to choose the neighbourhood, and what to check before paying.", `
The place you sleep decides how much time you spend together and how much you spend getting around. Choose the neighbourhood first and the building second.

## One place or several rooms

A shared house or flat gives you a kitchen and somewhere to sit at midnight. It also gives you one bathroom queue, one set of keys and one person's name on the deposit.

Hotel rooms cost more thought up front, but people can come and go, cancel separately and sleep. For mixed ages or people who don't all know each other, rooms are usually kinder.

## Choose the neighbourhood by the evening

You can travel out in the morning when everyone is fresh. At 11 at night you want to walk home. Look at what is near the front door after dark, and how you get back from there.

## Check before paying

- Real beds against sofa beds, and who is sharing.
- How many bathrooms.
- Stairs, and whether there is a lift.
- Check-in time against your arrival time, and somewhere to leave bags.
- House rules on noise and visitors.
- The last day to cancel for free, and whether the name on the booking can change.

## Decide beds before you arrive

Agree who gets the good room by lot, by rotation between cities, or by paying more for it. Doing this at the door after a long flight goes badly.

## Hold, then confirm

Where free cancellation exists, hold a place while the group decides and write down the date it ends. Put that date somewhere everyone sees.

## In Gadaboo

Each city has areas to vote on, and each stop shows the hotels the group is looking at. The [city pages](/places) list neighbourhoods and what each is like. Booking happens on the hotel's or the booking site's own page.
`),
  g("booking-order-for-group-trips", "What to book first on a multi-city trip", "Which bookings fix your dates, which can wait, and how to keep the plan movable.", `
Every booking takes away some freedom. Book the things that would hurt most to miss, and keep the rest loose for as long as you can.

## Know what fixes the plan

A non-refundable flight fixes a day. An event ticket fixes a day and a city. A hotel with free cancellation fixes nothing until its deadline. Book the fixing things in the right order, because each one limits the next.

## A sensible order

- **Events on set dates.** The route has to bend around them.
- **Flights there and home.** Do both together when you can, so an open end doesn't get expensive.
- **Entry paperwork.** Some countries want a visa or online form before you fly, and names have to match passports.
- **Busy places.** Small towns, islands and holiday weeks, where a group's worth of beds runs out.
- **Travel between cities.** Seat reservations for a group are harder the later you leave them.
- **Everything else.**

## Get names and passports once

Ask everyone for the exact name on their passport and its expiry date, one time, and keep it somewhere private rather than in the chat. Some countries want months left on a passport after you leave, so check early enough to renew.

## Book together or apart

One booking keeps seats together, and it also means one change can affect everyone. Separate bookings on the same flight are safer when someone might drop out.

## Leave room between connections

A group moves at the speed of its slowest bag. If two tickets aren't on one booking, a missed connection is your problem, so leave a wide gap or stay the night.

## In Gadaboo

**Next to book** lists what is left in order of risk, with the reason for each, and a changed route shows which bookings no longer fit.
`),
  g("group-trip-with-different-tastes", "Plan a trip for people who want different things", "Early risers, museum people, eaters and nappers on one itinerary, without a compromise nobody likes.", `
The mistake is averaging. A day made of everyone's second choice pleases nobody. Take turns instead.

## Find out what each person came for

Ask one question: "What would make this trip worth it for you?" One answer each. Those go on the plan first, and everything else fills in around them.

## Give each day a lead

One person's pick shapes the day, and the others can join or not. Over a week everyone gets a turn, and nobody has to defend a museum for the third time.

## Plan by energy

- Early people take the morning market and bring back breakfast.
- The middle of the day is for the thing everyone does.
- Late people get the evening.

## Pair unlike things that are close together

A gallery next to a park, a hike that ends at a beach bar, a food market by the cathedral. People split for an hour and meet again without anyone crossing town.

## Say what is hard about it

If a walk is steep or a place has only one thing on the menu, write that beside the idea. People who say no early are easier to plan with than people who turn back halfway.

Ask about allergies, mobility and faith days privately and early, then plan for them quietly.

## Protect one meal a day

Whatever else happens, name one meal where everyone turns up. It is where the stories get swapped, and it makes the splitting up feel normal.

## In Gadaboo

A short taste quiz sorts ideas by what each person likes, votes show where the group agrees, and short comments are the place for "lots of stairs".
`),
  g("group-trip-roles", "Who does what: roles for a group trip", "Share the work so one person isn't running a travel agency for their friends.", `
One organiser doing everything ends in resentment on both sides. Small, named jobs work better than "let me know if you need help".

## Jobs worth giving away

- **Route keeper**: holds the current plan and says when it changes.
- **Money**: records shared costs and sends the settling-up at the end.
- **Beds**: finds the options and watches the cancellation dates.
- **Transport**: tickets, seats and the way from the airport.
- **Food**: a few bookings, plus a list for the nights without one.
- **Paperwork**: reminds people about passports, visas and insurance.

Six people, six jobs. With fewer, double up.

## Give the job and the decision

Whoever looks after beds chooses the hotel, inside the budget and neighbourhood the group agreed. If every choice comes back to the chat, the job hasn't really been given.

## Write the plan down once

There should be one place that is right. When a screenshot in the chat disagrees with it, the plan wins.

## Have a backup

Make sure two people can open every booking. Phones get lost, and the person with all the confirmations is always the one on the delayed flight.

## Say thank you

The person who spent evenings on this should not also carry the shared shopping. Buy them a drink.

## In Gadaboo

Members are owners, editors or viewers. Editors can change the route, and viewers vote and comment. To-dos can be given to a person, and confirmations sent to the trip's inbox end up where the group can find them.
`),
  g("group-trip-when-someone-drops-out", "What to do when someone drops out", "Refunds, shared rooms and a fair way to handle the gap, decided before you need it.", `
Somebody often drops out. It is much easier to be fair if you agreed what happens while everyone was still going.

## Agree this before the first booking

- Money already spent on your behalf is yours to cover, unless it can be refunded or someone takes your place.
- Shared costs that rise because you left are talked about, not assumed.
- After a set date, the group plans on you coming.

One message with those three lines is enough. Ask everyone to reply yes.

## When it happens

Find out what can be recovered before talking about who pays. Look at the cancellation terms for each booking, whether a name can be changed and what that costs, and whether the person's insurance covers the reason.

## Offer the place first

Someone's sibling or a friend who couldn't make the first dates may take the spot. Check the group is happy with them before you ask.

## Rework the shared costs

A house for eight is dearer for seven. The fair answer depends on when and why. Falling ill and changing your mind are different, and a group can treat them differently.

## Change the plan, not just the numbers

With one fewer you may need a smaller car, a different table or another room layout. Go through what is left to book before it is booked for the wrong number.

## Keep the door open

Say you'll miss them. People who are made to feel guilty don't come on the next one.

Insurance terms differ a lot, so read your own policy for what counts as a reason to cancel.

## In Gadaboo

An owner can remove a member from the trip. Changing the number of travellers updates the estimate.
`),
  g("group-trip-first-day", "Plan the first day of a group trip", "Arrivals at different times, keys, food and tired people: how to get the first evening right.", `
The first day sets the mood and has the least margin. Plan it more tightly than any other day, and expect less from it.

## List arrivals in one place

For each person: flight or train number, landing time, and how they are getting into town. Then find the longest gap. If it is more than a couple of hours, don't make everyone wait at the airport.

## Choose one meeting point

The place you are staying is best, if someone can get in. Otherwise pick a cafe close by that is open late enough. Send the address in the local script as well, for taxi drivers.

## Give the first person in a job

- pick up the keys
- find out how the hot water and wifi work
- buy water, fruit, coffee and something for breakfast

## Plan for bags

If you land before check-in, know where the bags go: the hotel desk, station lockers or a storage shop. Eight suitcases decide what you can do that afternoon.

## Keep the first evening easy

Dinner within walking distance, booked for a time that survives a one hour delay. No tickets, nothing with a start time, nothing that needs everyone awake.

## Send one message the night before

Address, how to get there, who has the keys, a phone number that works, and the dinner plan. Ask people to save it for when they have no signal.

## Start slowly the next day

Put the big sight on day two after lunch, or on day three. People who flew overnight will thank you.

## In Gadaboo

**Today** shows one whole day on a page, and **Save for offline** keeps the itinerary and bookings on a phone for the first hour without data.
`),
];
