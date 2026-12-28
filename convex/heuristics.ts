// Pure helpers used for fallbacks and mock data. No Convex runtime APIs here.

export type ClaimLabel = "supported" | "contested" | "no_source";
export type Stance = "supports" | "refutes" | "context";

export type EvidenceItem = {
  url: string;
  title: string;
  quote: string;
  stance: Stance;
};

export type ClaimResult = {
  label: ClaimLabel;
  summary: string;
  evidence: EvidenceItem[];
};

export type SourceDoc = {
  url: string;
  title: string;
  description: string;
  markdown: string;
};

export function hostnameOf(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return host || url;
  } catch {
    return url;
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function collapse(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function dedupe(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

/**
 * Heuristic claim extraction used when the AI Gateway is unavailable.
 * Splits into sentences and keeps 12-200 char ones that contain a digit,
 * a capitalized word after the first, or "is/was/are/were". Max 5.
 */
export function heuristicExtractClaims(text: string): string[] {
  const normalized = text.replace(/\r\n/g, "\n");
  const sentences = normalized
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => collapse(s.replace(/^[#>*\-•\s]+/, "")))
    .filter(Boolean);

  const candidates: string[] = [];
  for (const sentence of sentences) {
    if (sentence.length < 12 || sentence.length > 200) continue;
    const hasDigit = /\d/.test(sentence);
    const rest = sentence.slice(1);
    const hasCapitalizedAfterFirst = /[A-Z]/.test(rest);
    const hasCopula = /\b(is|was|are|were)\b/i.test(sentence);
    const isQuestion = sentence.endsWith("?");
    const wordCount = sentence.split(/\s+/).length;
    if (!isQuestion && (hasDigit || hasCapitalizedAfterFirst || hasCopula || wordCount >= 5)) {
      candidates.push(sentence);
    }
  }

  const picked = dedupe(candidates).slice(0, 5);
  if (picked.length > 0) return picked;

  // Nothing matched the rules: keep the first few readable sentences so the
  // room isn't empty.
  const fallback = sentences
    .filter((s) => s.length >= 12)
    .slice(0, 3)
    .map((s) => (s.length > 200 ? `${s.slice(0, 197).trimEnd()}...` : s));
  if (fallback.length > 0) return dedupe(fallback);

  const whole = collapse(normalized);
  if (whole.length >= 5) {
    return [whole.length > 200 ? `${whole.slice(0, 197).trimEnd()}...` : whole];
  }
  return [];
}

const MOCK_LABELS: ClaimLabel[] = ["supported", "contested", "no_source"];

function trimClaim(claim: string): string {
  const clean = collapse(claim).replace(/[.!?]+$/, "");
  return clean.length > 110 ? `${clean.slice(0, 107).trimEnd()}...` : clean;
}

function mockQuote(quote: string): string {
  const clean = collapse(quote);
  return clean.length > 220 ? `${clean.slice(0, 217).trimEnd()}...` : clean;
}

/**
 * Deterministic demo evidence when FIRECRAWL_API_KEY is missing.
 * Label rotates by claim index: supported, contested, no_source.
 */
export function buildMockResult(
  claim: string,
  index: number,
): { label: ClaimLabel; summary: string; evidence: EvidenceItem[] } {
  const label = MOCK_LABELS[((index % 3) + 3) % 3];
  const safeClaim = trimClaim(claim);
  const title = "Demo source (add FIRECRAWL_API_KEY for real search)";
  const base = `https://example.org/demo/claim-${index + 1}`;
  const item = (slug: string, stance: Stance, quote: string): EvidenceItem => ({
    url: `${base}/${slug}`,
    title,
    quote: mockQuote(quote),
    stance,
  });

  if (label === "supported") {
    return {
      label,
      summary:
        "Demo data: placeholder sources illustrate a claim that holds up. Add FIRECRAWL_API_KEY to run a real search.",
      evidence: [
        item(
          "supporting-1",
          "supports",
          `Demo excerpt: reference material consistent with "${safeClaim}".`,
        ),
        item(
          "supporting-2",
          "supports",
          `Demo excerpt: a second reference agreeing with "${safeClaim}".`,
        ),
      ],
    };
  }

  if (label === "contested") {
    return {
      label,
      summary:
        "Demo data: placeholder sources illustrate a claim where sources disagree. Add FIRECRAWL_API_KEY to run a real search.",
      evidence: [
        item(
          "for-1",
          "supports",
          `Demo excerpt: one reference repeats the claim that ${safeClaim}.`,
        ),
        item(
          "against-1",
          "refutes",
          `Demo excerpt: another reference disputes the claim that ${safeClaim}.`,
        ),
      ],
    };
  }

  return {
    label,
    summary:
      "Demo data: placeholder sources illustrate a claim with no clear source found. Add FIRECRAWL_API_KEY to run a real search.",
    evidence: [
      item(
        "context-1",
        "context",
        `Demo excerpt: no reliable source found for "${safeClaim}" in this demo search.`,
      ),
      item(
        "context-2",
        "context",
        `Demo excerpt: additional context unavailable in demo mode for "${safeClaim}".`,
      ),
    ],
  };
}

const STOP_WORDS = new Set([
  "the", "and", "for", "that", "with", "this", "from", "have", "has", "are",
  "was", "were", "will", "would", "could", "should", "about", "into", "over",
  "after", "before", "than", "then", "they", "their", "them", "there", "which",
  "while", "what", "when", "where", "who", "whom", "whose", "been", "being",
  "also", "more", "most", "some", "such", "only", "very", "just", "like",
  "your", "you", "our", "its", "not", "but", "all", "any", "can", "did",
  "does", "had", "her", "his", "she", "him", "how", "out", "off", "per",
  "via", "use", "used", "using", "one", "two", "may", "might", "must",
]);

function tokenize(value: string): string[] {
  const matches = value.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return Array.from(new Set(matches.filter((t) => t.length > 2 && !STOP_WORDS.has(t))));
}

const REFUTE_CUE =
  /\b(myths?|misconceptions?|false(?:hood)?|debunk(?:ed|s)?|not true|isn'?t true|untrue|hoax|no evidence|not visible|invisible|cannot be seen|can'?t be seen|can ?not see|could not see|couldn'?t see|incorrect|inaccurate|misleading|not actually|isn'?t actually|urban legend)\b/i;

function stripMarkdown(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ") // images
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // links -> text
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_`>|]+/g, " ");
}

function sentencesOf(text: string): string[] {
  return stripMarkdown(text)
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => collapse(s))
    .filter((s) => s.length >= 30 && s.length <= 320 && !s.endsWith("?"));
}

/** Best-matching sentence, preferring one with a refutation cue when asked. */
function bestSentence(
  text: string,
  tokens: string[],
  preferCue: boolean,
): { sentence: string; hits: number; cue: boolean } | null {
  let best: { sentence: string; hits: number; cue: boolean; score: number } | null = null;
  for (const sentence of sentencesOf(text).slice(0, 400)) {
    const lower = sentence.toLowerCase();
    const hits = tokens.filter((t) => lower.includes(t)).length;
    if (hits < Math.min(2, tokens.length)) continue;
    const cue = REFUTE_CUE.test(sentence);
    const score = hits + (preferCue && cue ? 3 : 0);
    if (!best || score > best.score) best = { sentence, hits, cue, score };
  }
  return best;
}

export function defaultSummary(
  label: ClaimLabel,
  supports: number,
  refutes: number,
  total: number,
): string {
  if (label === "supported") {
    return refutes > 0
      ? `Sources mostly support this claim, with ${refutes} refuting.`
      : `Found ${Math.max(supports, 1)} source(s) that support this claim.`;
  }
  if (label === "contested") {
    if (supports > 0 && refutes > 0) {
      return `Sources disagree: ${supports} support and ${refutes} refute this claim.`;
    }
    return `Sources mostly refute this claim (${refutes} refuting, ${supports} supporting).`;
  }
  return total > 0
    ? "Related sources were found, but none clearly support or refute this claim."
    : "No relevant source was found for this claim.";
}

/**
 * Fallback labeling when Firecrawl returned sources but the LLM call failed.
 * Uses simple token overlap with the source content.
 */
const NEGATION = /\b(not|never|no|none|cannot|isn't|aren't|wasn't|weren't|doesn't|don't|didn't|can't|won't)\b/i;

/**
 * Keyword stance for one quote. Returns null for negated claims, where word
 * overlap can't tell agreement from disagreement.
 */
export function quoteStance(claim: string, quote: string): Stance | null {
  if (NEGATION.test(claim)) return null;
  const tokens = tokenize(claim);
  if (tokens.length === 0) return null;
  if (REFUTE_CUE.test(quote)) return "refutes";
  const lower = quote.toLowerCase();
  const hits = tokens.filter((t) => lower.includes(t)).length;
  return hits / tokens.length >= 0.6 ? "supports" : "context";
}

export function heuristicEvaluateClaim(claim: string, sources: SourceDoc[]): ClaimResult {
  if (sources.length === 0) {
    return {
      label: "no_source",
      summary: "No relevant source was found for this claim.",
      evidence: [],
    };
  }
  const tokens = tokenize(claim);
  if (tokens.length === 0) {
    return {
      label: "no_source",
      summary: "No relevant source was found for this claim.",
      evidence: [],
    };
  }

  const scored = sources
    .map((source) => {
      const haystack = `${source.title} ${source.description} ${source.markdown.slice(0, 6000)}`.toLowerCase();
      const hits = tokens.filter((t) => haystack.includes(t)).length;
      return { source, coverage: hits / tokens.length };
    })
    .filter((entry) => entry.coverage >= 0.3)
    .sort((a, b) => b.coverage - a.coverage)
    .slice(0, 3);

  if (scored.length === 0) {
    return {
      label: "no_source",
      summary: "No relevant source was found for this claim.",
      evidence: [],
    };
  }

  const evidence: EvidenceItem[] = scored.map(({ source, coverage }) => {
    const body = `${source.description}\n${source.markdown.slice(0, 20000)}`;
    const titleCue = REFUTE_CUE.test(source.title);
    const match = bestSentence(body, tokens, true);
    const refutes = titleCue || Boolean(match?.cue);
    let quote = collapse(match?.sentence ?? source.description ?? source.title);
    if (quote.length > 220) quote = `${quote.slice(0, 217).trimEnd()}...`;
    return {
      url: source.url,
      title: source.title || hostnameOf(source.url),
      quote,
      stance: refutes
        ? "refutes"
        : coverage >= 0.55 && match && match.hits / tokens.length >= 0.6
          ? "supports"
          : "context",
    };
  });

  const supports = evidence.filter((e) => e.stance === "supports").length;
  const refutes = evidence.filter((e) => e.stance === "refutes").length;
  const label: ClaimLabel =
    refutes > 0 ? "contested" : supports > 0 ? "supported" : "no_source";
  return {
    label,
    summary: `${defaultSummary(label, supports, refutes, evidence.length)} (Keyword match, not AI. Read the quotes.)`,
    evidence,
  };
}
