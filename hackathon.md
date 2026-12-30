# Hackathon log

- **Project:** Heard
- **Event:** Build Break
- **What it does:** Five dishes, one oven, and all of it has to be hot at seven. Anyone who has cooked a roast with family knows how it goes: the potatoes need twenty more minutes, nobody tells whoever is making the gravy, and dinner lands late with half of it cold. Heard is the kitchen's shared ticket rail. Paste your recipe links: it reads each recipe's own times and temperatures, works back from the minute you eat, and puts every cook's next job on their phone. Say "potatoes need twenty more", or tap it, and every phone re-times in one update: the Yorkshire puddings go in later, the gravy starts later, dinner moves to 7:20, and the chicken is told to wait under foil. After dinner the kitchen keeps the minutes it measured and shows them beside the recipe's minutes next time.
- **Live app:** https://amicable-parrot-161.convex.site
- **Repo:** https://github.com/SihyeonJeon/heard
- **Demo video:** https://youtu.be/YbUamMpm2VU (81 seconds, recorded on the live app)
- **Frontend:** Convex static hosting (`@convex-dev/static-hosting`), same deployment
- **Convex deployment:** https://amicable-parrot-161.convex.cloud
- **Components:** @convex-dev/static-hosting, @convex-dev/rate-limiter, @convex-dev/presence, @convex-dev/aggregate
- **Partner stack:** convex, firecrawl, assemblyai, sentry
- **Convex features:** schema, indexes, reactive queries, mutations, actions, internal functions, scheduled functions, crons, components
- **Auth:** none. A kitchen opens with its random link, and every function checks that the dinner, dish, ticket and cook it is given belong to that kitchen
- **AI models:** assemblyai-stt-3-7-realtime-agent (speech to text). The timetable, the oven clashes and the reading of spoken calls are plain code with tests
- **Started:** 2026-12-30T11:20:05Z
- **Last updated:** 2026-12-30T14:14:00Z

## What is new here

Dinner timers make a plan. Heard keeps the plan true while people cook.

- **One call, every phone.** A call and the new timetable are written in one Convex mutation, so no phone ever shows the call without the new times.
- **One oven, checked by code.** Two dishes share the oven only within 10°C. A dish with no place is named with the minutes it clashes for, and one press shares the oven at the higher temperature.
- **One ticket, one cook.** Two phones that take the same job at the same moment get one winner; the other is told who has it.
- **The recipe's own words.** Each time and temperature on a ticket is marked inside the recipe sentence it was read from. Ticket text comes from the recipe page and from fixed templates in code.
- **The kitchen remembers.** Minutes measured from in to out are kept for the kitchen and shown beside the recipe's minutes next time.

## Review it in two minutes

1. Open the live app. Three phones are cooking a Sunday roast on a fast clock, one dinner minute every five seconds. Sam's ticket turns yellow about 17 seconds in, yours about 32 seconds in.
2. On "Your phone" press **More time** on the roast potatoes, then **+20**. All three phones move to 7:20 and the chicken is told to wait 20 minutes.
3. Press **Plan your dinner**, type a name, then press **Add a sample Sunday roast**. The timetable names the clash: the Yorkshire puddings want 230°C while the oven is at 200°C for the potatoes. **Share at 230°C** clears it. Paste any recipe link and press **Read recipe** to add a dish of your own.
4. Press **Start cooking**, open the kitchen link on a second device and take the same ticket on both.
5. Back on the first page, press **Listen at the pass** and say "potatoes need twenty more".

Short on time? Read `convex/engine.ts`, `convex/tickets.ts` and `src/data/transitions.ts`.

## Measured

On the live deployment at commit a33c92a, 2026-12-30. The scripts drive the deployed functions through the Convex client and the deployed pages through Chrome.

| Check | Setting | Result |
|---|---|---|
| A call reaches a second phone | 10 runs; one client sends "+20" for the potatoes, a second client holds the dinner's subscription | new serving time on the second client a median 501 ms after the call was sent (495 to 527 ms) |
| Tickets fire at their minute | two dinners of 12 one-minute dishes, 24 scheduled tickets | fired 8 to 80 ms after the planned time |
| One ticket, one cook | two clients take the same ticket in one `Promise.all` | one got the ticket; the other got the holder's id |
| First visit | Chrome at 390 × 844, nothing pressed | first ticket on screen 2.4 s after load; page width 390; "Dinner is served" 167 s after load with every ticket done |
| Recipe links | RecipeTin Eats roast chicken, BBC Good Food Yorkshire puddings and roast potatoes | 5, 2 and 6 steps; the first card was on screen 1.4 s after **Read recipe**; four clash cards, three after **Share at 200°C** |
| A page with no recipe | `https://example.com/` | "That page could not be read. Paste the recipe text below." and one Sentry event "Recipe read failed" tagged with the dinner id |
| Voice | Chrome with a recording as its microphone: 14 calls in a synthetic voice over a recording of cooking, speech 10 dB above the noise | all 14 calls came back word for word; "Potatoes need twenty more" put 7:20 on screen under 2 s after the last word |
| Voice token | Convex action `assemblyai.token` | 457 ms |
| Tests | `npm test` from a fresh clone, no keys | 59 passed, among them six worked dinners with every minute asserted |

