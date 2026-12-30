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
const group = (m: Pick<Measure, "kitchenId" | "dishName" | "place">) => [
  m.kitchenId,
  m.dishName,
  m.place,
];
export const stats = new TableAggregate<{
  Namespace: string[];
  Key: number;
  DataModel: DataModel;
  TableName: "measures";
}>(components.aggregate, {
  namespace: group,
  sortKey: (m) => m.at,
  sumValue: (m) => m.measuredMinutes,
});
export async function measure(
  ctx: MutationCtx,
  row: Omit<Measure, "_id" | "_creationTime">,
) {
  const id = await ctx.db.insert("measures", row);
  await stats.insert(ctx, (await ctx.db.get(id))!);
}
export async function history(
  ctx: QueryCtx,
  d: Doc<"dinners">,
  dishes: Doc<"dishes">[],
  steps: Doc<"dishSteps">[],
) {
  const kitchenId = d.kitchenId;
  return Promise.all(
    dishes.flatMap((dish) =>
      [
        ...new Set(
          steps
            .filter((s) => s.dishId === dish._id && s.place !== "counter")
            .map((s) => s.place),
        ),
      ].map(async (place) => {
        const dishName = dish.name.toLowerCase().trim(),
          namespace = group({ kitchenId, dishName, place });
        const last = await ctx.db
          .query("measures")
          .withIndex("by_kitchen_dish", (q) =>
            q
              .eq("kitchenId", kitchenId)
              .eq("dishName", dishName)
              .eq("place", place),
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
  d: Doc<"dinners">,
  steps: Doc<"dishSteps">[],
  dishes: Doc<"dishes">[],
) {
  for (const s of steps)
    if (
      s.actualStart !== undefined &&
      s.actualEnd !== undefined &&
      s.place !== "counter"
    ) {
      await measure(ctx, {
        kitchenId: d.kitchenId,
        dinnerId: d._id,
        dishName: dishes
          .find((x) => x._id === s.dishId)!
          .name.trim()
          .toLowerCase(),
        place: s.place,
        tempC: s.tempC,
        recipeMinutes: s.recipeMinutes,
        measuredMinutes: Math.round(
          minute(d, s.actualEnd) - minute(d, s.actualStart),
        ),
        at: Date.now(),
      });
    }
}
export async function addDish(
  ctx: MutationCtx,
  d: Doc<"dinners">,
  recipeId?: Id<"recipes">,
  sample?: number,
  cookId?: Id<"cooks">,
) {
  const db = ctx.db,
    dinnerId = d._id;
  const order = (
    await db
      .query("dishes")
      .withIndex("by_dinner", (q) => q.eq("dinnerId", dinnerId))
      .take(12)
  ).length;
  range(order, 0, 11);
  if (sample !== undefined)
    recipeId = await save(
      ctx,
      d.kitchenId,
      sunday[range(sample, 0, 4)].name,
      "",
      undefined,
      undefined,
      sample,
    );
  if (!recipeId) throw Error("Recipe unavailable");
  const r = await db.get(recipeId);
  if (!r || r.status !== "ready" || r.kitchenId !== d.kitchenId)
    throw Error("Recipe unavailable");
  const steps = await db
    .query("recipeSteps")
    .withIndex("by_recipe_order", (q) => q.eq("recipeId", recipeId!))
    .take(30);
  const holdMin = sample !== undefined ? sunday[sample].holdMin : hold(steps);
  if (holdMin === undefined) throw Error("Missing step");
  const dishId = await db.insert("dishes", {
    recipeId,
    dinnerId,
    order,
    cookId,
    name: r.title,
    holdMin,
    holdMinEdited: false,
  });
  for (const { _id, _creationTime, recipeId: _, ...s } of steps)
    await db.insert("dishSteps", {
      ...s,
      dishId,
      dinnerId,
      recipeMinutes: s.minutes,
      plannedStart: 0,
      plannedEnd: 0,
      crowded: false,
    });
  return dishId;
}
export async function cook(
  ctx: MutationCtx,
  dinnerId: Id<"dinners">,
  name: string,
  isPretend = false,
) {
  if (!name.trim()) throw Error("Name required");
  return ctx.db.insert("cooks", {
    dinnerId,
    name: name.trim(),
    joinedAt: Date.now(),
    lastSeenAt: Date.now(),
    isPretend,
  });
}
