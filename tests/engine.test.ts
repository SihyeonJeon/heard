import { it, expect } from "vitest";
import { plan, type Dish } from "../convex/engine";
import { sunday, kitchen } from "../src/sunday";
const cooks = ["A", "B"].map((id) => ({ id, name: id }));
const shared = [{ dishId: "yorkshire", withDishId: "potatoes", sharedOverride: true }];
const first = plan(kitchen, sunday, cooks);
const b = plan(kitchen, sunday, cooks, { shared });
it("F1", () => {
  expect(first.steps.map((s) => [s.stepId, s.startMin, s.endMin, s.cookId])).toEqual([
    ["prep", -125, -110, "A"],
    ["chicken-roast", -110, -30, undefined],
    ["rest", -30, 0, undefined],
    ["parboil", -60, -50, undefined],
    ["potatoes-roast", -50, 0, undefined],
    ["batter", -27, -22, "B"],
    ["bake", -22, 0, undefined],
    ["boil", -15, 0, undefined],
    ["stir", -10, 0, "B"],
  ]);
  expect(first.clashes).toEqual([
    {
      dishId: "yorkshire",
      withDishId: "potatoes",
      kind: "temperature",
      fromMin: -22,
      toMin: 0,
      wantC: 230,
      haveC: 200,
    },
  ]);
  expect(
    first.tickets.map((t) =>
      [t.fireMin, t.kind, t.stepId, t.suggestedCookId, t.ovenId, t.tempC, t.ovenToC].filter(
        (x) => x !== undefined,
      ),
    ),
  ).toEqual([
    [-125, "preheat", "chicken-roast", "A", "1", 190],
    [-125, "do", "prep", "A"],
    [-110, "in", "chicken-roast", "A", "1", 190],
    [-60, "in", "parboil", "B"],
    [-50, "in", "potatoes-roast", "B", "1", 200, 200],
    [-30, "out", "chicken-roast", "A", "1", 190],
    [-27, "do", "batter", "B"],
    [-22, "in", "bake", "B", "1", 230, 230],
    [-15, "in", "boil", "A"],
    [-10, "do", "stir", "B"],
    [0, "out", "potatoes-roast", "B", "1", 200],
    [0, "out", "bake", "B", "1", 230],
    [0, "out", "boil", "A"],
  ]);
  expect(first).toMatchObject({
    firstFireMin: -125,
    serveShiftMin: 0,
    waits: [],
  });
});
it("F1b", () => expect(b).toEqual({ ...first, clashes: [] }));
it("F1c", () => {
  const p = plan({ ...kitchen, ovens: [...kitchen.ovens, { id: "2", shelves: 2 }] }, sunday, cooks);
  expect(p.steps.find((s) => s.stepId === "bake")?.ovenId).toBe("2");
  expect(p.tickets).toHaveLength(14);
  expect(p.tickets).toContainEqual(
    expect.objectContaining({
      kind: "preheat",
      ovenId: "2",
      tempC: 230,
      fireMin: -37,
      suggestedCookId: "B",
    }),
  );
  expect(p.clashes).toEqual([]);
  expect(p.tickets.filter((t) => t.ovenToC)).toMatchObject([
    { kind: "in", fireMin: -50, dishId: "potatoes", ovenId: "1", ovenToC: 200 },
  ]);
});
it("F2", () => {
  const fixed = b.steps
    .filter((s) => s.startMin < -40)
    .map((s) => (s.stepId === "potatoes-roast" ? { ...s, endMin: s.endMin + 20 } : s));
  const p = plan(kitchen, sunday, cooks, { fixed, now: -40, shared });
  expect(p.serveShiftMin).toBe(20);
  expect(p.waits).toEqual([{ dishId: "chicken", minutes: 20 }]);
  expect(p.steps.map((s) => [s.stepId, s.startMin, s.endMin])).toEqual([
    ["prep", -125, -110],
    ["chicken-roast", -110, -30],
    ["rest", -30, 0],
    ["parboil", -60, -50],
    ["potatoes-roast", -50, 20],
    ["batter", -7, -2],
    ["bake", -2, 20],
    ["boil", 5, 20],
    ["stir", 10, 20],
  ]);
});
function batch(n: number, handsOn: boolean): Dish[] {
  return Array.from({ length: n }, (_, i) => {
    const id = String(i);
    return {
      id,
      name: id,
      holdMin: 0,
      steps: [
        {
          id,
          text: id,
          place: handsOn ? "counter" : "oven",
          ovenTempC: handsOn ? undefined : 180,
          minutes: handsOn ? 10 : 30,
          handsOn,
        },
      ],
    };
  });
}
it("F3", () => {
  const p = plan({ ...kitchen, ovens: [{ id: "1", shelves: 1 }] }, batch(6, false), cooks);
  expect(p.clashes.map((x) => x.kind)).toEqual(Array(5).fill("shelves"));
  expect(p.steps.map((x) => [x.startMin, x.endMin])).toEqual(Array(6).fill([-30, 0]));
});
it("F4", () =>
  expect(plan(kitchen, batch(3, true), cooks).steps.map((s) => s.crowded)).toEqual([false, false, true]));
