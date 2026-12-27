# Hackathon log

- **Project:** Receipts
- **Event:** Build Break
- **What it does:** Pulls the checkable claims out of pasted text or a link, finds sources for each with Firecrawl, and shows live which claims are supported, contested, or unsourced, with an optional vote-before-reveal room.
- **Live app:** https://jovial-opossum-708.convex.site
- **Repo:** https://github.com/enilsen16/receipts
- **Frontend:** Convex static hosting
- **Convex deployment:** https://jovial-opossum-708.convex.cloud
- **Components:** @convex-dev/static-hosting
- **Partner stack:** convex, firecrawl
- **Convex features:** schema, indexes, queries, mutations, actions, scheduled functions, typed environment variables, static hosting
- **Auth:** none
- **AI models:** openai/gpt-4.1-mini via Convex AI Gateway or accounts/fireworks/models/deepseek-v4p1-flash-1214 via an OpenAI-compatible key (both optional; the live deployment currently has neither enabled and uses keyword matching)
- **Started:** 2026-12-27T23:20:44Z
- **Last updated:** 2026-12-27T23:50:56Z

## Partner evidence

- **Convex:** schema, live queries, mutations, actions, scheduled reveal, and static hosting for the frontend (`convex/convex.config.ts`, `convex/schema.ts`, `convex/rooms.ts`, `convex/claims.ts`, `convex/votes.ts`, `convex/pipeline.ts`)
- **Firecrawl:** v2 scrape for pasted links and v2 search for evidence on each claim (`convex/firecrawl.ts`, `convex/pipeline.ts`, `convex/convex.config.ts`)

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
