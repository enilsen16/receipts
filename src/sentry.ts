import * as Sentry from "@sentry/react";
import { ConvexError } from "convex/values";

const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;

export function initSentry() {
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    integrations: [
      Sentry.browserTracingIntegration(),
      // Text and media are masked by default; replays are only kept for
      // sessions that hit an error.
      Sentry.replayIntegration(),
    ],
    // Every trace locally, 10% in production.
    tracesSampleRate: import.meta.env.DEV ? 1.0 : 0.1,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 1.0,
  });
}

/**
 * Report an unexpected error. ConvexErrors are deliberate, user-facing
 * messages (rate limits, room full, bad link) and are not reported.
 */
export function reportError(error: unknown, action?: string) {
  if (!dsn || error instanceof ConvexError) return;
  Sentry.captureException(error, action ? { tags: { action } } : undefined);
}
