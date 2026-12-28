import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { voteChoice } from "./schema";

/** Cast or change a vote. Rejected once the claim is revealed. */
export const cast = mutation({
  args: { claimId: v.id("claims"), playerId: v.id("players"), choice: voteChoice },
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
