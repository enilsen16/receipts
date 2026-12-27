import { v } from "convex/values";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { roomStatus } from "./schema";

// Identity: no auth. The client stores its playerId in localStorage per room.

const PLAYER_COLORS = [
  "#f97316",
  "#ef4444",
  "#ec4899",
  "#a855f7",
  "#6366f1",
  "#0ea5e9",
  "#10b981",
  "#eab308",
];

const ADJECTIVES = [
  "SPICY",
  "BRAVE",
  "SLEEK",
  "MIGHTY",
  "WITTY",
  "CALM",
  "BOLD",
  "SUNNY",
  "LUCKY",
  "COSMIC",
  "RAPID",
  "NOBLE",
];

const ANIMALS = [
  "OTTER",
  "TIGER",
  "FALCON",
  "PANDA",
  "KOALA",
  "LLAMA",
  "RAVEN",
  "BISON",
  "GECKO",
  "ORCA",
  "WOLF",
  "MOOSE",
];

const MAX_SOURCE_TEXT = 8000;
const MAX_NAME_LENGTH = 40;

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function randomColor(): string {
  return pick(PLAYER_COLORS);
}

async function pickColorForRoom(
  ctx: MutationCtx,
  roomId: Id<"rooms">,
): Promise<string> {
  const players = await ctx.db
    .query("players")
    .withIndex("by_room", (q) => q.eq("roomId", roomId))
    .take(50);
  const used = new Set(players.map((player) => player.color));
  const available = PLAYER_COLORS.filter((color) => !used.has(color));
  return pick(available.length > 0 ? available : PLAYER_COLORS);
}

async function generateRoomCode(ctx: MutationCtx): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const code = `${pick(ADJECTIVES)}-${pick(ANIMALS)}`;
    const existing = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", code))
      .first();
    if (!existing) return code;
  }
  for (let attempt = 0; attempt < 20; attempt++) {
    const suffix = Math.floor(10 + Math.random() * 90);
    const code = `${pick(ADJECTIVES)}-${pick(ANIMALS)}-${suffix}`;
    const existing = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", code))
      .first();
    if (!existing) return code;
  }
  throw new Error("Could not generate a room code. Please try again.");
}

function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

function cleanName(name: string, fallback: string): string {
  const cleaned = name.trim().slice(0, MAX_NAME_LENGTH);
  return cleaned.length > 0 ? cleaned : fallback;
}

