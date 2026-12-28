import { getServiceToken } from "convex/server";
import { env } from "./_generated/server";
import {
  defaultSummary,
  hostnameOf,
  quoteStance,
  type ClaimLabel,
  type ClaimResult,
  type EvidenceItem,
  type SourceDoc,
  type Stance,
} from "./heuristics";

const GATEWAY_URL = "https://ai-gateway.convex.dev/v1/chat/completions";
const MODEL = "openai/gpt-4.1-mini";
const LLM_TIMEOUT_MS = 45000;
// Extraction is a short call that normally answers in a few seconds; give up
// on a stalled request quickly and retry rather than leave the room spinning.
const EXTRACT_TIMEOUT_MS = 12000;
const ASSEMBLYAI_GATEWAY_URL =
  "https://llmgw.us.assemblyai.com/v1/chat/completions";
const DEFAULT_ASSEMBLYAI_MODEL = "gemma-4-31b";
const DEFAULT_LLM_BASE_URL = "https://api.fireworks.ai/inference/v1";
const DEFAULT_LLM_MODEL = "accounts/fireworks/models/deepseek-v4p1-flash-1214";

/**
 * Provider order: own OpenAI-compatible key (LLM_API_KEY), then the AssemblyAI
 * LLM Gateway (ASSEMBLYAI_API_KEY), then the Convex AI Gateway.
 */
async function llmEndpoint(): Promise<{
  url: string;
  token: string;
  model: string;
}> {
  if (env.LLM_API_KEY) {
    const base = (env.LLM_BASE_URL ?? DEFAULT_LLM_BASE_URL).replace(/\/+$/, "");
    return {
      url: `${base}/chat/completions`,
      token: env.LLM_API_KEY,
      model: env.LLM_MODEL ?? DEFAULT_LLM_MODEL,
    };
  }
  if (env.ASSEMBLYAI_API_KEY) {
    return {
      url: ASSEMBLYAI_GATEWAY_URL,
      token: env.ASSEMBLYAI_API_KEY,
      model: env.ASSEMBLYAI_LLM_MODEL ?? DEFAULT_ASSEMBLYAI_MODEL,
    };
  }
  return {
    url: GATEWAY_URL,
    token: await getServiceToken("ai-gateway"),
    model: MODEL,
  };
}

type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Smaller models sometimes nest the answer ({"result": {...}}) or capitalize
 * keys. Find the object that carries label/evidence and lowercase its keys.
 */
function unwrapVerdict(value: unknown): Record<string, unknown> | null {
  const lower = (rec: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(rec).map(([k, v]) => [k.toLowerCase(), v]),
    );
  const queue: unknown[] = [value];
  for (let depth = 0; depth < 3 && queue.length > 0; depth++) {
    const next: unknown[] = [];
    for (const item of queue) {
      const candidates = Array.isArray(item) ? item : [item];
      for (const candidate of candidates) {
        const rec = asRecord(candidate);
        if (!rec) continue;
        const l = lower(rec);
        if ("label" in l || "evidence" in l || "verdict" in l) {
          if (!("label" in l) && "verdict" in l) l.label = l.verdict;
          return l;
        }
        next.push(...Object.values(rec));
      }
    }
    queue.splice(0, queue.length, ...next);
  }
  return null;
}

function cleanString(value: unknown): string {
  return typeof value === "string"
    ? value
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    : "";
}

/** Retries transient failures (rate limits, 5xx, network) with backoff. */
async function callGatewayJson(
  messages: ChatMessage[],
  timeoutMs = LLM_TIMEOUT_MS,
): Promise<unknown> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await callGatewayJsonOnce(messages, timeoutMs);
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      const transient = !/HTTP (400|401|403|404)\b/.test(message);
      if (!transient || attempt === 2) break;
      await new Promise((resolve) =>
        setTimeout(resolve, 1200 * (attempt + 1) + Math.random() * 800),
      );
    }
  }
  throw lastError;
}

