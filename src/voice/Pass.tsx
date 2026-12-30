import { useEffect, useRef, useState } from "react";
import { listen, speak } from "./pass";
import { keyTerms, resolve } from "./resolve";
import { possession, display, running, type Live } from "../display";
import type { Id } from "../../convex/_generated/dataModel";
type Notice = { words: string; text: string; at: number; until: number; pick?: Id<"dishes"> };
export function useCalls(session: Live, pretend = false) {
  const [notice, setNotice] = useState<Notice>();
  const board = session.data;
  const { name, cook, time, title } = display(board, pretend ? undefined : session.cookId);
  function note(words: string, text: string, seconds = 6, pick?: Id<"dishes">) {
    const at = Date.now();
    setNotice({ words, text, at, until: at + seconds * 1000, pick });
  }
  async function send(request: Parameters<Live["call"]>[0]) {
    const result = await session.call(request);
    if (result.ok) {
      setNotice(undefined);
    } else if ("takenBy" in result && result.takenBy) {
      // Another cook took the job first; say who has it.
      note(request.heard ?? "", possession(cook(result.takenBy)) + " this.");
    } else if (result.reason === "Choose a ticket") {
      note(request.heard ?? "", "Several jobs are due. Tap yours.");
    } else if (request.action === "more") {
      note(request.heard ?? "", name(request.dishId) + ": no timer running yet.");
    } else {
      note(request.heard ?? "", "Heard that, did nothing.", 4);
    }
  }
  function hear(words: string, muted: boolean) {
    const parsed = resolve(words, board);
    if (parsed?.apply) {
      return send(parsed.apply);
    }
    if (parsed?.clarify) {
      return note(words, name(parsed.clarify) + ": in or done?", 15, parsed.clarify);
    }
    if (parsed && "next" in parsed) {
      const ticket = parsed.next;
      const text = ticket
        ? cook(parsed.cookId) + ": " + title(ticket) + " at " + time(ticket.fireAt) + "."
        : "No jobs left. Dinner at " + time(board.dinner.serveAt) + ".";
      note(words, text);
      if (!muted) {
        speak(text);
      }
      return;
    }
    note(words, "Heard that, did nothing.", 4);
  }
  const call = board.calls.find((entry) => !entry.undoneAt);
  const now = Date.now();
  function strip() {
    if (notice && notice.until > now && notice.at >= (call?.appliedAt ?? 0)) {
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
    }
    if (!call || now - call.appliedAt >= 10000) {
      return null;
    }
    const step = board.steps.find((candidate) => candidate._id === call.dishStepId)!;
    const ticket = board.tickets.find((candidate) => candidate._id === call.ticketId);
    const dish = name(call.dishId);
    const text =
      call.action === "heard" && ticket
        ? possession(cook(call.cookId)) + " " + title(ticket) + "."
        : call.action === "done"
          ? dish + " done."
          : call.action === "more"
            ? dish +
              " out at " +
              time(step.plannedEnd) +
              "." +
              (call.serveShiftMin ? " Dinner at " + time(board.dinner.serveAt) + "." : "")
            : dish + " " + call.action + " at " + time(call.appliedAt) + ".";
    return (
      <div className="heard" role="status">
        {call.heard && <p className="heard-words">“{call.heard}”</p>}
        <p className="heard-did">{text}</p>
        {!pretend && (
          <button className="btn btn-small" type="button" onClick={() => session.undo(call._id)}>
            Undo
          </button>
        )}
      </div>
    );
  }
  return { strip: strip(), hear, send };
}
export function Pass({ session, hear }: { session: Live; hear: ReturnType<typeof useCalls>["hear"] }) {
  const [on, toggle] = useState(false);
  const [off, refused] = useState(false);
  const [muted, mute] = useState(false);
  const [pending, busy] = useState(false);
  const current = useRef({ hear, muted });
  const stop = useRef<() => void>(undefined);
  const said = useRef(new Set<string>());
  current.current = { hear, muted };
  const board = session.data;
  const { cook, title } = display(board, session.cookId);
  useEffect(() => () => stop.current?.(), []);
  useEffect(() => {
    for (const ticket of board.tickets) {
      if (ticket.firedAt && !ticket.doneAt && !said.current.has(ticket._id)) {
        said.current.add(ticket._id);
        if (on && !muted) {
          speak(cook(ticket.takenBy ?? ticket.suggestedCookId) + ": " + title(ticket));
        }
      }
    }
    if (board.dinner.status === "served") {
      stop.current?.();
    }
  }, [board, on, muted, cook, title]);
  async function start() {
    if (on) {
      stop.current?.();
      return;
    }
    busy(true);
    refused(false);
    try {
      stop.current = await listen(
        session.mint,
        keyTerms(board),
        (transcript) => void current.current.hear(transcript, current.current.muted),
        () => toggle(false),
      );
      toggle(true);
    } catch {
      refused(true);
    } finally {
      busy(false);
    }
  }
  const active = board.dishes.find((dish) =>
    board.steps.some((step) => step.dishId === dish._id && running(step)),
  );
  const next = board.dishes.find(
    (dish) => !board.steps.some((step) => step.dishId === dish._id && step.actualStart !== undefined),
  );
  const hints = [
    active && active.name + " out",
    next && next.name + " in",
    board.dishes.at(-1)?.name + " needs five more",
  ].filter(Boolean);
  return (
    <div className="pass">
      <button
        type="button"
        disabled={pending || board.dinner.status === "served"}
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
            Say {hints.map((hint) => "“" + hint!.toLowerCase() + "”").join(", ")} or “heard”.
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
