import { env } from "./_generated/server";

// Supermemory remembers which web sources were found for past claims. When a
// new claim means the same thing (semantic match), we reuse those sources and
// skip the Firecrawl search. The LLM still judges the new wording, so a
// negated or reworded claim gets its own label.

const API = "https://api.supermemory.ai";
const NAMESPACE = "receipts_claim_sources";
// Paraphrases of the same claim scored ~0.77; unrelated claims ~0.5.
const MIN_SIMILARITY = 0.75;

export function hasSupermemoryKey(): boolean {
  return Boolean(env.SUPERMEMORY_API_KEY);
}

async function post(path: string, body: unknown): Promise<unknown> {
  const res = await fetch(`${API}/ns/${NAMESPACE}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.SUPERMEMORY_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Supermemory HTTP ${res.status}`);
  return await res.json();
}

/** Find the cache id of sources gathered for a semantically matching claim. */
export async function recallSources(
  claimText: string,
): Promise<{ cacheId: string; similarity: number } | null> {
  const json = (await post("/search", {
    query: claimText,
    searchMode: "chunks",
    limit: 1,
    threshold: MIN_SIMILARITY,
  })) as {
    results?: Array<{
      similarity?: number;
      metadata?: Record<string, unknown>;
    }>;
  };
  const top = json.results?.[0];
  const cacheId = top?.metadata?.cacheId;
  if (!top || typeof cacheId !== "string") return null;
  if ((top.similarity ?? 0) < MIN_SIMILARITY) return null;
  return { cacheId, similarity: top.similarity ?? 0 };
}

/** Index a claim so future similar claims can reuse its sources. */
export async function rememberSources(
  cacheId: string,
  claimText: string,
): Promise<void> {
  await post("/document", {
    id: `claim_${cacheId}`,
    content: claimText,
    taskType: "superrag", // chunk + embed only; no fact extraction needed
    metadata: { cacheId },
  });
}
