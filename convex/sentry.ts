import { env } from "./_generated/server";

/**
 * Minimal server-side Sentry reporting over the envelope HTTP API, so backend
 * failures (transcription, scraping, LLM, Supermemory) show up next to
 * browser errors without pulling a Node SDK into the Convex runtime.
 * Best effort: never throws, and does nothing when SENTRY_DSN is unset.
 */
export async function reportToSentry(
  error: unknown,
  tags: Record<string, string> = {},
): Promise<void> {
  const dsn = env.SENTRY_DSN;
  if (!dsn) return;
  try {
    const url = new URL(dsn);
    const projectId = url.pathname.replace(/^\//, "");
    const endpoint = `${url.protocol}//${url.host}/api/${projectId}/envelope/`;
    const eventId = crypto.randomUUID().replace(/-/g, "");
    const err = error instanceof Error ? error : new Error(String(error));
    const event = {
      event_id: eventId,
      timestamp: Date.now() / 1000,
      platform: "javascript",
      level: "error",
      environment: "convex",
      server_name: "convex",
      tags: { runtime: "convex", ...tags },
      exception: {
        values: [
          {
            type: err.name || "Error",
            value: err.message,
            stacktrace: err.stack
              ? {
                  frames: err.stack
                    .split("\n")
                    .slice(1, 30)
                    .reverse()
                    .map((line) => ({ function: line.trim() })),
                }
              : undefined,
          },
        ],
      },
    };
    const body = [
      JSON.stringify({ event_id: eventId, dsn, sent_at: new Date().toISOString() }),
      JSON.stringify({ type: "event" }),
      JSON.stringify(event),
    ].join("\n");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-sentry-envelope",
          "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${url.username}, sentry_client=receipts-convex/1.0`,
        },
        body,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Reporting must never break the pipeline.
  }
}
