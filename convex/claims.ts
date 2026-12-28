import { v } from "convex/values";
import { query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { claimLabel, claimStatus, stance, voteChoice } from "./schema";

const tally = v.object({
  true: v.number(),
  false: v.number(),
  unsure: v.number(),
});

type ClaimListItem = {
  _id: Id<"claims">;
  index: number;
  text: string;
  status: "searching" | "done" | "error";
  revealed: boolean;
  usedMock?: boolean;
  fromMemory?: boolean;
  label?: "supported" | "contested" | "no_source";
  summary?: string;
  evidence?: {
    url: string;
    title: string;
    quote: string;
    stance: "supports" | "refutes" | "context";
  }[];
  tally?: { true: number; false: number; unsure: number };
  votedCount: number;
  myVote?: "true" | "false" | "unsure";
};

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
      fromMemory: v.optional(v.boolean()),
      label: v.optional(claimLabel),
      summary: v.optional(v.string()),
      evidence: v.optional(
        v.array(
          v.object({
            url: v.string(),
            title: v.string(),
            quote: v.string(),
            stance,
          }),
        ),
      ),
      tally: v.optional(tally),
      votedCount: v.number(),
      myVote: v.optional(voteChoice),
    }),
  ),
  handler: async (ctx, args) => {
    const room = await ctx.db.get("rooms", args.roomId);
    if (!room) return [];

    const claims = await ctx.db
      .query("claims")
      .withIndex("by_room", (q) => q.eq("roomId", args.roomId))
      .take(50);
    claims.sort((a, b) => a.index - b.index);

    const items: ClaimListItem[] = [];
    for (const claim of claims) {
      const votes = await ctx.db
        .query("votes")
        .withIndex("by_claim_and_player", (q) => q.eq("claimId", claim._id))
        .take(500);

      const myVote = args.playerId
        ? votes.find((vote) => vote.playerId === args.playerId)?.choice
        : undefined;
      const hidden = room.guessMode && !claim.revealed;

      const item: ClaimListItem = {
        _id: claim._id,
        index: claim.index,
        text: claim.text,
        status: claim.status,
        revealed: claim.revealed,
        ...(claim.usedMock !== undefined ? { usedMock: claim.usedMock } : {}),
        ...(claim.fromMemory ? { fromMemory: true } : {}),
        votedCount: votes.length,
        ...(myVote !== undefined ? { myVote } : {}),
      };

      if (!hidden) {
        if (claim.label !== undefined) item.label = claim.label;
        if (claim.summary !== undefined) item.summary = claim.summary;
        const evidence = await ctx.db
          .query("evidence")
          .withIndex("by_claim", (q) => q.eq("claimId", claim._id))
          .take(10);
        item.evidence = evidence.map((row) => ({
          url: row.url,
          title: row.title,
          quote: row.quote,
          stance: row.stance,
        }));
        item.tally = {
          true: votes.filter((vote) => vote.choice === "true").length,
          false: votes.filter((vote) => vote.choice === "false").length,
          unsure: votes.filter((vote) => vote.choice === "unsure").length,
        };
      }

      items.push(item);
    }
    return items;
  },
});
