# Trip Home: what matters now

Approved 24 December 2026.

## Why

Home is the page a Trip opens on. In 344 simulated scenarios on the running app (18 questions a traveller asks, five stages of a trip, owner/editor/viewer, phone and laptop), 12% found the answer on the first screen and 33% anywhere on Home. During the trip it was 9% and 18%. Home looks the same the day before the flight as on the day the trip was made. The questions, and the stages they matter at, are our own judgement, not user research.

## Goal

At least 80% of the most important scenarios (importance 3) answered on the first screen, from 7%, measured by the same script on the built page.

Not goals: changing the menu, the Route page or the API. Failure would be losing anything Home can do today.

## Design

- **Stage**, from the dates and bookings: `planning`; `booking` (something booked, held or chosen, or 90 days or less to go); `soon` (7 days or less); `on` (from the day the group sets off to the day it is home); `after`. A Trip with no Stops is `planning`.
- **Header:** when it departs and gets home, the countdown (or "Day 8 of 40", or how long ago it ended), cost per person, group size.
- **Next up:** at most three things for this Member, one per kind: fix, book, vote, to-do, Inbox, invite, settle up. Ranked by stage. Viewers never see fix, book, Inbox or invite.
- **Stage card**, above Next up: today's tickets, tonight's hotel and plans when `on`; the first ticket when `soon`; who pays whom when `after`.
- **Page tiles** with a live line each: Itinerary, Today, To-dos, Bookings, Expenses, Guides.
- **Route card:** cities and the strip first, then a smaller line map.
- **All routes** folds to one line outside `planning`.
- **People** keeps members and invites. Kind of trip, group size, home city, offline and archive fold into **Trip settings** (owners). Offline sits outside the fold when `soon` or `on`, and for everyone who isn't an owner.

## Approaches

1. **One page that ranks by stage (picked).** Same address and menu, existing data.
2. Tabs for plan, book, go. Clear, but hides answers behind taps, which is today's problem.
3. Reorder the current page only. Cheapest, but it still can't say what needs doing.

## Left to the builder

Exact ranking numbers, spacing and copy, within `GLOSSARY.md`. A query that fails drops its own line and never blocks the page; "all caught up" shows only when every answer arrived.