function parseUrlInput(input: string): string | null {
  const trimmed = input.trim();
  if (!/^https?:\/\/\S+$/i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function makeTitle(text: string, url: string | null): string {
  if (url) {
    try {
      const host = new URL(url).hostname.replace(/^www\./, "");
      return host || "Shared link";
    } catch {
      return "Shared link";
    }
  }
  const oneLine = text.replace(/\s+/g, " ").trim();
  if (!oneLine) return "Untitled";
  if (oneLine.length <= 60) return oneLine;
  return `${oneLine.slice(0, 60).trimEnd()}…`;
}

/** Create a room from pasted text or a URL. Kicks off internal.pipeline.processRoom. */
export const create = mutation({
  args: {
    hostName: v.string(),
    input: v.string(), // pasted text OR a single http(s) URL
    guessMode: v.boolean(),
  },
  returns: v.object({ roomId: v.id("rooms"), code: v.string(), playerId: v.id("players") }),
  handler: async (ctx, args) => {
    const rawInput = args.input.trim();
    if (!rawInput) {
      throw new Error("Paste some text or a URL first.");
    }
    const url = parseUrlInput(rawInput);
    const cappedInput = rawInput.slice(0, MAX_SOURCE_TEXT);
    const sourceText = url ? "" : cappedInput;
    const title = makeTitle(url ? "" : cappedInput, url);
    const hostName = cleanName(args.hostName, "Host");

    const playerId = await ctx.db.insert("players", {
      name: hostName,
      color: randomColor(),
    });

    const code = await generateRoomCode(ctx);
    const roomId = await ctx.db.insert("rooms", {
      code,
      title,
      sourceText,
      guessMode: args.guessMode,
      hostPlayerId: playerId,
      status: "extracting",
      ...(url ? { sourceUrl: url } : {}),
    });

    await ctx.db.patch("players", playerId, { roomId });

    await ctx.scheduler.runAfter(0, internal.pipeline.processRoom, { roomId });

    return { roomId, code, playerId };
  },
});

/** Join an existing room by code. */
export const join = mutation({
  args: { code: v.string(), name: v.string() },
  returns: v.object({ roomId: v.id("rooms"), playerId: v.id("players") }),
  handler: async (ctx, args) => {
    const code = normalizeCode(args.code);
    if (!code) throw new Error("Enter a room code.");
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", code))
      .first();
    if (!room) {
      throw new Error("Room not found. Check the code and try again.");
    }
    const name = cleanName(args.name, "Guest");
    const color = await pickColorForRoom(ctx, room._id);
    const playerId = await ctx.db.insert("players", {
      roomId: room._id,
      name,
      color,
    });
    return { roomId: room._id, playerId };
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
  handler: async (ctx, args) => {
    const code = normalizeCode(args.code);
    if (!code) return null;
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", code))
      .first();
    if (!room) return null;
    const players = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .take(50);
    return {
      _id: room._id,
      code: room.code,
      title: room.title,
      sourceText: room.sourceText,
      ...(room.sourceUrl !== undefined ? { sourceUrl: room.sourceUrl } : {}),
      guessMode: room.guessMode,
      hostPlayerId: room.hostPlayerId,
      status: room.status,
      ...(room.error !== undefined ? { error: room.error } : {}),
      ...(room.activeClaimId !== undefined
        ? { activeClaimId: room.activeClaimId }
        : {}),
      ...(room.revealAt !== undefined ? { revealAt: room.revealAt } : {}),
      players: players.map((player) => ({
        _id: player._id,
        name: player.name,
        color: player.color,
      })),
    };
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
  handler: async (ctx, args) => {
    const room = await ctx.db.get("rooms", args.roomId);
    if (!room) throw new Error("Room not found.");
    if (!room.guessMode) throw new Error("Guess mode is off for this room.");
    if (room.hostPlayerId !== args.playerId) {
      throw new Error("Only the host can start a round.");
    }
    const claim = await ctx.db.get("claims", args.claimId);
    if (!claim || claim.roomId !== room._id) {
      throw new Error("Claim not found in this room.");
    }
    if (claim.status !== "done") {
      throw new Error("Wait for this claim to finish loading before starting a round.");
    }
    if (claim.revealed) {
      throw new Error("This claim has already been revealed.");
    }

    const rawSeconds =
      typeof args.seconds === "number" && Number.isFinite(args.seconds)
        ? args.seconds
        : 60;
    const seconds = Math.max(1, Math.min(3600, rawSeconds));
    const revealAt = Date.now() + Math.round(seconds * 1000);

    await ctx.db.patch("rooms", room._id, {
      activeClaimId: claim._id,
      revealAt,
    });
    await ctx.scheduler.runAt(revealAt, internal.pipeline.revealClaim, {
      roomId: room._id,
      claimId: claim._id,
    });
    return null;
  },
});

/** Guess mode, host only: reveal the active claim immediately. */
export const revealNow = mutation({
  args: { roomId: v.id("rooms"), playerId: v.id("players") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const room = await ctx.db.get("rooms", args.roomId);
    if (!room) throw new Error("Room not found.");
    if (!room.guessMode) throw new Error("Guess mode is off for this room.");
    if (room.hostPlayerId !== args.playerId) {
      throw new Error("Only the host can reveal the claim.");
    }

    const activeClaimId = room.activeClaimId;
    if (activeClaimId) {
      const claim = await ctx.db.get("claims", activeClaimId);
      if (claim && claim.roomId === room._id) {
        await ctx.db.patch("claims", activeClaimId, { revealed: true });
      }
    }
    await ctx.db.patch("rooms", room._id, {
      activeClaimId: undefined,
      revealAt: undefined,
    });
    return null;
  },
});
