import { internalMutation, mutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { access, dinner } from "./kitchens";
import { change } from "../src/data/transitions";

const ticketArgs = { ...access, ticketId: v.id("tickets"), cookId: v.id("cooks") };

// The first cook to claim a ticket wins the transaction. The next receives the taker’s ID.
export const take = mutation({
  args: ticketArgs,
  handler: async (ctx, args) =>
    change(ctx, await dinner(ctx, args), { ...args, via: "tap", action: "heard" }),
});

// Applies a tapped completion through the same transaction as a spoken completion.
export const done = mutation({
  args: ticketArgs,
  handler: async (ctx, args) => change(ctx, await dinner(ctx, args), { ...args, via: "tap", action: "done" }),
});

// Fires a due ticket at most once while its dinner is cooking and records its lateness.
export const fire = internalMutation({
  args: { ticketId: v.id("tickets") },
  handler: async (ctx, args) => {
    const firedAt = Date.now();
    const ticket = await ctx.db.get(args.ticketId);
    if (!ticket || ticket.doneAt || ticket.firedAt || ticket.fireAt > firedAt) {
      return;
    }
    const meal = await ctx.db.get(ticket.dinnerId);
    if (meal?.status !== "cooking") {
      return;
    }
    const lateMs = firedAt - ticket.fireAt;
    await ctx.db.patch(ticket._id, { firedAt, lateMs, scheduledId: undefined });
    if (lateMs > 5000) {
      await ctx.scheduler.runAfter(0, internal.sentry.report, {
        code: meal._id,
        message: "Late ticket",
        lateMs,
      });
    }
    if (meal.isSample) {
      await ctx.scheduler.runAt(
        ticket.fireAt + (ticket.kind === "do" ? 0 : 60000 / meal.clockRate),
        internal.tickets.tick,
        args,
      );
    }
  },
});

// Acts only for a pretend cook on a fired, unfinished sample ticket.
export const tick = internalMutation({
  args: { ticketId: v.id("tickets") },
  handler: async (ctx, args) => {
    const ticket = await ctx.db.get(args.ticketId);
    if (!ticket || ticket.doneAt || !ticket.firedAt) {
      return;
    }
    const meal = await ctx.db.get(ticket.dinnerId);
    const cookId = ticket.takenBy ?? ticket.suggestedCookId;
    if (!meal?.isSample || meal.status !== "cooking" || !(await ctx.db.get(cookId))?.isPretend) {
      return;
    }
    if (ticket.kind === "do" && ticket.takenBy) {
      const end = (await ctx.db.get(ticket.dishStepId))!.plannedEnd;
      if (end > Date.now()) {
        await ctx.scheduler.runAt(end, internal.tickets.tick, args);
        return;
      }
    }
    const action =
      ticket.kind === "do"
        ? ticket.takenBy
          ? "done"
          : "heard"
        : ticket.kind === "preheat"
          ? "heard"
          : ticket.kind;
    const result = await change(ctx, meal, { ...args, via: "tap", cookId, action });
    if (result.ok && ticket.kind === "do" && action === "heard") {
      await ctx.scheduler.runAt(
        (await ctx.db.get(ticket.dishStepId))!.plannedEnd,
        internal.tickets.tick,
        args,
      );
    }
  },
});

// Marks a cooking sample served only once its serving time arrives.
export const finish = internalMutation({
  args: { dinnerId: v.id("dinners") },
  handler: async (ctx, args) => {
    const meal = await ctx.db.get(args.dinnerId);
    if (meal?.isSample && meal.status === "cooking" && meal.serveAt <= Date.now()) {
      await ctx.db.patch(meal._id, { status: "served", servedAt: meal.serveAt });
    }
  },
});
