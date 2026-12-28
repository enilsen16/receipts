import { defineApp } from "convex/server";
import staticHosting from "@convex-dev/static-hosting/convex.config";
import rateLimiter from "@convex-dev/rate-limiter/convex.config";
import { v } from "convex/values";

// The static site owns "/"; any app HTTP routes would live under /api.
const app = defineApp({
  httpPrefix: "/api",
  env: {
    // Optional: when absent the app falls back to deterministic demo evidence.
    FIRECRAWL_API_KEY: v.optional(v.string()),
    // Optional OpenAI-compatible LLM. When LLM_API_KEY is absent the app uses
    // the Convex AI Gateway (paid plans), then heuristics.
    LLM_API_KEY: v.optional(v.string()),
    // AssemblyAI LLM Gateway (partner). Used when LLM_API_KEY is absent.
    ASSEMBLYAI_API_KEY: v.optional(v.string()),
    ASSEMBLYAI_LLM_MODEL: v.optional(v.string()), // default: gemma-4-31b
    LLM_BASE_URL: v.optional(v.string()), // default: Fireworks
    LLM_MODEL: v.optional(v.string()),
    // Supermemory (partner): reuse sources for semantically matching claims.
    SUPERMEMORY_API_KEY: v.optional(v.string()),
    // Sentry (partner): report backend failures. Optional.
    SENTRY_DSN: v.optional(v.string()),
  },
});

app.use(staticHosting, { httpPrefix: "/" });
app.use(rateLimiter);

export default app;
