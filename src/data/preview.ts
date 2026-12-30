import type { Doc } from "../../convex/_generated/dataModel";
import { plan } from "../../convex/engine";
type Dinner = Doc<"dinners">;
export const epoch = (dinner: Dinner, offsetMin: number) =>
  dinner.clockAnchorReal + ((offsetMin - dinner.clockAnchorMin) * 60000) / dinner.clockRate;
export const minute = (dinner: Dinner, at = Date.now()) =>
  dinner.clockAnchorMin + ((at - dinner.clockAnchorReal) * dinner.clockRate) / 60000;
export const nowMin = (dinner: Dinner) => Math.floor(minute(dinner) + 1e-7);
export function preview(data: {
  dinner: Dinner;
  kitchen: Doc<"kitchens">;
  ovens: Doc<"ovens">[];
  cooks: Doc<"cooks">[];
  dishes: Doc<"dishes">[];
  steps: Doc<"dishSteps">[];
  clashes: Doc<"clashes">[];
  tickets: Doc<"tickets">[];
}) {
  const { dinner, kitchen, ovens, cooks, dishes, steps, clashes, tickets } = data;
  const base = dinner.serveMin;
  const fixed = steps
    .filter((step) => step.actualStart !== undefined)
    .map((step) => {
      const ticket = tickets.find(
        (candidate) => candidate.dishStepId === step._id && candidate.kind === "do",
      );
      return {
        stepId: step._id,
        ended: step.actualEnd !== undefined,
        startMin: Math.round(minute(dinner, step.actualStart) - base),
        endMin: Math.round(minute(dinner, step.actualEnd ?? step.plannedEnd) - base),
        ovenId: step.ovenId,
        cookId: ticket?.takenBy ?? ticket?.suggestedCookId,
      };
    });
  return plan(
    { ...kitchen, ovens: ovens.map((oven) => ({ ...oven, id: oven._id })) },
    dishes.map((dish) => ({
      ...dish,
      id: dish._id,
      steps: steps
        .filter((step) => step.dishId === dish._id)
        .sort((left, right) => left.order - right.order)
        .map((step) => ({
          ...step,
          id: step._id,
          text: step.sentence,
          ovenTempC: step.tempC,
        })),
    })),
    cooks.map((cook) => ({ ...cook, id: cook._id })),
    {
      fixed,
      shared: clashes,
      now: dinner.status === "cooking" ? nowMin(dinner) - base : undefined,
    },
  );
}
