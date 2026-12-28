import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

// CONTRACT: frontend and backend both depend on this. Do not rename fields
// without updating PLAN.md and both sides.

export const roomStatus = v.union(
  v.literal("extracting"), // scraping URL (if any) + pulling claims out of text
  v.literal("ready"), // claims exist; evidence may still be loading per claim
  v.literal("error"),
);

export const claimStatus = v.union(
  v.literal("searching"), // Firecrawl search + LLM labeling in progress
  v.literal("done"),
  v.literal("error"),
);

export const claimLabel = v.union(
  v.literal("supported"),
  v.literal("contested"),
  v.literal("no_source"),
);

export const voteChoice = v.union(
  v.literal("true"),
  v.literal("false"),
  v.literal("unsure"),
);

export const stance = v.union(
  v.literal("supports"),
  v.literal("refutes"),
  v.literal("context"),
);

export default defineSchema({
  rooms: defineTable({
    code: v.string(), // short shareable code, e.g. "SPICY-OTTER"
    title: v.string(),
    sourceText: v.string(), // pasted text, or scraped article markdown (truncated)
    sourceUrl: v.optional(v.string()), // set when the user pasted a URL
    guessMode: v.boolean(), // if true, evidence is hidden until a claim is revealed
    hostPlayerId: v.id("players"),
    status: roomStatus,
    error: v.optional(v.string()),
    // Guess mode only: the claim currently being voted on and when it reveals.
    activeClaimId: v.optional(v.id("claims")),
    revealAt: v.optional(v.number()),
    // Progress note while extracting, e.g. "transcribing" for audio links.
    stage: v.optional(v.string()),
    // Mic recording uploaded from the browser (transcribed by AssemblyAI).
    audioStorageId: v.optional(v.id("_storage")),
  }).index("by_code", ["code"]),

  players: defineTable({
    roomId: v.optional(v.id("rooms")), // optional only because host is created before room
    name: v.string(),
    color: v.string(), // css color, assigned server-side
  }).index("by_room", ["roomId"]),

  claims: defineTable({
    roomId: v.id("rooms"),
    index: v.number(), // 0-based order in the text
    text: v.string(),
    status: claimStatus,
    label: v.optional(claimLabel),
    summary: v.optional(v.string()), // one or two neutral sentences explaining the label
    revealed: v.boolean(), // always true once done when guessMode is false
    usedMock: v.optional(v.boolean()), // true when Firecrawl key missing and mock evidence was used
    fromMemory: v.optional(v.boolean()), // sources recalled via Supermemory instead of a new search
  }).index("by_room", ["roomId"]),

  // Web sources found for a claim, reused when Supermemory matches a similar claim.
  sourceCache: defineTable({
    claimText: v.string(),
    sources: v.array(
      v.object({
        url: v.string(),
        title: v.string(),
        description: v.string(),
        markdown: v.string(),
      }),
    ),
  }),

  evidence: defineTable({
    roomId: v.id("rooms"),
    claimId: v.id("claims"),
    url: v.string(),
    title: v.string(),
    quote: v.string(), // short excerpt from the page
    stance: stance,
  }).index("by_claim", ["claimId"]),

  votes: defineTable({
    roomId: v.id("rooms"),
    claimId: v.id("claims"),
    playerId: v.id("players"),
    choice: voteChoice,
  }).index("by_claim_and_player", ["claimId", "playerId"]),
});
