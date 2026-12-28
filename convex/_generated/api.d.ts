/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as admin from "../admin.js";
import type * as assemblyai from "../assemblyai.js";
import type * as claims from "../claims.js";
import type * as firecrawl from "../firecrawl.js";
import type * as heuristics from "../heuristics.js";
import type * as llm from "../llm.js";
import type * as pipeline from "../pipeline.js";
import type * as rooms from "../rooms.js";
import type * as sentry from "../sentry.js";
import type * as supermemory from "../supermemory.js";
import type * as votes from "../votes.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  admin: typeof admin;
  assemblyai: typeof assemblyai;
  claims: typeof claims;
  firecrawl: typeof firecrawl;
  heuristics: typeof heuristics;
  llm: typeof llm;
  pipeline: typeof pipeline;
  rooms: typeof rooms;
  sentry: typeof sentry;
  supermemory: typeof supermemory;
  votes: typeof votes;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  staticHosting: import("@convex-dev/static-hosting/_generated/component.js").ComponentApi<"staticHosting">;
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
