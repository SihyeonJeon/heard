import { useEffect, useRef, useState } from "react";
import { listen, speak } from "./pass";
import { keyTerms, resolve } from "./resolve";
import { display, running, type Live } from "../display";
import type { Id } from "../../convex/_generated/dataModel";
type Notice = { words: string; text: string; at: number; until: number; pick?: Id<"dishes"> };
export function useCalls(k: Live, pretend = false) {
  const [notice, set] = useState<Notice>();
  const b = k.data,
    { name, cook, time, title } = display(b, pretend ? undefined : k.cookId);
  function note(words: string, text: string, seconds = 6, pick?: Id<"dishes">) {
    const at = Date.now();
    set({ words, text, at, until: at + seconds * 1000, pick });
  }
  async function send(a: Parameters<Live["call"]>[0]) {
    const r = await k.call(a);
    if (r.ok) set(undefined);
    else if (r.reason === "Choose a ticket") note(a.heard ?? "", "Several jobs are due. Tap yours.");
    else if (a.action === "more") note(a.heard ?? "", name(a.dishId) + ": no timer running yet.");
    else note(a.heard ?? "", "Heard that, did nothing.", 4);
  }
  function hear(words: string, muted: boolean) {
    const r = resolve(words, b);
    if (r?.apply) return send(r.apply);
    if (r?.clarify) return note(words, name(r.clarify) + ": in or done?", 15, r.clarify);
    if (r && "next" in r) {
      const t = r.next;
      const text = t
        ? cook(r.cookId) + ": " + title(t) + " at " + time(t.fireAt) + "."
        : "No jobs left. Dinner at " + time(b.dinner.serveAt) + ".";
      note(words, text);
      if (!muted) speak(text);
      return;
    }
    note(words, "Heard that, did nothing.", 4);
  }
  const call = b.calls.find((c) => !c.undoneAt),
    now = Date.now();
  function strip() {
    if (notice && notice.until > now && notice.at >= (call?.appliedAt ?? 0))
      return (
        <div className="heard" role="status">
          {notice.words && <p className="heard-words">“{notice.words}”</p>}
          <p className="heard-did">{notice.text}</p>
          {!pretend && notice.pick && (
            <span className="heard-pick">
              {(["in", "done"] as const).map((action) => (
                <button
                  key={action}
                  className="btn btn-small"
                  type="button"
                  onClick={() => send({ action, dishId: notice.pick, via: "voice", heard: notice.words })}
                >
                  {action === "in" ? "In" : "Done"}
                </button>
              ))}
            </span>
          )}
        </div>
      );
    if (!call || now - call.appliedAt >= 10000) return null;
    const s = b.steps.find((s) => s._id === call.dishStepId)!,
      t = b.tickets.find((t) => t._id === call.ticketId);
    const dish = name(call.dishId);
    const text =
      call.action === "heard" && t
        ? (call.cookId === k.cookId && !pretend ? "You have " : cook(call.cookId) + " has ") + title(t) + "."
        : call.action === "done"
          ? dish + " done."
          : call.action === "more"
            ? dish +
              " out at " +
              time(s.plannedEnd) +
              "." +
              (call.serveShiftMin ? " Dinner at " + time(b.dinner.serveAt) + "." : "")
            : dish + " " + call.action + " at " + time(call.appliedAt) + ".";
    return (
      <div className="heard" role="status">
        {call.heard && <p className="heard-words">“{call.heard}”</p>}
        <p className="heard-did">{text}</p>
        {!pretend && (
          <button className="btn btn-small" type="button" onClick={() => k.undo(call._id)}>
            Undo
          </button>
        )}
      </div>
    );
  }
  return { strip: strip(), hear, send };
}
export function Pass({ k, hear }: { k: Live; hear: ReturnType<typeof useCalls>["hear"] }) {
  const [on, toggle] = useState(false),
    [off, refused] = useState(false),
    [muted, mute] = useState(false),
    [pending, busy] = useState(false);
  const current = useRef({ hear, muted }),
    stop = useRef<() => void>(undefined),
    said = useRef(new Set<string>());
  current.current = { hear, muted };
  const b = k.data,
    { cook, title } = display(b, k.cookId);
  useEffect(() => () => stop.current?.(), []);
  useEffect(() => {
    for (const t of b.tickets)
      if (t.firedAt && !t.doneAt && !said.current.has(t._id)) {
        said.current.add(t._id);
        if (on && !muted) speak(cook(t.takenBy ?? t.suggestedCookId) + ": " + title(t));
      }
    if (b.dinner.status === "served") stop.current?.();
  }, [b, on, muted, cook, title]);
  async function start() {
    if (on) {
      stop.current?.();
      return;
    }
    busy(true);
    refused(false);
    try {
      stop.current = await listen(
        k.mint,
        keyTerms(b),
        (s) => void current.current.hear(s, current.current.muted),
        () => toggle(false),
      );
      toggle(true);
    } catch {
      refused(true);
    } finally {
      busy(false);
    }
  }
  const active = b.dishes.find((d) => b.steps.some((s) => s.dishId === d._id && running(s)));
  const next = b.dishes.find((d) => !b.steps.some((s) => s.dishId === d._id && s.actualStart !== undefined));
  const hints = [
    active && active.name + " out",
    next && next.name + " in",
    b.dishes.at(-1)?.name + " needs five more",
  ].filter(Boolean);
  return (
    <div className="pass">
      <button
        type="button"
        disabled={pending || b.dinner.status === "served"}
        className={on ? "btn btn-wide listening" : "btn btn-primary btn-wide"}
        onClick={start}
      >
        <svg aria-hidden="true">
          <use href="#i-mic" />
        </svg>
        {on ? "Listening. Tap to stop" : "Listen at the pass"}
      </button>
      {on && (
        <>
          <p className="pass-hint">
            Say {hints.map((s) => "“" + s!.toLowerCase() + "”").join(", ")} or “heard”.
          </p>
          <button type="button" className="linkish" onClick={() => mute(!muted)}>
            {muted ? "Speak jobs again" : "Stop speaking jobs"}
          </button>
        </>
      )}
      {off && <p className="pass-hint">The microphone is off for this page. Every job also works by tap.</p>}
    </div>
  );
}
