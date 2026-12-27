import { defineApp } from "convex/server";
import { v } from "convex/values";

const app = defineApp({
  env: {
    // Optional: when absent the app falls back to deterministic demo evidence.
    FIRECRAWL_API_KEY: v.optional(v.string()),
  },
});

export default app;
