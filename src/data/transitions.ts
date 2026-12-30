import type { Doc, Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import { board, rebuild } from "../../convex/plan";
import { epoch, nowMin } from "./preview";
import { range } from "../../convex/engine";
import { internal } from "../../convex/_generated/api";
type Request = {
  cookId: Id<"cooks">;
  via: "voice" | "tap";
  heard?: string;
  ticketId?: Id<"tickets">;
  dishId?: Id<"dishes">;
  minutes?: number;
  action: "heard" | "in" | "out" | "done" | "more";
};
type Step = Doc<"dishSteps">;
async function counter(ctx: MutationCtx, steps: Step[], s: Step, start?: number) {
  const next = steps.find((x) => x.dishId === s.dishId && x.order === s.order + 1);
  if (next?.place === "counter" && !next.handsOn) await ctx.db.patch(next._id, { actualStart: start });
}
export async function change(ctx: MutationCtx, d: Doc<"dinners">, a: Request) {
  const data = await board(ctx, d),
    db = ctx.db,
    dinnerId = d._id;
  const { tickets, steps, cooks } = data;
  const { action, via, heard, cookId, minutes } = a;
  if (d.status !== "cooking" || !cooks.some((c) => c._id === cookId)) throw Error("Dinner unavailable");
  const time = Date.now(),
    now = nowMin(d),
    at = epoch(d, now);
  let t = tickets.find((t) => t._id === a.ticketId);
  if ((a.ticketId && !t) || (a.dishId && !data.dishes.some((x) => x._id === a.dishId)))
    throw Error("Dish unavailable");
  if (action === "heard" && !t) {
    const due = tickets.filter((x) => x.firedAt && !x.doneAt && !x.takenBy);
    if (due.length !== 1) return { ok: false, reason: "Choose a ticket" };
    t = due[0];
  }
  if (action === "heard" && t?.takenBy) return { ok: false, takenBy: t.takenBy };
  if (action !== "more" && !t)
    t = tickets.find(
      (x) =>
        x.dishId === a.dishId &&
        !x.doneAt &&
        (x.kind === action || (action === "done" && (x.kind === "out" || x.kind === "do"))),
    );
  const s =
    action === "more"
      ? steps.find((s) => s.dishId === a.dishId && s.actualStart !== undefined && s.actualEnd === undefined)
      : steps.find((s) => s._id === t?.dishStepId);
  if (!s || (a.dishId && s.dishId !== a.dishId)) return { ok: false, reason: "is not cooking yet" };
  let lateShiftMin = 0,
    endedPrevStep = false;
  if (action === "more") {
    if (t || !minutes) throw Error("Minutes required");
    range(minutes, 1, Number.MAX_SAFE_INTEGER);
    await db.patch(s._id, { plannedEnd: s.plannedEnd + (minutes * 60000) / d.clockRate });
  } else {
    if (
      !t ||
      t.doneAt ||
      (action !== "heard" && action !== t.kind && !(action === "done" && ["out", "do"].includes(t.kind)))
    )
      return { ok: false, reason: "Ticket unavailable" };
    if (action === "in" || (action === "heard" && t.kind === "do")) {
      const prev = steps.find((x) => x.dishId === s.dishId && x.order === s.order - 1);
      if (prev && prev.actualStart === undefined) return { ok: false, reason: "Previous step" };
      if (prev && prev.actualEnd === undefined) {
        await db.patch(prev._id, { actualEnd: at });
        endedPrevStep = true;
      }
      lateShiftMin = now - t.fireMin > 2 ? now - t.fireMin : 0;
      await db.patch(s._id, {
        actualStart: at,
        plannedEnd: s.plannedEnd + (lateShiftMin * 60000) / d.clockRate,
      });
    } else if (action === "done" || action === "out") {
      if (s.actualStart === undefined) return { ok: false, reason: "is not cooking yet" };
      await db.patch(s._id, { actualEnd: at });
      await counter(ctx, steps, s, at);
    }
    const done = action !== "heard" || t.kind === "preheat";
    if (done && t.scheduledId && !t.firedAt) await ctx.scheduler.cancel(t.scheduledId);
    await db.patch(t._id, {
      takenBy: t.takenBy ?? cookId,
      takenAt: t.takenAt ?? time,
      doneAt: done ? time : undefined,
      ...(done ? { scheduledId: undefined } : {}),
    });
  }
  const serveShiftMin = await rebuild(ctx, d);
  const callId = await db.insert("calls", {
    dinnerId,
    cookId,
    via,
    heard,
    action,
    dishId: s.dishId,
    minutes,
    appliedAt: time,
    serveShiftMin,
    serveMinBefore: d.serveMin,
    lateShiftMin,
    endedPrevStep,
    dishStepId: s._id,
    ticketId: t?._id,
    took: !!t && !t.takenBy,
  });
  return { ok: true, callId, serveShiftMin };
}
export async function reverse(ctx: MutationCtx, d: Doc<"dinners">, id: Id<"calls">) {
  const db = ctx.db;
  const c = await db
    .query("calls")
    .withIndex("by_dinner_appliedAt", (q) => q.eq("dinnerId", d._id).gte("appliedAt", Date.now() - 15000))
    .order("desc")
    .filter((q) => q.eq(q.field("undoneAt"), undefined))
    .first();
  if (!c || c._id !== id || d.status !== "cooking") return false;
  const s = (await db.get(c.dishStepId!))!,
    t = c.ticketId ? await db.get(c.ticketId) : null;
  const steps = (await board(ctx, d)).steps;
  if (c.action === "more")
    await db.patch(s._id, { plannedEnd: s.plannedEnd - (c.minutes! * 60000) / d.clockRate });
  else if (t) {
    await db.patch(t._id, {
      doneAt: undefined,
      ...(c.took ? { takenAt: undefined, takenBy: undefined } : {}),
    });
    if (c.action === "in" || (c.action === "heard" && t.kind === "do")) {
      await db.patch(s._id, {
        actualStart: undefined,
        plannedEnd: s.plannedEnd - (c.lateShiftMin * 60000) / d.clockRate,
      });
      if (c.endedPrevStep)
        await db.patch(steps.find((x) => x.dishId === s.dishId && x.order === s.order - 1)!._id, {
          actualEnd: undefined,
        });
    } else if (c.action === "out" || c.action === "done") {
      await db.patch(s._id, { actualEnd: undefined });
      await counter(ctx, steps, s);
    }
  }
  await db.patch(id, { undoneAt: Date.now() });
  await rebuild(ctx, { ...d, serveMin: c.serveMinBefore });
  return true;
}
