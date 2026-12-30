import { internal } from "./_generated/api";
import {
  internalQuery,
  action,
  internalMutation,
  mutation,
  query,
  type QueryCtx,
  type MutationCtx,
} from "./_generated/server";
import { v } from "convex/values";
import { range } from "./engine";
import type { Id } from "./_generated/dataModel";
export const access = { code: v.string(), dinnerId: v.id("dinners") };

// Requires a kitchen with the supplied code.
export async function kitchen(ctx: QueryCtx, code: string) {
  const kitchenRecord = await ctx.db
    .query("kitchens")
    .withIndex("by_code", (index) => index.eq("code", code))
    .unique();
  if (!kitchenRecord) {
    throw Error("Kitchen unavailable");
  }
  return kitchenRecord;
}

// Requires the requested dinner to belong to the kitchen identified by the code.
export async function dinner(ctx: QueryCtx, args: { code: string; dinnerId: Id<"dinners"> }) {
  const meal = await ctx.db.get(args.dinnerId);
  if (!meal || (await kitchen(ctx, args.code))._id !== meal.kitchenId) {
    throw Error("Dinner unavailable");
  }
  return meal;
}

// Returns the kitchen ID only after verifying dinner access.
export const check = internalQuery({
  args: access,
  handler: async (ctx, args) => (await dinner(ctx, args)).kitchenId,
});

// Looks up the kitchen and its latest dinner, returning null for an unknown code.
export const byCode = query({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    const { code } = args;
    const kitchenRecord = await ctx.db
      .query("kitchens")
      .withIndex("by_code", (index) => index.eq("code", code))
      .unique();
    if (!kitchenRecord) {
      return null;
    }
    const recent = await ctx.db
      .query("dinners")
      .withIndex("by_kitchen", (index) => index.eq("kitchenId", kitchenRecord._id))
      .order("desc")
      .take(1);
    return {
      ...kitchenRecord,
      dinnerId: recent.sort((left, right) => right._creationTime - left._creationTime)[0]?._id,
    };
  },
});
const fields = {
  name: v.string(),
  hobRings: v.number(),
  preheatMin: v.number(),
  shareWithinC: v.number(),
};
function validate(settings: { hobRings: number; preheatMin: number; shareWithinC: number }) {
  range(settings.hobRings, 1, 8);
  for (const value of [settings.preheatMin, settings.shareWithinC]) {
    range(value, 0, Number.MAX_SAFE_INTEGER);
  }
}

// Creates a kitchen with one to four ovens and one to four shelves per oven.
export async function newKitchen(
  ctx: MutationCtx,
  settings: {
    name: string;
    hobRings: number;
    preheatMin: number;
    shareWithinC: number;
  },
  shelves: number[],
  code: string,
) {
  validate(settings);
  range(shelves.length, 1, 4);
  const kitchenId = await ctx.db.insert("kitchens", {
    ...settings,
    createdAt: Date.now(),
    code,
  });
  for (const [ovenIndex, shelfCount] of shelves.entries()) {
    await ctx.db.insert("ovens", {
      kitchenId,
      label: String(ovenIndex + 1),
      shelves: range(shelfCount, 1, 4),
    });
  }
  return kitchenId;
}

// Draws twelve characters from a 32-character alphabet using random bytes.
export function randomCode() {
  const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => alphabet[byte % 32])
    .join("")
    .match(/.{4}/g)!
    .join("-");
}

// Generates the kitchen code on the server.
export const create = action({
  args: { ...fields, shelves: v.array(v.number()) },
  handler: (ctx, args): Promise<string> =>
    ctx.runMutation(internal.kitchens.insert, { ...args, code: randomCode() }),
});

// Returns the code stored with the newly created kitchen.
export const insert = internalMutation({
  args: { code: v.string(), ...fields, shelves: v.array(v.number()) },
  handler: async (ctx, args) => {
    const { shelves, code, ...settings } = args;
    const kitchenId = await newKitchen(ctx, settings, shelves, code);
    return (await ctx.db.get(kitchenId))!.code;
  },
});

// Validates the kitchen settings before applying them.
export const update = mutation({
  args: { code: v.string(), ...fields },
  handler: async (ctx, args) => {
    const { code, ...settings } = args;
    const kitchenId = (await kitchen(ctx, code))._id;
    validate(settings);
    await ctx.db.patch(kitchenId, settings);
  },
});

// Reads up to four ovens for the specified kitchen.
export async function ovens(ctx: { db: Pick<MutationCtx["db"], "query"> }, id: Id<"kitchens">) {
  return ctx.db
    .query("ovens")
    .withIndex("by_kitchen", (index) => index.eq("kitchenId", id))
    .take(4);
}

// Updates the oven count and shelves together, removing surplus ovens.
export const set = mutation({
  args: { code: v.string(), shelves: v.array(v.number()) },
  handler: async (ctx, args) => {
    const { code, shelves } = args;
    const kitchenId = (await kitchen(ctx, code))._id;
    range(shelves.length, 1, 4);
    const existingOvens = await ovens(ctx, kitchenId);
    for (const [ovenIndex, shelfCount] of shelves.entries()) {
      const row = { kitchenId, label: String(ovenIndex + 1), shelves: range(shelfCount, 1, 4) };
      if (existingOvens[ovenIndex]) {
        await ctx.db.patch(existingOvens[ovenIndex]._id, row);
      } else {
        await ctx.db.insert("ovens", row);
      }
    }
    for (const oven of existingOvens.slice(shelves.length)) {
      await ctx.db.delete(oven._id);
    }
  },
});
