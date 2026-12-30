import { expect, it } from "vitest";
import type { Id } from "../convex/_generated/dataModel";
import { plan } from "../convex/engine";
import { sampleTask } from "../src/data/sample";
import { kitchen, sunday } from "../src/sunday";

const dinner = { clockRate: 12, isSample: true, status: "cooking" } as const;
const cooks = ["Sam", "Priya", "You"].map((name) => ({
  name,
  _id: name as Id<"cooks">,
  isPretend: name !== "You",
}));
const [sam, priya, you] = cooks;
const timetable = plan(
  kitchen,
  sunday.map((dish, index) => ({ ...dish, cookId: cooks[index]?._id })),
  cooks.map((cook) => ({ id: cook._id, name: cook.name })),
  { shared: [{ dishId: "yorkshire", withDishId: "potatoes", sharedOverride: true }] },
);
const epoch = (minute: number) => ((minute + 33) * 60000) / dinner.clockRate;
const tickets = timetable.tickets.map((ticket) => ({
  ...ticket,
  fireAt: epoch(ticket.fireMin),
  suggestedCookId: ticket.suggestedCookId as Id<"cooks">,
  doneAt: ticket.fireMin < -29 ? epoch(ticket.fireMin) : undefined,
}));
const batter = tickets.find((ticket) => ticket.stepId === "batter" && ticket.kind === "do")!;
const end = epoch(timetable.steps.find((step) => step.stepId === "batter")!.endMin);

it("M4 covers the sample batter four dinner minutes after it fires and preserves the planned start", () => {
  expect(batter).toMatchObject({ fireMin: -27, fireAt: 30000, suggestedCookId: you._id });
  expect(sampleTask(dinner, batter, cooks, tickets, end, 49999)).toEqual({ waitUntil: 50000 });
  const task = sampleTask(dinner, batter, cooks, tickets, end, 50000);
  expect(task).toMatchObject({ action: "heard", startMin: -27 });
  const held = { ...batter, takenBy: task!.cookId };
  expect(sampleTask(dinner, held, cooks, tickets, end, 50001)).toEqual({ waitUntil: 55000 });
  expect(sampleTask(dinner, held, cooks, tickets, end, 55000)).toMatchObject({ action: "done" });
});
it("M4 leaves a visitor claim, a completed job and a real dinner alone", () => {
  expect(sampleTask(dinner, { ...batter, takenBy: you._id }, cooks, tickets, end, 50000)).toBeUndefined();
  expect(sampleTask(dinner, { ...batter, doneAt: 49000 }, cooks, tickets, end, 50000)).toBeUndefined();
  expect(sampleTask({ ...dinner, isSample: false }, batter, cooks, tickets, end, 50000)).toBeUndefined();
});
it("M6 counts unfinished holders before suggestions and breaks ties in Sam's favour", () => {
  const jobs = [
    { ...batter, suggestedCookId: priya._id, takenBy: sam._id },
    { ...batter, suggestedCookId: priya._id, doneAt: 1 },
  ];
  expect(sampleTask(dinner, batter, cooks, jobs, end, 50000)?.cookId).toBe(priya._id);
  const tied = [...jobs, { ...batter, suggestedCookId: priya._id }];
  expect(sampleTask(dinner, batter, cooks.toReversed(), tied, end, 50000)?.cookId).toBe(sam._id);
});
it.each(["in", "out", "preheat"] as const)("M4 completes a covered %s at the deadline", (kind) => {
  const task = sampleTask(dinner, { ...batter, kind }, cooks, tickets, end, 50000);
  expect(task?.action).toBe(kind === "preheat" ? "heard" : kind);
  expect(task?.startMin).toBe(kind === "in" ? batter.fireMin : undefined);
});
