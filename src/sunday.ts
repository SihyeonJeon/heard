import type { Dish, Step } from "../convex/engine";
function step(
  id: string,
  place: Step["place"],
  minutes: number,
  handsOn = false,
  ovenTempC?: number,
): Step {
  return {
    id,
    text: id.split("-").at(-1)!,
    place,
    minutes,
    handsOn,
    ovenTempC,
  };
}
export const sunday: Dish[] = [
  {
    id: "chicken",
    name: "Chicken",
    holdMin: 10,
    steps: [
      step("prep", "counter", 15, true),
      step("chicken-roast", "oven", 80, false, 190),
      step("rest", "counter", 30),
    ],
  },
  {
    id: "potatoes",
    name: "Roast potatoes",
    holdMin: 10,
    steps: [
      step("parboil", "hob", 10),
      step("potatoes-roast", "oven", 50, false, 200),
    ],
  },
  {
    id: "yorkshire",
    name: "Yorkshire puddings",
    holdMin: 0,
    steps: [
      step("batter", "counter", 5, true),
      step("bake", "oven", 22, false, 230),
    ],
  },
  {
    id: "carrots",
    name: "Carrots",
    holdMin: 20,
    steps: [step("boil", "hob", 15)],
  },
  {
    id: "gravy",
    name: "Gravy",
    holdMin: 20,
    steps: [step("stir", "hob", 10, true)],
  },
];
export const kitchen = {
  ovens: [{ id: "1", shelves: 2 }],
  hobRings: 4,
  shareWithinC: 10,
  preheatMin: 15,
};
