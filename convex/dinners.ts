import { internal } from "./_generated/api";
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

type Access = { code: string; dinnerId: Id<"dinners"> };
async function planning(ctx: MutationCtx, args: Access) {
  const meal = await dinner(ctx, args);
  if (meal.status !== "planning") {
    throw Error("Planning closed");
  }
  return meal;
}

// Creates the dinner and its first cook together.
export const create = mutation({
  args: { code: v.string(), serveAt: v.number(), name: v.string(), title: v.string() },
  handler: async (ctx, args) => {
    const kitchenRecord = await kitchen(ctx, args.code);
    const dinnerId = await ctx.db.insert("dinners", {
      title: args.title,
      kitchenId: kitchenRecord._id,
      serveAt: args.serveAt,
      plannedServeAt: args.serveAt,
      clockRate: 1,
      isSample: false,
      clockAnchorReal: args.serveAt,
      clockAnchorMin: 0,
      serveMin: 0,
      status: "planning",
    });
    return {
      code: args.code,
      dinnerId,
      cookId: await cook(ctx, dinnerId, args.name),
    };
  },
});

// Starts a separate sample with a newly generated kitchen code.
export const sample = action({
  args: {},
  handler: (ctx): Promise<Access & { cookId: Id<"cooks"> }> =>
    ctx.runMutation(internal.dinners.seed, { code: randomCode() }),
});

