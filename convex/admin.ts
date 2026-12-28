import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { limiter } from "./rooms";

/**
 * Operator-only (internal, not callable from browsers): reset the app-wide
 * check limits, e.g. after load testing. Run with
 * `npx convex run admin:resetCheckLimits`.
 */
export const resetCheckLimits = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await limiter.reset(ctx, "createGlobalHourly");
    await limiter.reset(ctx, "createGlobalDaily");
    return null;
  },
});
