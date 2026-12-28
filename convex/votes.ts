import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { voteChoice } from "./schema";

/** Cast or change a vote. Rejected once the claim is revealed. */
export const cast = mutation({
  args: {
    claimId: v.id("claims"),
    playerId: v.id("players"),
    choice: voteChoice,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const claim = await ctx.db.get("claims", args.claimId);
    if (!claim) throw new ConvexError("Claim not found.");
    if (claim.revealed) {
      throw new ConvexError("Voting is closed for this claim.");
    }
    const room = await ctx.db.get("rooms", claim.roomId);
    if (!room) throw new ConvexError("Room not found.");
    const player = await ctx.db.get("players", args.playerId);
    if (!player || player.roomId !== claim.roomId) {
      throw new ConvexError("You are not a player in this room.");
    }
    if (room.guessMode && room.activeClaimId !== claim._id) {
      throw new ConvexError("Voting is not open for this claim.");
    }

    const existing = await ctx.db
      .query("votes")
      .withIndex("by_claim_and_player", (q) =>
        q.eq("claimId", args.claimId).eq("playerId", args.playerId),
      )
      .first();

    if (existing) {
      await ctx.db.patch("votes", existing._id, { choice: args.choice });
    } else {
      await ctx.db.insert("votes", {
        roomId: claim.roomId,
        claimId: args.claimId,
        playerId: args.playerId,
        choice: args.choice,
      });
    }
    return null;
  },
});

const CORRECT_CHOICE = {
  supported: "true",
  contested: "false",
  no_source: "unsure",
} as const;

/** Guess mode leaderboard: correct guesses across revealed claims. */
export const scoreboard = query({
  args: { roomId: v.id("rooms"), viewerId: v.optional(v.string()) },
  returns: v.object({
    rounds: v.number(),
    players: v.array(
      v.object({
        key: v.string(),
        isMe: v.boolean(),
        name: v.string(),
        color: v.string(),
        correct: v.number(),
        played: v.number(),
      }),
    ),
  }),
  handler: async (ctx, { roomId, viewerId: rawViewerId }) => {
    // Never expose player ids (they authorize votes); report isMe instead.
    const viewerId = rawViewerId
      ? ctx.db.normalizeId("players", rawViewerId)
      : null;
    const room = await ctx.db.get("rooms", roomId);
    if (!room || !room.guessMode) return { rounds: 0, players: [] };

    const players = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", roomId))
      .take(50);
    const claims = await ctx.db
      .query("claims")
      .withIndex("by_room", (q) => q.eq("roomId", roomId))
      .take(50);

    const stats = new Map(
      players.map((p) => [p._id, { correct: 0, played: 0 }]),
    );
    let rounds = 0;
    for (const claim of claims) {
      // Only score revealed claims, so labels never leak before the reveal.
      if (!claim.revealed || !claim.label) continue;
      const votes = await ctx.db
        .query("votes")
        .withIndex("by_claim_and_player", (q) => q.eq("claimId", claim._id))
        .take(500);
      if (votes.length === 0) continue;
      rounds++;
      for (const vote of votes) {
        const s = stats.get(vote.playerId);
        if (!s) continue;
        s.played++;
        if (vote.choice === CORRECT_CHOICE[claim.label]) s.correct++;
      }
    }

    return {
      rounds,
      players: players
        .map((p) => ({
          key: String(p._creationTime),
          isMe: p._id === viewerId,
          name: p.name,
          color: p.color,
          ...stats.get(p._id)!,
        }))
        .filter((p) => p.played > 0)
        .sort((a, b) => b.correct - a.correct || a.played - b.played),
    };
  },
});
