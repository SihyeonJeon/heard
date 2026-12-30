import type { Board, Kitchen } from "./data/useDinner";
import type { Doc, Id } from "../convex/_generated/dataModel";
import { minute, nowMin } from "./data/preview";
export type Ticket = Doc<"tickets">;
export type Step = Doc<"dishSteps">;
export type Live = Kitchen & { data: Board; cookId: Id<"cooks"> };
export function slots(steps: { id: string; start: number; end: number; order: number }[]) {
  const out = new Map<string, number>(),
    ends: number[] = [];
  for (const s of [...steps].sort((a, b) => a.start - b.start || a.order - b.order)) {
    const free = ends.findIndex((end) => end <= s.start),
      i = free < 0 ? ends.length : free;
    out.set(s.id, i);
    ends[i] = s.end;
  }
  return out;
}
export const duration = (n: number) =>
  n >= 60 ? Math.floor(n / 60) + " h " + (n % 60) + " min" : n + " min";
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const running = (s: Step) => s.actualStart !== undefined && s.actualEnd === undefined;
export function glyph(name: string) {
  return /chicken|turkey|duck|goose|bird/i.test(name)
    ? "bird"
    : /potato|carrot|parsnip|sprout|veg|squash/i.test(name)
      ? "dots"
      : /pudding|muffin|roll|bun|cupcake/i.test(name)
        ? "cups"
        : "tin";
}
export function slotName(count: number, i: number) {
  return count === 1
    ? "shelf"
    : count === 2
      ? ["top", "bottom"][i]
      : count === 3
        ? ["top", "middle", "bottom"][i]
        : "shelf " + (i + 1);
}
export function display(b: Board, me?: string) {
  const { dinner: d, dishes, ovens, cooks, steps } = b;
  const wall = (at: number) =>
    d.isSample
      ? 1140 + Math.floor(minute(d, at))
      : new Date(d.plannedServeAt + (at === d.plannedServeAt ? 0 : minute(d, at)) * 60000).getHours() * 60 +
        new Date(d.plannedServeAt + (at === d.plannedServeAt ? 0 : minute(d, at)) * 60000).getMinutes();
  const time = (at: number) => {
    const mins = ((wall(at) % 720) + 720) % 720;
    return (Math.floor(mins / 60) || 12) + ":" + String(mins % 60).padStart(2, "0");
  };
  const name = (id?: string) => dishes.find((x) => x._id === id)?.name ?? "";
  const cook = (id?: string) => (id === me ? "You" : (cooks.find((x) => x._id === id)?.name ?? ""));
  const oven = (id?: string) =>
    ovens.length === 1 ? "Oven" : "Oven " + ovens.find((o) => o._id === id)?.label;
  const title = (t: Ticket) =>
    t.kind === "preheat"
      ? oven(t.ovenId) + " to " + t.tempC + "°C"
      : name(t.dishId) + (t.kind === "do" ? "" : " " + t.kind);
  const positions = new Map<string, number>();
  for (const id of [...ovens.map((o) => o._id), "hob"]) {
    const group = steps.filter((s) => (s.ovenId ?? s.place) === id);
    for (const [key, value] of slots(
      group.map((s) => ({
        id: s._id,
        start: s.plannedStart,
        end: s.plannedEnd,
        order: dishes.findIndex((x) => x._id === s.dishId),
      })),
    ))
      positions.set(key, value);
  }
  function shelf(s: Step) {
    const n = slotName(ovens.find((o) => o._id === s.ovenId)!.shelves, positions.get(s._id)!);
    return n?.startsWith("shelf") ? n : n + " shelf";
  }
  const last = (s: Step) => b.history.find((h) => h.dishId === s.dishId && h.place === s.place)?.last;
  const clashes = b.clashes.filter((c) => !c.sharedOverride);
  const now = d.isSample && d.status === "served" ? d.serveMin : nowMin(d);
  const waits = dishes.flatMap((x) => {
    const list = steps.filter((s) => s.dishId === x._id);
    const minutes = Math.round(d.serveMin - minute(d, list.at(-1)!.plannedEnd));
    return list.some((s) => s.actualStart !== undefined) && minutes > x.holdMin
      ? [{ dishId: x._id, minutes }]
      : [];
  });
  return { name, cook, time, oven, wall, title, positions, shelf, last, clashes, now, waits };
}
