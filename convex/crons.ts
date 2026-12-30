import { cronJobs } from "convex/server";
import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { board } from "./plan";
import { stats, presence } from "../src/data/records";
const crons = cronJobs();
crons.interval("Delete old samples", { minutes: 5 }, internal.crons.cleanup, {});
export default crons;
export const cleanup = internalMutation({
  args: {},
  handler: async (ctx) => {
    const db = ctx.db;
    const old = await db
      .query("dinners")
      .withIndex("by_rate", (q) => q.eq("clockRate", 12).lt("_creationTime", Date.now() - 7200000))
      .take(5);
    for (const d of old) {
      const { dishes, steps, tickets, cooks, ovens, kitchen, clashes } = await board(ctx, d);
      const calls = await db
        .query("calls")
        .withIndex("by_dinner_appliedAt", (q) => q.eq("dinnerId", d._id))
        .take(1000);
      for (const c of calls) await db.delete(c._id);
      if (calls.length === 1000) continue;
      const measures = await db
        .query("measures")
        .withIndex("by_dinner", (q) => q.eq("dinnerId", d._id))
        .take(361);
      for (const m of measures) await stats.delete(ctx, m);
      await presence.removeRoom(ctx, d._id);
      for (const dish of dishes) {
        for (const s of await db
          .query("recipeSteps")
          .withIndex("by_recipe_order", (q) => q.eq("recipeId", dish.recipeId))
          .take(30))
          await db.delete(s._id);
        await db.delete(dish.recipeId);
      }
      for (const row of [
        ...measures,
        ...dishes,
        ...steps,
        ...tickets,
        ...cooks,
        ...ovens,
        kitchen,
        ...clashes,
        d,
      ])
        await db.delete(row._id);
    }
  },
});
