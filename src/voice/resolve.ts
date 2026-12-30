import type { Doc } from "../../convex/_generated/dataModel";
import { terms, parseCall } from "./grammar.ts";
type Board = {
  dishes: Doc<"dishes">[];
  steps: Doc<"dishSteps">[];
  cooks: Doc<"cooks">[];
  tickets: Doc<"tickets">[];
};
export function keyTerms(b: Board) {
  const names = b.dishes.map((d) => d.name);
  return [...names.flatMap((n) => terms(n, names)), ...b.cooks.map((c) => c.name)];
}
export function resolve(text: string, b: Board) {
  const parsed = parseCall(
    text,
    b.dishes.map((d) => ({
      id: d._id,
      name: d.name,
      running: b.steps.some(
        (s) => s.dishId === d._id && s.actualStart !== undefined && s.actualEnd === undefined,
      ),
    })),
  );
  if (!parsed) return null;
  if (parsed.action === "next") {
    const cook = b.cooks.find((c) => c.name.toLowerCase() === parsed.name);
    if (!cook) return null;
    return {
      cookId: cook._id,
      next: b.tickets.find((t) => !t.doneAt && (t.takenBy ?? t.suggestedCookId) === cook._id),
    };
  }
  const dishId = b.dishes.find((d) => d._id === parsed.dishId)?._id;
  if (parsed.action === "clarify") return { clarify: dishId };
  return {
    apply: { action: parsed.action, minutes: parsed.minutes, dishId, via: "voice" as const, heard: text },
  };
}