async function callGatewayJsonOnce(
  messages: ChatMessage[],
  timeoutMs: number,
): Promise<unknown> {
  const { url, token, model } = await llmEndpoint();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages,
        response_format: { type: "json_object" },
        temperature: 0.2,
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      let detail = "";
      try {
        detail = (await response.text()).slice(0, 300);
      } catch {
        // ignore body read failures
      }
      throw new Error(
        `LLM request failed with HTTP ${response.status}${detail ? `: ${detail}` : ""}`,
      );
    }
    const json = asRecord(await response.json());
    const choices = Array.isArray(json?.choices) ? json.choices : [];
    const first = asRecord(choices[0]);
    const message = asRecord(first?.message);
    const content = typeof message?.content === "string" ? message.content : "";
    if (!content.trim())
      throw new Error("AI Gateway returned an empty response");
    try {
      return JSON.parse(content);
    } catch {
      // Some models wrap JSON in a markdown fence; try to recover the object.
      const start = content.indexOf("{");
      const end = content.lastIndexOf("}");
      if (start >= 0 && end > start) {
        return JSON.parse(content.slice(start, end + 1));
      }
      throw new Error("AI Gateway returned invalid JSON");
    }
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(
        `AI Gateway request timed out after ${LLM_TIMEOUT_MS / 1000}s`,
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** Extract up to 5 short, self-contained, checkable factual claims. */
export async function extractClaimsWithLLM(text: string): Promise<string[]> {
  const parsed = asRecord(
    await callGatewayJson(
      [
        {
          role: "system",
          content:
            'You extract checkable factual claims from text. Return ONLY a JSON object of the form {"claims": string[]}. Rules: at most 5 claims; each claim is a short, self-contained, checkable factual statement (keep names and numbers); skip opinions, questions, and vague statements; no markdown. If the text has no checkable claims, return {"claims": []}.',
        },
        {
          role: "user",
          content: `Extract the checkable factual claims from this text:\n\n${text.slice(0, 8000)}`,
        },
      ],
      EXTRACT_TIMEOUT_MS,
    ),
  );

  const rawClaims = Array.isArray(parsed?.claims) ? parsed.claims : [];
  const claims: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawClaims) {
    let claim = cleanString(raw);
    if (!claim) continue;
    if (claim.length > 240) claim = `${claim.slice(0, 237).trimEnd()}...`;
    if (claim.length < 8) continue;
    const key = claim.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    claims.push(claim);
    if (claims.length >= 5) break;
  }
  if (claims.length === 0) throw new Error("LLM returned no usable claims");
  return claims;
}

