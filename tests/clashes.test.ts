import { expect, it } from "vitest";
import type { Doc, Id } from "../convex/_generated/dataModel";
import { groupClashes } from "../src/display";

const clash: Doc<"clashes"> = {
  _id: "one" as Id<"clashes">,
  _creationTime: 1,
  dinnerId: "dinner" as Id<"dinners">,
  dishId: "puddings" as Id<"dishes">,
  withDishId: "potatoes" as Id<"dishes">,
  fromAt: 20,
  toAt: 35,
  wantC: 230,
  haveC: 200,
  kind: "temperature",
  sharedOverride: false,
};
it("R1 and R2 merge time bounds without changing stored steps or combining distinct temperatures", () => {
  const earlier = { ...clash, _id: "earlier" as Id<"clashes">, fromAt: 1, toAt: 10 };
  const otherDish = { ...clash, withDishId: "chicken" as Id<"dishes"> };
  const cooler = { ...clash, haveC: 180 };
  const hotter = { ...clash, wantC: 240 };
  const groups = groupClashes([
    clash,
    earlier,
    otherDish,
    cooler,
    hotter,
    { ...clash, fromAt: -50, sharedOverride: true },
  ]);
  expect(groups).toEqual([{ ...clash, fromAt: 1 }, otherDish, cooler, hotter]);
  expect(clash.fromAt).toBe(20);
  expect(earlier.toAt).toBe(10);
});
it.each(["rings", "shelves"] as const)("R1 groups %s by the requesting dish alone", (kind) => {
  const first = { ...clash, kind };
  const other = { ...first, withDishId: "chicken" as Id<"dishes">, fromAt: 35, toAt: 40 };
  const third = { ...first, dishId: "carrots" as Id<"dishes"> };
  expect(groupClashes([first, other, third])).toEqual([{ ...first, toAt: 40 }, third]);
});
