import { expect, it } from "vitest";
import { parseRecipe, extract, verified } from "../src/recipe";

it.each([
  ["200C/fan 180C", 200],
  ["230C/fan 210C", 230],
  ["200C/180C fan/gas 6", 200],
  ["180C fan", 180],
] as const)("%s", (s, c) => expect(parseRecipe("Bake for 20 min at " + s)[0].tempC).toBe(c));
it("Internal temperature does not change the oven", () => {
  const steps = parseRecipe("Heat the oven to 180C. Roast for 1 hr 15 minutes, checking for 75C inside.");
  expect(steps).toMatchObject([{ minutes: 75, tempC: 180, tempAssumed: true }]);
});
it("Temperature is carried over after preheating", () => {
  expect(parseRecipe("Preheat the oven to 230C. Bake for 20-25 mins.")).toMatchObject([
    { minutes: 25, tempC: 230, tempAssumed: true },
  ]);
});
it("grouped defaults, Fahrenheit, sums and rest", () =>
  expect(
    parseRecipe(
      "Mix. Simmer. Roast at 350°F for 1 hour and 5 minutes then 20–25 min. Leave to rest for 15 mins.",
    ),
  ).toMatchObject([
    { minutes: 5, assumed: true },
    { minutes: 90, tempC: 175 },
    { isRest: true, minutes: 15 },
  ]));
it("ld sections and quote verification", () => {
  expect(
    extract(
      '<script type="application/ld+json">bad</script><script type="application/ld+json">{"@graph":[{"@type":["Recipe"],"name":"Pie","recipeInstructions":["Mix",{"itemListElement":[{"text":"Bake"}]}]}]}</script>',
    ),
  ).toMatchObject({ title: "Pie", text: "Mix\nBake" });
  expect(verified("Don’t   stir.", ["Don't stir.", "Boil."])).toBe("Don't stir.");
});
import { sunday } from "../src/sunday";
it.each(sunday.map((d) => [d.name, d] as const))("Sunday recipe %s", (_, dish) => {
  const steps = parseRecipe(dish.steps.map((s) => s.text).join("\n"));
  expect(steps.map((s) => s.minutes)).toEqual(dish.steps.map((s) => s.minutes));
});
import { hold, marks } from "../src/recipe";
it("L7 groups preparation and carries the heating temperature into the bake", () => {
  const prep = "Warm a tray in the oven. Sift flour. Stir in eggs. Fill the tray.";
  const steps = parseRecipe("Preheat oven to 230C/fan 210C. " + prep + " Bake for 20–25 minutes. Serve hot.");
  expect(steps).toMatchObject([
    { sentence: prep, minutes: 10, handsOn: true, place: "counter", assumed: true },
    { place: "oven", minutes: 25, tempC: 230, tempAssumed: true, handsOn: false },
  ]);
  expect(hold(steps)).toBe(10);
});
it("L4 groups longer preparation, preserves a timed hob and drops a serving instruction", () => {
  const steps = parseRecipe(
    "Mix. Stir. Beat. Spread. Fill. Cover. Prove for 30 min. Fry for 4 min. Stir for 2 min. Soak for 10 min. Serve.",
  );
  expect(steps).toMatchObject([
    { minutes: 15, assumed: true },
    { minutes: 30, handsOn: false },
    { minutes: 6, place: "hob", handsOn: true },
    { minutes: 10, handsOn: false },
  ]);
});
it("L1 excludes parenthesized times from totals and marks", () => {
  const text = "Roast for 1 hour (check after 20 minutes).";
  expect(parseRecipe(text)[0].minutes).toBe(60);
  expect(marks(text).map(([start, end]) => text.slice(start, end))).toEqual(["1 hour"]);
});
it("L5 preserves a lone untimed run and L6 finds a rest before serving", () => {
  expect(parseRecipe("Peel. Chop.")).toMatchObject([{ minutes: 5, assumed: true }]);
  const steps = parseRecipe("Bake for 25 min. Rest for 10 min. Serve.");
  expect(steps.at(-1)?.isRest).toBe(true);
  expect(hold(steps)).toBe(10);
});

it("Q1 takes the hold from the last oven or hob step despite finishing work on the counter", () => {
  expect(hold(parseRecipe("Roast for 45 minutes. Slice for 5 minutes. Rest for 10 minutes."))).toBe(10);
  expect(hold(parseRecipe("Bake for 20 minutes. Boil for 4 minutes. Stir for 1 minute."))).toBe(20);
  expect(hold(parseRecipe("Stir for 1 minute. Chill for 10 minutes."))).toBe(60);
});
