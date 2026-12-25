# Agent Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the Gadaboo agent a full page with many private chats per trip, trip switching, file uploads and the plan beside it.

**Architecture:** A chat is an `AssistantThread` node; its node id is `tripId:userId` for the first chat (key `main`) and `tripId:userId:key` for the rest. The web keeps one hook for asking and one set of cards and one message box, used by both the drawer and the page.

**Tech Stack:** Fastify, FalkorDB and Neo4j, zod contracts, Next 16, React 19, TanStack Query, Tailwind 4, vitest, Playwright.

**Spec:** docs/superpowers/specs/2026-12-24-agent-page-design.md

## Global Constraints

- Every query runs on FalkorDB and Neo4j; both schema files change together.
- 3 files a message, 10 MB each, 15 MB together, PDFs up to 20 pages.
- Menu 272 px, conversation at most 720 px, plan 320 px; the plan overlays below 1100 px; touch targets 44 px on phones.
- Colours come from the tokens in `globals.css`; words follow the mockup.
- README, docs/operations.md and `.env.example` are updated where behaviour changes.

## Review Focus

1. Another member (or the trip's owner) opens a chat's file or guesses its chat id: 404 or an empty chat, never the contents. (Tasks 1, 2)
2. A chat is deleted while its answer streams: it stays deleted, files included. (Task 2)
3. Try again after an answer that changed the plan: refused, so nothing is done twice. (Task 1)
4. A guest with several chats signs up to an account that has chats on the same trip: every chat and file moves. (Task 2)
5. A half-streamed `**bold` or an answer with HTML in it: shown as text, nothing breaks. (Task 3)

### Task 1: Many chats per trip (API)

**Files:** `packages/contracts/src/assistant.ts`; `apps/api/src/repositories/assistant.ts` and `cypher/assistant/*`; `services/assistant/{service,changes}.ts`; `routes/assistant.ts`; test `apps/api/test/assistant-chats.test.ts`

**Interfaces produced**
- Contracts: `AgentChat {id, tripId, title, updatedAt}`, `AgentChatList {chats}`, `CHAT_ID` regex, `FIRST_CHAT = "main"`, `renameChatBody`, `AssistantThread.chatId/title`, ask body `chatId?`, `retry?`, `canRetry(turn)`.
- `GET /assistant/chats`, `GET /trips/:id/assistant?chat=`, `PATCH|DELETE /trips/:id/assistant/chats/:chatId`.
- Repository: `chats(userId)`, `latest(userId, tripId)`, `get`, `save(userId, tripId, key, turns, {title?, touch?})`, `rename`, `remove`, `holding(userId, tripId, test)`.

- [ ] Tests: two chats keep separate turns and history; the old conversation is chat `main`; list is newest first, names come from the first question, empty chats are absent; rename and delete; another member sees neither; no id means the latest chat; a card is applied in whichever chat holds it; retry replaces the last pair and is refused after a change.
- [ ] See them fail, implement, see them pass with the existing `assistant*`, `chat`, `mcp` and `guests` tests. Commit.

### Task 2: Files in a chat (API)

**Files:** `packages/contracts/src/{assistant,uploads}.ts`; `services/uploads/{multipart,storage}.ts`; `repositories/uploads.ts`, `cypher/uploads/*`, `cypher/guests/*`; `services/guests/service.ts`; `routes/{assistant,files}.ts`; both schemas; test `apps/api/test/assistant-files.test.ts`

**Interfaces produced:** `AGENT_UPLOAD` rule; `AssistantAttachment {fileId, name, kind: "image"|"pdf", bytes}` on `AssistantTurn.attachments`; `FileStore.read(file)`, `FileStore.removeChat(chatNodeId)`; `StoredUpload.chatId`.

- [ ] Tests: photo plus PDF reach the model and are kept on the turn; files alone are a question; the sender opens them and the trip's owner gets 404; a fourth file is refused; a follow-up and a retry send them again; a PDF booking is offered; deleting the chat deletes the files; deleting mid-answer keeps nothing; a guest's chats and files move to the account.
- [ ] See them fail, implement, see them pass. Commit.

### Task 3: Web logic

**Files:** `apps/web/src/lib/{answer-text,agent-files,agent-chats,plan-line,use-agent-chat}.ts` with tests; `query-keys.ts`, `assistant-actions.ts`, `pending-answer.ts`, `voice.ts`

- [ ] Tests: `parseAnswer` (bold, bullets, numbers, links, line breaks, half-streamed bold, HTML as text, `javascript:` links); `addFiles` (type, size, count, total); `groupChats`; `changedStops`; a card's new state reaches every cached chat of its trip.
- [ ] See them fail, implement, see them pass. Commit.

### Task 4: The page and the drawer

**Files:** `apps/web/src/components/agent/{cards,answer,composer,chat-menu,plan-panel,agent-page}.tsx`; `app/trips/[tripId]/agent/[[...chat]]/page.tsx`; `assistant-panel.tsx`, `app-shell.tsx`; e2e `agent.spec.ts` with a scripted model

- [ ] Component tests for the message box and the chat menu; e2e for ask, new chat, rename, delete, trip switch, attach, refresh and phone.
- [ ] Implement, matching the mockup. Commit.

### Task 5: Docs and the full check

- [ ] README, operations, user guide. Lint, typecheck, all tests on FalkorDB, the query tests on Neo4j, e2e, and a look at the page in day and night at 1440, 1024 and 390. Review. Commit.
