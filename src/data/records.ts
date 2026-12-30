import type { MutationCtx, QueryCtx } from "../../convex/_generated/server";
import type { DataModel, Doc, Id } from "../../convex/_generated/dataModel";
import { components } from "../../convex/_generated/api";
import { TableAggregate } from "@convex-dev/aggregate";
import { Presence } from "@convex-dev/presence";
import { hold } from "../recipe";
import { sunday } from "../sunday";
import { range } from "../../convex/engine";
import { save } from "../../convex/firecrawl";
import { minute } from "./preview";
export const presence = new Presence(components.presence);
type Measure = Doc<"measures">;
const group = (measure: Pick<Measure, "kitchenId" | "dishName" | "place">) => [
  measure.kitchenId,
  measure.dishName,
  measure.place,
];
export const stats = new TableAggregate<{
  Namespace: string[];
  Key: number;
  DataModel: DataModel;
  TableName: "measures";
}>(components.aggregate, {
  namespace: group,
  sortKey: (measure) => measure.at,
  sumValue: (measure) => measure.measuredMinutes,
});
export async function measure(ctx: MutationCtx, row: Omit<Measure, "_id" | "_creationTime">) {
  const id = await ctx.db.insert("measures", row);
  await stats.insert(ctx, (await ctx.db.get(id))!);
}
export async function history(
  ctx: QueryCtx,
  dinner: Doc<"dinners">,
  dishes: Doc<"dishes">[],
  steps: Doc<"dishSteps">[],
) {
  const kitchenId = dinner.kitchenId;
  return Promise.all(
    dishes.flatMap((dish) =>
      [
        ...new Set(
          steps
            .filter((step) => step.dishId === dish._id && step.place !== "counter")
            .map((step) => step.place),
        ),
      ].map(async (place) => {
        const dishName = dish.name.toLowerCase().trim();
        const namespace = group({ kitchenId, dishName, place });
        const last = await ctx.db
          .query("measures")
          .withIndex("by_kitchen_dish", (index) =>
            index.eq("kitchenId", kitchenId).eq("dishName", dishName).eq("place", place),
          )
          .order("desc")
          .first();
        const count = await stats.count(ctx, { namespace });
        return {
          dishId: dish._id,
          place,
          last,
          count,
          mean: count ? (await stats.sum(ctx, { namespace })) / count : null,
        };
      }),
    ),
  );
}
export async function record(
  ctx: MutationCtx,
  dinner: Doc<"dinners">,
  steps: Doc<"dishSteps">[],
  dishes: Doc<"dishes">[],
) {
  for (const step of steps) {
    if (step.actualStart !== undefined && step.actualEnd !== undefined && step.place !== "counter") {
      await measure(ctx, {
        kitchenId: dinner.kitchenId,
        dinnerId: dinner._id,
        dishName: dishes
          .find((dish) => dish._id === step.dishId)!
          .name.trim()
          .toLowerCase(),
        place: step.place,
        tempC: step.tempC,
        recipeMinutes: step.recipeMinutes,
        measuredMinutes: Math.round(minute(dinner, step.actualEnd) - minute(dinner, step.actualStart)),
        at: Date.now(),
      });
    }
  }
}
export async function addDish(
  ctx: MutationCtx,
  dinner: Doc<"dinners">,
  recipeId?: Id<"recipes">,
  sample?: number,
  cookId?: Id<"cooks">,
) {
  const db = ctx.db;
  const dinnerId = dinner._id;
  const order = (
    await db
      .query("dishes")
      .withIndex("by_dinner", (index) => index.eq("dinnerId", dinnerId))
      .take(12)
  ).length;
  range(order, 0, 11);
  if (sample !== undefined) {
    recipeId = await save(
      ctx,
      dinner.kitchenId,
      sunday[range(sample, 0, 4)].name,
      "",
      undefined,
      undefined,
      sample,
    );
  }
  if (!recipeId) {
    throw Error("Recipe unavailable");
  }
  const recipe = await db.get(recipeId);
  if (!recipe || recipe.status !== "ready" || recipe.kitchenId !== dinner.kitchenId) {
    throw Error("Recipe unavailable");
  }
  const steps = await db
    .query("recipeSteps")
    .withIndex("by_recipe_order", (index) => index.eq("recipeId", recipeId!))
    .take(30);
  const holdMin = sample !== undefined ? sunday[sample].holdMin : hold(steps);
  if (holdMin === undefined) {
    throw Error("Missing step");
  }
  const dishId = await db.insert("dishes", {
    recipeId,
    dinnerId,
    order,
    cookId,
    name: recipe.title,
    holdMin,
    holdMinEdited: sample === 2,
  });
  for (const { _id, _creationTime, recipeId: _, ...step } of steps) {
    await db.insert("dishSteps", {
      ...step,
      dishId,
      dinnerId,
      recipeMinutes: step.minutes,
      plannedStart: 0,
      plannedEnd: 0,
      crowded: false,
    });
  }
  return dishId;
}
export async function cook(ctx: MutationCtx, dinnerId: Id<"dinners">, name: string, isPretend = false) {
  if (!name.trim()) {
    throw Error("Name required");
  }
  return ctx.db.insert("cooks", {
    dinnerId,
    name: name.trim(),
    joinedAt: Date.now(),
    lastSeenAt: Date.now(),
    isPretend,
  });
}
