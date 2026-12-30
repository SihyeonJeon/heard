import { internalMutation, mutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { access, dinner } from "./kitchens";
import { board } from "./plan";
import { sampleTask } from "../src/data/sample";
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
      await ctx.scheduler.runAt(ticket.fireAt, internal.tickets.tick, args);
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
    if (!meal?.isSample || meal.status !== "cooking") {
      return;
    }
    const { cooks, tickets, steps } = await board(ctx, meal);
    const step = steps.find((candidate) => candidate._id === ticket.dishStepId);
    if (!step) {
      return;
    }
    const task = sampleTask(meal, ticket, cooks, tickets, step.plannedEnd, Date.now());
    if (!task) {
      return;
    }
    if (task.waitUntil !== undefined) {
      await ctx.scheduler.runAt(task.waitUntil, internal.tickets.tick, args);
      return;
    }
    const { cookId, action, startMin } = task;
    const result = await change(ctx, meal, { ...args, via: "tap", cookId, action }, startMin);
    if (result.ok && ticket.kind === "do" && action === "heard") {
      const end = (await ctx.db.get(ticket.dishStepId))!.plannedEnd;
      if (end <= Date.now()) {
        await change(ctx, (await ctx.db.get(meal._id))!, { ...args, via: "tap", cookId, action: "done" });
      } else {
        await ctx.scheduler.runAt(end, internal.tickets.tick, args);
      }
    }
  },
});

// Finishes open sample tickets at their planned times without moving dinner or overwriting actual times.
export const finish = internalMutation({
  args: { dinnerId: v.id("dinners") },
  handler: async (ctx, args) => {
    const meal = await ctx.db.get(args.dinnerId);
    if (meal?.isSample && meal.status === "cooking" && meal.serveAt <= Date.now()) {
      const { steps, tickets } = await board(ctx, meal);
      const plannedEnds = new Map(steps.map((step) => [step._id, step.plannedEnd]));
      for (const step of steps) {
        if (step.actualStart === undefined || step.actualEnd === undefined) {
          await ctx.db.patch(step._id, {
            actualStart: step.actualStart ?? step.plannedStart,
            actualEnd: step.actualEnd ?? step.plannedEnd,
          });
        }
      }
      for (const ticket of tickets) {
        if (ticket.doneAt !== undefined) {
          continue;
        }
        const doneBy = ticket.takenBy ?? ticket.suggestedCookId;
        const doneAt =
          ticket.kind === "do" || ticket.kind === "out" ? plannedEnds.get(ticket.dishStepId)! : ticket.fireAt;
        await ctx.db.patch(ticket._id, {
          takenBy: doneBy,
          takenAt: ticket.takenAt ?? ticket.fireAt,
          doneAt,
          doneBy,
          scheduledId: undefined,
        });
      }
      await ctx.db.patch(meal._id, { status: "served", servedAt: meal.serveAt });
    }
  },
});
