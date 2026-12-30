/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as assemblyai from "../assemblyai.js";
import type * as calls from "../calls.js";
import type * as crons from "../crons.js";
import type * as dinners from "../dinners.js";
import type * as engine from "../engine.js";
import type * as firecrawl from "../firecrawl.js";
import type * as http from "../http.js";
import type * as kitchens from "../kitchens.js";
import type * as plan from "../plan.js";
import type * as sentry from "../sentry.js";
import type * as tickets from "../tickets.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  assemblyai: typeof assemblyai;
  calls: typeof calls;
  crons: typeof crons;
  dinners: typeof dinners;
  engine: typeof engine;
  firecrawl: typeof firecrawl;
  http: typeof http;
  kitchens: typeof kitchens;
  plan: typeof plan;
  sentry: typeof sentry;
  tickets: typeof tickets;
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
  presence: import("@convex-dev/presence/_generated/component.js").ComponentApi<"presence">;
  aggregate: import("@convex-dev/aggregate/_generated/component.js").ComponentApi<"aggregate">;
};
