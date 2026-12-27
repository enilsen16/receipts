# Receipts — build plan (Build Break Week 2, due Sun Dec 27 11:59 PM PT)

**Pitch:** Paste any article, post or URL. Receipts pulls out the checkable
claims, searches the web for each one, and shows which hold up, with quotes and
links. Optional **guess mode**: everyone in the room votes on a claim before the
evidence is revealed, live.

Labels are never truth verdicts: **Supported / Contested / No source found**,
always with citations.

Stack: Convex (DB, realtime, scheduler, actions, AI Gateway, hosting) +
**Firecrawl** (partner: URL scrape + web search).

## Contract (fixed — do not change without telling the other thread)

- `convex/schema.ts` — tables `rooms`, `players`, `claims`, `evidence`, `votes`.
- `convex/rooms.ts` — `create`, `join`, `get`, `startRound`, `revealNow`
- `convex/claims.ts` — `listForRoom`
- `convex/votes.ts` — `cast`
- Arg and return validators in those files are the API. Backend fills in the
  bodies; frontend calls them via `api.*` from `convex/_generated/api`.

## Flow

1. `rooms.create({hostName, input, guessMode})` creates player + room
   (`status: "extracting"`), schedules `internal.pipeline.processRoom`.
2. `processRoom` (action): if `input` is a URL → Firecrawl scrape → markdown;
   LLM extracts up to 5 checkable factual claims → inserts claims
   (`status: "searching"`), room → `ready`; schedules `checkClaim` per claim
   in parallel.
3. `checkClaim` (action): Firecrawl search (top ~4 results with content) →
   LLM picks up to 3 short quotes with stance + label + 1–2 sentence summary →
   writes evidence, claim → `done`. `revealed = !room.guessMode`.
4. Guess mode: host clicks a claim → `startRound` sets `activeClaimId`,
   `revealAt = now + 60s`, schedules reveal. Players `votes.cast`. At
   `revealAt` (or `revealNow`) claim `revealed = true`, round cleared.
5. `claims.listForRoom` hides label/summary/evidence/tally server-side until
   revealed.

## Fallbacks (app must work end-to-end with no keys)

- No `FIRECRAWL_API_KEY` → deterministic mock evidence, `usedMock: true`,
  UI shows a small "demo data" badge.
- AI Gateway unavailable (e.g. local backend) → heuristic claim extraction
  (split sentences, keep ones with numbers/proper nouns/"is/was/are", max 5)
  and label from mock/real result counts.

## Ownership

| Thread | Owns | Must not touch |
|---|---|---|
| Backend | `convex/**` (except `_generated`, which codegen writes) | `src/**` |
| Frontend | `src/**`, `index.html`, `public/**` | `convex/**` |
| Lead (me) | `PLAN.md`, `hackathon.md`, README, deploy | — |

## Done means

- `npm run build` passes (typecheck + vite build).
- Two browser tabs in one room: create with sample text → claims appear →
  evidence streams in → guess mode round votes live → reveal.
