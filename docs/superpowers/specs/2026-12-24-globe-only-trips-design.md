# Making a trip on the globe, and only there

**Why.** A new account shouldn't meet a second form after answering the welcome page. By the time someone lands in the app, their trip should already be in the making.

## What it does

- The welcome page's globe questions are the only way to make a trip: from, where to, when, who, **comfort**, then (signed out) the account.
- Comfort is four sliders (flights, where you sleep, food, activities), starting in the middle, with the rough daily cost under them.
- A place is required to go on from "where to". Everything else has a default.
- Finishing comfort while signed out starts the trip at once, under a guest account this device holds without signing in to it. Signing up claims that guest, and the person lands on the plan in progress.
- When guests are off, over their limit or the start fails, the trip is made straight after sign-up from the saved answers, as before.
- Signed in, `/new` asks the same questions without the account step. Starting from a link or a screenshot opens it with the cities filled in.
- The five-step form is deleted. The trip is named from its places; interests and pace come from the taste quiz; the budget is "not sure yet" until set on the route.

## Constraints

- Claiming a guest deletes them. A plan being written for the guest carries on as the account that claimed them.
- Changing answers after planning started replaces the trip rather than leaving two.
- The existing guest limits (new guests per address, plans per day, daily spend) are the cap on plans nobody signs up for.

## Approaches

1. **Plan after comfort, as a held guest (picked).** Ready soonest; costs a plan for people who never sign up.
2. Plan at sign-up. No wasted plans, but more waiting. Kept as the fallback.
3. Keep the old form's extra questions (budget, interests, must-dos) on the globe. Longer; turned down.
