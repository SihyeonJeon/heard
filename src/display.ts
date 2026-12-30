import type { Board, Kitchen } from "./data/useDinner";
import type { Doc, Id } from "../convex/_generated/dataModel";
import { minute, nowMin } from "./data/preview";
export type Ticket = Doc<"tickets">;
export type Step = Doc<"dishSteps">;
export type Live = Kitchen & { data: Board; cookId: Id<"cooks"> };
export function slots(steps: { id: string; start: number; end: number; order: number }[]) {
  const out = new Map<string, number>();
  const ends: number[] = [];
  for (const slot of [...steps].sort((left, right) => left.start - right.start || left.order - right.order)) {
    const free = ends.findIndex((end) => end <= slot.start);
    const slotIndex = free < 0 ? ends.length : free;
    out.set(slot.id, slotIndex);
    ends[slotIndex] = slot.end;
  }
  return out;
}
export const duration = (minutes: number) =>
  minutes >= 60 ? Math.floor(minutes / 60) + " h " + (minutes % 60) + " min" : minutes + " min";
export const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
export const running = (step: Step) => step.actualStart !== undefined && step.actualEnd === undefined;
export function glyph(name: string) {
  return /chicken|turkey|duck|goose|bird/i.test(name)
    ? "bird"
    : /potato|carrot|parsnip|sprout|veg|squash/i.test(name)
      ? "dots"
      : /pudding|muffin|roll|bun|cupcake/i.test(name)
        ? "cups"
        : "tin";
}
export function slotName(count: number, slotIndex: number) {
  return count === 1
    ? "shelf"
    : count === 2
      ? ["top", "bottom"][slotIndex]
      : count === 3
        ? ["top", "middle", "bottom"][slotIndex]
        : "shelf " + (slotIndex + 1);
}
export function display(board: Board, me?: string) {
  const { dinner, dishes, ovens, cooks, steps } = board;
  const wall = (at: number) =>
    dinner.isSample
      ? 1140 + Math.floor(minute(dinner, at))
      : new Date(
          dinner.plannedServeAt + (at === dinner.plannedServeAt ? 0 : minute(dinner, at)) * 60000,
        ).getHours() *
          60 +
        new Date(
          dinner.plannedServeAt + (at === dinner.plannedServeAt ? 0 : minute(dinner, at)) * 60000,
        ).getMinutes();
  const time = (at: number) => {
    const mins = ((wall(at) % 720) + 720) % 720;
    return (Math.floor(mins / 60) || 12) + ":" + String(mins % 60).padStart(2, "0");
  };
  const name = (id?: string) => dishes.find((dish) => dish._id === id)?.name ?? "";
  const cook = (id?: string) => (id === me ? "You" : (cooks.find((member) => member._id === id)?.name ?? ""));
  const oven = (id?: string) =>
    ovens.length === 1 ? "Oven" : "Oven " + ovens.find((ovenRecord) => ovenRecord._id === id)?.label;
  const title = (ticket: Ticket) =>
    ticket.kind === "preheat"
      ? oven(ticket.ovenId) + " to " + ticket.tempC + "°C"
      : name(ticket.dishId) + (ticket.kind === "do" ? "" : " " + ticket.kind);
  const positions = new Map<string, number>();
  for (const id of [...ovens.map((ovenRecord) => ovenRecord._id), "hob"]) {
    const group = steps.filter((step) => (step.ovenId ?? step.place) === id);
    for (const [key, value] of slots(
      group.map((step) => ({
        id: step._id,
        start: step.plannedStart,
        end: step.plannedEnd,
        order: dishes.findIndex((dish) => dish._id === step.dishId),
      })),
    )) {
      positions.set(key, value);
    }
  }
  function shelf(step: Step) {
    const shelfName = slotName(
      ovens.find((ovenRecord) => ovenRecord._id === step.ovenId)!.shelves,
      positions.get(step._id)!,
    );
    return shelfName?.startsWith("shelf") ? shelfName : shelfName + " shelf";
  }
  const last = (step: Step) =>
    board.history.find((entry) => entry.dishId === step.dishId && entry.place === step.place)?.last;
  const clashes = board.clashes.filter((clash) => !clash.sharedOverride);
  const now = dinner.isSample && dinner.status === "served" ? dinner.serveMin : nowMin(dinner);
  const waits = dishes.flatMap((dish) => {
    const list = steps.filter((step) => step.dishId === dish._id);
    const minutes = Math.round(dinner.serveMin - minute(dinner, list.at(-1)!.plannedEnd));
    return list.some((step) => step.actualStart !== undefined) && minutes > dish.holdMin
      ? [{ dishId: dish._id, minutes }]
      : [];
  });
  return { name, cook, time, oven, wall, title, positions, shelf, last, clashes, now, waits };
}

export function possession(cookName: string) {
  return cookName === "You" ? "You have" : cookName + " has";
}
export function ticketTimer(
  ticket: Pick<Ticket, "doneAt" | "fireMin" | "kind" | "takenBy">,
  now: number,
  plannedEnd: number,
  dinner: Doc<"dinners">,
  time: (at: number) => string,
) {
  if (ticket.doneAt) {
    return { age: "done", timer: "done " + time(ticket.doneAt) };
  }
  if (ticket.kind === "do" && ticket.takenBy) {
    const over = now - Math.round(minute(dinner, plannedEnd));
    return over > 0
      ? { age: "late", timer: over + " min over" }
      : { age: "due", timer: "until " + time(plannedEnd) };
  }
  const elapsed = now - ticket.fireMin;
  if (elapsed > 2) {
    return { age: "late", timer: elapsed + " min late" };
  }
  return elapsed >= 0 ? { age: "due", timer: "now" } : { age: "", timer: "in " + duration(-elapsed) };
}
