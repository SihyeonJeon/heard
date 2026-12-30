import { expect, it } from "vitest";
import { parseRecipe, extract, verified } from "../src/recipe";

it.each([
  ["200C/fan 180C", 200],
  ["230C/fan 210C", 230],
  ["200C/180C fan/gas 6", 200],
  ["180C fan", 180],
] as const)("%s", (s, c) => expect(parseRecipe(s)[0].tempC).toBe(c));
it("Internal temperature does not change the oven", () => {
  const steps = parseRecipe("Heat the oven to 180C. Roast for 1 hr 15 minutes, checking for 75C inside.");
  expect(steps).toMatchObject([{ minutes: 75, tempC: 180, tempAssumed: true }]);
});
it("Temperature is carried over after preheating", () => {
  expect(parseRecipe("Preheat the oven to 230C. Bake for 20-25 mins.")).toMatchObject([
    { minutes: 25, tempC: 230, tempAssumed: true },
  ]);
});
it("unattended defaults, Fahrenheit, sums and rest", () =>
  expect(
    parseRecipe(
      "Mix. Simmer. Roast at 350°F for 1 hour and 5 minutes then 20–25 min. Leave to rest for 15 mins.",
    ),
  ).toMatchObject([
    { minutes: 5, assumed: true },
    { minutes: 10, assumed: true },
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
