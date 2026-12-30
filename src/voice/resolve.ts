import type { Doc } from "../../convex/_generated/dataModel";
import { terms, parseCall } from "./grammar.ts";
type Board = {
  dishes: Doc<"dishes">[];
  steps: Doc<"dishSteps">[];
  cooks: Doc<"cooks">[];
  tickets: Doc<"tickets">[];
};
export function keyTerms(board: Board) {
  const names = board.dishes.map((dish) => dish.name);
  return [...names.flatMap((name) => terms(name, names)), ...board.cooks.map((member) => member.name)];
}
export function resolve(text: string, board: Board) {
  const parsed = parseCall(
    text,
    board.dishes.map((dish) => ({
      id: dish._id,
      name: dish.name,
      running: board.steps.some(
        (step) => step.dishId === dish._id && step.actualStart !== undefined && step.actualEnd === undefined,
      ),
    })),
  );
  if (!parsed) {
    return null;
  }
  if (parsed.action === "next") {
    const cook = board.cooks.find((member) => member.name.toLowerCase() === parsed.name);
    if (!cook) {
      return null;
    }
    return {
      cookId: cook._id,
      next: board.tickets.find(
        (ticket) => !ticket.doneAt && (ticket.takenBy ?? ticket.suggestedCookId) === cook._id,
      ),
    };
  }
  const dishId = board.dishes.find((dish) => dish._id === parsed.dishId)?._id;
  if (parsed.action === "clarify") {
    return { clarify: dishId };
  }
  return {
    apply: { action: parsed.action, minutes: parsed.minutes, dishId, via: "voice" as const, heard: text },
  };
}
