import { Appliances, More } from "../Appliances";
import { useEffect, useState } from "react";
import { display, cap, duration, running, type Live, type Ticket } from "../display";
import { Quote, Clash, Timeline } from "../Timeline";
import { Pass, useCalls } from "../voice/Pass";
type Send = ReturnType<typeof useCalls>["send"];
function Job({ k, t, send, pretend }: { k: Live; t: Ticket; send: Send; pretend: boolean }) {
  const [more, set] = useState(false);
  const b = k.data,
    { title, now, time, cook, last, oven, shelf } = display(b, pretend ? undefined : k.cookId);
  const s = b.steps.find((s) => s._id === t.dishStepId)!,
    diff = now - t.fireMin;
  const age = t.doneAt ? "done" : diff > 2 ? "late" : diff >= 0 ? "due" : "";
  const timer = t.doneAt
    ? "done " + time(t.doneAt)
    : diff > 2
      ? diff + " min late"
      : diff >= 0
        ? "now"
        : "in " + duration(-diff);
  const measure = last(s),
    kind = t.kind;
  const held = t.takenBy === k.cookId;
  const action = kind === "do" ? (held ? "done" : "heard") : kind === "preheat" ? "heard" : kind;
  const two = action === "done" || action === "out";
  const body =
    kind === "preheat"
      ? "Takes about " + b.kitchen.preheatMin + " min"
      : kind === "do"
        ? cap(s.place) + " · " + duration(s.minutes) + ", hands on"
        : t.ovenId
          ? oven(t.ovenId) + ", " + shelf(s)
          : cap(s.place) + (kind === "in" ? " · " + duration(s.minutes) : "");
  return (
    <article className={"ticket" + (age ? " " + age : "")}>
      <header>
        <p className="t-when num">
          {time(t.fireAt)} · {cook(t.takenBy ?? t.suggestedCookId)}
        </p>
        <p className="t-timer num">{timer}</p>
        <h2 className="t-what">{title(t)}</h2>
      </header>
      {!t.doneAt && (
        <>
          <div className="t-body">
            <p className="t-line">{body}</p>
            {t.ovenToC && <p className="t-line">Turn the oven to {t.ovenToC}°C</p>}
            {kind !== "preheat" && (
              <p className="t-quote">
                <Quote step={s} ticket />
              </p>
            )}
            {measure && kind !== "preheat" && (
              <p className="t-last">
                Recipe says {s.recipeMinutes} min. This {s.place} took {measure.measuredMinutes} last time.
              </p>
            )}
          </div>
          {b.dinner.status === "cooking" &&
            (diff >= 0 || (kind === "out" && running(s) && s.place === "hob")) &&
            !(kind === "do" && t.takenBy && !held) &&
            (more ? (
              <More s={s} send={send} close={() => set(false)} />
            ) : (
              <div className={"t-acts" + (two ? " two" : "")}>
                {diff >= 0 && (
                  <button
                    className={"btn btn-primary" + (two ? "" : " btn-wide")}
                    type="button"
                    onClick={() => send({ ticketId: t._id, action })}
                  >
                    {cap(action)}
                  </button>
                )}
                {two && (
                  <button className="btn btn-secondary" type="button" onClick={() => set(true)}>
                    More time
                  </button>
                )}
              </div>
            ))}
          {t.takenBy && (
            <p className="t-held">{held && !pretend ? "You have this." : cook(t.takenBy) + " has this."}</p>
          )}
        </>
      )}
    </article>
  );
}
export function Cook({ k, home = false, pretend = false }: { k: Live; home?: boolean; pretend?: boolean }) {
  const [selected, pick] = useState(""),
    [table, toggle] = useState(false);
  const { strip, hear, send } = useCalls(k, pretend);
  const b = k.data,
    { dinner: d, tickets } = b,
    { time, now, clashes, cook, name, title, waits } = display(b, pretend ? undefined : k.cookId);
  const left = d.serveMin - now;
  const mine = (t: Ticket) => (t.takenBy ?? t.suggestedCookId) === k.cookId;
  const todo = tickets.filter((t) => !t.doneAt),
    chosen = todo.find((t) => t._id === selected),
    clash = clashes.find((c) => c._id === selected);
  const done = tickets
    .filter((t) => t.doneAt && Date.now() - t.doneAt < 4000 && mine(t))
    .sort((a, b) => b.doneAt! - a.doneAt!)[0];
  const big = chosen ?? done ?? todo.find(mine) ?? todo[0];
  useEffect(() => {
    if (selected && !chosen && !clash) pick("");
  }, [chosen, clash, selected]);
  return (
    <div className={home ? "cook" : "cook cook-page"}>
      <div className="clock">
        <p className="clock-serve">
          Dinner at <span className="num">{time(d.serveAt)}</span>
          {d.serveMin > 0 && <s className="num">{time(d.plannedServeAt)}</s>}
        </p>
        <p className="clock-left num">{left <= 0 ? "now" : duration(left)}</p>
      </div>
      {waits.map((w) => (
        <p className="clock-note" key={w.dishId}>
          {name(w.dishId)}: {w.minutes} min to wait. Keep covered.
        </p>
      ))}
      {b.steps
        .filter((s) => s.crowded)
        .map((s) => (
          <p className="clock-note" key={s._id}>
            Needs another pair of hands at {time(s.plannedStart)}.
          </p>
        ))}
      {strip}
      <Appliances k={k} send={send} />
      {clash || big ? (
        <div className="hang">
          <div className="railbar" aria-hidden="true" />
          {clash ? (
            <Clash c={clash} k={k} />
          ) : (
            <Job pretend={pretend} key={big._id} k={k} t={big} send={send} />
          )}
        </div>
      ) : (
        <p className="lede">No jobs left. Dinner at {time(d.serveAt)}.</p>
      )}
      {(chosen || clash) && (
        <button className="linkish" type="button" onClick={() => pick("")}>
          Back to my next job
        </button>
      )}
      <p className="rail-name">Coming up</p>
      <ol className="rail">
        {clashes.map((c) => (
          <li key={c._id}>
            <button className="rail-row clash" type="button" onClick={() => pick(c._id)}>
              <span className="num">{time(c.fromAt)}</span>
              <b>
                {name(c.dishId)}
                {c.kind === "temperature"
                  ? ": " + c.wantC + "°C, oven at " + c.haveC + "°C"
                  : ": no free " + (c.kind === "rings" ? "ring" : "shelf")}
              </b>
            </button>
          </li>
        ))}
        {todo
          .filter((t) => clash || t !== big)
          .slice(0, 6)
          .map((t) => (
            <li key={t._id}>
              <button
                className={"rail-row" + (mine(t) ? " mine" : "")}
                type="button"
                onClick={() => pick(t._id)}
              >
                <span className="num">{time(t.fireAt)}</span>
                <b>
                  {title(t)}
                  {t.ovenToC ? " · oven to " + t.ovenToC + "°C" : ""}
                </b>
                <span className="r-who">{cook(t.takenBy ?? t.suggestedCookId)}</span>
              </button>
            </li>
          ))}
      </ol>
      <button type="button" className="linkish" onClick={() => toggle(!table)}>
        See the timetable
      </button>
      {table && <Timeline k={k} readOnly />}
      {!d.isSample && left <= 15 && (
        <button type="button" className="btn btn-secondary btn-wide" onClick={() => k.served()}>
          Dinner is served
        </button>
      )}
      {!pretend && <Pass k={k} hear={hear} />}
    </div>
  );
}
