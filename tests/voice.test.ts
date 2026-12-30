import { it, expect } from "vitest";
import { parseCall } from "../src/voice/grammar";
const dishes = [
  { id: "a", name: "Peas", running: true },
  { id: "b", name: "Corn", running: false },
];
it.each([
  ["Peas in", "in"],
  ["Peas out", "out"],
  ["Peas done", "done"],
  ["Peas ready", "done"],
  ["Corn ready", "clarify"],
  ["heard", "heard"],
  ["What's next for Jane?", "next"],
])("%s", (s, want) => expect(parseCall(s, dishes)?.action).toBe(want));
it("Extension", () =>
  expect(parseCall("Peas need thirty more", dishes)).toMatchObject({
    dishId: "a",
    action: "more",
    minutes: 30,
  }));
it("Unrelated speech", () => expect(parseCall("Please pass the pepper.", dishes)).toBeNull());