it("F5", () => expect(plan(kitchen, [...sunday].reverse(), cooks)).toEqual(first));
import { slots } from "../src/display";
it("F1 shelf slots", () => {
  const result = slots(
    first.steps
      .filter((s) => s.ovenId)
      .map((s, order) => ({ id: s.stepId, start: s.startMin, end: s.endMin, order })),
  );
  expect([...result]).toEqual([
    ["chicken-roast", 0],
    ["potatoes-roast", 1],
    ["bake", 0],
  ]);
});

it("F6", () => {
  const fixed = b.steps
    .filter((step) => step.startMin <= -27)
    .map((step) => ({
      ...step,
      ended: step.endMin <= -27 || step.stepId === "batter",
      endMin: step.stepId === "batter" ? -27 : step.endMin,
    }));
  const done = plan(kitchen, sunday, cooks, { fixed, now: -27, shared });
  expect(done.steps.find((step) => step.stepId === "bake")).toMatchObject({ startMin: -22, endMin: 0 });
  expect(done.tickets.find((ticket) => ticket.stepId === "bake" && ticket.kind === "in")?.fireMin).toBe(-22);
  expect(done.serveShiftMin).toBe(0);
  expect(done.waits).toEqual([]);
  const later = plan(kitchen, sunday, cooks, {
    fixed: fixed.map((step) =>
      step.stepId === "potatoes-roast" ? { ...step, endMin: step.endMin + 20 } : step,
    ),
    now: -26,
    shared,
  });
  expect(
    later.steps
      .filter((step) => ["bake", "boil", "stir"].includes(step.stepId))
      .map((step) => [step.stepId, step.startMin, step.endMin]),
  ).toEqual([
    ["bake", -2, 20],
    ["boil", 5, 20],
    ["stir", 10, 20],
  ]);
  expect(later.serveShiftMin).toBe(20);
  expect(later.waits).toEqual([{ dishId: "chicken", minutes: 20 }]);
});

it("P1 keeps the next step fixed while the batter is running even after its planned end", () => {
  const fixed = [{ stepId: "batter", startMin: -27, endMin: -22, ended: false }];
  const result = plan(kitchen, [sunday[2]], cooks, { fixed, now: -21 });
  expect(result.steps[1]).toMatchObject({ stepId: "bake", startMin: -22, endMin: 0 });
});
it.each([
  { now: -17, lastEnd: -20, start: -17 },
  { now: -25, lastEnd: -19, start: -19 },
])(
  "P2 places the remaining bake after both minute $now and the last end $lastEnd",
  ({ now, lastEnd, start }) => {
    const fixed = [{ stepId: "batter", startMin: -27, endMin: lastEnd, ended: true }];
    const result = plan(kitchen, [sunday[2]], cooks, { fixed, now });
    expect(result.steps[0]).toMatchObject({ startMin: -27, endMin: lastEnd });
    expect(result.steps[1]).toMatchObject({ startMin: start, endMin: start + 22 });
    expect(result.serveShiftMin).toBe(start + 22);
  },
);
