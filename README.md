# Receipts — show me the receipts

Paste any article, post, or link. Receipts pulls out the checkable claims,
searches the web for each one with **Firecrawl**, and shows which claims hold
up, with quotes and links: **Supported**, **Contested**, or **No source
found**. It never hands down a truth verdict; it shows its sources.

Turn on **guess mode** and it becomes a live room: share the invite link,
everyone votes True / False / Unsure on a claim, and the evidence is revealed
to the whole room at once, along with how the room voted.

Built for [Build Break](https://buildbreak.sh) Week 2.

- **Live app:** https://jovial-opossum-708.convex.site
- **Stack:** Convex (database, realtime queries, mutations, actions, scheduler,
  static hosting) + Firecrawl (URL scraping and web search)

## How it works

1. `rooms.create` stores the room and schedules `pipeline.processRoom`.
2. `processRoom` scrapes the URL with Firecrawl (if a link was pasted) and
   extracts up to five claims.
3. One `checkClaim` action per claim runs in parallel: Firecrawl search →
   pick the best-matching quote from each source → label the claim. Results
   stream into every open browser through Convex live queries.
4. In guess mode, `claims.listForRoom` hides labels, evidence, and vote
   tallies **server-side** until the round is revealed, so nobody can peek.
   The reveal runs on a Convex scheduled function at the round's deadline.

### Labeling

If an OpenAI-compatible LLM is configured (`LLM_API_KEY`, optional
`LLM_BASE_URL`, `LLM_MODEL`; defaults to DeepSeek V4.1 Flash on Fireworks) or
the Convex AI Gateway is available, the model extracts claims and labels the
evidence. Otherwise Receipts falls back to transparent keyword matching:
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
`LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`.

## Code map

- `convex/schema.ts` — rooms, players, claims, evidence, votes
- `convex/rooms.ts`, `convex/claims.ts`, `convex/votes.ts` — public API
- `convex/pipeline.ts` — scheduled actions: extract, check, reveal
- `convex/firecrawl.ts` — Firecrawl v2 scrape and search
- `convex/llm.ts`, `convex/heuristics.ts` — LLM labeling and keyword fallback
- `src/Home.tsx`, `src/Room.tsx` — UI
