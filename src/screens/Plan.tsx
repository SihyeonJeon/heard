import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { display, duration, type Live, type Step } from "../display";
import { Quote, Timeline } from "../Timeline";
import type { Id } from "../../convex/_generated/dataModel";
function Settings({ k }: { k: Live }) {
  const { dinner: d, kitchen: x, ovens } = k.data;
  const o = ovens.length,
    s = ovens[0].shelves;
  function update(
    count = o,
    shelves = s,
    hobRings = x.hobRings,
    preheatMin = x.preheatMin,
    shareWithinC = x.shareWithinC,
  ) {
    return k.settings({
      name: x.name,
      shelves: Array(count).fill(shelves),
      hobRings,
      preheatMin,
      shareWithinC,
    });
  }
  function stepper(
    label: string,
    unit: string,
    value: number,
    min: number,
    max: number,
    change: (n: number) => void,
    less?: string,
    more?: string,
  ) {
    const delta = less ? 5 : 1;
    return (
      <div className="field">
        <span>{label}</span>
        <span className="stepper">
          <button
            type="button"
            aria-label={less ?? "One " + unit + " fewer"}
            disabled={value <= min}
            onClick={() => change(value - delta)}
          >
            −
          </button>
          <span className="num">{value}</span>
          <button
            type="button"
            aria-label={more ?? "One " + unit + " more"}
            disabled={value >= max}
            onClick={() => change(value + delta)}
          >
            +
          </button>
        </span>
      </div>
    );
  }
  function setTime(value: string) {
    if (!value) return;
    const [h, m] = value.split(":").map(Number),
      at = new Date();
    at.setHours(h, m, 0, 0);
    if (+at < Date.now() + 600000) at.setDate(at.getDate() + 1);
    void k.schedule(+at);
  }
  return (
    <div className="settings">
      <label className="field">
        <span>We eat at</span>
        <input
          className="input num time-input"
          type="time"
          value={new Date(d.serveAt).toTimeString().slice(0, 5)}
          onChange={(e) => setTime(e.target.value)}
        />
      </label>
      {stepper("Ovens", "oven", o, 1, 4, (n) => update(n))}
      {stepper("Shelves in each", "shelf", s, 1, 4, (n) => update(o, n))}
      {stepper("Hob rings", "ring", x.hobRings, 1, 8, (n) => update(o, s, n))}
      {stepper(
        "Minutes to heat the oven",
        "",
        x.preheatMin,
        5,
        30,
        (n) => update(o, s, x.hobRings, n),
        "Less time to heat the oven",
        "More time to heat the oven",
      )}
      {stepper(
        "Share the oven within °C",
        "",
        x.shareWithinC,
        0,
        30,
        (n) => update(o, s, x.hobRings, x.preheatMin, n),
        "Narrower temperature range",
        "Wider temperature range",
      )}
    </div>
  );
}
function Recipes({ k }: { k: Live }) {
  const [url, set] = useState(""),
    [busy, reading] = useState(""),
    [failed, fail] = useState(false),
    [open, toggle] = useState(false);
  const full = k.data.dishes.length >= 12;
  async function read() {
    if (!url) return;
    reading(url);
    fail(false);
    try {
      const r = await k.read(url);
      if (r.failure) throw Error();
      set("");
    } catch {
      fail(true);
      toggle(true);
    } finally {
      reading("");
    }
  }
  return (
    <div className="cols">
      <div>
        <label className="field">
          <span>Recipe link</span>
          <span className="input-row">
            <input
              className="input"
              type="url"
              placeholder="https://www.bbcgoodfood.com/recipes/…"
              value={url}
              onChange={(e) => set(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !busy && !full) void read();
              }}
            />
            <button className="btn btn-primary" type="button" disabled={full || !!busy} onClick={read}>
              Read recipe
            </button>
          </span>
        </label>
        {(busy || failed || full) && (
          <p className="step-note gap-s">
            {full
              ? "12 dishes is the most one dinner takes."
              : failed
                ? "That page could not be read. Paste the recipe text below."
                : "Reading " + busy + " …"}
          </p>
        )}
        <button className="linkish" type="button" onClick={() => toggle(!open)}>
          Paste the recipe text
        </button>
        {open && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              await k.paste(String(f.get("dish")), String(f.get("text")));
              toggle(false);
              fail(false);
            }}
          >
            <label className="field">
              <span>Dish name</span>
              <input required className="input" name="dish" />
            </label>
            <label className="field">
              <span>Recipe text</span>
              <textarea required className="input" name="text" />
            </label>
            <button type="submit" className="btn btn-primary" disabled={full}>
              Add dish
            </button>
          </form>
        )}
      </div>
      <div>
        <p className="field">
          <span>No recipe to hand?</span>
        </p>
        <div className="samples">
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() => k.roast()}
            disabled={k.data.dishes.length > 7}
          >
            Add a sample Sunday roast
          </button>
        </div>
      </div>
    </div>
  );
}
function numeric(value: number, min: number, max: number, change: (n: number) => void) {
  return (
    <input
      key={value}
      type="number"
      min={min}
      max={max}
      defaultValue={value}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      onBlur={(e) => {
        const n = e.target.valueAsNumber;
        if (e.target.validity.valid && Number.isInteger(n) && n !== value) change(n);
        else e.target.value = String(value);
      }}
    />
  );
}
function EditStep({ k, s }: { k: Live; s: Step }) {
  const last = display(k.data).last(s);
  return (
    <li>
      <p className="step-quote">
        <Quote step={s} />
      </p>
      <div className="step-vals">
        <label>min {numeric(s.minutes, 1, 600, (minutes) => k.step({ ...s, minutes }))}</label>
        {s.place === "oven" && (
          <label>°C {numeric(s.tempC!, 50, 300, (tempC) => k.step({ ...s, tempC }))}</label>
        )}
        <label>
          <select
            value={s.place}
            onChange={(e) => {
              const place = e.target.value as Step["place"];
              void k.step({
                ...s,
                place,
                tempC: place === "oven" ? (s.tempC ?? 180) : undefined,
                isRest: place === "counter" && s.isRest,
              });
            }}
          >
            <option value="oven">Oven</option>
            <option value="hob">Hob</option>
            <option value="counter">Counter</option>
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={s.handsOn}
            onChange={(e) => k.step({ ...s, handsOn: e.target.checked })}
          />{" "}
          hands on
        </label>
      </div>
      {s.assumed && <p className="step-note">About {s.recipeMinutes} min, not stated in the recipe.</p>}
      {s.tempAssumed && <p className="step-note">Oven temperature not stated in the recipe.</p>}
      {s.editedBy && <p className="step-note">Edited.</p>}
      {last && (
        <p className="step-note last">
          This {s.place} took {last.measuredMinutes} min last time.
        </p>
      )}
    </li>
  );
}
export function Plan({ k }: { k: Live }) {
  const b = k.data,
    { time, title, cook } = display(b, k.cookId),
    first = b.tickets[0];
  const [copied, set] = useState(false),
    [qr, show] = useState("");
  const link = location.origin + "/k/" + b.kitchen.code;
  useEffect(() => {
    void QRCode.toString(link, { type: "svg" }).then(show);
  }, [link]);
  return (
    <div className="page">
      <header className="bar">
        <a className="wordmark" href="/">
          Heard
        </a>
        <button
          className="btn btn-secondary btn-small"
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(link);
            set(true);
            setTimeout(() => set(false), 2000);
          }}
        >
          {copied ? "Copied" : "Copy kitchen link"}
        </button>
      </header>
      <h1>Plan the dinner.</h1>
      <p className="lede">
        Add what you are cooking. Heard works back from the time you eat and gives every cook their jobs.
      </p>
      <h2>Kitchen</h2>
      <Settings k={k} />
      <h2>Dishes</h2>
      <Recipes k={k} />
      <div className="dishes gap-m">
        {b.dishes.map((d) => {
          const steps = b.steps.filter((s) => s.dishId === d._id);
          return (
            <article className="ticket dish" key={d._id}>
              <header>
                <h3 className="t-what">{d.name}</h3>
                <p className="t-when">
                  {steps.length} {steps.length === 1 ? "step" : "steps"} ·{" "}
                  {duration(steps.reduce((n, s) => n + s.minutes, 0))}
                </p>
              </header>
              <ol className="steps">
                {steps.map((s) => (
                  <EditStep key={s._id} s={s} k={k} />
                ))}
              </ol>
              <div className="dish-foot step-vals">
                <label>
                  cook{" "}
                  <select
                    value={d.cookId ?? ""}
                    onChange={(e) => k.owner(d._id, (e.target.value as Id<"cooks">) || undefined)}
                  >
                    <option value="">Anyone</option>
                    {b.cooks.map((c) => (
                      <option key={c._id} value={c._id}>
                        {cook(c._id)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  can wait {numeric(d.holdMin, 0, Number.MAX_SAFE_INTEGER, (n) => k.edit(d._id, d.name, n))}{" "}
                  min
                </label>
                <button className="linkish" type="button" onClick={() => k.remove(d._id)}>
                  Remove
                </button>
              </div>
            </article>
          );
        })}
      </div>
      <h2>Timetable</h2>
      <Timeline k={k} />
      <h2>Cooks</h2>
      <div className="share">
        <div
          className="qr"
          role="img"
          aria-label="QR code for the kitchen link"
          dangerouslySetInnerHTML={{ __html: qr }}
        />
        <div>
          <p className="t-line">Scan to join, or open</p>
          <p className="t-line">
            <b>{link.replace(/^https?:\/\//, "")}</b>
          </p>
          <p className="cooks">
            In the kitchen:{" "}
            {b.cooks
              .filter((c) => c._id === k.cookId || b.online.some((o) => o.userId === c._id))
              .map((c) => cook(c._id))
              .join(", ")}
          </p>
        </div>
      </div>
      <div className="start">
        <button
          className="btn btn-primary"
          type="button"
          disabled={!b.dishes.length}
          onClick={() => k.start()}
        >
          Start cooking
        </button>
        {first && (
          <p>
            First job at {time(first.fireAt)}: {title(first)}.
          </p>
        )}
      </div>
    </div>
  );
}
