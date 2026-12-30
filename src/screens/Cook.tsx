import { Appliances, More } from "../Appliances";
import { useEffect, useRef, useState } from "react";
import { ticketTimer, possession, display, cap, duration, running, type Live, type Ticket } from "../display";
import { Quote, Clash, Timeline } from "../Timeline";
import { Pass, useCalls } from "../voice/Pass";
type Send = ReturnType<typeof useCalls>["send"];
function Job({
  session,
  ticket,
  send,
  pretend,
}: {
  session: Live;
  ticket: Ticket;
  send: Send;
  pretend: boolean;
}) {
  const [more, setMore] = useState(false);
  const board = session.data;
  const { title, now, time, cook, last, oven, shelf } = display(board, pretend ? undefined : session.cookId);
  const step = board.steps.find((candidate) => candidate._id === ticket.dishStepId)!;
  const diff = now - ticket.fireMin;
  const { age, timer } = ticketTimer(ticket, now, step.plannedEnd, board.dinner, time);
  const measure = last(step);
  const kind = ticket.kind;
  const held = ticket.takenBy === session.cookId;
  // A job just taken must show its Done button, even under the listening bar of a short phone.
  const heldLine = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (held) {
      heldLine.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    }
  }, [held]);
  const action = kind === "do" ? (held ? "done" : "heard") : kind === "preheat" ? "heard" : kind;
  const two = action === "done" || action === "out";
  const body =
    kind === "preheat"
      ? "Takes about " + board.kitchen.preheatMin + " min"
      : kind === "do"
        ? cap(step.place) + " · " + duration(step.minutes) + ", hands on"
        : ticket.ovenId
          ? oven(ticket.ovenId) + ", " + shelf(step)
          : cap(step.place) + (kind === "in" ? " · " + duration(step.minutes) : "");
  return (
    <article className={"ticket" + (age ? " " + age : "")}>
      <header>
        <p className="t-when num">
          {time(ticket.fireAt)} · {cook(ticket.takenBy ?? ticket.suggestedCookId)}
        </p>
        <p className="t-timer num">{timer}</p>
        <h2 className="t-what">{title(ticket)}</h2>
      </header>
      {!ticket.doneAt && (
        <>
          <div className="t-body">
            <p className="t-line">{body}</p>
            {ticket.ovenToC && <p className="t-line">Turn the oven to {ticket.ovenToC}°C</p>}
            {kind !== "preheat" && (
              <p className="t-quote">
                <Quote step={step} ticket />
              </p>
            )}
            {measure && kind !== "preheat" && (
              <p className="t-last">
                Recipe says {step.recipeMinutes} min. This {step.place} took {measure.measuredMinutes} last
                time.
              </p>
            )}
          </div>
          {board.dinner.status === "cooking" &&
            (diff >= 0 || (kind === "out" && running(step) && step.place === "hob")) &&
            !(kind === "do" && ticket.takenBy && !held) &&
            (more ? (
              <More step={step} send={send} close={() => setMore(false)} />
            ) : (
              <div className={"t-acts" + (two ? " two" : "")}>
                {diff >= 0 && (
                  <button
                    className={"btn btn-primary" + (two ? "" : " btn-wide")}
                    type="button"
                    onClick={() => send({ ticketId: ticket._id, action })}
                  >
                    {cap(action)}
                  </button>
                )}
                {two && (
                  <button className="btn btn-secondary" type="button" onClick={() => setMore(true)}>
                    More time
                  </button>
                )}
              </div>
            ))}
          {ticket.takenBy && (
            <p className="t-held" ref={heldLine}>
              {possession(cook(ticket.takenBy))} this.
            </p>
          )}
        </>
      )}
    </article>
  );
}
export function Cook({
  session,
  home = false,
  pretend = false,
}: {
  session: Live;
  home?: boolean;
  pretend?: boolean;
}) {
  const [selected, pick] = useState("");
  const [table, toggle] = useState(false);
  const { strip, hear, send } = useCalls(session, pretend);
  const board = session.data;
  const { dinner, tickets } = board;
  const { time, now, clashes, cook, name, title, waits } = display(
    board,
    pretend ? undefined : session.cookId,
  );
  const left = dinner.serveMin - now;
  const mine = (ticket: Ticket) => (ticket.takenBy ?? ticket.suggestedCookId) === session.cookId;
  const todo = tickets.filter((ticket) => !ticket.doneAt);
  const chosen = todo.find((ticket) => ticket._id === selected);
  const sampleServed = dinner.isSample && dinner.status === "served";
  const clash = sampleServed ? undefined : clashes.find((clash) => clash._id === selected);
  const previousBig = useRef<string | undefined>(undefined);
  const done = sampleServed
    ? undefined
    : tickets
        .filter(
          (ticket) =>
            ticket.doneAt &&
            Date.now() - ticket.doneAt < 4000 &&
            (dinner.isSample ? previousBig.current === ticket._id : mine(ticket)),
        )
        .sort((left, right) => right.doneAt! - left.doneAt!)[0];
  const featuredTicket = chosen ?? done ?? todo.find(mine) ?? todo[0];
  useEffect(() => {
    previousBig.current = clash ? undefined : featuredTicket?._id;
  }, [clash, featuredTicket]);
  useEffect(() => {
    if (selected && !chosen && !clash) {
      pick("");
    }
  }, [chosen, clash, selected]);
  return (
    <div className={home ? "cook" : "cook cook-page"}>
      <div className="clock">
        <p className="clock-serve">
          Dinner at <span className="num">{time(dinner.serveAt)}</span>
          {dinner.serveMin > 0 && <s className="num">{time(dinner.plannedServeAt)}</s>}
        </p>
        <p className="clock-left num">{left <= 0 ? "now" : duration(left)}</p>
      </div>
      {waits.map((wait) => (
        <p className="clock-note" key={wait.dishId}>
          {name(wait.dishId)}: {wait.minutes} min to wait. Keep covered.
        </p>
      ))}
      {board.steps
        .filter((step) => step.crowded)
        .map((step) => (
          <p className="clock-note" key={step._id}>
            Needs another pair of hands at {time(step.plannedStart)}.
          </p>
        ))}
      {strip}
      <Appliances session={session} send={send} />
      {clash || featuredTicket ? (
        <div className="hang">
          <div className="railbar" aria-hidden="true" />
          {clash ? (
            <Clash clash={clash} session={session} />
          ) : (
            <Job
              pretend={pretend}
              key={featuredTicket._id}
              session={session}
              ticket={featuredTicket}
              send={send}
            />
          )}
        </div>
      ) : (
        <p className="lede">No jobs left. Dinner at {time(dinner.serveAt)}.</p>
      )}
      {(chosen || clash) && (
        <button className="linkish" type="button" onClick={() => pick("")}>
          Back to my next job
        </button>
      )}
      <p className="rail-name">Coming up</p>
      <ol className="rail">
        {clashes.map((clash) => (
          <li key={clash._id}>
            <button className="rail-row clash" type="button" onClick={() => pick(clash._id)}>
              <span className="num">{time(clash.fromAt)}</span>
              <b>
                {name(clash.dishId)}
                {clash.kind === "temperature"
                  ? ": " + clash.wantC + "°C, oven at " + clash.haveC + "°C"
                  : ": no free " + (clash.kind === "rings" ? "ring" : "shelf")}
              </b>
            </button>
          </li>
        ))}
        {todo
          .filter((ticket) => clash || ticket !== featuredTicket)
          .slice(0, 6)
          .map((ticket) => (
            <li key={ticket._id}>
              <button
                className={"rail-row" + (mine(ticket) ? " mine" : "")}
                type="button"
                onClick={() => pick(ticket._id)}
              >
                <span className="num">{time(ticket.fireAt)}</span>
                <b>
                  {title(ticket)}
                  {ticket.ovenToC ? " · oven to " + ticket.ovenToC + "°C" : ""}
                </b>
                <span className="r-who">{cook(ticket.takenBy ?? ticket.suggestedCookId)}</span>
              </button>
            </li>
          ))}
      </ol>
      <button type="button" className="linkish" onClick={() => toggle(!table)}>
        See the timetable
      </button>
      {table && <Timeline session={session} readOnly />}
      {!dinner.isSample && left <= 15 && (
        <button type="button" className="btn btn-secondary btn-wide" onClick={() => session.served()}>
          Dinner is served
        </button>
      )}
      {!pretend && <Pass session={session} hear={hear} />}
    </div>
  );
}
