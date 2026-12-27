import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { voteChoice } from "./schema";

/** Cast or change a vote. Rejected once the claim is revealed. */
export const cast = mutation({
  args: { claimId: v.id("claims"), playerId: v.id("players"), choice: voteChoice },
  returns: v.null(),
  handler: async () => {
    throw new Error("TODO: votes.cast");
  },
});
