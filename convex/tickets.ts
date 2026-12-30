import { internalMutation, mutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { access, dinner } from "./kitchens";
import { change } from "../src/data/transitions";
const ticketId = v.id("tickets");
const args = { ...access, ticketId, cookId: v.id("cooks") };
export const take = mutation({
  args,
  handler: async (ctx, a) => change(ctx, await dinner(ctx, a), { ...a, via: "tap", action: "heard" }),
});
export const done = mutation({
  args,
  handler: async (ctx, a) => change(ctx, await dinner(ctx, a), { ...a, via: "tap", action: "done" }),
});
export const fire = internalMutation({
  args: { ticketId },
  handler: async (ctx, a) => {
    const firedAt = Date.now();
    const t = await ctx.db.get(a.ticketId);
    if (!t || t.doneAt || t.firedAt || t.fireAt > firedAt) return;
    const d = await ctx.db.get(t.dinnerId);
    if (d?.status !== "cooking") return;
    const lateMs = firedAt - t.fireAt;
    await ctx.db.patch(t._id, { firedAt, lateMs, scheduledId: undefined });
    if (lateMs > 5000)
      await ctx.scheduler.runAfter(0, internal.sentry.report, {
        code: d._id,
        message: "Late ticket",
        lateMs,
      });
    if (d.isSample)
      await ctx.scheduler.runAt(
        t.fireAt + (t.kind === "do" ? 0 : 60000 / d.clockRate),
        internal.tickets.tick,
        a,
      );
  },
});
export const tick = internalMutation({
  args: { ticketId },
  handler: async (ctx, a) => {
    const t = await ctx.db.get(a.ticketId);
    if (!t || t.doneAt || !t.firedAt) return;
    const d = await ctx.db.get(t.dinnerId),
      cookId = t.takenBy ?? t.suggestedCookId;
    if (!d?.isSample || d.status !== "cooking" || !(await ctx.db.get(cookId))?.isPretend) return;
    if (t.kind === "do" && t.takenBy) {
      const end = (await ctx.db.get(t.dishStepId))!.plannedEnd;
      if (end > Date.now()) {
        await ctx.scheduler.runAt(end, internal.tickets.tick, a);
        return;
      }
    }
    const action = t.kind === "do" ? (t.takenBy ? "done" : "heard") : t.kind === "preheat" ? "heard" : t.kind;
    const result = await change(ctx, d, { ...a, via: "tap", cookId, action });
    if (result.ok && t.kind === "do" && action === "heard")
      await ctx.scheduler.runAt((await ctx.db.get(t.dishStepId))!.plannedEnd, internal.tickets.tick, a);
  },
});
export const finish = internalMutation({
  args: { dinnerId: v.id("dinners") },
  handler: async (ctx, a) => {
    const d = await ctx.db.get(a.dinnerId);
    if (d?.isSample && d.status === "cooking" && d.serveAt <= Date.now())
      await ctx.db.patch(d._id, { status: "served", servedAt: d.serveAt });
  },
});
