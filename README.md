# Receipts — show me the receipts

![Receipts checking a podcast clip: each claim labeled with quotes and links](https://jovial-opossum-708.convex.site/screenshot.png)

**Try it:** https://jovial-opossum-708.convex.site ·
[see a finished example](https://jovial-opossum-708.convex.site/#/r/SPICY-LLAMA)

Paste any article, post, link, or podcast clip, or record a conversation. Receipts pulls out the checkable claims,
searches the web for each one with **Firecrawl**, and shows which claims hold
up, with quotes and links: **Supported**, **Contested**, or **No source
found**. It never hands down a truth verdict; it shows its sources.

Turn on **guess mode** and it becomes a live room: share the invite link or
QR code, everyone votes True / False / Unsure on a claim, and the evidence is
revealed to the whole room at once, along with how the room voted and a live
scoreboard of who called it.

Built for [Build Break](https://buildbreak.sh) Week 2.

- **Live app:** https://jovial-opossum-708.convex.site
- **Stack:** Convex (database, realtime queries, mutations, actions, scheduler,
  static hosting) + Firecrawl (URL scraping and web search) + AssemblyAI
  (speech-to-text for podcast/video links, and the LLM Gateway for claim
  extraction and labeling) + Supermemory (remembers sources for similar
  claims) + Sentry (browser and backend error monitoring)

## How it works

1. `rooms.create` stores the room and schedules `pipeline.processRoom`.
2. `processRoom` gets the text: pasted text as-is, audio/video links
   (`.mp3`, `.m4a`, `.mp4`, … or an `audio/*`/`video/*` content type) are
   transcribed with AssemblyAI speech-to-text (first 15 minutes, speaker
   labels), and other links are scraped with Firecrawl. It then extracts up
   to five claims. Try the "Podcast clip" example on the home page, or
   **Record a conversation** (up to 2 minutes): the browser uploads the audio
   to Convex file storage (`rooms.generateUploadUrl`) and AssemblyAI
   transcribes it.
3. One `checkClaim` action per claim runs in parallel. It first asks
   Supermemory for a semantically matching past claim; on a match it reuses
   that claim's cached sources ("Seen before") instead of searching. Otherwise: Firecrawl search →
   pick the best-matching quote from each source → label the claim. Results
   stream into every open browser through Convex live queries.
4. In guess mode, `claims.listForRoom` hides labels, evidence, and vote
   tallies **server-side** until the round is revealed, so nobody can peek.
   The reveal runs on a Convex scheduled function at the round's deadline.
   `votes.scoreboard` ranks players by correct guesses (True = Supported,
   False = Contested, Unsure = No source found) over revealed claims only.
5. New checks are capped with `@convex-dev/rate-limiter` (4 per browser per
   10 minutes, 20 per hour and 50 per day app-wide) because each check spends
   Firecrawl and LLM credits.
6. Sentry catches unexpected errors in two projects: `@sentry/react` in the
   browser (render crashes and failed actions, with replays of errored
   sessions and 10% tracing), and `convex/sentry.ts` on the backend, which
   reports failed transcriptions, extractions, claim checks, LLM calls and
   Supermemory calls over Sentry's envelope API. Deliberate user-facing
   errors (`ConvexError`, e.g. rate limits) are not reported. `npm run deploy`
   uploads hidden source maps so production stack traces stay readable.

### Labeling

Claims are extracted and labeled by an LLM through the **AssemblyAI LLM
Gateway** (`ASSEMBLYAI_API_KEY`, optional `ASSEMBLYAI_LLM_MODEL`, default
`gemma-4-31b`). The model only keeps quotes from URLs Firecrawl actually
returned. Alternatives: any OpenAI-compatible key (`LLM_API_KEY`, optional
`LLM_BASE_URL`, `LLM_MODEL`) or the Convex AI Gateway on paid plans. Otherwise Receipts falls back to transparent keyword matching:
the best-matching sentence from each source, with refutation cues such as
"myth", "false", or "can't be seen" marking a source as refuting. The UI says
when a label came from keyword matching.

Without `FIRECRAWL_API_KEY`, the app uses clearly marked demo sources.

## Run locally

```sh
npm install
npm run dev   # starts a local Convex backend (no account needed) and Vite
```

Deploy backend + frontend to Convex: `npm run deploy`.

Optional env vars on the Convex deployment: `FIRECRAWL_API_KEY`,
`ASSEMBLYAI_API_KEY`, `ASSEMBLYAI_LLM_MODEL`, `SUPERMEMORY_API_KEY`, `SENTRY_DSN`, `LLM_API_KEY`, `LLM_BASE_URL`,
`LLM_MODEL`. Frontend (in `.env.local`): `VITE_SENTRY_DSN`.

## Code map

- `convex/schema.ts` — rooms, players, claims, evidence, votes
- `convex/rooms.ts`, `convex/claims.ts`, `convex/votes.ts` — public API
- `convex/pipeline.ts` — scheduled actions: extract, check, reveal
- `convex/firecrawl.ts` — Firecrawl v2 scrape and search
- `convex/llm.ts`, `convex/heuristics.ts` — LLM labeling and keyword fallback
- `convex/assemblyai.ts`, `convex/supermemory.ts` — transcription and source memory
- `convex/sentry.ts`, `src/sentry.ts` — backend and browser error reporting
- `src/Home.tsx`, `src/Room.tsx` — UI
