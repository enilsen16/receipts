import { ConvexError, v } from "convex/values";
import { HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { components, internal } from "./_generated/api";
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

// Each check spends Firecrawl credits (1 scrape + up to 5 searches) and LLM
// calls, so cap how many new checks can start. No auth, so the per-browser key
// is a localStorage id: it stops casual spam; the global caps protect credits.
export const limiter = new RateLimiter(components.rateLimiter, {
  createPerClient: {
    kind: "token bucket",
    rate: 4,
    period: 10 * MINUTE,
    capacity: 4,
  },
  createGlobalHourly: {
    kind: "token bucket",
    rate: 20,
    period: HOUR,
    capacity: 20,
  },
  createGlobalDaily: { kind: "fixed window", rate: 50, period: 24 * HOUR },
  uploadGlobalHourly: {
    kind: "token bucket",
    rate: 60,
    period: HOUR,
    capacity: 30,
  },
  joinGlobal: { kind: "token bucket", rate: 600, period: HOUR, capacity: 100 },
  uploadPerClient: {
    kind: "token bucket",
    rate: 6,
    period: 10 * MINUTE,
    capacity: 6,
  },
});

function waitText(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / MINUTE));
  return minutes === 1 ? "a minute" : `${minutes} minutes`;
}

const MAX_SOURCE_TEXT = 8000;
const MAX_PLAYERS = 30;
const MAX_RECORDING_BYTES = 15 * 1024 * 1024;
const MEDIA_FILE =
  /\.(mp3|m4a|wav|aac|flac|ogg|oga|opus|webm|mp4|m4v|mov|mkv|wma|aiff?|amr)$/i;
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
  // A 3-digit suffix makes codes hard to guess (144,000 combinations), since
  // anyone with a code can view a non-guess room.
  for (let attempt = 0; attempt < 40; attempt++) {
    const suffix = Math.floor(100 + Math.random() * 900);
    const code = `${pick(ADJECTIVES)}-${pick(ANIMALS)}-${suffix}`;
    const existing = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", code))
      .first();
    if (!existing) return code;
  }
  for (let attempt = 0; attempt < 20; attempt++) {
    const suffix = Math.floor(1000 + Math.random() * 9000);
    const code = `${pick(ADJECTIVES)}-${pick(ANIMALS)}-${suffix}`;
    const existing = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", code))
      .first();
    if (!existing) return code;
  }
  throw new ConvexError("Could not generate a room code. Please try again.");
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
      const file = decodeURIComponent(
        new URL(url).pathname.split("/").pop() ?? "",
      );
      if (MEDIA_FILE.test(file)) return `Audio: ${file}`;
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

/** Upload URL for a mic recording; pass the resulting storageId to create. */
export const generateUploadUrl = mutation({
  args: { clientId: v.optional(v.string()) },
  returns: v.string(),
  handler: async (ctx, args) => {
    const status = await limiter.limit(ctx, "uploadPerClient", {
      key: (args.clientId ?? "anonymous").slice(0, 64),
    });
    if (!status.ok) {
      throw new ConvexError(
        `Too many recordings. Try again in ${waitText(status.retryAfter)}.`,
      );
    }
    const global = await limiter.limit(ctx, "uploadGlobalHourly");
    if (!global.ok) {
      throw new ConvexError(
        `Receipts is busy right now. Try recording again in ${waitText(global.retryAfter)}.`,
      );
    }
    return await ctx.storage.generateUploadUrl();
  },
});

