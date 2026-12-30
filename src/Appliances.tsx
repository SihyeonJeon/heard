import { Fragment, useEffect, useRef, useState } from "react";
import { display, glyph, running, type Live, type Step } from "./display";
import type { useCalls } from "./voice/Pass";
type Send = ReturnType<typeof useCalls>["send"];
export function More({ step, send, close }: { step: Step; send: Send; close: () => void }) {
  return (
    <div className="t-acts four">
      {[5, 10, 20].map((minutes) => (
        <button
          key={minutes}
          className="btn btn-secondary btn-small"
          type="button"
          onClick={() => {
            close();
            void send({ dishId: step.dishId, action: "more", minutes });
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
          void send({ dishId: step.dishId, action: step.handsOn ? "done" : "out" });
        }}
      >
        {step.handsOn ? "Done" : "Out"}
      </button>
    </div>
  );
}
export function Appliances({ session, send }: { session: Live; send: Send }) {
  const [open, setOpen] = useState("");
  const board = session.data;
  const { positions, time, name, oven, shelf } = display(board);
  const previous = useRef(new Map<string, number>());
  const moved = useRef(new Map<string, number>());
  useEffect(() => {
    for (const step of board.steps) {
      const end = previous.current.get(step._id);
      if (end && end !== step.plannedEnd) {
        moved.current.set(step._id, Date.now() + 10000);
      }
      previous.current.set(step._id, step.plannedEnd);
    }
  }, [board.steps]);
  const active = board.steps.filter(running);
  const rings = active.filter((step) => step.place === "hob");
  return (
    <div className="kitchen">
      {board.ovens.map((ovenRecord) => {
        const items = active.filter((step) => step.ovenId === ovenRecord._id);
        const preheat = board.tickets.find(
          (ticket) => ticket.ovenId === ovenRecord._id && ticket.kind === "preheat" && ticket.doneAt,
        );
        const temp = items.length ? Math.max(...items.map((step) => step.tempC!)) : preheat?.tempC;
        const rows = Array.from({ length: ovenRecord.shelves }, (_, shelfIndex) =>
          items.find((step) => positions.get(step._id) === shelfIndex),
        ).concat(items.filter((step) => positions.get(step._id)! >= ovenRecord.shelves));
        return (
          <div className="oven" key={ovenRecord._id}>
            <div className="oven-top">
              <span>{oven(ovenRecord._id)}</span>
              <span className="oven-knobs" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className="oven-temp num">{temp ? temp + "°C" : "off"}</span>
            </div>
            <ul className={"oven-window on-dark" + (temp ? "" : " off")}>
              {rows.map((step, shelfIndex) => {
                if (!step) {
                  return (
                    <li className="shelf" key={shelfIndex}>
                      <span />
                      <span className="shelf-empty">empty shelf</span>
                    </li>
                  );
                }
                const shown = open === step._id;
                const dish = name(step.dishId);
                return (
                  <Fragment key={step._id}>
                    <li
                      className={"shelf" + ((moved.current.get(step._id) ?? 0) > Date.now() ? " moved" : "")}
                    >
                      <svg className="glyph" aria-hidden="true">
                        <use href={"#g-" + glyph(dish)} />
                      </svg>
                      <div>
                        <b>{dish}</b>
                        <span className="num">
                          {shelfIndex >= ovenRecord.shelves ? "no shelf" : shelf(step)} · out{" "}
                          {time(step.plannedEnd)}
                        </span>
                      </div>
                      <button
                        className={"btn btn-" + (shown ? "primary" : "secondary") + " btn-small"}
                        type="button"
                        aria-expanded={shown || undefined}
                        disabled={board.dinner.status === "served"}
                        onClick={() => setOpen(shown ? "" : step._id)}
                      >
                        {shown ? "Close" : "More time"}
                      </button>
                    </li>
                    {shown && (
                      <li className="shelf-more">
                        <More step={step} send={send} close={() => setOpen("")} />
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
          {Array.from({ length: board.kitchen.hobRings }, (_, ringIndex) =>
            rings[ringIndex] ? (
              <li key={ringIndex} className="ring on">
                {name(rings[ringIndex].dishId)} · {time(rings[ringIndex].plannedEnd)}
              </li>
            ) : (
              <li key={ringIndex} className="ring" />
            ),
          )}
        </ul>
      </div>
    </div>
  );
}