// Seeds the roast, assigns its cooks and records work before minute −33 as started.
export const seed = internalMutation({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    const { code } = args;
    const { ovens, ...settings } = defaults;
    const kitchenId = await newKitchen(ctx, { ...settings, name: "Heard" }, [2], code);
    const clockAnchorReal = Date.now();
    const serveAt = clockAnchorReal + 165000;
    const dinnerId = await ctx.db.insert("dinners", {
      title: "Sunday dinner",
      kitchenId,
      serveAt,
      plannedServeAt: serveAt,
      clockRate: 12,
      isSample: true,
      clockAnchorReal,
      clockAnchorMin: -33,
      serveMin: 0,
      status: "planning",
    });
    const meal = (await ctx.db.get(dinnerId))!;
    const sam = await cook(ctx, dinnerId, "Sam", true);
    const priya = await cook(ctx, dinnerId, "Priya", true);
    const you = await cook(ctx, dinnerId, "You");
    const dishIds = [];
    for (let sampleIndex = 0; sampleIndex < 5; sampleIndex++) {
      dishIds.push(await addDish(ctx, meal, undefined, sampleIndex, [sam, priya, you][sampleIndex]));
    }
    await ctx.db.insert("clashes", {
      dinnerId,
      dishId: dishIds[2],
      withDishId: dishIds[1],
      kind: "temperature",
      fromAt: epoch(meal, -22),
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
    await rebuild(ctx, meal);
    const { steps, tickets, kitchen } = await board(ctx, meal);
    for (const step of steps) {
      if (step.plannedStart < clockAnchorReal) {
        await ctx.db.patch(step._id, {
          actualStart: step.plannedStart,
          actualEnd: step.plannedEnd <= clockAnchorReal ? step.plannedEnd : undefined,
        });
      }
    }
    for (const ticket of tickets) {
      if (ticket.fireMin < -33) {
        await ctx.db.patch(ticket._id, {
          firedAt: ticket.fireAt,
          takenBy: ticket.suggestedCookId,
          takenAt: ticket.fireAt,
          doneAt:
            ticket.kind === "do"
              ? steps.find((step) => step._id === ticket.dishStepId)!.plannedEnd
              : ticket.fireAt,
        });
      }
    }
    await ctx.db.patch(dinnerId, { status: "cooking" });
    await rebuild(ctx, { ...meal, status: "cooking" });
    return { code: kitchen.code, dinnerId, cookId: you };
  },
});

// Returns the board and its five most recent calls after checking kitchen access.
export const get = query({
  args: access,
  handler: async (ctx, args) => {
    const meal = await dinner(ctx, args);
    const data = await board(ctx, meal);
    const calls = await ctx.db
      .query("calls")
      .withIndex("by_dinner_appliedAt", (index) => index.eq("dinnerId", meal._id))
      .order("desc")
      .take(5);
    const recipes = await ctx.db
      .query("recipes")
      .withIndex("by_kitchen", (index) => index.eq("kitchenId", meal.kitchenId))
      .order("desc")
      .take(30);
    const measures = await ctx.db
      .query("measures")
      .withIndex("by_dinner", (index) => index.eq("dinnerId", meal._id))
      .take(361);
    return {
      ...data,
      calls,
      recipes,
      measures,
      online: await presence.listRoom(ctx, meal._id, true, 8),
      history: await history(ctx, meal, data.dishes, data.steps),
    };
  },
});

// Starts a nonempty plan and schedules its tickets in the same mutation.
export const start = mutation({
  args: access,
  handler: async (ctx, args) => {
    const meal = await planning(ctx, args);
    if (!(await board(ctx, meal)).dishes.length) {
      throw Error("Dish required");
    }
    await ctx.db.patch(meal._id, { status: "cooking" });
    await rebuild(ctx, { ...meal, status: "cooking" });
  },
});

// Cancels pending tickets and records measurements when a cooking dinner is served.
export const served = mutation({
  args: access,
  handler: async (ctx, args) => {
    const meal = await dinner(ctx, args);
    if (meal.status !== "cooking") {
      throw Error("Dinner unavailable");
    }
    const { steps, dishes, tickets } = await board(ctx, meal);
    for (const ticket of tickets) {
      if (ticket.scheduledId && !ticket.firedAt) {
        await ctx.scheduler.cancel(ticket.scheduledId);
      }
    }
    await record(ctx, meal, steps, dishes);
    await ctx.db.patch(meal._id, { status: "served", servedAt: Date.now() });
  },
});

// Adds a cook only while the dinner has fewer than eight cooks.
export const join = mutation({
  args: { ...access, name: v.string() },
  handler: async (ctx, args) => {
    const meal = await dinner(ctx, args);
    range((await board(ctx, meal)).cooks.length, 1, 7);
    const cookId = await cook(ctx, args.dinnerId, args.name);
    if (meal.status === "planning") {
      await rebuild(ctx, meal);
    }
    return cookId;
  },
});

// Updates presence only for a cook who belongs to this dinner.
export const seen = mutation({
  args: { ...access, cookId: v.id("cooks"), session: v.string() },
  handler: async (ctx, args) => {
    const meal = await dinner(ctx, args);
    if ((await ctx.db.get(args.cookId))?.dinnerId !== meal._id) {
      throw Error("Cook unavailable");
    }
    await ctx.db.patch(args.cookId, { lastSeenAt: Date.now() });
    await presence.heartbeat(ctx, meal._id, args.cookId, args.session, 15000);
  },
});

// Adds a dish to an open plan and rebuilds the timetable.
export const add = mutation({
  args: { ...access, recipeId: v.optional(v.id("recipes")), sample: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const meal = await planning(ctx, args);
    const dishId = await addDish(ctx, meal, args.recipeId, args.sample);
    await rebuild(ctx, meal);
    return dishId;
  },
});
async function owned(ctx: MutationCtx, args: Access & { dishId: Id<"dishes">; cookId?: Id<"cooks"> }) {
  const meal = await planning(ctx, args);
  const dish = await ctx.db.get(args.dishId);
  if (
    !dish ||
    dish.dinnerId !== meal._id ||
    (args.cookId && (await ctx.db.get(args.cookId))?.dinnerId !== meal._id)
  ) {
    throw Error("Dish unavailable");
  }
  return { meal, dish };
}

// Checks the step belongs to the dish before saving the edit and recalculating the plan.
export const editStep = mutation({
  args: {
    ...access,
    dishId: v.id("dishes"),
    cookId: v.id("cooks"),
    stepId: v.id("dishSteps"),
    sentence: v.string(),
    minutes: v.number(),
    tempC: v.optional(v.number()),
    place,
    handsOn: v.boolean(),
    isRest: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { meal, dish } = await owned(ctx, args);
    if ((await ctx.db.get(args.stepId))?.dishId !== args.dishId) {
      throw Error("Step unavailable");
    }
    const { sentence, minutes, tempC, place, handsOn, isRest } = args;
    await ctx.db.patch(args.stepId, {
      sentence,
      minutes,
      tempC,
      place,
      handsOn,
      isRest,
      editedBy: args.cookId,
    });
    if (!dish.holdMinEdited) {
      const steps = await ctx.db
        .query("dishSteps")
        .withIndex("by_dish_order", (index) => index.eq("dishId", dish._id))
        .take(30);
      await ctx.db.patch(dish._id, { holdMin: hold(steps) ?? dish.holdMin });
    }
    await rebuild(ctx, meal);
  },
});

// Updates the dish in an open plan and recalculates its timetable.
export const edit = mutation({
  args: { ...access, dishId: v.id("dishes"), name: v.string(), holdMin: v.number() },
  handler: async (ctx, args) => {
    const { meal, dish } = await owned(ctx, args);
    await ctx.db.patch(dish._id, {
      name: args.name,
      holdMin: range(args.holdMin, 0, Number.MAX_SAFE_INTEGER),
      holdMinEdited: true,
    });
    await rebuild(ctx, meal);
  },
});

// Checks any proposed cook belongs to the dinner before assigning the dish.
export const setOwner = mutation({
  args: { ...access, dishId: v.id("dishes"), cookId: v.optional(v.id("cooks")) },
  handler: async (ctx, args) => {
    const { meal, dish } = await owned(ctx, args);
    await ctx.db.patch(dish._id, { cookId: args.cookId });
    await rebuild(ctx, meal);
  },
});

// Removes the dish, its steps and related clashes before rebuilding the plan.
export const remove = mutation({
  args: { ...access, dishId: v.id("dishes") },
  handler: async (ctx, args) => {
    const { meal, dish } = await owned(ctx, args);
    const { steps, clashes } = await board(ctx, meal);
    for (const relatedRow of [...steps, ...clashes]) {
      if (
        relatedRow.dishId === dish._id ||
        ("withDishId" in relatedRow && relatedRow.withDishId === dish._id)
      ) {
        await ctx.db.delete(relatedRow._id);
      }
    }
    await ctx.db.delete(dish._id);
    await rebuild(ctx, meal);
  },
});

// Accepts only a temperature clash from this unserved dinner.
export const shareAnyway = mutation({
  args: { ...access, clashId: v.id("clashes") },
  handler: async (ctx, args) => {
    const meal = await dinner(ctx, args);
    const clash = await ctx.db.get(args.clashId);
    if (!clash || clash.dinnerId !== meal._id || clash.kind !== "temperature" || meal.status === "served") {
      throw Error("Clash unavailable");
    }
    await ctx.db.patch(clash._id, { sharedOverride: true });
    await rebuild(ctx, meal);
  },
});

// Moves the serving time and clock anchor together while planning.
export const schedule = mutation({
  args: { ...access, serveAt: v.number() },
  handler: async (ctx, args) => {
    const meal = await planning(ctx, args);
    const times = { plannedServeAt: args.serveAt, serveAt: args.serveAt, clockAnchorReal: args.serveAt };
    await ctx.db.patch(meal._id, times);
    await rebuild(ctx, { ...meal, ...times });
  },
});

// Adds all five sample dishes in one transaction.
export const roast = mutation({
  args: access,
  handler: async (ctx, args) => {
    const meal = await planning(ctx, args);
    for (let sampleIndex = 0; sampleIndex < 5; sampleIndex++) {
      await addDish(ctx, meal, undefined, sampleIndex);
    }
    await rebuild(ctx, meal);
  },
});

// Accelerates only a local, non-sample dinner that is still in planning.
export const testClock = internalMutation({
  args: { dinnerId: v.id("dinners") },
  handler: async (ctx, args) => {
    const { dinnerId } = args;
    const meal = await ctx.db.get(dinnerId);
    if (
      !meal ||
      meal.isSample ||
      meal.status !== "planning" ||
      !process.env.CONVEX_CLOUD_URL?.startsWith("http://127.0.0.1:")
    ) {
      throw Error("Local planning only");
    }
    const clockAnchorReal = Date.now() + 130000;
    const clock = { clockRate: 60, clockAnchorReal, serveAt: clockAnchorReal };
    await ctx.db.patch(dinnerId, clock);
    await rebuild(ctx, { ...meal, ...clock });
  },
});
