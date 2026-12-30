import { mutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { access, dinner, ovens } from "./kitchens";
import { internal } from "./_generated/api";
import { epoch, preview } from "../src/data/preview";

// Loads the dinner’s planning records and its kitchen equipment from one snapshot.
export async function board(ctx: QueryCtx, meal: Doc<"dinners">) {
  const id = meal._id;
  const db = ctx.db;
  const [kitchen, appliances, cooks, dishes, steps, clashes, tickets] = await Promise.all([
    db.get(meal.kitchenId),
    ovens(ctx, meal.kitchenId),
    db
      .query("cooks")
      .withIndex("by_dinner", (index) => index.eq("dinnerId", id))
      .take(8),
    db
      .query("dishes")
      .withIndex("by_dinner", (index) => index.eq("dinnerId", id))
      .take(12),
    db
      .query("dishSteps")
      .withIndex("by_dinner", (index) => index.eq("dinnerId", id))
      .take(360),
    db
      .query("clashes")
      .withIndex("by_dinner", (index) => index.eq("dinnerId", id))
      .take(4096),
    db
      .query("tickets")
      .withIndex("by_dinner_fireAt", (index) => index.eq("dinnerId", id))
      .take(724),
  ]);
  return {
    dinner: meal,
    kitchen: kitchen!,
    ovens: appliances,
    cooks,
    dishes,
    steps,
    clashes,
    tickets,
  };
}

// Reconciles the stored plan and scheduled tickets within the caller’s transaction.
export async function rebuild(ctx: MutationCtx, meal: Doc<"dinners">) {
  const data = await board(ctx, meal);
  const db = ctx.db;
  const dinnerId = meal._id;
  const { tickets, clashes } = data;
  for (const clash of clashes) {
    if (!clash.sharedOverride) {
      await db.delete(clash._id);
    }
  }
  for (const ticket of tickets) {
    if (!ticket.doneAt && ticket.scheduledId && !ticket.firedAt) {
      await ctx.scheduler.cancel(ticket.scheduledId);
    }
  }
  if (!data.dishes.length) {
    for (const ticket of tickets) {
      await db.delete(ticket._id);
    }
    return 0;
  }
  const result = preview(data);
  const at = (min: number) => epoch(meal, meal.serveMin + min);
  const serveMin = meal.serveMin + result.serveShiftMin;
  if (
    meal.isSample &&
    meal.status === "cooking" &&
    (!meal.serveMin || result.serveShiftMin || meal.serveAt !== epoch(meal, serveMin))
  ) {
    await ctx.scheduler.runAt(epoch(meal, serveMin), internal.tickets.finish, { dinnerId });
  }
  await db.patch(dinnerId, { serveMin, serveAt: epoch(meal, serveMin) });
  for (const step of result.steps) {
    await db.patch(step.stepId as Id<"dishSteps">, {
      plannedStart: at(step.startMin),
      plannedEnd: at(step.endMin),
      ovenId: step.ovenId as Id<"ovens"> | undefined,
      crowded: step.crowded,
    });
  }
  for (const { dishId, withDishId, fromMin, toMin, ...clash } of result.clashes) {
    await db.insert("clashes", {
      dinnerId,
      dishId: dishId as Id<"dishes">,
      withDishId: withDishId as Id<"dishes">,
      fromAt: at(fromMin),
      toAt: at(toMin),
      ...clash,
      sharedOverride: false,
    });
  }
  const kept = new Set<string>();
  for (const ticket of result.tickets) {
    const previous = tickets.find(
      (existing) => existing.dishStepId === ticket.stepId && existing.kind === ticket.kind,
    );
    if (previous?.doneAt) {
      continue;
    }
    const fireAt = at(ticket.fireMin);
    const same = previous?.fireAt === fireAt;
    const row = {
      dinnerId,
      fireAt,
      fireMin: ticket.fireMin + meal.serveMin,
      kind: ticket.kind,
      dishId: ticket.dishId as Id<"dishes">,
      dishStepId: ticket.stepId as Id<"dishSteps">,
      suggestedCookId: ticket.suggestedCookId as Id<"cooks">,
      ovenId: ticket.ovenId as Id<"ovens"> | undefined,
      tempC: ticket.tempC,
      ovenToC: ticket.ovenToC,
      takenBy: previous?.takenBy,
      takenAt: previous?.takenAt,
      firedAt: same ? previous.firedAt : undefined,
      lateMs: same ? previous.lateMs : undefined,
    };
    const ticketId = previous ? previous._id : await db.insert("tickets", row);
    if (previous) {
      await db.replace(ticketId, row);
    }
    kept.add(ticketId);
    if (meal.status === "cooking" && !row.firedAt) {
      const scheduledId = await ctx.scheduler.runAt(fireAt, internal.tickets.fire, { ticketId });
      await db.patch(ticketId, { scheduledId });
    }
  }
  for (const ticket of tickets) {
    if (!ticket.doneAt && !kept.has(ticket._id)) {
      await db.delete(ticket._id);
    }
  }
  return result.serveShiftMin;
}

// Rebuilds only a dinner that is still in planning.
export const commit = mutation({
  args: access,
  handler: async (ctx, args) => {
    const meal = await dinner(ctx, args);
    if (meal.status !== "planning") {
      throw Error("Planning closed");
    }
    return rebuild(ctx, meal);
  },
});
