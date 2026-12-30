import { mutation } from "./_generated/server";
import { v } from "convex/values";
import { access, dinner } from "./kitchens";
import { via } from "./schema";
import { change, reverse } from "../src/data/transitions";

// Writes the accepted call and the revised timetable in one mutation.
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
  handler: async (ctx, args) => change(ctx, await dinner(ctx, args), args),
});

// Reverses an eligible recent call and rebuilds the timetable in the same mutation.
export const undo = mutation({
  args: { ...access, callId: v.id("calls") },
  handler: async (ctx, args) => reverse(ctx, await dinner(ctx, args), args.callId),
});
