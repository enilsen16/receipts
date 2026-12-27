import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { roomStatus } from "./schema";

// CONTRACT STUBS — backend thread implements bodies; signatures/returns are fixed.
// Identity: no auth. The client stores its playerId in localStorage per room.

/** Create a room from pasted text or a URL. Kicks off internal.pipeline.processRoom. */
export const create = mutation({
  args: {
    hostName: v.string(),
    input: v.string(), // pasted text OR a single http(s) URL
    guessMode: v.boolean(),
  },
  returns: v.object({ roomId: v.id("rooms"), code: v.string(), playerId: v.id("players") }),
  handler: async () => {
    throw new Error("TODO: rooms.create");
  },
});

/** Join an existing room by code. */
export const join = mutation({
  args: { code: v.string(), name: v.string() },
  returns: v.object({ roomId: v.id("rooms"), playerId: v.id("players") }),
  handler: async () => {
    throw new Error("TODO: rooms.join");
  },
});

/** Live room header: room fields + players. Returns null if code unknown. */
export const get = query({
  args: { code: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      _id: v.id("rooms"),
      code: v.string(),
      title: v.string(),
      sourceText: v.string(),
      sourceUrl: v.optional(v.string()),
      guessMode: v.boolean(),
      hostPlayerId: v.id("players"),
      status: roomStatus,
      error: v.optional(v.string()),
      activeClaimId: v.optional(v.id("claims")),
      revealAt: v.optional(v.number()),
      players: v.array(v.object({ _id: v.id("players"), name: v.string(), color: v.string() })),
    }),
  ),
  handler: async () => {
    throw new Error("TODO: rooms.get");
  },
});

/** Guess mode, host only: open voting on one claim for `seconds` (default 60), then auto-reveal. */
export const startRound = mutation({
  args: {
    roomId: v.id("rooms"),
    playerId: v.id("players"),
    claimId: v.id("claims"),
    seconds: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async () => {
    throw new Error("TODO: rooms.startRound");
  },
});

/** Guess mode, host only: reveal the active claim immediately. */
export const revealNow = mutation({
  args: { roomId: v.id("rooms"), playerId: v.id("players") },
  returns: v.null(),
  handler: async () => {
    throw new Error("TODO: rooms.revealNow");
  },
});
