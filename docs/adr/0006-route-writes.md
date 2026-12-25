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
`view` builds the Route view for a Member.

An endpoint reads the request, builds the write, calls `apply` and passes on the view. It leaves the body unchecked,
because someone who isn't on the Trip must be told "not found" before anything about the body.

The order of a kind's own checks and its version check differs by kind, and stays as each handler had it. The browser
and Member actions try again only on a conflict, so a 409 must not turn into a 400.

The kinds move one group at a time. Routes, Stops and nights came first. Legs, Stays and plans follow, then Member
actions call the module directly.

## Consequences

- URLs, bodies, answers and status codes stay the same.
- A Member action used to be safe because it went through the route a browser calls. Now the module carries the checks
  itself, and `test/route-edits.test.ts` proves that the HTTP path and the direct path refuse the same things with the
  same code.
- `test/route-view-parity.test.ts` holds the Preview to the server's answer on both paths.
- A new kind of Route write needs its own case in the module and in both tests.
- Member actions still call the API in-process for Ideas, Areas, hotels, expenses and Trip settings. Those are not Route
  edits.
