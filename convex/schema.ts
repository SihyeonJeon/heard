import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const place = v.union(v.literal("oven"), v.literal("hob"), v.literal("counter"));

const step = {
  order: v.number(),
  sentence: v.string(),
  minutes: v.number(),
  assumed: v.boolean(),
  tempAssumed: v.boolean(),
  isRest: v.boolean(),
  tempC: v.optional(v.number()),
  place,
  handsOn: v.boolean(),
  spanStart: v.optional(v.number()),
  spanEnd: v.optional(v.number()),
};
export const via = v.union(v.literal("voice"), v.literal("tap"));
export default defineSchema({
  kitchens: defineTable({
    code: v.string(),
    name: v.string(),
    shareWithinC: v.number(),
    preheatMin: v.number(),
    hobRings: v.number(),
    createdAt: v.number(),
  }).index("by_code", ["code"]),
  ovens: defineTable({ kitchenId: v.id("kitchens"), label: v.string(), shelves: v.number() }).index(
    "by_kitchen",
    ["kitchenId"],
  ),
  dinners: defineTable({
    kitchenId: v.id("kitchens"),
    title: v.string(),
    serveAt: v.number(),
    plannedServeAt: v.number(),
    clockAnchorReal: v.number(),
    clockAnchorMin: v.number(),
    clockRate: v.number(),
    isSample: v.boolean(),
    serveMin: v.number(),
    status: v.union(v.literal("planning"), v.literal("cooking"), v.literal("served")),
    servedAt: v.optional(v.number()),
  })
    .index("by_kitchen", ["kitchenId"])
    .index("by_kitchen_status", ["kitchenId", "status"])
    .index("by_status_serveAt", ["status", "serveAt"])
    .index("by_rate", ["clockRate"]),
  cooks: defineTable({
    dinnerId: v.id("dinners"),
    name: v.string(),
    joinedAt: v.number(),
    isPretend: v.boolean(),
    lastSeenAt: v.number(),
  }).index("by_dinner", ["dinnerId"]),
  recipes: defineTable({
    kitchenId: v.id("kitchens"),
    url: v.optional(v.string()),
    title: v.string(),
    source: v.union(v.literal("page"), v.literal("text"), v.literal("sample")),
    readAt: v.number(),
    status: v.union(v.literal("reading"), v.literal("ready"), v.literal("failed")),
    failure: v.optional(v.string()),
  })
    .index("by_kitchen", ["kitchenId"])
    .index("by_url", ["url"]),
  recipeSteps: defineTable({ recipeId: v.id("recipes"), ...step }).index("by_recipe_order", [
    "recipeId",
    "order",
  ]),
  dishes: defineTable({
    dinnerId: v.id("dinners"),
    recipeId: v.id("recipes"),
    name: v.string(),
    holdMin: v.number(),
    holdMinEdited: v.boolean(),
    cookId: v.optional(v.id("cooks")),
    order: v.number(),
  }).index("by_dinner", ["dinnerId"]),
  dishSteps: defineTable({
    dishId: v.id("dishes"),
    dinnerId: v.id("dinners"),
    ...step,
    recipeMinutes: v.number(),
    editedBy: v.optional(v.id("cooks")),
    plannedStart: v.number(),
    plannedEnd: v.number(),
    actualStart: v.optional(v.number()),
    actualEnd: v.optional(v.number()),
    ovenId: v.optional(v.id("ovens")),
    crowded: v.boolean(),
  })
    .index("by_dish_order", ["dishId", "order"])
    .index("by_dinner", ["dinnerId"]),
  tickets: defineTable({
    dinnerId: v.id("dinners"),
    dishStepId: v.id("dishSteps"),
    dishId: v.id("dishes"),
    kind: v.union(v.literal("in"), v.literal("out"), v.literal("do"), v.literal("preheat")),
    fireAt: v.number(),
    fireMin: v.number(),
    firedAt: v.optional(v.number()),
    lateMs: v.optional(v.number()),
    ovenId: v.optional(v.id("ovens")),
    tempC: v.optional(v.number()),
    ovenToC: v.optional(v.number()),
    suggestedCookId: v.id("cooks"),
    takenBy: v.optional(v.id("cooks")),
    takenAt: v.optional(v.number()),
    doneAt: v.optional(v.number()),
    doneBy: v.optional(v.id("cooks")),
    scheduledId: v.optional(v.id("_scheduled_functions")),
  })
    .index("by_dinner_fireAt", ["dinnerId", "fireAt"])
    .index("by_dinner_taken", ["dinnerId", "takenBy"]),
  clashes: defineTable({
    dinnerId: v.id("dinners"),
    dishId: v.id("dishes"),
    withDishId: v.id("dishes"),
    kind: v.union(v.literal("temperature"), v.literal("rings"), v.literal("shelves")),
    fromAt: v.number(),
    toAt: v.number(),
    wantC: v.optional(v.number()),
    haveC: v.optional(v.number()),
    sharedOverride: v.boolean(),
  }).index("by_dinner", ["dinnerId"]),
  calls: defineTable({
    dinnerId: v.id("dinners"),
    cookId: v.optional(v.id("cooks")),
    via,
    heard: v.optional(v.string()),
    action: v.string(),
    dishId: v.optional(v.id("dishes")),
    minutes: v.optional(v.number()),
    appliedAt: v.number(),
    undoneAt: v.optional(v.number()),
    serveShiftMin: v.number(),
    dishStepId: v.optional(v.id("dishSteps")),
    ticketId: v.optional(v.id("tickets")),
    serveMinBefore: v.number(),
    lateShiftMin: v.number(),
    endedPrevStep: v.boolean(),
    took: v.boolean(),
  }).index("by_dinner_appliedAt", ["dinnerId", "appliedAt"]),
  measures: defineTable({
    kitchenId: v.id("kitchens"),
    dishName: v.string(),
    place,
    tempC: v.optional(v.number()),
    recipeMinutes: v.number(),
    measuredMinutes: v.number(),
    dinnerId: v.id("dinners"),
    at: v.number(),
  })
    .index("by_kitchen_dish", ["kitchenId", "dishName", "place"])
    .index("by_dinner", ["dinnerId"]),
});
