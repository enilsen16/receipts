# Hackathon log

- **Project:** Receipts
- **Event:** Build Break
- **What it does:** Pulls the checkable claims out of pasted text, a link, a podcast/video clip, or a conversation recorded in the browser (transcribed by AssemblyAI), finds sources for each with Firecrawl, labels them with an LLM through AssemblyAI, and shows live which claims are supported, contested, or unsourced, with an optional vote-before-reveal room.
- **Live app:** https://jovial-opossum-708.convex.site
- **Repo:** https://github.com/enilsen16/receipts
- **Frontend:** Convex static hosting
- **Convex deployment:** https://jovial-opossum-708.convex.cloud
- **Components:** @convex-dev/static-hosting, @convex-dev/rate-limiter
- **Partner stack:** convex, firecrawl, assemblyai, supermemory, sentry
- **Convex features:** schema, indexes, queries, mutations, actions, scheduled functions, typed environment variables, static hosting
- **Auth:** none
- **AI models:** gemma-4-31b via the AssemblyAI LLM Gateway (active). Optional alternatives in code: an OpenAI-compatible key (default accounts/fireworks/models/deepseek-v4p1-flash-1214) or openai/gpt-4.1-mini via the Convex AI Gateway. Keyword matching is the fallback when no model answers.
- **Started:** 2026-12-27T23:20:44Z
- **Last updated:** 2026-12-28T04:59:59Z

## Partner evidence

- **Convex:** schema, live queries, mutations, actions, scheduled reveal, and static hosting for the frontend (`convex/convex.config.ts`, `convex/schema.ts`, `convex/rooms.ts`, `convex/claims.ts`, `convex/votes.ts`, `convex/pipeline.ts`)
- **Firecrawl:** v2 scrape for pasted links and v2 search for evidence on each claim (`convex/firecrawl.ts`, `convex/pipeline.ts`, `convex/convex.config.ts`)
- **AssemblyAI:** speech-to-text transcribes podcast/video links and in-browser mic recordings with speaker labels (`convex/assemblyai.ts`, `convex/pipeline.ts`); the LLM Gateway extracts claims and labels each one against the Firecrawl sources (`convex/llm.ts`, `convex/convex.config.ts`)
- **Supermemory:** remembers the sources found for each claim and recalls them for semantically matching claims, skipping a new web search (`convex/supermemory.ts`, `convex/pipeline.ts`)
- **Sentry:** `@sentry/react` reports browser crashes and failed actions with error replays and tracing (`src/sentry.ts`, `src/main.tsx`, `src/components.tsx`); backend pipeline failures are reported to a separate project over the envelope API (`convex/sentry.ts`, `convex/pipeline.ts`); source maps are uploaded on deploy (`scripts/sentry-sourcemaps.sh`)

## Log

### 2026-12-27 - 28244a3
Started a new Convex + React + Vite app for Build Break. Defined the data
contract: rooms, players, claims, evidence, and votes with indexes, plus
typed stubs for the public room, claim, and vote functions. Convex features:
schema, indexes.

### 2026-12-27 - f341247
Implemented the backend. Creating a room schedules a pipeline action that
scrapes links with Firecrawl, extracts claims, and checks each claim in
parallel with Firecrawl search. Guess mode hides labels, evidence, and tallies
server-side until a scheduled reveal. Convex features: queries, mutations,
actions, scheduled functions, typed environment variables.

### 2026-12-27 - ed3d81d
Built the frontend: home screen with examples, live room with invite link,
player avatars, streaming claim cards, guess-mode voting with a countdown, and
a receipt summary.

### 2026-12-27 - 9a3c7a2
Removed a duplicate votes index flagged by the Convex lint rule.

### 2026-12-27 - 45eb980
Made the LLM provider configurable and replaced the fallback labeler with a
transparent keyword matcher that picks the best-matching sentence from each
Firecrawl source and flags refutation cues. Verified on the cloud deployment
with real Firecrawl results.

