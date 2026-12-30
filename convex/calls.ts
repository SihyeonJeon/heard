import { mutation } from "./_generated/server";
import { v } from "convex/values";
import { access, dinner } from "./kitchens";
import { via } from "./schema";
import { change, reverse } from "../src/data/transitions";
export const apply = mutation({
  args: {
    ...access,
    cookId: v.id("cooks"),
    via,
    heard: v.optional(v.string()),
    action: v.union(
      v.literal("heard"),
      v.literal("in"),
      v.literal("out"),
      v.literal("done"),
      v.literal("more"),
    ),
    dishId: v.optional(v.id("dishes")),
    ticketId: v.optional(v.id("tickets")),
    minutes: v.optional(v.number()),
  },
  handler: async (ctx, a) => change(ctx, await dinner(ctx, a), a),
});
export const undo = mutation({
  args: { ...access, callId: v.id("calls") },
  handler: async (ctx, a) => reverse(ctx, await dinner(ctx, a), a.callId),
});
