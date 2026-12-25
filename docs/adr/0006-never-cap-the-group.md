# 0006. Never cap the group; if we charge, charge the organiser for extras

**Status:** accepted, 2026-12-25

## Context

Gadaboo is free, and running it costs money: the AI, the database, storage, place lookups. If that has to be paid for one
day, there are a few usual ways. A limit on how many people can join a free trip, a price per person, or a paywall in
front of something the group already uses all charge at the moment a friend is being asked to join.

That is the moment the product depends on. A trip planned by one person is a list; it becomes useful when the others vote,
add and pay each other back there. A friend who meets a price or a "this trip is full" goes back to the group chat, and
the organiser follows.

## Decision

- The number of people on a trip is never capped for money, and joining, voting, commenting, reading the plan and settling
  up are never charged for.
- If we charge, the organiser pays, once or by subscription, for extras on top (more AI planning, say). Everyone on that
  trip gets the benefit, whoever paid.
- Limits that protect the service stay: AI allowances per person per day, rate limits, storage per trip. They are about
  abuse and cost, they say so, and they aren't there to sell an upgrade.
- What a group has put in stays readable and exportable whether or not anyone pays.

## Consequences

- Income depends on organisers and on booking links (see the affiliate section of `docs/operations.md`), not on group size.
- A big group costs more to run than it could ever bring in. The daily AI budget is what bounds that.
- A new feature that costs money per person has to fit an allowance or be an organiser's extra; it can't be a per-seat fee.
- No billing exists yet. Building it needs its own decision.
