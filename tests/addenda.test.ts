import { it, expect } from "vitest";
import { plan } from "../convex/engine";
import { sunday, kitchen } from "../src/sunday";
import { marks, parseRecipe } from "../src/recipe";
import { parseCall } from "../src/voice/grammar";
const cooks = [
  { name: "Sam", id: "A" },
  { name: "Priya", id: "B" },
];
it("Rejects missing capacity and invalid step lengths", () => {
  expect(() => plan({ ...kitchen, ovens: [] }, sunday, cooks)).toThrow();
  expect(() => plan(kitchen, sunday, [])).toThrow();
  expect(() =>
    plan(kitchen, [{ ...sunday[0], steps: [{ ...sunday[0].steps[0], minutes: 601 }] }], cooks),
  ).toThrow();
});
it("A first unattended counter step makes one in ticket", () => {
  const dish = { ...sunday[0], steps: [{ ...sunday[0].steps[0], handsOn: false }] };
  expect(plan(kitchen, [dish], cooks).tickets.map((t) => t.kind)).toEqual(["in"]);
});
it("Simultaneous dishes preheat to the highest setting and the first job can be hands-on", () => {
  const dishes = [190, 200].map((ovenTempC, i) => ({
    ...sunday[i],
    steps: [{ ...sunday[i].steps[1], minutes: 30, ovenTempC, handsOn: true }],
  }));
  const p = plan(kitchen, dishes, cooks);
  expect(p.tickets).toMatchObject([
    { kind: "preheat", tempC: 200, suggestedCookId: "A" },
    { kind: "do", suggestedCookId: "A" },
    { kind: "do", suggestedCookId: "B" },
  ]);
});
it("A conflict between fixed oven dishes stays visible", () => {
  const fixed = plan(kitchen, sunday, cooks).steps;
  expect(plan(kitchen, sunday, cooks, { fixed, now: 0 }).clashes).toMatchObject([
    { dishId: "yorkshire", withDishId: "potatoes", kind: "temperature" },
  ]);
});
it("Marks the chosen oven setting and every duration", () => {
  const s = "Roast at 200C/fan 180C for 15 mins and then for 10-20 minutes.";
  expect(marks(s).map(([a, b]) => s.slice(a, b))).toEqual(["200C", "15 mins", "10-20 minutes"]);
  expect(parseRecipe(s)).toMatchObject([{ tempC: 200, minutes: 35 }]);
});
it("Unique name words only", () => {
  const dishes = sunday.map((d) => ({ ...d, running: true }));
  expect(parseCall("Potatoes need 20 more, please.", dishes)).toEqual({
    action: "more",
    minutes: 20,
    dishId: "potatoes",
  });
  expect(parseCall("Potato out", dishes)?.dishId).toBe("potatoes");
  expect(parseCall("Roast done", dishes)).toBeNull();
  expect(
    parseCall("Potatoes in", [...dishes, { id: "other", name: "New potatoes", running: false }]),
  ).toBeNull();
});
import { display } from "../src/display";
import type { Board } from "../src/data/useDinner";
it("Preserves the original wall time when a test dinner runs at 60x", () => {
  const plannedServeAt = new Date(2026, 11, 30, 19, 0, 0).getTime();
  const d = {
    plannedServeAt,
    clockAnchorReal: plannedServeAt - 6000000,
    clockAnchorMin: 0,
    clockRate: 60,
    serveMin: 10,
  };
  const b = { dinner: d, dishes: [], ovens: [], cooks: [], steps: [], clashes: [] } as unknown as Board;
  expect(display(b).time(plannedServeAt)).toBe("7:00");
  expect(display(b).time(d.clockAnchorReal + 10000)).toBe("7:10");
});
