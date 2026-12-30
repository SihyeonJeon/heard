import { mutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { access, dinner, ovens } from "./kitchens";
import { internal } from "./_generated/api";
import { epoch, preview } from "../src/data/preview";
export async function board(ctx: QueryCtx, d: Doc<"dinners">) {
  const id = d._id,
    db = ctx.db;
  const [kitchen, appliances, cooks, dishes, steps, clashes, tickets] = await Promise.all([
    db.get(d.kitchenId),
    ovens(ctx, d.kitchenId),
    db
      .query("cooks")
      .withIndex("by_dinner", (q) => q.eq("dinnerId", id))
      .take(8),
    db
      .query("dishes")
      .withIndex("by_dinner", (q) => q.eq("dinnerId", id))
      .take(12),
    db
      .query("dishSteps")
      .withIndex("by_dinner", (q) => q.eq("dinnerId", id))
      .take(360),
    db
      .query("clashes")
      .withIndex("by_dinner", (q) => q.eq("dinnerId", id))
      .take(4096),
    db
      .query("tickets")
      .withIndex("by_dinner_fireAt", (q) => q.eq("dinnerId", id))
      .take(724),
  ]);
  return {
    dinner: d,
    kitchen: kitchen!,
    ovens: appliances,
    cooks,
    dishes,
    steps,
    clashes,
    tickets,
  };
}
export async function rebuild(ctx: MutationCtx, d: Doc<"dinners">) {
  const data = await board(ctx, d),
    db = ctx.db,
    dinnerId = d._id;
  const { tickets, clashes } = data;
  for (const c of clashes) if (!c.sharedOverride) await db.delete(c._id);
  for (const t of tickets)
    if (!t.doneAt && t.scheduledId && !t.firedAt) await ctx.scheduler.cancel(t.scheduledId);
  if (!data.dishes.length) {
    for (const t of tickets) await db.delete(t._id);
    return 0;
  }
  const result = preview(data);
  const at = (min: number) => epoch(d, d.serveMin + min);
  const serveMin = d.serveMin + result.serveShiftMin;
  if (
    d.isSample &&
    d.status === "cooking" &&
    (!d.serveMin || result.serveShiftMin || d.serveAt !== epoch(d, serveMin))
  )
    await ctx.scheduler.runAt(epoch(d, serveMin), internal.tickets.finish, { dinnerId });
  await db.patch(dinnerId, { serveMin, serveAt: epoch(d, serveMin) });
  for (const s of result.steps)
    await db.patch(s.stepId as Id<"dishSteps">, {
      plannedStart: at(s.startMin),
      plannedEnd: at(s.endMin),
      ovenId: s.ovenId as Id<"ovens"> | undefined,
      crowded: s.crowded,
    });
  for (const { dishId, withDishId, fromMin, toMin, ...c } of result.clashes)
    await db.insert("clashes", {
      dinnerId,
      dishId: dishId as Id<"dishes">,
      withDishId: withDishId as Id<"dishes">,
      fromAt: at(fromMin),
      toAt: at(toMin),
      ...c,
      sharedOverride: false,
    });
  const kept = new Set<string>();
  for (const t of result.tickets) {
    const old = tickets.find((x) => x.dishStepId === t.stepId && x.kind === t.kind);
    if (old?.doneAt) continue;
    const fireAt = at(t.fireMin),
      same = old?.fireAt === fireAt;
    const row = {
      dinnerId,
      fireAt,
      fireMin: t.fireMin + d.serveMin,
      kind: t.kind,
      dishId: t.dishId as Id<"dishes">,
      dishStepId: t.stepId as Id<"dishSteps">,
      suggestedCookId: t.suggestedCookId as Id<"cooks">,
      ovenId: t.ovenId as Id<"ovens"> | undefined,
      tempC: t.tempC,
      ovenToC: t.ovenToC,
      takenBy: old?.takenBy,
      takenAt: old?.takenAt,
      firedAt: same ? old.firedAt : undefined,
      lateMs: same ? old.lateMs : undefined,
    };
    const ticketId = old ? old._id : await db.insert("tickets", row);
    if (old) await db.replace(ticketId, row);
    kept.add(ticketId);
    if (d.status === "cooking" && !row.firedAt) {
      const scheduledId = await ctx.scheduler.runAt(fireAt, internal.tickets.fire, { ticketId });
      await db.patch(ticketId, { scheduledId });
    }
  }
  for (const t of tickets) if (!t.doneAt && !kept.has(t._id)) await db.delete(t._id);
  return result.serveShiftMin;
}
export const commit = mutation({
  args: access,
  handler: async (ctx, a) => {
    const d = await dinner(ctx, a);
    if (d.status !== "planning") throw Error("Planning closed");
    return rebuild(ctx, d);
  },
});
