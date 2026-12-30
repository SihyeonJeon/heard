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
async function counter(ctx: MutationCtx, steps: Step[], step: Step, start?: number) {
  const next = steps.find(
    (candidate) => candidate.dishId === step.dishId && candidate.order === step.order + 1,
  );
  if (next?.place === "counter" && !next.handsOn) {
    await ctx.db.patch(next._id, { actualStart: start });
  }
}
export async function change(
  ctx: MutationCtx,
  dinner: Doc<"dinners">,
  args: Request,
  sampleStartMin?: number,
) {
  const data = await board(ctx, dinner);
  const db = ctx.db;
  const dinnerId = dinner._id;
  const { tickets, steps, cooks } = data;
  const { action, via, heard, cookId, minutes } = args;
  if (!cooks.some((cook) => cook._id === cookId)) {
    throw Error("Dinner unavailable");
  }
  // A tap can land in the moment dinner is served; the phone gets a refusal, never an error.
  if (dinner.status !== "cooking") {
    return { ok: false, reason: "Dinner over" };
  }
  const time = Date.now();
  const now = dinner.isSample && sampleStartMin !== undefined ? sampleStartMin : nowMin(dinner);
  const at = epoch(dinner, now);
  let ticket = tickets.find((candidate) => candidate._id === args.ticketId);
  if ((args.ticketId && !ticket) || (args.dishId && !data.dishes.some((dish) => dish._id === args.dishId))) {
    throw Error("Dish unavailable");
  }
  if (action === "heard" && !ticket) {
    const due = tickets.filter((candidate) => candidate.firedAt && !candidate.doneAt && !candidate.takenBy);
    if (due.length !== 1) {
      return { ok: false, reason: "Choose a ticket" };
    }
    ticket = due[0];
  }
  if (action === "heard" && ticket?.takenBy) {
    return { ok: false, takenBy: ticket.takenBy };
  }
  if (action !== "more" && !ticket) {
    ticket = tickets.find(
      (candidate) =>
        candidate.dishId === args.dishId &&
        !candidate.doneAt &&
        (candidate.kind === action ||
          (action === "done" && (candidate.kind === "out" || candidate.kind === "do"))),
    );
  }
  const step =
    action === "more"
      ? steps.find(
          (candidate) =>
            candidate.dishId === args.dishId &&
            candidate.actualStart !== undefined &&
            candidate.actualEnd === undefined,
        )
      : steps.find((candidate) => candidate._id === ticket?.dishStepId);
  if (!step || (args.dishId && step.dishId !== args.dishId)) {
    return { ok: false, reason: "is not cooking yet" };
  }
  let lateShiftMin = 0;
  let endedPrevStep = false;
  if (action === "more") {
    if (ticket || !minutes) {
      throw Error("Minutes required");
    }
    range(minutes, 1, Number.MAX_SAFE_INTEGER);
    await db.patch(step._id, { plannedEnd: step.plannedEnd + (minutes * 60000) / dinner.clockRate });
  } else {
    if (
      !ticket ||
      ticket.doneAt ||
      (action !== "heard" &&
        action !== ticket.kind &&
        !(action === "done" && ["out", "do"].includes(ticket.kind)))
    ) {
      return { ok: false, reason: "Ticket unavailable" };
    }
    if (action === "in" || (action === "heard" && ticket.kind === "do")) {
      const prev = steps.find(
        (candidate) => candidate.dishId === step.dishId && candidate.order === step.order - 1,
      );
      if (prev && prev.actualStart === undefined) {
        return { ok: false, reason: "Previous step" };
      }
      if (prev && prev.actualEnd === undefined) {
        await db.patch(prev._id, { actualEnd: at });
        endedPrevStep = true;
      }
      lateShiftMin = now - ticket.fireMin > 2 ? now - ticket.fireMin : 0;
      await db.patch(step._id, {
        actualStart: at,
        plannedEnd: step.plannedEnd + (lateShiftMin * 60000) / dinner.clockRate,
      });
    } else if (action === "done" || action === "out") {
      if (step.actualStart === undefined) {
        return { ok: false, reason: "is not cooking yet" };
      }
      await db.patch(step._id, { actualEnd: at });
      await counter(ctx, steps, step, at);
    }
    const done = action !== "heard" || ticket.kind === "preheat";
    if (done && ticket.scheduledId && !ticket.firedAt) {
      await ctx.scheduler.cancel(ticket.scheduledId);
    }
    await db.patch(ticket._id, {
      takenBy: ticket.takenBy ?? cookId,
      takenAt: ticket.takenAt ?? time,
      doneAt: done ? time : undefined,
      ...(done ? { scheduledId: undefined } : {}),
    });
  }
  const serveShiftMin = await rebuild(ctx, dinner);
  const callId = await db.insert("calls", {
    dinnerId,
    cookId,
    via,
    heard,
    action,
    dishId: step.dishId,
    minutes,
    appliedAt: time,
    serveShiftMin,
    serveMinBefore: dinner.serveMin,
    lateShiftMin,
    endedPrevStep,
    dishStepId: step._id,
    ticketId: ticket?._id,
    took: !!ticket && !ticket.takenBy,
  });
  return { ok: true, callId, serveShiftMin };
}
export async function reverse(ctx: MutationCtx, dinner: Doc<"dinners">, id: Id<"calls">) {
  const db = ctx.db;
  const call = await db
    .query("calls")
    .withIndex("by_dinner_appliedAt", (index) =>
      index.eq("dinnerId", dinner._id).gte("appliedAt", Date.now() - 15000),
    )
    .order("desc")
    .filter((index) => index.eq(index.field("undoneAt"), undefined))
    .first();
  if (!call || call._id !== id || dinner.status !== "cooking") {
    return false;
  }
  const step = (await db.get(call.dishStepId!))!;
  const ticket = call.ticketId ? await db.get(call.ticketId) : null;
  const steps = (await board(ctx, dinner)).steps;
  if (call.action === "more") {
    await db.patch(step._id, { plannedEnd: step.plannedEnd - (call.minutes! * 60000) / dinner.clockRate });
  } else if (ticket) {
    await db.patch(ticket._id, {
      doneAt: undefined,
      ...(call.took ? { takenAt: undefined, takenBy: undefined } : {}),
    });
    if (call.action === "in" || (call.action === "heard" && ticket.kind === "do")) {
      await db.patch(step._id, {
        actualStart: undefined,
        plannedEnd: step.plannedEnd - (call.lateShiftMin * 60000) / dinner.clockRate,
      });
      if (call.endedPrevStep) {
        await db.patch(
          steps.find((candidate) => candidate.dishId === step.dishId && candidate.order === step.order - 1)!
            ._id,
          {
            actualEnd: undefined,
          },
        );
      }
    } else if (call.action === "out" || call.action === "done") {
      await db.patch(step._id, { actualEnd: undefined });
      await counter(ctx, steps, step);
    }
  }
  await db.patch(id, { undoneAt: Date.now() });
  await rebuild(ctx, { ...dinner, serveMin: call.serveMinBefore });
  return true;
}