/** Label a claim against Firecrawl sources, returning validated evidence. */
export async function evaluateClaimWithLLM(
  claim: string,
  sources: SourceDoc[],
): Promise<ClaimResult> {
  const usable = sources.slice(0, 4);
  if (usable.length === 0) {
    return {
      label: "no_source",
      summary: "No relevant source was found for this claim.",
      evidence: [],
    };
  }

  const sourceBlock = usable
    .map((source, index) => {
      const content =
        (source.markdown || source.description || "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 2500) || "(no content)";
      return `[${index + 1}] title: ${source.title}\nurl: ${source.url}\ncontent: ${content}`;
    })
    .join("\n\n");

  const messages: Parameters<typeof callGatewayJson>[0] = [
    {
      role: "system",
      content:
        'You check a factual claim against web sources. Return ONLY a JSON object: {"label": "supported" | "contested" | "no_source", "summary": string, "evidence": [{"url": string, "title": string, "quote": string, "stance": "supports" | "refutes" | "context"}]}. Rules: label is "supported" when sources clearly support the claim, "contested" when sources disagree or mostly refute the claim, "no_source" when no source addresses it; summary is 1-2 neutral sentences explaining the label and must never claim certainty or call the claim definitively true/false; at most 3 evidence items; each quote is a short verbatim-ish excerpt (max 220 characters) from that source; each url MUST be one of the provided source urls; stance is "supports" when the quote confirms the claim, "refutes" when it contradicts or debunks it, and "context" only when it is related but neither confirms nor denies it. If any quote confirms or contradicts the claim, the label must be "supported" or "contested", never "no_source". Use "no_source" only when no source addresses the claim, with an empty evidence array.',
    },
    {
      role: "user",
      content: `Claim: ${claim}\n\nSources:\n${sourceBlock}`,
    },
  ];
  // Models sometimes cite a source by number or with a slightly different URL
  // (trailing slash, www, tracking params). Match leniently, but only ever
  // to one of the provided sources.
  const normUrl = (raw: string) =>
    raw
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .replace(/[?#].*$/, "")
      .replace(/\/+$/, "");
  const byNorm = new Map(usable.map((source) => [normUrl(source.url), source]));
  const matchSource = (value: unknown) => {
    const raw = cleanString(value);
    const index = /^\[?(\d{1,2})\]?$/.exec(raw);
    if (index) return usable[Number(index[1]) - 1];
    return byNorm.get(normUrl(raw));
  };

  const buildEvidence = (parsed: Record<string, unknown>): EvidenceItem[] => {
    const rawEvidence = Array.isArray(parsed.evidence) ? parsed.evidence : [];
    const evidence: EvidenceItem[] = [];
    const seenEvidence = new Set<string>();
    for (const item of rawEvidence) {
      const record = asRecord(item);
      if (!record) continue;
      const source = matchSource(record.url);
      if (!source) continue;
      const url = source.url;

      const stanceRaw = cleanString(record.stance).toLowerCase();
      const stance: Stance =
        stanceRaw === "supports" ||
        stanceRaw === "refutes" ||
        stanceRaw === "context"
          ? stanceRaw
          : "context";

      let quote = cleanString(record.quote);
      if (!quote)
        quote = cleanString(source.description || source.markdown).slice(
          0,
          200,
        );
      if (quote.length > 220) quote = `${quote.slice(0, 217).trimEnd()}...`;
      if (!quote) continue;

      const title =
        cleanString(record.title) || source.title || hostnameOf(url);
      const key = `${url}|${quote}`;
      if (seenEvidence.has(key)) continue;
      seenEvidence.add(key);
      evidence.push({ url, title, quote, stance });
      if (evidence.length >= 3) break;
    }
    return evidence;
  };

  // Retry when the answer is unusable, or claims a verdict with no citable
  // evidence (otherwise the claim would be silently downgraded to no_source).
  let parsed: Record<string, unknown> | null = null;
  let evidence: EvidenceItem[] = [];
  const conversation = [...messages];
  for (let attempt = 0; attempt < 3; attempt++) {
    const candidate = unwrapVerdict(await callGatewayJson(conversation));
    if (!candidate) continue;
    const candidateEvidence = buildEvidence(candidate);
    const claimedLabel = cleanString(candidate.label).toLowerCase();
    parsed = candidate;
    evidence = candidateEvidence;
    if (claimedLabel === "no_source" && candidateEvidence.length > 0) {
      // Self-contradiction: "no source" while quoting sources about the
      // claim. Show the model its answer and ask it to re-judge.
      conversation.push(
        { role: "assistant", content: JSON.stringify(candidate) },
        {
          role: "user",
          content:
            'You labeled this "no_source" but quoted sources that discuss the claim. Re-read each quote: if it confirms the claim, its stance is "supports"; if it contradicts or debunks it, "refutes". Then set the label to "supported" or "contested" accordingly. Use "no_source" only if none of the sources address the claim, with an empty evidence array. Return the corrected JSON object only.',
        },
      );
      continue;
    }
    if (candidateEvidence.length > 0 || claimedLabel === "no_source") break;
  }
  if (!parsed) throw new Error("LLM response had no label or evidence");

  // Last resort for a model that insists on "no_source" while quoting sources
  // that discuss the claim: score each quote with the keyword matcher.
  if (
    cleanString(parsed.label).toLowerCase() === "no_source" &&
    evidence.length > 0 &&
    evidence.every((e) => e.stance === "context")
  ) {
    const restanced = evidence.map((e) => ({
      ...e,
      stance: quoteStance(claim, e.quote) ?? e.stance,
    }));
    if (restanced.some((e) => e.stance !== "context")) {
      evidence = restanced;
      parsed = { ...parsed, label: undefined };
    }
  }

  const labelRaw = cleanString(parsed.label).toLowerCase();
  let label: ClaimLabel | undefined =
    labelRaw === "supported" ||
    labelRaw === "contested" ||
    labelRaw === "no_source"
      ? labelRaw
      : undefined;

  const supports = evidence.filter((e) => e.stance === "supports").length;
  const refutes = evidence.filter((e) => e.stance === "refutes").length;

  if (!label) {
    label =
      refutes > 0 ? "contested" : supports > 0 ? "supported" : "no_source";
  }
  if (label === "supported" && supports === 0) {
    label = refutes > 0 ? "contested" : "no_source";
  }
  if (label === "contested" && evidence.length === 0) {
    label = "no_source";
  }

  let summary = cleanString(parsed.summary);
  if (summary.length > 420) summary = `${summary.slice(0, 417).trimEnd()}...`;
  if (!summary)
    summary = defaultSummary(label, supports, refutes, evidence.length);

  return { label, summary, evidence };
}
