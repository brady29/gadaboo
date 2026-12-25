# The Gadaboo agent page

Approved 24 December 2026. The look, sizes and wording are in the clickable mockup, [docs/redesign/agent-page.html](../../redesign/agent-page.html).

## Why

The agent lives in a drawer with one endless conversation per trip and takes one photo at a time. Members want a full page to work in, like a chat app: separate chats, quick switching between trips, and files dropped into the conversation.

## What it does

- **A page of its own** at `/trips/:tripId/agent/:chatId`, so refresh and Back work. `/trips/:tripId/agent` opens the trip's latest chat. The drawer stays for quick questions; its expand button opens the same chat on the page.
- **One menu, not two.** On this page the black menu becomes the chat list: Back to the trip, New chat, then every trip with its chats under it, and the account. On a phone it slides in.
- **Many private chats per trip.** A chat is named from its first question; rename or delete it from its ⋯ menu. The conversation a member has today becomes their first chat. A new chat nobody wrote in is never kept.
- **Trips** switch from the list or from the trip's name in the header, into that trip's latest chat. A chat belongs to one trip, so a change can't land on another.
- **Files.** Up to 3 photos or PDFs a message, 10 MB each (15 MB together, as in the Inbox), by button, drop or paste. They stay in the chat, only the member who sent them can open them, and deleting the chat deletes them. Files can be sent without words. A follow-up or "Try again" still sees the last files sent. A ticket or hotel booking in one is offered with Save as booking.
- **Answers** sit on the page without a bubble, with bold, lists and links; "Checked N things" folds; Copy, Try again, and Stop while answering.
- **Changes** keep their cards: before and after, Undo, approve or dismiss, and Show in the plan.
- **How it changes things** is a choice in the message box: "Makes small changes" or "Asks before changes".
- **The plan** at the right (320 px, closable) lists dates, people and stops with nights and whether a hotel is booked. Stops this chat changed are yellow until undone.
- Voice, viewers' suggestions, sources, map chips, the daily limit and the demo's block stay as they are.

Not in this change: sharing a chat, searching chats, chats across trips, answers that carry on after you leave the page.

## Approaches

1. **More threads of the kind we have** (picked). A chat is another `AssistantThread` node. The current one keeps its id and becomes the first chat, so nothing is migrated and an older web build keeps working.
2. Chats and messages as their own nodes. Better for search and very long chats, but needs a migration and rewrites every place that reads a thread.
3. Keep chats in the browser. Quick, but they'd be missing on the member's other devices.

## My calls

- A chat's stored id always contains the trip and the member, so no request can name someone else's chat. The web makes the id of a new chat, and the API stores it on the first question.
- An older request without a chat id means the trip's latest chat.
- An `Upload` that belongs to a chat carries that chat's id. That makes it private to its sender and findable when the chat is deleted.
- Try again replaces the last question and answer. It isn't offered when that answer changed the plan or offered a booking, since asking again could do it twice.
- Deleting a chat while it is answering wins: the answer is not saved.
- Formatting is asked for only in the private conversation. Trip chat shows plain text.