## Partner evidence

- **Convex:** thirteen tables with indexes; one reactive query feeds every phone; the call, the re-plan and the tickets are one transaction; each ticket is a scheduled function that fires at its minute; a cron deletes old sample dinners every five minutes; four components (`convex/schema.ts`, `convex/plan.ts`, `convex/calls.ts`, `convex/tickets.ts`, `convex/crons.ts`, `convex/convex.config.ts`)
- **Firecrawl:** a Convex action scrapes the recipe page and reads its recipe data; where a page has none, Firecrawl's JSON extraction is asked for the instruction sentences and each is kept only when it is found in the page text (`convex/firecrawl.ts`, `src/recipe.ts`)
- **AssemblyAI:** a Convex action makes a one-minute token and the browser streams the microphone to the realtime API with the dinner's dish and cook names as key terms (`convex/assemblyai.ts`, `src/voice/socket.ts`, `src/voice/resolve.ts`)
- **Sentry:** browser errors, and from the backend a failed recipe read, a refused voice token and any ticket that fires more than five seconds late, each tagged with the dinner id and carrying no names, recipe text or kitchen links (`src/main.tsx`, `convex/sentry.ts`, `convex/tickets.ts`)

## Log

### 2026-12-30 11:20Z · eac0018

The timetable engine, alone and tested first. It works back from the serving minute: steps of a dish run back to back, the oven holds as many dishes as it has shelves, two dishes share it only within 10°C, one cook has one hands-on job at a time. The five-dish roast is a fixture with every minute written down, and so is "potatoes need twenty more" forty minutes before serving.

### 2026-12-30 11:48Z · 93c5949

Built the five-dish Sunday roast and a kitchen that cooks can join by link. A cook can take a ticket, change a timer by voice or tap, and undo the last call. In a local test two cooks took the same ticket at once. One received the ticket and the other received the first cook's ID. Convex mutations record each call and update the shared timetable together (`convex/dinners.ts`, `convex/tickets.ts`, `src/data/transitions.ts`).

### 2026-12-30 12:05Z · 34d4e7c

First read of a live recipe page: the Yorkshire pudding page came back as nine fragments and seven oven clashes. Recipe sentences are now grouped into jobs: every timed, unattended sentence is a step, and the sentences between them are one hands-on step. The same page now gives two steps, 15 minutes of batter and 25 minutes at 230°C. The sample also starts later in the dinner, so a visitor's first ticket comes due about half a minute after load.

### 2026-12-30 12:16Z · b2125ac

A visitor who only watches no longer delays the sample: a pretend cook covers an untaken ticket after four dinner minutes. A ticket in progress shows "until 6:38", then the minutes over.

### 2026-12-30 12:30Z · e70293f

Found by pressing Done early: the batter finished five minutes ahead, the bake moved forward to start at once, and after "+20" the puddings were told to wait 25 minutes. A dish that is between steps is now placed again on every re-plan, and a dish with a step running stays where it is. The same presses now keep the bake at 6:38 to 7:00 and move it to 6:58 to 7:20, with the chicken the only dish told to wait. Clash cards show one entry per pair of dishes; the three recipe pages went from six cards to four. The sample ends with every ticket done.

### 2026-12-30 12:42Z · a33c92a

Sentry showed one browser error from the live site: a tap that landed in the instant dinner was served raised "Dinner unavailable". The server now answers that tap with a refusal, checked on the live deployment with a tap sent after serving.

### 2026-12-30 12:46Z · deployed

Deployed to Convex with static hosting on the same deployment. The table under "Measured" was taken on this deployment.

### 2026-12-30 13:10Z · 2d184e7

Found with two browser windows in one kitchen on the live app, both pressing Heard on the same ticket in the same instant: the server gave the job to one cook, and the other phone said "Heard that, did nothing." The phone now names the holder: "Sam has this."

### 2026-12-30 13:29Z · 62e4fd1

Found while recording the live first screen at its real size: after **Heard**, the strip that names the job pushed the page down and **Done** sat under the "Listen at the pass" bar. The strip now floats over the oven, so the buttons stay where they were. Checked on the live deployment at 1280 and 390 wide by pressing at the drawn positions: Heard, Done and +20 each landed on their button, and the phone had not scrolled.
