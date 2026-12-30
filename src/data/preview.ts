import type { Doc } from "../../convex/_generated/dataModel";
import { plan } from "../../convex/engine";
type Dinner = Doc<"dinners">;
export const epoch = (d: Dinner, m: number) =>
  d.clockAnchorReal + ((m - d.clockAnchorMin) * 60000) / d.clockRate;
export const minute = (d: Dinner, at = Date.now()) =>
  d.clockAnchorMin + ((at - d.clockAnchorReal) * d.clockRate) / 60000;
export const nowMin = (d: Dinner) => Math.floor(minute(d) + 1e-7);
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
  const {
    dinner: d,
    kitchen,
    ovens,
    cooks,
    dishes,
    steps,
    clashes,
    tickets,
  } = data;
  const base = d.serveMin;
  const fixed = steps
    .filter((s) => s.actualStart !== undefined)
    .map((s) => {
      const t = tickets.find((t) => t.dishStepId === s._id && t.kind === "do");
      return {
        stepId: s._id,
        startMin: Math.round(minute(d, s.actualStart) - base),
        endMin: Math.round(minute(d, s.actualEnd ?? s.plannedEnd) - base),
        ovenId: s.ovenId,
        cookId: t?.takenBy ?? t?.suggestedCookId,
      };
    });
  return plan(
    { ...kitchen, ovens: ovens.map((o) => ({ ...o, id: o._id })) },
    dishes.map((dish) => ({
      ...dish,
      id: dish._id,
      steps: steps
        .filter((s) => s.dishId === dish._id)
        .sort((a, b) => a.order - b.order)
        .map((s) => ({
          ...s,
          id: s._id,
          text: s.sentence,
          ovenTempC: s.tempC,
        })),
    })),
    cooks.map((c) => ({ ...c, id: c._id })),
    {
      fixed,
      shared: clashes,
      now: d.status === "cooking" ? nowMin(d) - base : undefined,
    },
  );
}
