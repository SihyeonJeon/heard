export { Quote } from "./Quote";
import { useEffect, useRef, useState } from "react";
import { display, slotName, slots, type Step, type Live } from "./display";
import { epoch, minute } from "./data/preview";
import type { Doc } from "../convex/_generated/dataModel";
export function Clash({
  session,
  clash,
  readOnly = false,
}: {
  session: Live;
  clash: Doc<"clashes">;
  readOnly?: boolean;
}) {
  const { name, time, oven } = display(session.data);
  const temp = clash.kind === "temperature";
  const hob = clash.kind === "rings";
  const place = hob ? "ring" : "shelf";
  const step = session.data.steps.find(
    (step) =>
      step.dishId === clash.dishId && step.plannedStart <= clash.fromAt && step.plannedEnd > clash.fromAt,
  );
  return (
    <article className="ticket late clash-card">
      <header>
        <p className="t-when num">
          {time(clash.fromAt)} to {time(clash.toAt)}
        </p>
        <p className="t-timer">{hob ? "Hob" : oven(step?.ovenId)}</p>
        <h3 className="t-what">
          {name(clash.dishId)}: {temp ? clash.wantC + "°C" : "no free " + place}
        </h3>
      </header>
      <div className="t-body">
        <p className="t-line">
          {temp
            ? "The oven is at " + clash.haveC + "°C then, for " + name(clash.withDishId) + "."
            : "Every " + place + " is taken then."}
        </p>
      </div>
      {temp && !readOnly && (
        <div className="t-acts">
          <button className="btn btn-primary" type="button" onClick={() => session.share(clash._id)}>
            Share at {Math.max(clash.wantC!, clash.haveC!)}°C
          </button>
        </div>
      )}
    </article>
  );
}
type Bar = { start: number; end: number; label: string; kind: string };
function Row({ label, bars, start, span }: { label: string; bars: Bar[]; start: number; span: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  const lanes = slots(bars.map((bar, index) => ({ ...bar, order: index, id: String(index) })));
  const laneCount = Math.min(3, 1 + Math.max(0, ...lanes.values()));
  return (
    <>
      <p className="tt-label">{label}</p>
      <div ref={ref} className={"tt-track" + (laneCount > 1 ? " lanes-" + laneCount : "")}>
        {bars.map((bar, index) => {
          const widthFraction = (bar.end - bar.start) / span;
          const lane = Math.min(3, lanes.get(String(index))! + 1);
          return (
            <span
              key={index}
              className={["tt-bar", bar.kind, lane > 1 ? "lane-" + lane : ""].filter(Boolean).join(" ")}
              style={{ left: ((bar.start - start) * 100) / span + "%", width: widthFraction * 100 + "%" }}
              title={bar.label}
            >
              {widthFraction * width >= 40 && bar.label}
            </span>
          );
        })}
      </div>
    </>
  );
}
export function Timeline({ session, readOnly = false }: { session: Live; readOnly?: boolean }) {
  const board = session.data;
  const { dinner, steps, tickets, ovens } = board;
  const { clashes, positions, name, oven, time, wall } = display(board);
  if (!board.dishes.length) {
    return <p className="lede">Add a dish to see the timetable.</p>;
  }
  const start = (tickets[0]?.fireMin ?? 0) - 5;
  const end = dinner.serveMin + 10;
  const span = end - start;
  const axis = [];
  for (let minuteMark = start; minuteMark <= end; minuteMark++) {
    if (wall(epoch(dinner, minuteMark)) % 30 === 0) {
      axis.push(
        <span key={minuteMark} className="num" style={{ left: ((minuteMark - start) * 100) / span + "%" }}>
          {time(epoch(dinner, minuteMark))}
        </span>,
      );
    }
  }
  const rows: { label: string; bars: Bar[] }[] = [];
  function bar(step: Step): Bar {
    const label = name(step.dishId);
    return {
      start: minute(dinner, step.plannedStart),
      end: minute(dinner, step.plannedEnd),
      label: label + (step.ovenId ? " " + step.tempC + "°C" : step.isRest ? ", resting" : ""),
      kind: step.ovenId
        ? board.clashes.some(
            (clash) =>
              !clash.sharedOverride &&
              clash.dishId === step.dishId &&
              step.plannedStart < clash.toAt &&
              step.plannedEnd > clash.fromAt,
          )
          ? "clash"
          : ""
        : step.handsOn
          ? "hands"
          : step.place === "hob"
            ? "on-hob"
            : "heat",
    };
  }
  for (const ovenRecord of ovens) {
    const heat = tickets.find((ticket) => ticket.ovenId === ovenRecord._id && ticket.kind === "preheat");
    for (let shelfIndex = 0; shelfIndex < ovenRecord.shelves; shelfIndex++) {
      const bars = steps
        .filter((step) => step.ovenId === ovenRecord._id && positions.get(step._id) === shelfIndex)
        .map(bar);
      if (!shelfIndex && heat) {
        bars.unshift({
          start: heat.fireMin,
          end: heat.fireMin + board.kitchen.preheatMin,
          label: "Heat",
          kind: "heat",
        });
      }
      rows.push({ label: oven(ovenRecord._id) + ", " + slotName(ovenRecord.shelves, shelfIndex), bars });
    }
  }
  const hob = steps.filter((step) => step.place === "hob");
  for (
    let ringIndex = 0;
    ringIndex <= Math.max(0, ...hob.map((step) => positions.get(step._id)!));
    ringIndex++
  ) {
    rows.push({
      label: "Hob " + (ringIndex + 1),
      bars: hob.filter((step) => positions.get(step._id) === ringIndex).map(bar),
    });
  }
  rows.push({ label: "Counter", bars: steps.filter((step) => step.place === "counter").map(bar) });
  return (
    <>
      <div className="clashes">
        {clashes.map((clash) => (
          <Clash key={clash._id} session={session} clash={clash} readOnly={readOnly} />
        ))}
      </div>
      <div className="table">
        <div className="table-in">
          <span />
          <div className="tt-axis">{axis}</div>
          {rows.map((row) => (
            <Row key={row.label} {...row} start={start} span={span} />
          ))}
        </div>
      </div>
    </>
  );
}
