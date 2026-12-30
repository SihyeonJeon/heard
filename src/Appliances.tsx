import { Fragment, useEffect, useRef, useState } from "react";
import { display, glyph, running, type Live, type Step } from "./display";
import type { useCalls } from "./voice/Pass";
type Send = ReturnType<typeof useCalls>["send"];
export function More({ s, send, close }: { s: Step; send: Send; close: () => void }) {
  return (
    <div className="t-acts four">
      {[5, 10, 20].map((minutes) => (
        <button
          key={minutes}
          className="btn btn-secondary btn-small"
          type="button"
          onClick={() => {
            close();
            void send({ dishId: s.dishId, action: "more", minutes });
          }}
        >
          +{minutes}
        </button>
      ))}
      <button
        className="btn btn-secondary btn-small"
        type="button"
        onClick={() => {
          close();
          void send({ dishId: s.dishId, action: s.handsOn ? "done" : "out" });
        }}
      >
        {s.handsOn ? "Done" : "Out"}
      </button>
    </div>
  );
}
export function Appliances({ k, send }: { k: Live; send: Send }) {
  const [open, set] = useState("");
  const b = k.data,
    { positions, time, name, oven, shelf } = display(b);
  const previous = useRef(new Map<string, number>()),
    moved = useRef(new Map<string, number>());
  useEffect(() => {
    for (const s of b.steps) {
      const end = previous.current.get(s._id);
      if (end && end !== s.plannedEnd) moved.current.set(s._id, Date.now() + 10000);
      previous.current.set(s._id, s.plannedEnd);
    }
  }, [b.steps]);
  const active = b.steps.filter(running),
    rings = active.filter((s) => s.place === "hob");
  return (
    <div className="kitchen">
      {b.ovens.map((o) => {
        const items = active.filter((s) => s.ovenId === o._id);
        const preheat = b.tickets.find((t) => t.ovenId === o._id && t.kind === "preheat" && t.doneAt);
        const temp = items.length ? Math.max(...items.map((s) => s.tempC!)) : preheat?.tempC;
        const rows = Array.from({ length: o.shelves }, (_, i) =>
          items.find((s) => positions.get(s._id) === i),
        ).concat(items.filter((s) => positions.get(s._id)! >= o.shelves));
        return (
          <div className="oven" key={o._id}>
            <div className="oven-top">
              <span>{oven(o._id)}</span>
              <span className="oven-knobs" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className="oven-temp num">{temp ? temp + "°C" : "off"}</span>
            </div>
            <ul className={"oven-window on-dark" + (temp ? "" : " off")}>
              {rows.map((s, i) => {
                if (!s)
                  return (
                    <li className="shelf" key={i}>
                      <span />
                      <span className="shelf-empty">empty shelf</span>
                    </li>
                  );
                const shown = open === s._id,
                  dish = name(s.dishId);
                return (
                  <Fragment key={s._id}>
                    <li className={"shelf" + ((moved.current.get(s._id) ?? 0) > Date.now() ? " moved" : "")}>
                      <svg className="glyph" aria-hidden="true">
                        <use href={"#g-" + glyph(dish)} />
                      </svg>
                      <div>
                        <b>{dish}</b>
                        <span className="num">
                          {i >= o.shelves ? "no shelf" : shelf(s)} · out {time(s.plannedEnd)}
                        </span>
                      </div>
                      <button
                        className={"btn btn-" + (shown ? "primary" : "secondary") + " btn-small"}
                        type="button"
                        aria-expanded={shown || undefined}
                        disabled={b.dinner.status === "served"}
                        onClick={() => set(shown ? "" : s._id)}
                      >
                        {shown ? "Close" : "More time"}
                      </button>
                    </li>
                    {shown && (
                      <li className="shelf-more">
                        <More s={s} send={send} close={() => set("")} />
                      </li>
                    )}
                  </Fragment>
                );
              })}
            </ul>
          </div>
        );
      })}
      <div className="hob">
        <p className="hob-name">Hob</p>
        <ul className="rings">
          {Array.from({ length: b.kitchen.hobRings }, (_, i) =>
            rings[i] ? (
              <li key={i} className="ring on">
                {name(rings[i].dishId)} · {time(rings[i].plannedEnd)}
              </li>
            ) : (
              <li key={i} className="ring" />
            ),
          )}
        </ul>
      </div>
    </div>
  );
}
