import { internalAction, query } from "./_generated/server";
import { v } from "convex/values";
export const dsn = query({
  args: {},
  handler: () => process.env.SENTRY_DSN ?? null,
});
export const report = internalAction({
  args: {
    message: v.string(),
    code: v.string(),
    lateMs: v.optional(v.number()),
  },
  handler: async (_, a) => {
    const dsn = process.env.SENTRY_DSN;
    if (!dsn) return;
    const url = new URL(dsn),
      project = url.pathname.split("/").pop();
    const endpoint =
      url.origin +
      url.pathname.replace(/[^/]+$/, "") +
      "api/" +
      project +
      "/store/";
    await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Sentry-Auth": "Sentry sentry_version=7, sentry_key=" + url.username,
      },
      body: JSON.stringify({
        event_id: crypto.randomUUID().replaceAll("-", ""),
        timestamp: Date.now() / 1000,
        platform: "javascript",
        level: "error",
        message: a.message,
        tags: { dinner: a.code, late_ms: a.lateMs?.toString() },
      }),
    });
  },
});
