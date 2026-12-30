import { cronJobs } from "convex/server";
import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { board } from "./plan";
import { stats, presence } from "../src/data/records";
const crons = cronJobs();
crons.interval("Delete old samples", { minutes: 5 }, internal.crons.cleanup, {});
export default crons;

// Processes at most five samples older than two hours in each cleanup run.
export const cleanup = internalMutation({
  args: {},
  handler: async (ctx) => {
    const db = ctx.db;
    const expiredSamples = await db
      .query("dinners")
      .withIndex("by_rate", (index) => index.eq("clockRate", 12).lt("_creationTime", Date.now() - 7200000))
      .take(5);
    for (const sample of expiredSamples) {
      const { dishes, steps, tickets, cooks, ovens, kitchen, clashes } = await board(ctx, sample);
      const calls = await db
        .query("calls")
        .withIndex("by_dinner_appliedAt", (index) => index.eq("dinnerId", sample._id))
        .take(1000);
      for (const call of calls) {
        await db.delete(call._id);
      }
      if (calls.length === 1000) {
        continue;
      }
      const measures = await db
        .query("measures")
        .withIndex("by_dinner", (index) => index.eq("dinnerId", sample._id))
        .take(361);
      for (const measure of measures) {
        await stats.delete(ctx, measure);
      }
      await presence.removeRoom(ctx, sample._id);
      for (const dish of dishes) {
        for (const recipeStep of await db
          .query("recipeSteps")
          .withIndex("by_recipe_order", (index) => index.eq("recipeId", dish.recipeId))
          .take(30)) {
          await db.delete(recipeStep._id);
        }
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
        sample,
      ]) {
        await db.delete(row._id);
      }
    }
  },
});
