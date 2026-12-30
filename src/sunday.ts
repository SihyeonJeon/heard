import type { Dish, Step } from "../convex/engine";
const sentences: Record<string, string> = {
  prep: "Spend 15 minutes rubbing the chicken with butter, salt and pepper, then sit it in a roasting tin.",
  "chicken-roast": "Roast at 190C for 1 hour 20 minutes, until the juices run clear.",
  rest: "Lift the chicken onto a board and rest for 30 minutes under foil.",
  parboil: "Boil the potatoes for 10 minutes, then drain and shake.",
  "potatoes-roast": "Roast at 200C for 50 minutes, turning once, until crisp.",
  batter: "Take 5 minutes to beat the eggs into the flour, then whisk in the milk until smooth.",
  bake: "Bake at 230C for 22 minutes until puffed up and browned.",
  boil: "Boil the carrots for 15 minutes until just tender.",
  stir: "Stir the stock into the roasting juices and bubble for 10 minutes, stirring.",
};
function step(id: string, place: Step["place"], minutes: number, handsOn = false, ovenTempC?: number): Step {
  return {
    id,
    text: sentences[id],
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
    steps: [step("parboil", "hob", 10), step("potatoes-roast", "oven", 50, false, 200)],
  },
  {
    id: "yorkshire",
    name: "Yorkshire puddings",
    holdMin: 0,
    steps: [step("batter", "counter", 5, true), step("bake", "oven", 22, false, 230)],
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
