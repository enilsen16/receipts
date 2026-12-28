import { env } from "./_generated/server";
import { hostnameOf, type SourceDoc } from "./heuristics";

const FIRECRAWL_BASE = "https://api.firecrawl.dev/v2";
const FIRECRAWL_TIMEOUT_MS = 25000;

export type ScrapeResult = {
  markdown: string;
  title?: string;
  url?: string;
};

export function getFirecrawlKey(): string | undefined {
  const key = env.FIRECRAWL_API_KEY;
  if (typeof key !== "string") return undefined;
  const trimmed = key.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function hasFirecrawlKey(): boolean {
  return getFirecrawlKey() !== undefined;
}

async function firecrawlPost(path: string, body: unknown): Promise<unknown> {
  const key = getFirecrawlKey();
  if (!key) throw new Error("FIRECRAWL_API_KEY is not configured");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FIRECRAWL_TIMEOUT_MS);
  try {
    const response = await fetch(`${FIRECRAWL_BASE}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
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
        `Firecrawl ${path} failed with HTTP ${response.status}${detail ? `: ${detail}` : ""}`,
      );
    }
    return await response.json();
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(
        `Firecrawl request timed out after ${FIRECRAWL_TIMEOUT_MS / 1000}s`,
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Scrape a URL to markdown via Firecrawl v2. */
export async function scrapeUrl(url: string): Promise<ScrapeResult> {
  const json = await firecrawlPost("/scrape", {
    url,
    formats: ["markdown"],
    onlyMainContent: true,
  });
  const root = asRecord(json);
  if (root && root.success === false) {
    throw new Error(
      typeof root.error === "string"
        ? root.error
        : "Firecrawl could not scrape that URL",
    );
  }
  const data = asRecord(root?.data) ?? root ?? {};
  const markdown =
    typeof data.markdown === "string"
      ? data.markdown
      : typeof data.content === "string"
        ? data.content
        : "";
  const metadata = asRecord(data.metadata) ?? asRecord(root?.metadata) ?? {};
  // Don't fact-check an error page (dead link, paywall wall, bot block).
  const statusCode = Number(metadata.statusCode);
  if (Number.isFinite(statusCode) && statusCode >= 400) {
    throw new Error(
      statusCode === 404
        ? "that page wasn't found (404). Check the link"
        : `the site returned an error (HTTP ${statusCode}). Try pasting the article text instead`,
    );
  }
  const titleCandidate =
    typeof metadata.title === "string"
      ? metadata.title.trim()
      : typeof data.title === "string"
        ? data.title.trim()
        : "";
  const urlCandidate =
    typeof metadata.sourceURL === "string"
      ? metadata.sourceURL
      : typeof metadata.url === "string"
        ? metadata.url
        : typeof data.url === "string"
          ? data.url
          : undefined;
  return {
    markdown,
    title: titleCandidate || undefined,
    url: urlCandidate,
  };
}

/** Search the web via Firecrawl v2, returning up to 4 sources with markdown. */
export async function searchWeb(query: string): Promise<SourceDoc[]> {
  const json = await firecrawlPost("/search", {
    query,
    limit: 4,
    scrapeOptions: { formats: ["markdown"], onlyMainContent: true },
  });
  const root = asRecord(json);
  if (root && root.success === false) {
    throw new Error(
      typeof root.error === "string" ? root.error : "Firecrawl search failed",
    );
  }

  const data = root?.data;
  const dataRecord = asRecord(data);
  const raw: unknown[] = Array.isArray(data)
    ? data
    : Array.isArray(dataRecord?.web)
      ? (dataRecord.web as unknown[])
      : Array.isArray(dataRecord?.results)
        ? (dataRecord.results as unknown[])
        : Array.isArray(root?.web)
          ? (root.web as unknown[])
          : [];

  const sources: SourceDoc[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const record = asRecord(item);
    if (!record) continue;
    const url =
      typeof record.url === "string"
        ? record.url
        : typeof record.link === "string"
          ? record.link
          : "";
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const title =
      typeof record.title === "string" && record.title.trim()
        ? record.title.trim()
        : hostnameOf(url);
    const description =
      typeof record.description === "string"
        ? record.description
        : typeof record.snippet === "string"
          ? record.snippet
          : "";
    const markdown =
      typeof record.markdown === "string"
        ? record.markdown
        : typeof record.content === "string"
          ? record.content
          : typeof record.text === "string"
            ? record.text
            : "";
    sources.push({
      url,
      title,
      description,
      markdown: markdown || description,
    });
    if (sources.length >= 4) break;
  }
  return sources;
}
