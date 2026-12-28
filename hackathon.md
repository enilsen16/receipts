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
- **Convex features:** schema, indexes, realtime queries, queries, mutations, actions, scheduled functions, file storage, registered components, typed environment variables, static hosting
- **Auth:** none
- **AI models:** gemma-4-31b via the AssemblyAI LLM Gateway (active). Optional alternatives in code: an OpenAI-compatible key (default accounts/fireworks/models/deepseek-v4p1-flash-1214) or openai/gpt-4.1-mini via the Convex AI Gateway. Keyword matching is the fallback when no model answers.
- **Started:** 2026-12-27T23:20:44Z
- **Last updated:** 2026-12-28T05:13:21Z

## Partner evidence

- **Convex:** schema, live queries, mutations, actions, scheduled reveal, and static hosting for the frontend (`convex/convex.config.ts`, `convex/schema.ts`, `convex/rooms.ts`, `convex/claims.ts`, `convex/votes.ts`, `convex/pipeline.ts`)
- **Firecrawl:** v2 scrape for pasted links and v2 search for evidence on each claim; optional `FIRECRAWL_API_KEY`, set on the live deployment (`convex/firecrawl.ts`, `convex/pipeline.ts`, `convex/convex.config.ts`)
- **AssemblyAI:** speech-to-text transcribes podcast/video links and in-browser mic recordings with speaker labels; optional `ASSEMBLYAI_API_KEY`, set on the live deployment (`convex/assemblyai.ts`, `convex/pipeline.ts`); the LLM Gateway extracts claims and labels each one against the Firecrawl sources (`convex/llm.ts`, `convex/convex.config.ts`)
- **Supermemory:** remembers the sources found for each claim and recalls them for semantically matching claims, skipping a new web search; optional `SUPERMEMORY_API_KEY`, set on the live deployment (`convex/supermemory.ts`, `convex/pipeline.ts`)
- **Sentry:** `@sentry/react` reports browser crashes and failed actions with error replays and tracing (`src/sentry.ts`, `src/main.tsx`, `src/components.tsx`); backend pipeline failures are reported to a separate project over the envelope API; optional `SENTRY_DSN` and `VITE_SENTRY_DSN`, set for the live app (`convex/sentry.ts`, `convex/pipeline.ts`); source maps are uploaded on deploy (`scripts/sentry-sourcemaps.sh`)

## Log

### 2026-12-27 - 9a3c7a2
Started a new Convex + React + Vite app for Build Break and built the first
working version: a room pipeline that scrapes links with Firecrawl, extracts
claims, and checks each one in parallel with Firecrawl search, plus a live room
with streaming claim cards and guess-mode voting whose labels stay hidden
server-side until a scheduled reveal. Convex features: schema, indexes,
queries, mutations, actions, scheduled functions, typed environment variables
(`convex/schema.ts`, `convex/pipeline.ts`, `src/Room.tsx`).

### 2026-12-27 - 45eb980
Made the LLM provider configurable and replaced the fallback labeler with a
transparent keyword matcher that picks the best-matching sentence from each
Firecrawl source and flags refutation cues. Verified on the cloud deployment
with real Firecrawl results (`convex/llm.ts`, `convex/heuristics.ts`).

### 2026-12-27 - d5e1266
Moved the frontend onto Convex static hosting so the whole app runs on one
Convex deployment at a `convex.site` URL. Verified a two-browser guess-mode
round (create, join, vote, reveal) on the live deployment
(`convex/convex.config.ts`).

### 2026-12-28 - 3d72f30
Added the AssemblyAI LLM Gateway (Gemma 4 31B) to extract claims and label
each one with quotes from its Firecrawl sources, with retries and staggered
checks. Capped new checks with the Convex rate limiter component and added a
full-screen invite QR code. Three parallel rooms labeled all 12 claims
correctly (`convex/llm.ts`, `convex/rooms.ts`, `src/components.tsx`).

### 2026-12-28 - b300338
Receipts now checks audio: podcast or video links and conversations recorded
in the browser (stored in Convex file storage) are transcribed by AssemblyAI
speech-to-text with speaker labels before claims are checked. Added a
guess-mode scoreboard computed server-side and link-preview cards. Verified
the demo clip (15/15 correct over three runs) and a recorded clip end to end
(`convex/assemblyai.ts`, `src/Recorder.tsx`, `convex/votes.ts`).

### 2026-12-28 - f2de71f
Added Supermemory as a source memory, so claims that mean the same thing reuse
earlier sources ("Seen before") while the AI still judges each wording. Fixed
"No source found" labels on claims with supporting quotes, added a finished
example room, spectator view, phone layout fixes, a 60-second AI cap, and clear
errors for dead links. Verified paraphrased and negated claims, Wikipedia
pages, and phone layouts on the live site (`convex/supermemory.ts`,
`convex/pipeline.ts`, `src/Home.tsx`).

### 2026-12-28 - 865f593
Security pass: player ids are no longer sent to other browsers, room codes are
harder to guess, uploads and joins are capped, and the daily check cap is 50.
Added Sentry error monitoring for the browser (with error replays and source
maps) and the Convex pipeline. Verified test errors arrived in both Sentry
projects with readable stack traces, then re-ran a guess round and a recording.
A slow AI answer can no longer stall claim extraction: calls time out and
retry, and the step falls back to keyword extraction after 30 seconds
(`convex/rooms.ts`, `src/sentry.ts`, `convex/sentry.ts`, `convex/llm.ts`).
