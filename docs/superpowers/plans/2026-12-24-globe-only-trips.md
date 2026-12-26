# Globe-only trips: implementation plan

**Goal:** one way to make a trip (the globe), with planning under way before sign-up finishes.
**Spec:** `docs/superpowers/specs/2026-12-24-globe-only-trips-design.md`
**Execution:** native, test first, one commit per task.

## Review focus

- Signing up while the plan is being written: the plan finishes on the account's trip.
- Signing up before the early start has answered: one trip, not two.
- Going back and changing an answer after planning started: the old trip is replaced.
- Guests off or over the limit: the trip is still made after sign-up.
- Signing in to an account that already has trips: the new trip still arrives.

## Tasks

1. **API: a run follows a claimed guest.** `claimGuest` stamps `claimedFrom`/`claimedBy` on the guest's trips; `members.as(member, { successor })` re-sends a refused request as the successor; the setup service passes it and re-points `createdBy` at the end. Test: claim during a run held open by a fake planner (`apps/api/test/guests.test.ts`).
2. **Comfort.** `SignupDraft.style`; `ComfortField`; `SIGNUP_STEPS` 6; `stepProgress`; a place is required. Tests: `signup-draft.test.ts`, `welcome.test.tsx`.
3. **Early start.** `lib/early-trip.ts`: `startEarlyTrip`, `takeEarlyTrip`; the welcome starts it; My trips claims it. Tests: `early-trip.test.ts`.
4. **Signed in.** `components/plan-trip.tsx` at `/new`; links from My trips and `/start`.
5. **Delete** `components/new-trip.tsx` and what only it used in `lib/new-trip.ts`.
6. **Docs and end-to-end tests**, then every check in `CLAUDE.md`.
