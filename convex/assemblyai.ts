/// <reference types="node" />
import { access } from "./kitchens";
import { action } from "./_generated/server";
import { components, internal } from "./_generated/api";
import { RateLimiter, HOUR, MINUTE } from "@convex-dev/rate-limiter";
export const limits = new RateLimiter(components.rateLimiter, {
  voice: { kind: "fixed window", period: HOUR, rate: 10 },
  recipe: { kind: "fixed window", period: 10 * MINUTE, rate: 6 },
  guest: { kind: "fixed window", period: HOUR, rate: 30 },
});

// Checks dinner access and the kitchen’s voice limit before requesting a 60-second streaming token.
export const token = action({
  args: access,
  handler: async (ctx, args): Promise<string> => {
    const kitchenId = await ctx.runQuery(internal.kitchens.check, args);
    try {
      await limits.limit(ctx, "voice", { key: kitchenId, throws: true });
      const response = await fetch("https://token.assemblyai.com/v1/token", {
        method: "POST",
        headers: {
          Authorization: process.env.ASSEMBLYAI_API_KEY!,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ product: "streaming", expires_in_seconds: 60 }),
      });
      const { token } = await response.json();
      if (response.ok && token) {
        return token;
      }
    } catch {}
    await ctx.scheduler.runAfter(0, internal.sentry.report, {
      message: "Token refused",
      code: args.dinnerId,
    });
    return "";
  },
});