/** Create a room from pasted text, a URL, or a mic recording. Kicks off internal.pipeline.processRoom. */
export const create = mutation({
  args: {
    hostName: v.string(),
    input: v.string(), // pasted text OR a single http(s) URL
    guessMode: v.boolean(),
    clientId: v.optional(v.string()), // per-browser id for rate limiting
    audioStorageId: v.optional(v.id("_storage")), // mic recording
  },
  returns: v.object({
    roomId: v.id("rooms"),
    code: v.string(),
    playerId: v.id("players"),
  }),
  handler: async (ctx, args) => {
    const rawInput = args.input.trim();
    if (args.audioStorageId) {
      const file = await ctx.db.system.get("_storage", args.audioStorageId);
      if (!file)
        throw new ConvexError("That recording didn't upload. Try again.");
      if (file.size > MAX_RECORDING_BYTES) {
        throw new ConvexError(
          "That recording is too long. Keep it under 2 minutes.",
        );
      }
    } else if (!rawInput) {
      throw new ConvexError("Paste some text or a URL first.");
    }

    // Any throw below rolls back every limiter consumed in this mutation.
    const perClient = await limiter.limit(ctx, "createPerClient", {
      key: (args.clientId ?? "anonymous").slice(0, 64),
    });
    if (!perClient.ok) {
      throw new ConvexError(
        `You've started a lot of checks. Try again in ${waitText(perClient.retryAfter)}.`,
      );
    }
    for (const name of ["createGlobalHourly", "createGlobalDaily"] as const) {
      const status = await limiter.limit(ctx, name);
      if (!status.ok) {
        throw new ConvexError(
          `Receipts is busy right now (we cap checks to protect our free API credits). Try again in ${waitText(status.retryAfter)}, or join a friend's room.`,
        );
      }
    }
    const url = args.audioStorageId ? null : parseUrlInput(rawInput);
    const cappedInput = rawInput.slice(0, MAX_SOURCE_TEXT);
    const sourceText = url || args.audioStorageId ? "" : cappedInput;
    const title = args.audioStorageId
      ? "Audio: voice recording"
      : makeTitle(url ? "" : cappedInput, url);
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
      ...(args.audioStorageId ? { audioStorageId: args.audioStorageId } : {}),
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
    if (!code) throw new ConvexError("Enter a room code.");
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_code", (q) => q.eq("code", code))
      .first();
    if (!room) {
      throw new ConvexError("Room not found. Check the code and try again.");
    }
    const existing = await ctx.db
      .query("players")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .take(MAX_PLAYERS);
    if (existing.length >= MAX_PLAYERS) {
      throw new ConvexError("This room is full.");
    }
    const joinStatus = await limiter.limit(ctx, "joinGlobal");
    if (!joinStatus.ok) {
      throw new ConvexError(
        `Too many people are joining right now. Try again in ${waitText(joinStatus.retryAfter)}.`,
      );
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

/**
 * Live room header: room fields + players. Returns null if code unknown.
 * Player ids act as bearer tokens for host actions and votes, so they are
 * never sent to other browsers: the caller passes its own id as `viewerId`
 * and gets back `isHost` / `isMember` / `isMe` instead.
 */
export const get = query({
  args: { code: v.string(), viewerId: v.optional(v.string()) },
  returns: v.union(
    v.null(),
    v.object({
      _id: v.id("rooms"),
      code: v.string(),
      title: v.string(),
      sourceText: v.string(),
      sourceUrl: v.optional(v.string()),
      guessMode: v.boolean(),
      isHost: v.boolean(),
      isMember: v.boolean(),
      status: roomStatus,
      error: v.optional(v.string()),
      activeClaimId: v.optional(v.id("claims")),
      revealAt: v.optional(v.number()),
      stage: v.optional(v.string()),
      players: v.array(
        v.object({
          key: v.string(),
          name: v.string(),
          color: v.string(),
          isMe: v.boolean(),
        }),
      ),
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
      .take(MAX_PLAYERS);
    const viewerId = args.viewerId
      ? ctx.db.normalizeId("players", args.viewerId)
      : null;
    return {
      _id: room._id,
      code: room.code,
      title: room.title,
      sourceText: room.sourceText,
      ...(room.sourceUrl !== undefined ? { sourceUrl: room.sourceUrl } : {}),
      guessMode: room.guessMode,
      isHost: viewerId !== null && room.hostPlayerId === viewerId,
      isMember: viewerId !== null && players.some((p) => p._id === viewerId),
      status: room.status,
      ...(room.error !== undefined ? { error: room.error } : {}),
      ...(room.activeClaimId !== undefined
        ? { activeClaimId: room.activeClaimId }
        : {}),
      ...(room.revealAt !== undefined ? { revealAt: room.revealAt } : {}),
      ...(room.stage !== undefined ? { stage: room.stage } : {}),
      players: players.map((player) => ({
        key: String(player._creationTime),
        name: player.name,
        color: player.color,
        isMe: player._id === viewerId,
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
    if (!room) throw new ConvexError("Room not found.");
    if (!room.guessMode)
      throw new ConvexError("Guess mode is off for this room.");
    if (room.hostPlayerId !== args.playerId) {
      throw new ConvexError("Only the host can start a round.");
    }
    const claim = await ctx.db.get("claims", args.claimId);
    if (!claim || claim.roomId !== room._id) {
      throw new ConvexError("Claim not found in this room.");
    }
    if (claim.status !== "done") {
      throw new ConvexError(
        "Wait for this claim to finish loading before starting a round.",
      );
    }
    if (claim.revealed) {
      throw new ConvexError("This claim has already been revealed.");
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
    if (!room) throw new ConvexError("Room not found.");
    if (!room.guessMode)
      throw new ConvexError("Guess mode is off for this room.");
    if (room.hostPlayerId !== args.playerId) {
      throw new ConvexError("Only the host can reveal the claim.");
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
