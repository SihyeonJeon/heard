# Hackathon log

- **Project:** Heard
- **Event:** Build Break
- **What it does:** Heard works back from dinner time to schedule dishes across ovens, hob rings and cooks, then updates every phone when a dish needs longer.
- **Live app:** not deployed
- **Repo:** https://github.com/SihyeonJeon/heard
- **Frontend:** Convex static hosting
- **Convex deployment:** not deployed
- **Components:** @convex-dev/static-hosting, @convex-dev/rate-limiter, @convex-dev/presence, @convex-dev/aggregate
- **Partner stack:** convex, firecrawl, assemblyai, sentry
- **Convex features:** schema, indexes, reactive queries, mutations, actions, scheduled functions, crons
- **Auth:** none
- **AI models:** assemblyai-stt-3-7-realtime-agent
- **Started:** 2026-12-30T11:20:05Z
- **Last updated:** 2026-12-30T11:48:38Z

## Partner evidence

- **Convex:** stores dinners, schedules tickets and commits each call with the revised timetable (`convex/schema.ts`, `convex/plan.ts`, `convex/calls.ts`, `convex/tickets.ts`)
- **Firecrawl:** reads recipe pages and checks extracted instructions against the page text (`convex/firecrawl.ts`, `src/recipe.ts`)
- **AssemblyAI:** transcribes a cook’s microphone stream after the cook starts listening (`convex/assemblyai.ts`, `src/voice/socket.ts`)
- **Sentry:** records browser errors, failed recipe reads, refused voice tokens and tickets that fire over five seconds late (`src/main.tsx`, `convex/sentry.ts`, `convex/tickets.ts`)

## Log

### 2026-12-30 - 93c5949

Built a five-dish Sunday roast and a kitchen that cooks can join by link. A cook can take a ticket, change a timer by voice or tap, and undo the last call. In a local test two cooks took the same ticket at once. One received the ticket and the other received the first cook’s ID. Convex mutations record each call and update the shared timetable together (`convex/dinners.ts`, `convex/tickets.ts`, `src/data/transitions.ts`).
