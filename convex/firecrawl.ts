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
  const response = await fetch("https://api.firecrawl.dev/v2/scrape", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + process.env.FIRECRAWL_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ url, formats, onlyMainContent: true }),
  });
  if (!response.ok) {
    throw Error(String(response.status));
  }
  return (await response.json()).data;
}

// Checks the request limit before reading a page and returns a failure when the read fails.
export const read = action({
  args: {
    code: v.optional(v.string()),
    dinnerId: v.optional(v.id("dinners")),
    url: v.string(),
  },
  handler: async (ctx, args): Promise<{ title: string; text: string; failure?: string }> => {
    const { code, dinnerId, url } = args;
    if (!!code !== !!dinnerId) {
      throw Error("Dinner unavailable");
    }
    const kitchenId =
      code && dinnerId ? await ctx.runQuery(internal.kitchens.check, { code, dinnerId }) : undefined;
    let title = "";
    let text = "";
    let failure: string | undefined;
    try {
      await limits.limit(ctx, kitchenId ? "recipe" : "guest", {
        key: kitchenId,
        throws: true,
      });
      if (!/^https?:\/\//i.test(url)) {
        throw Error();
      }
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
      if (!title) {
        throw Error();
      }
    } catch (error) {
      failure = error instanceof Error && /^\d{3}$/.test(error.message) ? error.message : "Unreadable";
      if (dinnerId) {
        await ctx.scheduler.runAfter(0, internal.sentry.report, {
          message: "Recipe read failed",
          code: dinnerId,
        });
      }
    }
    if (kitchenId) {
      await ctx.scheduler.runAfter(0, internal.firecrawl.store, {
        dinnerId,
        kitchenId,
        url,
        title,
        text,
        failure,
      });
    }
    return { title, text, failure };
  },
});

// Stores the recipe and validates the step count before inserting its steps.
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
      : sunday[sample].steps.map((step) => ({
          sentence: step.text,
          minutes: step.minutes,
          tempC: step.ovenTempC,
          handsOn: step.handsOn,
          place: step.place,
          isRest: step.id === "rest",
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
    for (const [order, step] of steps.entries()) {
      await ctx.db.insert("recipeSteps", { recipeId, order, ...step });
    }
  }
  return recipeId;
}

// Adds a successful read only to a matching open plan with room for another dish.
export const store = internalMutation({
  args: {
    dinnerId: v.optional(v.id("dinners")),
    kitchenId: v.id("kitchens"),
    title: v.string(),
    text: v.string(),
    url: v.string(),
    failure: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const recipeId = await save(ctx, args.kitchenId, args.title, args.text, args.url, args.failure);
    if (args.dinnerId && !args.failure) {
      const meal = await ctx.db.get(args.dinnerId);
      if (
        meal?.status === "planning" &&
        meal.kitchenId === args.kitchenId &&
        (await board(ctx, meal)).dishes.length < 12
      ) {
        await addDish(ctx, meal, recipeId);
        await rebuild(ctx, meal);
      }
    }
    return recipeId;
  },
});

// Saves pasted instructions in the kitchen that owns this dinner.
export const fromText = mutation({
  args: { ...access, title: v.string(), text: v.string() },
  handler: async (ctx, args) => save(ctx, (await dinner(ctx, args)).kitchenId, args.title, args.text),
});

// Checks dinner access before returning the sample dishes.
export const samples = query({
  args: access,
  handler: async (ctx, args) => {
    await dinner(ctx, args);
    return sunday;
  },
});
