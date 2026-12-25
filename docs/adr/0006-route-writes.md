# 0006. One server module makes every Route write, and the endpoints are adapters over it

**Status:** accepted, 2026-12-25

## Context

The browser has one way to make a Route edit. The server had 14 handlers, each with its own validation, version check
and live update. Member actions had to follow the same rules, so they signed a token and called those handlers
in-process. The answer didn't say which Stop or Leg was new, so its id came back through a side channel in the
repository.

Three ways out were weighed:

1. One module, with the endpoints as adapters over it. No client changes, and each kind of write moves in its own step.
2. One new endpoint that takes any Route write, retiring the 14. Fewer lines in the end, but the web, offline copies
   and the mobile shell would all have to change at once.
3. Keep the in-process calls and tidy Member actions. The rules stay in the handlers and get no easier to test.

## Decision

The first. `services/route-edits` checks and makes a Route write (`RouteWrite` in contracts). `apply` refuses the demo
account, checks the Member's role, checks the write with its endpoint's own schema, then runs the kind's own checks and
its version check. It makes the write, sends one live update and answers the Route view with the id of what it added.
Planning an Idea and taking it off again have no version check, because repeating them is safe. `view` builds the Route
view for a Member.

`record` is the one Route write with no role check. It marks a Stay booked once a booking is paid for. The booking has
already happened by then, whatever the buyer's role is now, so refusing it would only leave the Route wrong. Only the
booking settler may call it, after the provider's webhook is verified. A request handler must never call it.

An endpoint reads the request, builds the write, calls `apply` and passes on the view. It leaves the body unchecked,
because someone who isn't on the Trip must be told "not found" before anything about the body.

The order of a kind's own checks and its version check differs by kind, and stays as each handler had it. The browser
and Member actions try again only on a conflict, so a 409 must not turn into a 400.

The kinds moved one group at a time: Routes, Stops and nights, then Legs, Stays and plans. All 14 are in the module.
Member actions still reach it through the endpoints. Calling it directly is the next step.

Making, copying and deleting a whole Route are not Route writes, and stay outside the module.

## Consequences

- URLs, bodies, answers and status codes stay the same.
- A Member action is safe today because it goes through the route a browser calls. Now the module carries the checks
  itself, so a direct call is as safe. `test/route-edits.test.ts` sends one write of each kind down the HTTP path and
  the direct path, and proves that both refuse a viewer, a stranger and, for a kind that takes one, a stale version
  with the same status, code and message.
- `test/route-writes-unit.test.ts` reads the source. It fails when anything outside the module calls a Route write on
  the repository, or when anything but the booking settler calls `record`.
- `test/route-view-parity.test.ts` holds the Preview to the server's answer on both paths.
- A new kind of Route write needs its own case in the module and in `route-edits.test.ts` and
  `route-view-parity.test.ts`. A new write on the repository goes in the list in `route-writes-unit.test.ts`.
- Member actions will keep calling the API in-process for Ideas, Areas, hotels, expenses and Trip settings. Those are
  not Route edits.
