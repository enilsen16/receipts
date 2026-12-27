import { defineApp } from "convex/server";
import { v } from "convex/values";

const app = defineApp({
  env: {
    // Optional: when absent the app falls back to deterministic demo evidence.
    FIRECRAWL_API_KEY: v.optional(v.string()),
    // Optional OpenAI-compatible LLM. When LLM_API_KEY is absent the app uses
    // the Convex AI Gateway (paid plans), then heuristics.
    LLM_API_KEY: v.optional(v.string()),
    LLM_BASE_URL: v.optional(v.string()), // default: Fireworks
    LLM_MODEL: v.optional(v.string()),
  },
});

export default app;
