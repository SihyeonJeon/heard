# Heard

Five dishes, one oven, and all of it has to be hot at seven.

Heard is a shared ticket rail for a home kitchen with more than one cook. Paste your recipe links and it works back from the minute you eat: one timetable for the oven shelves and the hob rings, and each cook's next job on their own phone. When someone says "potatoes need twenty more", or taps it, every phone re-times in one update.

**Live:** https://amicable-parrot-161.convex.site

**Demo (81 seconds):** https://youtu.be/YbUamMpm2VU

![Three phones cooking a Sunday roast: the oven, the hob and the ticket that is due](docs/first-screen.png)

## Try it

1. Open the live app. Three phones are cooking a Sunday roast on a fast clock.
2. On "Your phone" press **More time** on the roast potatoes, then **+20**. All three phones move to 7:20.
3. Press **Plan your dinner**, add the sample roast or paste a recipe link, and share the kitchen link with a second phone.

The build log, the measurements and the partner evidence are in [hackathon.md](hackathon.md).

## Run it yourself

Node 24 and npm.

```bash
npm ci
npm test          # 59 tests, no keys needed
npx convex dev    # in one shell
npm run dev       # in a second shell
```

The sample dinner, the timetable and pasted recipe text run without any keys. Three variables on the Convex deployment turn on the rest:

| Variable | Used for |
|---|---|
| `FIRECRAWL_API_KEY` | reading a recipe page from its link |
| `ASSEMBLYAI_API_KEY` | the one-minute token for speech to text |
| `SENTRY_DSN` | backend events; `VITE_SENTRY_DSN` at build time for browser errors |

`npm run deploy` builds the pages and deploys them with the functions to one Convex deployment.

## Where things are

| Path | What it holds |
|---|---|
| `convex/engine.ts` | the timetable: shelves, temperatures, rings, cooks, worked back from the serving minute |
| `convex/plan.ts`, `convex/calls.ts`, `src/data/transitions.ts` | a call and the new timetable in one mutation |
| `convex/tickets.ts` | tickets as scheduled functions, and taking a ticket |
| `convex/firecrawl.ts`, `src/recipe.ts` | reading a recipe and finding its times and temperatures |
| `src/voice/` | the microphone stream and the reading of spoken calls |
| `tests/` | the worked dinners, minute by minute |

MIT licence. Font and package notices are in `public/`.
