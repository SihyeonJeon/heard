import type { Doc } from "../../convex/_generated/dataModel";

type Cook = Pick<Doc<"cooks">, "_id" | "name" | "isPretend">;
type Ticket = Pick<Doc<"tickets">, "takenBy" | "doneAt" | "suggestedCookId" | "fireAt" | "fireMin" | "kind">;
type Dinner = Pick<Doc<"dinners">, "clockRate" | "isSample" | "status">;

export function sampleTask(
  dinner: Dinner,
  ticket: Ticket,
  cooks: Cook[],
  tickets: Ticket[],
  plannedEnd: number,
  now: number,
) {
  if (!dinner.isSample || dinner.status !== "cooking" || ticket.doneAt) {
    return;
  }
  const owner = cooks.find((cook) => cook._id === (ticket.takenBy ?? ticket.suggestedCookId));
  if (!owner || (!owner.isPretend && (owner.name !== "You" || ticket.takenBy))) {
    return;
  }
  const covering = !owner.isPretend;
  const delayMin = covering ? 4 : ticket.kind === "do" ? 0 : 1;
  const finishing = ticket.kind === "do" && !!ticket.takenBy;
  const due = finishing ? plannedEnd : ticket.fireAt + (delayMin * 60000) / dinner.clockRate;
  if (now < due) {
    return { waitUntil: due };
  }
  const held = (cook: Cook) =>
    tickets.filter((job) => !job.doneAt && (job.takenBy ?? job.suggestedCookId) === cook._id).length;
  const cook = covering
    ? cooks
        .filter((candidate) => candidate.isPretend)
        .sort(
          (left, right) =>
            held(left) - held(right) || Number(right.name === "Sam") - Number(left.name === "Sam"),
        )[0]
    : owner;
  if (!cook) {
    return;
  }
  const action =
    ticket.kind === "do" ? (finishing ? "done" : "heard") : ticket.kind === "preheat" ? "heard" : ticket.kind;
  return {
    cookId: cook._id,
    action,
    startMin: covering && (ticket.kind === "do" || ticket.kind === "in") ? ticket.fireMin : undefined,
  } as const;
}
