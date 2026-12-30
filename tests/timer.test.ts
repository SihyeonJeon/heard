import { expect, it } from "vitest";
import type { Doc, Id } from "../convex/_generated/dataModel";
import { possession, ticketTimer } from "../src/display";

const dinner = { clockAnchorReal: 100000, clockAnchorMin: -33, clockRate: 12 } as Doc<"dinners">;
const job = { kind: "do", fireMin: -27, takenBy: "visitor" as Id<"cooks"> } as const;
const time = (at: number) => (at === 155000 ? "6:38" : "6:39");
it("K21 shows the end time through the planned minute and counts dinner minutes over", () => {
  const timer = (now: number) => ticketTimer(job, now, 155000, dinner, time);
  expect(timer(-23)).toEqual({ age: "due", timer: "until 6:38" });
  expect(timer(-22)).toEqual({ age: "due", timer: "until 6:38" });
  expect(timer(-21)).toEqual({ age: "late", timer: "1 min over" });
  expect(timer(-16)).toEqual({ age: "late", timer: "6 min over" });
  expect(ticketTimer({ ...job, doneAt: 160000 }, -21, 155000, dinner, time)).toEqual({
    age: "done",
    timer: "done 6:39",
  });
});
it("K21 keeps the existing timers for untaken and appliance tickets", () => {
  for (const ticket of [
    { ...job, takenBy: undefined },
    ...(["in", "out", "preheat"] as const).map((kind) => ({ ...job, kind })),
  ]) {
    expect(ticketTimer(ticket, -28, 155000, dinner, time)).toEqual({ age: "", timer: "in 1 min" });
    expect(ticketTimer(ticket, -25, 155000, dinner, time)).toEqual({ age: "due", timer: "now" });
    expect(ticketTimer(ticket, -23, 155000, dinner, time)).toEqual({ age: "late", timer: "4 min late" });
  }
});
it("K20 uses the displayed taker's name on every phone", () => {
  expect(possession("You")).toBe("You have");
  expect(possession("Sam")).toBe("Sam has");
  expect(possession("Priya")).toBe("Priya has");
});

import { continuesInPlace } from "../src/display";
it("S1 checks the previous step of the same dish, its equipment and whether it was unattended", () => {
  const first = {
    _id: "first" as Id<"dishSteps">,
    dishId: "dish" as Id<"dishes">,
    order: 0,
    place: "oven",
    ovenId: "one" as Id<"ovens">,
    handsOn: false,
  } as const;
  const second = { ...first, _id: "second" as Id<"dishSteps">, order: 1 };
  expect(continuesInPlace([second, first], second._id)).toBe(true);
  expect(continuesInPlace([first, second], first._id)).toBe(false);
  expect(continuesInPlace([{ ...first, handsOn: true }, second], second._id)).toBe(false);
  expect(continuesInPlace([{ ...first, ovenId: "two" as Id<"ovens"> }, second], second._id)).toBe(false);
  expect(
    continuesInPlace(
      [
        { ...first, place: "hob", ovenId: undefined },
        { ...second, place: "hob", ovenId: undefined },
      ],
      second._id,
    ),
  ).toBe(true);
});
