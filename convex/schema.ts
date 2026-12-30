import { defineSchema, defineTable as table } from "convex/server";
import { v } from "convex/values";
const n = v.number(),
  s = v.string(),
  b = v.boolean(),
  opt = v.optional,
  id = v.id,
  num = opt(n),
  str = opt(s);
export const place = v.union(
  v.literal("oven"),
  v.literal("hob"),
  v.literal("counter"),
);
const kitchenId = id("kitchens"),
  dinnerId = id("dinners"),
  dishId = id("dishes"),
  recipeId = id("recipes"),
  cook = id("cooks"),
  cookId = opt(cook),
  ovenId = opt(id("ovens")),
  dishStepId = id("dishSteps");
const step = {
  order: n,
  sentence: s,
  minutes: n,
  assumed: b,
  tempAssumed: b,
  isRest: b,
  tempC: num,
  place,
  handsOn: b,
  spanStart: num,
  spanEnd: num,
};
export const via = v.union(v.literal("voice"), v.literal("tap"));
export default defineSchema({
  kitchens: table({
    code: s,
    name: s,
    shareWithinC: n,
    preheatMin: n,
    hobRings: n,
    createdAt: n,
  }).index("by_code", ["code"]),
  ovens: table({ kitchenId, label: s, shelves: n }).index("by_kitchen", [
    "kitchenId",
  ]),
  dinners: table({
    kitchenId,
    title: s,
    serveAt: n,
    plannedServeAt: n,
    clockAnchorReal: n,
    clockAnchorMin: n,
    clockRate: n,
    isSample: b,
    serveMin: n,
    status: v.union(
      v.literal("planning"),
      v.literal("cooking"),
      v.literal("served"),
    ),
    servedAt: num,
  })
    .index("by_kitchen_status", ["kitchenId", "status"])
    .index("by_status_serveAt", ["status", "serveAt"])
    .index("by_rate", ["clockRate"]),
  cooks: table({
    dinnerId,
    name: s,
    joinedAt: n,
    isPretend: b,
    lastSeenAt: n,
  }).index("by_dinner", ["dinnerId"]),
  recipes: table({
    kitchenId,
    url: str,
    title: s,
    source: v.union(v.literal("page"), v.literal("text"), v.literal("sample")),
    readAt: n,
    status: v.union(
      v.literal("reading"),
      v.literal("ready"),
      v.literal("failed"),
    ),
    failure: str,
  })
    .index("by_kitchen", ["kitchenId"])
    .index("by_url", ["url"]),
  recipeSteps: table({ recipeId, ...step }).index("by_recipe_order", [
    "recipeId",
    "order",
  ]),
  dishes: table({
    dinnerId,
    recipeId,
    name: s,
    holdMin: n,
    holdMinEdited: b,
    cookId,
    order: n,
  }).index("by_dinner", ["dinnerId"]),
  dishSteps: table({
    dishId,
    dinnerId,
    ...step,
    recipeMinutes: n,
    editedBy: cookId,
    plannedStart: n,
    plannedEnd: n,
    actualStart: num,
    actualEnd: num,
    ovenId,
    crowded: b,
  })
    .index("by_dish_order", ["dishId", "order"])
    .index("by_dinner", ["dinnerId"]),
  tickets: table({
    dinnerId,
    dishStepId,
    dishId,
    kind: v.union(
      v.literal("in"),
      v.literal("out"),
      v.literal("do"),
      v.literal("preheat"),
    ),
    fireAt: n,
    fireMin: n,
    firedAt: num,
    lateMs: num,
    ovenId,
    tempC: num,
    ovenToC: num,
    suggestedCookId: cook,
    takenBy: cookId,
    takenAt: num,
    doneAt: num,
    scheduledId: opt(id("_scheduled_functions")),
  })
    .index("by_dinner_fireAt", ["dinnerId", "fireAt"])
    .index("by_dinner_taken", ["dinnerId", "takenBy"]),
  clashes: table({
    dinnerId,
    dishId,
    withDishId: dishId,
    kind: v.union(
      v.literal("temperature"),
      v.literal("rings"),
      v.literal("shelves"),
    ),
    fromAt: n,
    toAt: n,
    wantC: num,
    haveC: num,
    sharedOverride: b,
  }).index("by_dinner", ["dinnerId"]),
  calls: table({
    dinnerId,
    cookId,
    via,
    heard: str,
    action: s,
    dishId: opt(dishId),
    minutes: num,
    appliedAt: n,
    undoneAt: num,
    serveShiftMin: n,
    dishStepId: opt(dishStepId),
    ticketId: opt(id("tickets")),
    serveMinBefore: n,
    lateShiftMin: n,
    endedPrevStep: b,
    took: b,
  }).index("by_dinner_appliedAt", ["dinnerId", "appliedAt"]),
  measures: table({
    kitchenId,
    dishName: s,
    place,
    tempC: num,
    recipeMinutes: n,
    measuredMinutes: n,
    dinnerId,
    at: n,
  })
    .index("by_kitchen_dish", ["kitchenId", "dishName", "place"])
    .index("by_dinner", ["dinnerId"]),
});
