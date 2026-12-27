import { v } from "convex/values";
import { query } from "./_generated/server";
import { claimLabel, claimStatus, stance, voteChoice } from "./schema";

const tally = v.object({ true: v.number(), false: v.number(), unsure: v.number() });

/**
 * All claims in a room, in order, as seen by `playerId`.
 * Hiding rule: if room.guessMode && !claim.revealed, then label, summary,
 * evidence and tally are omitted (server-side, so they can't be peeked).
 * votedCount and myVote are always included.
 */
export const listForRoom = query({
  args: { roomId: v.id("rooms"), playerId: v.optional(v.id("players")) },
  returns: v.array(
    v.object({
      _id: v.id("claims"),
      index: v.number(),
      text: v.string(),
      status: claimStatus,
      revealed: v.boolean(),
      usedMock: v.optional(v.boolean()),
      label: v.optional(claimLabel),
      summary: v.optional(v.string()),
      evidence: v.optional(
        v.array(v.object({ url: v.string(), title: v.string(), quote: v.string(), stance })),
      ),
      tally: v.optional(tally),
      votedCount: v.number(),
      myVote: v.optional(voteChoice),
    }),
  ),
  handler: async () => {
    throw new Error("TODO: claims.listForRoom");
  },
});
