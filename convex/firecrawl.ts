import { board, rebuild } from "./plan";
import { addDish } from "../src/data/records";
import { v } from "convex/values";
import { action, internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { limits } from "./assemblyai";
import { access, dinner } from "./kitchens";
import { parseRecipe, extract, verified } from "../src/recipe";
import { sunday } from "../src/sunday";
import type { Id } from "./_generated/dataModel";
import { range } from "./engine";
async function scrape(url: string, formats: unknown[]) {
  const r = await fetch("https://api.firecrawl.dev/v2/scrape", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + process.env.FIRECRAWL_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ url, formats, onlyMainContent: true }),
  });
  if (!r.ok) throw Error(String(r.status));
  return (await r.json()).data;
}
export const read = action({
  args: {
    code: v.optional(v.string()),
    dinnerId: v.optional(v.id("dinners")),
    url: v.string(),
  },
  handler: async (
    ctx,
    { code, dinnerId, url },
  ): Promise<{ title: string; text: string; failure?: string }> => {
    if (!!code !== !!dinnerId) throw Error("Dinner unavailable");
    const kitchenId =
      code && dinnerId ? await ctx.runQuery(internal.kitchens.check, { code, dinnerId }) : undefined;
    let title = "",
      text = "",
      failure: string | undefined;
    try {
      await limits.limit(ctx, kitchenId ? "recipe" : "guest", {
        key: kitchenId,
        throws: true,
      });
      if (!/^https?:\/\//i.test(url)) throw Error();
      const page = await scrape(url, ["markdown", "rawHtml"]);
      const data = extract(page.rawHtml);
      if (data) {
        title = data.title;
        text = data.text;
      } else {
        const schema = {
          type: "object",
          properties: {
            dish: { type: "string" },
            steps: { type: "array", items: { type: "string" } },
          },
          required: ["dish", "steps"],
        };
        const { json } = await scrape(url, [
          {
            type: "json",
            schema,
            prompt: "Copy the dish name and the instruction sentences in order, word for word.",
          },
        ]);
        title = json.dish;
        text = verified(page.markdown, json.steps);
      }
      range(parseRecipe(text).length, 1, 30);
      if (!title) throw Error();
    } catch (e) {
      failure = e instanceof Error && /^\d{3}$/.test(e.message) ? e.message : "Unreadable";
      if (dinnerId)
        await ctx.scheduler.runAfter(0, internal.sentry.report, {
          message: "Recipe read failed",
          code: dinnerId,
        });
    }
    if (kitchenId)
      await ctx.scheduler.runAfter(0, internal.firecrawl.store, {
        dinnerId,
        kitchenId,
        url,
        title,
        text,
        failure,
      });
    return { title, text, failure };
  },
});
export async function save(
  ctx: MutationCtx,
  kitchenId: Id<"kitchens">,
  title: string,
  text: string,
  url?: string,
  failure?: string,
  sample?: number,
) {
  const source = sample !== undefined ? "sample" : url ? "page" : "text";
  const steps =
    sample === undefined
      ? parseRecipe(text)
      : sunday[sample].steps.map((s, i) => ({
          sentence: s.text,
          minutes: s.minutes,
          tempC: s.ovenTempC,
          handsOn: s.handsOn,
          place: s.place,
          isRest: s.id === "rest",
          assumed: false,
          tempAssumed: false,
        }));
  const recipeId = await ctx.db.insert("recipes", {
    kitchenId,
    title,
    url,
    source,
    status: failure ? "failed" : "ready",
    readAt: Date.now(),
    failure,
  });
  if (!failure) {
    range(steps.length, 1, 30);
    for (const [order, s] of steps.entries()) await ctx.db.insert("recipeSteps", { recipeId, order, ...s });
  }
  return recipeId;
}
export const store = internalMutation({
  args: {
    dinnerId: v.optional(v.id("dinners")),
    kitchenId: v.id("kitchens"),
    title: v.string(),
    text: v.string(),
    url: v.string(),
    failure: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    const id = await save(ctx, a.kitchenId, a.title, a.text, a.url, a.failure);
    if (a.dinnerId && !a.failure) {
      const d = await ctx.db.get(a.dinnerId);
      if (
        d?.status === "planning" &&
        d.kitchenId === a.kitchenId &&
        (await board(ctx, d)).dishes.length < 12
      ) {
        await addDish(ctx, d, id);
        await rebuild(ctx, d);
      }
    }
    return id;
  },
});
export const fromText = mutation({
  args: { ...access, title: v.string(), text: v.string() },
  handler: async (ctx, a) => save(ctx, (await dinner(ctx, a)).kitchenId, a.title, a.text),
});
export const samples = query({
  args: access,
  handler: async (ctx, a) => {
    await dinner(ctx, a);
    return sunday;
  },
});