### 2026-12-27 - d5e1266
Moved the frontend onto Convex static hosting so the whole app runs on one
Convex deployment at a `convex.site` URL. Verified a two-browser guess-mode
round (create, join, vote, reveal) on the live deployment.

### 2026-12-28 - 2652bd1
Added the AssemblyAI LLM Gateway (Gemma 4 31B) to extract claims and label
each one with quotes from its Firecrawl sources; opinions are now skipped
instead of checked. Hardened the pipeline: retries for rate-limited or
malformed model answers and empty searches, and staggered per-claim checks.
Three parallel rooms produced correct labels for all 12 claims.

### 2026-12-28 - 3d72f30
Added the Convex rate limiter component to cap new checks (per browser and
app-wide) so judges and visitors can't drain the free Firecrawl and LLM
credits, with friendly "try again in N minutes" messages. Added a Show QR
button that opens a full-screen invite code for joining from a phone.
Verified the limit on the live deployment and re-ran the two-browser round.

### 2026-12-28 - db1ab70
Receipts can now fact-check audio: paste a podcast or video file link and
AssemblyAI speech-to-text transcribes it (with speaker labels) before the
claims are pulled out and checked. Added a hosted two-voice demo clip as a
one-click example. Made the AI labeler retry when it gives a verdict without
citable quotes. Three parallel runs of the clip labeled all 15 claims
correctly with sources.

### 2026-12-28 - b300338
Added "Record a conversation": record up to two minutes in the browser, the
audio is stored in Convex file storage and transcribed by AssemblyAI, then
every claim is checked. Added a guess-mode scoreboard (correct guesses per
player, computed server-side after each reveal) and link-preview cards for
shared links. Verified a recorded clip end to end (all 5 claims labeled
correctly) and a two-player round updating the scoreboard live.

### 2026-12-28 - 80fb748
Added Supermemory as a source memory: once Firecrawl finds sources for a
claim, the claim is indexed in Supermemory, and later claims that mean the
same thing reuse those sources instead of searching again (marked "Seen
before"). The AI still judges each new wording, so "Bananas are not berries"
was labeled correctly from the reused banana sources. Verified on the live
deployment with paraphrased and negated claims.

### 2026-12-28 - 23164d8
Fixed claims labeled "No source found" while showing quotes that clearly
supported them: tighter stance rules, a self-correction pass when the model
contradicts itself, and a keyword fallback that skips negated claims. Nine
repeat checks, including a negated claim, all came back correct.

### 2026-12-28 - f3847dd
Added a "See a finished example" room on the home page, let visitors view
non-guess rooms without joining, fixed the room header layout on phones, and
capped the AI labeling step at 60 seconds so a slow model can't stall a claim.
Checked the home page, rooms, QR popup, and join screen at iPhone size. Added
a README screenshot.

### 2026-12-28 - f2de71f
Article links now show a clear error for dead pages, and scraped pages are
reduced to their prose before claims are pulled out, so link-heavy pages like
Wikipedia give five real claims instead of one. Re-tested article links,
every example, dark mode, and unknown room codes on the live site.

### 2026-12-28 - e83df38
Security pass: player ids (which authorize host actions and votes) are no
longer sent to other browsers, room codes are much harder to guess, recording
uploads have an app-wide cap, and rooms are capped at 30 players with a join
rate limit. Verified an anonymous visitor sees no ids, the room cap, and a
full two-player round, recording, and phone layout afterwards.

### 2026-12-28 - ca7009a
Added Sentry error monitoring. The browser reports crashes and unexpected
failures with a replay of the errored session, and the Convex pipeline reports
failed transcriptions, claim checks, LLM calls and Supermemory calls to a
second project. Deploys upload source maps, so production errors point at the
original source line. Sent test errors from the live site and backend, saw
both arrive with readable stack traces, then re-ran a guess round and a mic
recording.
