import { action, internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { access, dinner, kitchen, newKitchen, randomCode } from "./kitchens";
import { board, rebuild } from "./plan";
import { addDish, cook, history, measure, presence, record } from "../src/data/records";
import { place } from "./schema";
import { hold } from "../src/recipe";
import { kitchen as defaults } from "../src/sunday";
import { range } from "./engine";
import { epoch } from "../src/data/preview";
import type { Doc, Id } from "./_generated/dataModel";
const n = v.number(),
  s = v.string(),
  opt = v.optional,
  cookId = v.id("cooks"),
  dishId = v.id("dishes");
type Access = { code: string; dinnerId: Id<"dinners"> };
async function planning(ctx: MutationCtx, a: Access) {
  const d = await dinner(ctx, a);
  if (d.status !== "planning") throw Error("Planning closed");
  return d;
}
export const create = mutation({
  args: { code: s, serveAt: n, name: s, title: s },
  handler: async (ctx, a) => {
    const k = await kitchen(ctx, a.code);
    const dinnerId = await ctx.db.insert("dinners", {
      title: a.title,
      kitchenId: k._id,
      serveAt: a.serveAt,
      plannedServeAt: a.serveAt,
      clockRate: 1,
      isSample: false,
      clockAnchorReal: a.serveAt,
      clockAnchorMin: 0,
      serveMin: 0,
      status: "planning",
    });
    return {
      code: a.code,
      dinnerId,
      cookId: await cook(ctx, dinnerId, a.name),
    };
  },
});
import { internal } from "./_generated/api";
export const sample = action({
  args: {},
  handler: (ctx): Promise<Access & { cookId: Id<"cooks"> }> =>
    ctx.runMutation(internal.dinners.seed, { code: randomCode() }),
});
export const seed = internalMutation({
  args: { code: s },
  handler: async (ctx, { code }) => {
    const { ovens, ...settings } = defaults;
    const kitchenId = await newKitchen(ctx, { ...settings, name: "Heard" }, [2], code);
    const clockAnchorReal = Date.now(),
      serveAt = clockAnchorReal + 200000;
    const dinnerId = await ctx.db.insert("dinners", {
      title: "Sunday dinner",
      kitchenId,
      serveAt,
      plannedServeAt: serveAt,
      clockRate: 12,
      isSample: true,
      clockAnchorReal,
      clockAnchorMin: -40,
      serveMin: 0,
      status: "planning",
    });
    const d = (await ctx.db.get(dinnerId))!;
    const sam = await cook(ctx, dinnerId, "Sam", true),
      priya = await cook(ctx, dinnerId, "Priya", true),
      you = await cook(ctx, dinnerId, "You");
    const ids = [];
    for (let i = 0; i < 5; i++) ids.push(await addDish(ctx, d, undefined, i, [sam, you, priya][i]));
    await ctx.db.insert("clashes", {
      dinnerId,
      dishId: ids[2],
      withDishId: ids[1],
      kind: "temperature",
      fromAt: epoch(d, -22),
      toAt: serveAt,
      wantC: 230,
      haveC: 200,
      sharedOverride: true,
    });
    await measure(ctx, {
      kitchenId,
      dinnerId,
      dishName: "roast potatoes",
      place: "oven",
      tempC: 200,
      recipeMinutes: 50,
      measuredMinutes: 62,
      at: Date.now(),
    });
    await rebuild(ctx, d);
    const { steps, tickets, kitchen } = await board(ctx, d);
    for (const x of steps)
      if (x.plannedStart < clockAnchorReal)
        await ctx.db.patch(x._id, {
          actualStart: x.plannedStart,
          actualEnd: x.plannedEnd <= clockAnchorReal ? x.plannedEnd : undefined,
        });
    for (const t of tickets)
      if (t.fireMin < -40)
        await ctx.db.patch(t._id, {
          firedAt: t.fireAt,
          takenBy: t.suggestedCookId === you ? priya : sam,
          takenAt: t.fireAt,
          doneAt: t.kind === "do" ? steps.find((x) => x._id === t.dishStepId)!.plannedEnd : t.fireAt,
        });
    await ctx.db.patch(dinnerId, { status: "cooking" });
    await rebuild(ctx, { ...d, status: "cooking" });
    return { code: kitchen.code, dinnerId, cookId: you };
  },
});
export const get = query({
  args: access,
  handler: async (ctx, a) => {
    const d = await dinner(ctx, a),
      data = await board(ctx, d);
    const calls = await ctx.db
      .query("calls")
      .withIndex("by_dinner_appliedAt", (q) => q.eq("dinnerId", d._id))
      .order("desc")
      .take(5);
    const recipes = await ctx.db
      .query("recipes")
      .withIndex("by_kitchen", (q) => q.eq("kitchenId", d.kitchenId))
      .order("desc")
      .take(30);
    const measures = await ctx.db
      .query("measures")
      .withIndex("by_dinner", (q) => q.eq("dinnerId", d._id))
      .take(361);
    return {
      ...data,
      calls,
      recipes,
      measures,
      online: await presence.listRoom(ctx, d._id, true, 8),
      history: await history(ctx, d, data.dishes, data.steps),
    };
  },
});
export const start = mutation({
  args: access,
  handler: async (ctx, a) => {
    const d = await planning(ctx, a);
    if (!(await board(ctx, d)).dishes.length) throw Error("Dish required");
    await ctx.db.patch(d._id, { status: "cooking" });
    await rebuild(ctx, { ...d, status: "cooking" });
  },
});
export const served = mutation({
  args: access,
  handler: async (ctx, a) => {
    const d = await dinner(ctx, a);
    if (d.status !== "cooking") throw Error("Dinner unavailable");
    const { steps, dishes, tickets } = await board(ctx, d);
    for (const t of tickets) if (t.scheduledId && !t.firedAt) await ctx.scheduler.cancel(t.scheduledId);
    await record(ctx, d, steps, dishes);
    await ctx.db.patch(d._id, { status: "served", servedAt: Date.now() });
  },
});
export const join = mutation({
  args: { ...access, name: s },
  handler: async (ctx, a) => {
    const d = await dinner(ctx, a);
    range((await board(ctx, d)).cooks.length, 1, 7);
    const id = await cook(ctx, a.dinnerId, a.name);
    if (d.status === "planning") await rebuild(ctx, d);
    return id;
  },
});
export const seen = mutation({
  args: { ...access, cookId, session: s },
  handler: async (ctx, a) => {
    const d = await dinner(ctx, a);
    if ((await ctx.db.get(a.cookId))?.dinnerId !== d._id) throw Error("Cook unavailable");
    await ctx.db.patch(a.cookId, { lastSeenAt: Date.now() });
    await presence.heartbeat(ctx, d._id, a.cookId, a.session, 15000);
  },
});
export const add = mutation({
  args: { ...access, recipeId: opt(v.id("recipes")), sample: opt(n) },
  handler: async (ctx, a) => {
    const d = await planning(ctx, a);
    const id = await addDish(ctx, d, a.recipeId, a.sample);
    await rebuild(ctx, d);
    return id;
  },
});
async function owned(ctx: MutationCtx, a: Access & { dishId: Id<"dishes">; cookId?: Id<"cooks"> }) {
  const d = await planning(ctx, a),
    dish = await ctx.db.get(a.dishId);
  if (!dish || dish.dinnerId !== d._id || (a.cookId && (await ctx.db.get(a.cookId))?.dinnerId !== d._id))
    throw Error("Dish unavailable");
  return { d, dish };
}
export const editStep = mutation({
  args: {
    ...access,
    dishId,
    cookId,
    stepId: v.id("dishSteps"),
    sentence: s,
    minutes: n,
    tempC: opt(n),
    place,
    handsOn: v.boolean(),
    isRest: v.boolean(),
  },
  handler: async (ctx, a) => {
    const { d, dish } = await owned(ctx, a);
    if ((await ctx.db.get(a.stepId))?.dishId !== a.dishId) throw Error("Step unavailable");
    const { sentence, minutes, tempC, place, handsOn, isRest } = a;
    await ctx.db.patch(a.stepId, {
      sentence,
      minutes,
      tempC,
      place,
      handsOn,
      isRest,
      editedBy: a.cookId,
    });
    if (!dish.holdMinEdited) {
      const steps = await ctx.db
        .query("dishSteps")
        .withIndex("by_dish_order", (q) => q.eq("dishId", dish._id))
        .take(30);
      await ctx.db.patch(dish._id, { holdMin: hold(steps) ?? dish.holdMin });
    }
    await rebuild(ctx, d);
  },
});
export const edit = mutation({
  args: { ...access, dishId, name: s, holdMin: n },
  handler: async (ctx, a) => {
    const { d, dish } = await owned(ctx, a);
    await ctx.db.patch(dish._id, {
      name: a.name,
      holdMin: range(a.holdMin, 0, Number.MAX_SAFE_INTEGER),
      holdMinEdited: true,
    });
    await rebuild(ctx, d);
  },
});
export const setOwner = mutation({
  args: { ...access, dishId, cookId: opt(cookId) },
  handler: async (ctx, a) => {
    const { d, dish } = await owned(ctx, a);
    await ctx.db.patch(dish._id, { cookId: a.cookId });
    await rebuild(ctx, d);
  },
});
export const remove = mutation({
  args: { ...access, dishId },
  handler: async (ctx, a) => {
    const { d, dish } = await owned(ctx, a);
    const { steps, clashes } = await board(ctx, d);
    for (const x of [...steps, ...clashes])
      if (x.dishId === dish._id || ("withDishId" in x && x.withDishId === dish._id))
        await ctx.db.delete(x._id);
    await ctx.db.delete(dish._id);
    await rebuild(ctx, d);
  },
});
export const shareAnyway = mutation({
  args: { ...access, clashId: v.id("clashes") },
  handler: async (ctx, a) => {
    const d = await dinner(ctx, a),
      c = await ctx.db.get(a.clashId);
    if (!c || c.dinnerId !== d._id || c.kind !== "temperature" || d.status === "served")
      throw Error("Clash unavailable");
    await ctx.db.patch(c._id, { sharedOverride: true });
    await rebuild(ctx, d);
  },
});
export const schedule = mutation({
  args: { ...access, serveAt: n },
  handler: async (ctx, a) => {
    const d = await planning(ctx, a);
    const times = { plannedServeAt: a.serveAt, serveAt: a.serveAt, clockAnchorReal: a.serveAt };
    await ctx.db.patch(d._id, times);
    await rebuild(ctx, { ...d, ...times });
  },
});
export const roast = mutation({
  args: access,
  handler: async (ctx, a) => {
    const d = await planning(ctx, a);
    for (let i = 0; i < 5; i++) await addDish(ctx, d, undefined, i);
    await rebuild(ctx, d);
  },
});

// CLI-only accelerated fixture. A normal dinner retains its selected serving time.
export const testClock = internalMutation({
  args: { dinnerId: v.id("dinners") },
  handler: async (ctx, { dinnerId }) => {
    const d = await ctx.db.get(dinnerId);
    if (
      !d ||
      d.isSample ||
      d.status !== "planning" ||
      !process.env.CONVEX_CLOUD_URL?.startsWith("http://127.0.0.1:")
    )
      throw Error("Local planning only");
    const clockAnchorReal = Date.now() + 130000;
    const clock = { clockRate: 60, clockAnchorReal, serveAt: clockAnchorReal };
    await ctx.db.patch(dinnerId, clock);
    await rebuild(ctx, { ...d, ...clock });
  },
});
