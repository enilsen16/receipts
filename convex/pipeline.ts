import { v } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { claimLabel, stance } from "./schema";
import { hasFirecrawlKey, scrapeUrl, searchWeb } from "./firecrawl";
import {
  hasSupermemoryKey,
  recallSources,
  rememberSources,
} from "./supermemory";
import type { SourceDoc } from "./heuristics";
import { reportToSentry } from "./sentry";
import {
  hasAssemblyAIKey,
  isMediaContentType,
  looksLikeMediaUrl,
  transcribeUrl,
} from "./assemblyai";
import { extractClaimsWithLLM, evaluateClaimWithLLM } from "./llm";
import {
  buildMockResult,
  heuristicEvaluateClaim,
  heuristicExtractClaims,
  sleep,
} from "./heuristics";

const MAX_SOURCE_TEXT = 8000;
const LLM_BUDGET_MS = 60_000;
// Past this, fall back to keyword extraction so the room never stalls.
const EXTRACT_BUDGET_MS = 30_000;

/**
 * Keep the prose of a scraped page: drop images, link-only lines (nav menus,
 * language lists), tables, and short fragments, and unwrap inline links.
 * Otherwise sites like Wikipedia spend the whole text budget on navigation.
 */
function readableText(markdown: string): string {
  const lines: string[] = [];
  for (const raw of markdown.split("\n")) {
    const line = raw
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "") // images
      .replace(/\[\\\[\d+\\\]\]\([^)]*\)?/g, "") // escaped citation links
      .replace(/\[([^\]]*)\]\(\S*?(?:\s+"[^"]*")?\)/g, "$1") // [text](url "title") -> text
      .replace(/\s+"[^"]*"\)/g, "") // leftover link titles
      .replace(/https?:\/\/\S+/g, "") // bare URLs
      .replace(/\[\d+\]/g, "") // citation markers like [12]
      .replace(/^[\s>*#|-]+/, "")
      .trim();
    if (raw.trim().startsWith("|")) continue; // tables
    if (line.split(/\s+/).length < 8) continue; // headings, nav, fragments
    lines.push(line);
  }
  const prose = lines.join("\n\n");
  return prose.length >= 200 ? prose : markdown;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return typeof error === "string" ? error : "Unknown error";
}

export const getRoomForProcessing = internalQuery({
  args: { roomId: v.id("rooms") },
  returns: v.union(
    v.null(),
    v.object({
      sourceText: v.string(),
      sourceUrl: v.optional(v.string()),
      audioUrl: v.optional(v.string()),
    }),
  ),
  handler: async (ctx, { roomId }) => {
    const room = await ctx.db.get("rooms", roomId);
    if (!room) return null;
    const audioUrl = room.audioStorageId
      ? ((await ctx.storage.getUrl(room.audioStorageId)) ?? undefined)
      : undefined;
    return { sourceText: room.sourceText, sourceUrl: room.sourceUrl, audioUrl };
  },
});

export const getClaimForCheck = internalQuery({
  args: { claimId: v.id("claims") },
  returns: v.union(
    v.null(),
    v.object({
      roomId: v.id("rooms"),
      index: v.number(),
      text: v.string(),
    }),
  ),
  handler: async (ctx, { claimId }) => {
    const claim = await ctx.db.get("claims", claimId);
    if (!claim) return null;
    const room = await ctx.db.get("rooms", claim.roomId);
    if (!room) return null;
    return { roomId: claim.roomId, index: claim.index, text: claim.text };
  },
});

export const setRoomError = internalMutation({
  args: { roomId: v.id("rooms"), error: v.string() },
  returns: v.null(),
  handler: async (ctx, { roomId, error }) => {
    const room = await ctx.db.get("rooms", roomId);
    if (!room) return null;
    await ctx.db.patch("rooms", roomId, { status: "error", error });
    return null;
  },
});

export const setRoomSourceText = internalMutation({
  args: { roomId: v.id("rooms"), sourceText: v.string() },
  returns: v.null(),
  handler: async (ctx, { roomId, sourceText }) => {
    const room = await ctx.db.get("rooms", roomId);
    if (!room) return null;
    await ctx.db.patch("rooms", roomId, { sourceText });
    return null;
  },
});

export const setRoomStage = internalMutation({
  args: { roomId: v.id("rooms"), stage: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { roomId, stage }) => {
    const room = await ctx.db.get("rooms", roomId);
    if (!room) return null;
    await ctx.db.patch("rooms", roomId, { stage });
    return null;
  },
});

export const insertClaims = internalMutation({
  args: { roomId: v.id("rooms"), claims: v.array(v.string()) },
  returns: v.array(v.id("claims")),
  handler: async (ctx, { roomId, claims }) => {
    const room = await ctx.db.get("rooms", roomId);
    if (!room) throw new Error("Room not found");
    const ids: Id<"claims">[] = [];
    for (let i = 0; i < claims.length; i++) {
      const id = await ctx.db.insert("claims", {
        roomId,
        index: i,
        text: claims[i],
        status: "searching",
        revealed: false,
      });
      ids.push(id);
    }
    await ctx.db.patch("rooms", roomId, { status: "ready", error: undefined });
    return ids;
  },
});

export const completeClaim = internalMutation({
  args: {
    claimId: v.id("claims"),
    label: claimLabel,
    summary: v.string(),
    usedMock: v.boolean(),
    fromMemory: v.optional(v.boolean()),
    evidence: v.array(
      v.object({
        url: v.string(),
        title: v.string(),
        quote: v.string(),
        stance,
      }),
    ),
  },
  returns: v.null(),
  handler: async (
    ctx,
    { claimId, label, summary, usedMock, fromMemory, evidence },
  ) => {
    const claim = await ctx.db.get("claims", claimId);
    if (!claim) return null;
    const room = await ctx.db.get("rooms", claim.roomId);
    const guessMode = room?.guessMode ?? false;

    for (const item of evidence) {
      await ctx.db.insert("evidence", {
        roomId: claim.roomId,
        claimId,
        url: item.url,
        title: item.title,
        quote: item.quote,
        stance: item.stance,
      });
    }

    await ctx.db.patch("claims", claimId, {
      status: "done",
      label,
      summary,
      usedMock,
      ...(fromMemory ? { fromMemory: true } : {}),
      revealed: !guessMode,
    });
    return null;
  },
});

const sourceDoc = v.object({
  url: v.string(),
  title: v.string(),
  description: v.string(),
  markdown: v.string(),
});

export const saveSourceCache = internalMutation({
  args: { claimText: v.string(), sources: v.array(sourceDoc) },
  returns: v.id("sourceCache"),
  handler: async (ctx, args) => {
    return await ctx.db.insert("sourceCache", {
      claimText: args.claimText,
      sources: args.sources.map((s) => ({
        url: s.url,
        title: s.title,
        description: s.description.slice(0, 1000),
        markdown: s.markdown.slice(0, 6000),
      })),
    });
  },
});

export const getSourceCache = internalQuery({
  args: { cacheId: v.string() },
  returns: v.union(v.null(), v.array(sourceDoc)),
  handler: async (ctx, { cacheId }) => {
    const id = ctx.db.normalizeId("sourceCache", cacheId);
    if (!id) return null;
    const row = await ctx.db.get("sourceCache", id);
    return row ? row.sources : null;
  },
});

export const failClaim = internalMutation({
  args: { claimId: v.id("claims") },
  returns: v.null(),
  handler: async (ctx, { claimId }) => {
    const claim = await ctx.db.get("claims", claimId);
    if (!claim) return null;
    const room = await ctx.db.get("rooms", claim.roomId);
    const guessMode = room?.guessMode ?? false;
    await ctx.db.patch("claims", claimId, {
      status: "error",
      revealed: !guessMode,
    });
    return null;
  },
});

export const revealClaim = internalMutation({
  args: { roomId: v.id("rooms"), claimId: v.id("claims") },
  returns: v.null(),
  handler: async (ctx, { roomId, claimId }) => {
    const room = await ctx.db.get("rooms", roomId);
    if (!room) return null;
    // No-op if the host started a different round (or already revealed).
    if (room.activeClaimId !== claimId) return null;
    const claim = await ctx.db.get("claims", claimId);
    if (claim && claim.roomId === roomId) {
      await ctx.db.patch("claims", claimId, { revealed: true });
    }
    await ctx.db.patch("rooms", roomId, {
      activeClaimId: undefined,
      revealAt: undefined,
    });
    return null;
  },
});

export const processRoom = internalAction({
  args: { roomId: v.id("rooms") },
  returns: v.null(),
  handler: async (ctx, { roomId }) => {
    try {
      const room = await ctx.runQuery(internal.pipeline.getRoomForProcessing, {
        roomId,
      });
      if (!room) return null;

      let text = room.sourceText;

      const mediaUrl =
        room.audioUrl ??
        (room.sourceUrl !== undefined &&
        hasAssemblyAIKey() &&
        (looksLikeMediaUrl(room.sourceUrl) ||
          (await isMediaContentType(room.sourceUrl)))
          ? room.sourceUrl
          : undefined);

      if (mediaUrl) {
        // Podcast / video link: AssemblyAI speech-to-text, then the usual flow.
        await ctx.runMutation(internal.pipeline.setRoomStage, {
          roomId,
          stage: "transcribing",
        });
        try {
          text = (await transcribeUrl(mediaUrl)).slice(0, MAX_SOURCE_TEXT);
          await ctx.runMutation(internal.pipeline.setRoomSourceText, {
            roomId,
            sourceText: text,
          });
          await ctx.runMutation(internal.pipeline.setRoomStage, {
            roomId,
            stage: "extracting",
          });
        } catch (error) {
          await reportToSentry(error, { stage: "transcribe" });
          await ctx.runMutation(internal.pipeline.setRoomError, {
            roomId,
            error: `Couldn't transcribe that audio: ${errorMessage(error)}`,
          });
          return null;
        }
      } else if (room.sourceUrl) {
        if (!hasFirecrawlKey()) {
          await ctx.runMutation(internal.pipeline.setRoomError, {
            roomId,
            error:
              "Reading a URL needs a Firecrawl API key. Add FIRECRAWL_API_KEY to your Convex deployment, or paste the article text instead.",
          });
          return null;
        }
        try {
          const scraped = await scrapeUrl(room.sourceUrl);
          text = readableText(scraped.markdown).slice(0, MAX_SOURCE_TEXT);
          if (!text.trim()) {
            throw new Error("No readable text was found at that URL.");
          }
          await ctx.runMutation(internal.pipeline.setRoomSourceText, {
            roomId,
            sourceText: text,
          });
        } catch (error) {
          await ctx.runMutation(internal.pipeline.setRoomError, {
            roomId,
            error: `Couldn't read that URL: ${errorMessage(error)}`,
          });
          return null;
        }
      }

      if (!text.trim()) {
        await ctx.runMutation(internal.pipeline.setRoomError, {
          roomId,
          error: "No text was provided to check.",
        });
        return null;
      }

      let claims: string[];
      try {
        claims = await withTimeout(
          extractClaimsWithLLM(text),
          EXTRACT_BUDGET_MS,
        );
      } catch (error) {
        console.warn("LLM claim extraction failed, using heuristics:", error);
        await reportToSentry(error, { stage: "extract_llm" });
        claims = heuristicExtractClaims(text);
      }
      if (claims.length === 0) claims = heuristicExtractClaims(text);
      if (claims.length === 0) {
        await ctx.runMutation(internal.pipeline.setRoomError, {
          roomId,
          error: "Couldn't find any checkable factual claims in that text.",
        });
        return null;
      }

      const claimIds: Id<"claims">[] = await ctx.runMutation(
        internal.pipeline.insertClaims,
        { roomId, claims },
      );
      // Stagger slightly so free-tier LLM rate limits aren't hit all at once.
      for (const [i, claimId] of claimIds.entries()) {
        await ctx.scheduler.runAfter(i * 400, internal.pipeline.checkClaim, {
          claimId,
        });
      }
      return null;
    } catch (error) {
      await reportToSentry(error, { stage: "extract" });
      try {
        await ctx.runMutation(internal.pipeline.setRoomError, {
          roomId,
          error: `Extraction failed: ${errorMessage(error)}`,
        });
      } catch {
        // Best effort; nothing else we can do here.
      }
      return null;
    }
  },
});

export const checkClaim = internalAction({
  args: { claimId: v.id("claims") },
  returns: v.null(),
  handler: async (ctx, { claimId }) => {
    try {
      const info = await ctx.runQuery(internal.pipeline.getClaimForCheck, {
        claimId,
      });
      if (!info) return null;

      if (!hasFirecrawlKey()) {
        // Mock mode: stagger evidence arrival so the UI streams in.
        const delayMs = 1000 + ((info.index * 617 + 250) % 1500);
        await sleep(delayMs);
        const mock = buildMockResult(info.text, info.index);
        await ctx.runMutation(internal.pipeline.completeClaim, {
          claimId,
          label: mock.label,
          summary: mock.summary,
          evidence: mock.evidence,
          usedMock: true,
        });
        return null;
      }

      // Supermemory: reuse sources found for a semantically matching claim.
      let sources: SourceDoc[] = [];
      let fromMemory = false;
      if (hasSupermemoryKey()) {
        try {
          const hit = await recallSources(info.text);
          if (hit) {
            const cached = await ctx.runQuery(
              internal.pipeline.getSourceCache,
              { cacheId: hit.cacheId },
            );
            if (cached && cached.length > 0) {
              sources = cached;
              fromMemory = true;
            }
          }
        } catch (error) {
          console.warn("Supermemory recall failed, searching instead:", error);
          await reportToSentry(error, { stage: "supermemory_recall" });
        }
      }

      // Free-tier Firecrawl occasionally returns nothing or 429s under
      // parallel load; retry before concluding there are no sources.
      for (let attempt = 0; attempt < 3 && !fromMemory; attempt++) {
        try {
          sources = await searchWeb(info.text);
          if (sources.length > 0) break;
        } catch (error) {
          if (attempt === 2) throw error;
        }
        await sleep(1500 * (attempt + 1));
      }
      if (sources.length === 0) {
        await ctx.runMutation(internal.pipeline.completeClaim, {
          claimId,
          label: "no_source",
          summary: "No relevant source was found for this claim.",
          evidence: [],
          usedMock: false,
        });
        return null;
      }

      if (!fromMemory && hasSupermemoryKey()) {
        try {
          const cacheId = await ctx.runMutation(
            internal.pipeline.saveSourceCache,
            { claimText: info.text, sources },
          );
          await rememberSources(cacheId, info.text);
        } catch (error) {
          console.warn("Supermemory remember failed:", error);
          await reportToSentry(error, { stage: "supermemory_remember" });
        }
      }

      let result;
      try {
        // Cap the whole AI step (retries included) so a slow or rate-limited
        // model can't leave a claim spinning for minutes.
        result = await withTimeout(
          evaluateClaimWithLLM(info.text, sources),
          LLM_BUDGET_MS,
        );
      } catch (error) {
        console.warn("LLM claim evaluation failed, using heuristics:", error);
        await reportToSentry(error, { stage: "evaluate_llm" });
        result = heuristicEvaluateClaim(info.text, sources);
      }

      await ctx.runMutation(internal.pipeline.completeClaim, {
        claimId,
        label: result.label,
        summary: result.summary,
        evidence: result.evidence,
        usedMock: false,
        fromMemory,
      });
      return null;
    } catch (error) {
      await reportToSentry(error, { stage: "check_claim" });
      try {
        await ctx.runMutation(internal.pipeline.failClaim, { claimId });
      } catch {
        // Best effort: never leave the claim stuck in "searching".
      }
      return null;
    }
  },
});
