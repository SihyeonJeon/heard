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
export async function kitchen(ctx: QueryCtx, code: string) {
  const k = await ctx.db
    .query("kitchens")
    .withIndex("by_code", (q) => q.eq("code", code))
    .unique();
  if (!k) throw Error("Kitchen unavailable");
  return k;
}
export async function dinner(ctx: QueryCtx, a: { code: string; dinnerId: Id<"dinners"> }) {
  const d = await ctx.db.get(a.dinnerId);
  if (!d || (await kitchen(ctx, a.code))._id !== d.kitchenId) throw Error("Dinner unavailable");
  return d;
}
export const check = internalQuery({
  args: access,
  handler: async (ctx, a) => (await dinner(ctx, a)).kitchenId,
});
export const byCode = query({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const k = await ctx.db
      .query("kitchens")
      .withIndex("by_code", (q) => q.eq("code", code))
      .unique();
    if (!k) return null;
    const d = await ctx.db
      .query("dinners")
      .withIndex("by_kitchen", (q) => q.eq("kitchenId", k._id))
      .order("desc")
      .take(1);
    return {
      ...k,
      dinnerId: d.sort((a, b) => b._creationTime - a._creationTime)[0]?._id,
    };
  },
});
const fields = {
  name: v.string(),
  hobRings: v.number(),
  preheatMin: v.number(),
  shareWithinC: v.number(),
};
function validate(a: { hobRings: number; preheatMin: number; shareWithinC: number }) {
  range(a.hobRings, 1, 8);
  for (const n of [a.preheatMin, a.shareWithinC]) range(n, 0, Number.MAX_SAFE_INTEGER);
}
export async function newKitchen(
  ctx: MutationCtx,
  a: {
    name: string;
    hobRings: number;
    preheatMin: number;
    shareWithinC: number;
  },
  shelves: number[],
  code: string,
) {
  validate(a);
  range(shelves.length, 1, 4);
  const kitchenId = await ctx.db.insert("kitchens", {
    ...a,
    createdAt: Date.now(),
    code,
  });
  for (const [i, n] of shelves.entries())
    await ctx.db.insert("ovens", {
      kitchenId,
      label: String(i + 1),
      shelves: range(n, 1, 4),
    });
  return kitchenId;
}
export function randomCode() {
  const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => alphabet[n % 32])
    .join("")
    .match(/.{4}/g)!
    .join("-");
}
import { internal } from "./_generated/api";
export const create = action({
  args: { ...fields, shelves: v.array(v.number()) },
  handler: (ctx, a): Promise<string> =>
    ctx.runMutation(internal.kitchens.insert, { ...a, code: randomCode() }),
});
export const insert = internalMutation({
  args: { code: v.string(), ...fields, shelves: v.array(v.number()) },
  handler: async (ctx, { shelves, code, ...a }) =>
    (await ctx.db.get(await newKitchen(ctx, a, shelves, code)))!.code,
});
export const update = mutation({
  args: { code: v.string(), ...fields },
  handler: async (ctx, { code, ...a }) => {
    const kitchenId = (await kitchen(ctx, code))._id;
    validate(a);
    await ctx.db.patch(kitchenId, a);
  },
});
export async function ovens(ctx: { db: Pick<MutationCtx["db"], "query"> }, id: Id<"kitchens">) {
  return ctx.db
    .query("ovens")
    .withIndex("by_kitchen", (q) => q.eq("kitchenId", id))
    .take(4);
}
export const set = mutation({
  args: { code: v.string(), shelves: v.array(v.number()) },
  handler: async (ctx, { code, shelves }) => {
    const kitchenId = (await kitchen(ctx, code))._id;
    range(shelves.length, 1, 4);
    const old = await ovens(ctx, kitchenId);
    for (const [i, n] of shelves.entries()) {
      const row = { kitchenId, label: String(i + 1), shelves: range(n, 1, 4) };
      if (old[i]) await ctx.db.patch(old[i]._id, row);
      else await ctx.db.insert("ovens", row);
    }
    for (const o of old.slice(shelves.length)) await ctx.db.delete(o._id);
  },
});
