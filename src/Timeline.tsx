export { Quote } from "./Quote";
import { useEffect, useRef, useState } from "react";
import { display, slotName, slots, type Step, type Live } from "./display";
import { epoch, minute } from "./data/preview";
import type { Doc } from "../convex/_generated/dataModel";
export function Clash({ k, c, readOnly = false }: { k: Live; c: Doc<"clashes">; readOnly?: boolean }) {
  const { name, time, oven } = display(k.data);
  const temp = c.kind === "temperature",
    hob = c.kind === "rings",
    place = hob ? "ring" : "shelf";
  const step = k.data.steps.find(
    (s) => s.dishId === c.dishId && s.plannedStart <= c.fromAt && s.plannedEnd > c.fromAt,
  );
  return (
    <article className="ticket late clash-card">
      <header>
        <p className="t-when num">
          {time(c.fromAt)} to {time(c.toAt)}
        </p>
        <p className="t-timer">{hob ? "Hob" : oven(step?.ovenId)}</p>
        <h3 className="t-what">
          {name(c.dishId)}: {temp ? c.wantC + "°C" : "no free " + place}
        </h3>
      </header>
      <div className="t-body">
        <p className="t-line">
          {temp
            ? "The oven is at " + c.haveC + "°C then, for " + name(c.withDishId) + "."
            : "Every " + place + " is taken then."}
        </p>
      </div>
      {temp && !readOnly && (
        <div className="t-acts">
          <button className="btn btn-primary" type="button" onClick={() => k.share(c._id)}>
            Share at {Math.max(c.wantC!, c.haveC!)}°C
          </button>
        </div>
      )}
    </article>
  );
}
type Bar = { start: number; end: number; label: string; kind: string };
function Row({ label, bars, start, span }: { label: string; bars: Bar[]; start: number; span: number }) {
  const ref = useRef<HTMLDivElement>(null),
    [width, set] = useState(0);
  useEffect(() => {
    const r = new ResizeObserver(([e]) => set(e.contentRect.width));
    r.observe(ref.current!);
    return () => r.disconnect();
  }, []);
  const lanes = slots(bars.map((x, i) => ({ ...x, order: i, id: String(i) })));
  const n = Math.min(3, 1 + Math.max(0, ...lanes.values()));
  return (
    <>
      <p className="tt-label">{label}</p>
      <div ref={ref} className={"tt-track" + (n > 1 ? " lanes-" + n : "")}>
        {bars.map((b, i) => {
          const w = (b.end - b.start) / span,
            lane = Math.min(3, lanes.get(String(i))! + 1);
          return (
            <span
              key={i}
              className={["tt-bar", b.kind, lane > 1 ? "lane-" + lane : ""].filter(Boolean).join(" ")}
              style={{ left: ((b.start - start) * 100) / span + "%", width: w * 100 + "%" }}
              title={b.label}
            >
              {w * width >= 40 && b.label}
            </span>
          );
        })}
      </div>
    </>
  );
}
export function Timeline({ k, readOnly = false }: { k: Live; readOnly?: boolean }) {
  const b = k.data,
    { dinner: d, steps, tickets, ovens } = b;
  const { clashes, positions, name, oven, time, wall } = display(b);
  if (!b.dishes.length) return <p className="lede">Add a dish to see the timetable.</p>;
  const start = (tickets[0]?.fireMin ?? 0) - 5,
    end = d.serveMin + 10,
    span = end - start;
  const axis = [];
  for (let m = start; m <= end; m++)
    if (wall(epoch(d, m)) % 30 === 0)
      axis.push(
        <span key={m} className="num" style={{ left: ((m - start) * 100) / span + "%" }}>
          {time(epoch(d, m))}
        </span>,
      );
  const rows: { label: string; bars: Bar[] }[] = [];
  function bar(s: Step): Bar {
    const label = name(s.dishId);
    return {
      start: minute(d, s.plannedStart),
      end: minute(d, s.plannedEnd),
      label: label + (s.ovenId ? " " + s.tempC + "°C" : s.isRest ? ", resting" : ""),
      kind: s.ovenId
        ? clashes.some((c) => c.dishId === s.dishId && s.plannedStart < c.toAt && s.plannedEnd > c.fromAt)
          ? "clash"
          : ""
        : s.handsOn
          ? "hands"
          : s.place === "hob"
            ? "on-hob"
            : "heat",
    };
  }
  for (const o of ovens) {
    const heat = tickets.find((t) => t.ovenId === o._id && t.kind === "preheat");
    for (let i = 0; i < o.shelves; i++) {
      const bars = steps.filter((s) => s.ovenId === o._id && positions.get(s._id) === i).map(bar);
      if (!i && heat)
        bars.unshift({
          start: heat.fireMin,
          end: heat.fireMin + b.kitchen.preheatMin,
          label: "Heat",
          kind: "heat",
        });
      rows.push({ label: oven(o._id) + ", " + slotName(o.shelves, i), bars });
    }
  }
  const hob = steps.filter((s) => s.place === "hob");
  for (let i = 0; i <= Math.max(0, ...hob.map((s) => positions.get(s._id)!)); i++)
    rows.push({ label: "Hob " + (i + 1), bars: hob.filter((s) => positions.get(s._id) === i).map(bar) });
  rows.push({ label: "Counter", bars: steps.filter((s) => s.place === "counter").map(bar) });
  return (
    <>
      <div className="clashes">
        {clashes.map((c) => (
          <Clash key={c._id} k={k} c={c} readOnly={readOnly} />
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
