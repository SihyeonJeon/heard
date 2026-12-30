import { internalAction } from "./_generated/server";
import { v } from "convex/values";

// Skips delivery when the DSN is unset and sends a null IP address otherwise.
export const report = internalAction({
  args: {
    message: v.string(),
    code: v.string(),
    lateMs: v.optional(v.number()),
  },
  handler: async (_ctx, args) => {
    const dsn = process.env.SENTRY_DSN;
    if (!dsn) {
      return;
    }
    const url = new URL(dsn);
    const project = url.pathname.split("/").pop();
    const endpoint = url.origin + url.pathname.replace(/[^/]+$/, "") + "api/" + project + "/store/";
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Sentry-Auth": "Sentry sentry_version=7, sentry_key=" + url.username,
      },
      body: JSON.stringify({
        event_id: crypto.randomUUID().replaceAll("-", ""),
        timestamp: Date.now() / 1000,
        platform: "node",
        user: { ip_address: null },
        level: "error",
        message: args.message,
        tags: { dinner: args.code, late_ms: args.lateMs?.toString() },
      }),
    });
    if (!response.ok) {
      throw Error(String(response.status));
    }
    return (await response.json()).id as string;
  },
});
