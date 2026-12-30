import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { display, duration, type Live, type Step } from "../display";
import { Quote, Timeline } from "../Timeline";
import type { Id } from "../../convex/_generated/dataModel";
function Settings({ session }: { session: Live }) {
  const { dinner, kitchen, ovens } = session.data;
  const ovenCount = ovens.length;
  const shelfCount = ovens[0].shelves;
  function update(
    count = ovenCount,
    shelves = shelfCount,
    hobRings = kitchen.hobRings,
    preheatMin = kitchen.preheatMin,
    shareWithinC = kitchen.shareWithinC,
  ) {
    return session.settings({
      name: kitchen.name,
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
    change: (amount: number) => void,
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
    if (!value) {
      return;
    }
    const [hours, minutes] = value.split(":").map(Number);
    const at = new Date();
    at.setHours(hours, minutes, 0, 0);
    if (+at < Date.now() + 600000) {
      at.setDate(at.getDate() + 1);
    }
    void session.schedule(+at);
  }
  return (
    <div className="settings">
      <label className="field">
        <span>We eat at</span>
        <input
          className="input num time-input"
          type="time"
          value={new Date(dinner.serveAt).toTimeString().slice(0, 5)}
          onChange={(event) => setTime(event.target.value)}
        />
      </label>
      {stepper("Ovens", "oven", ovenCount, 1, 4, (count) => update(count))}
      {stepper("Shelves in each", "shelf", shelfCount, 1, 4, (count) => update(ovenCount, count))}
      {stepper("Hob rings", "ring", kitchen.hobRings, 1, 8, (count) => update(ovenCount, shelfCount, count))}
      {stepper(
        "Minutes to heat the oven",
        "",
        kitchen.preheatMin,
        5,
        30,
        (minutes) => update(ovenCount, shelfCount, kitchen.hobRings, minutes),
        "Less time to heat the oven",
        "More time to heat the oven",
      )}
      {stepper(
        "Share the oven within °C",
        "",
        kitchen.shareWithinC,
        0,
        30,
        (degrees) => update(ovenCount, shelfCount, kitchen.hobRings, kitchen.preheatMin, degrees),
        "Narrower temperature range",
        "Wider temperature range",
      )}
    </div>
  );
}
function Recipes({ session }: { session: Live }) {
  const [url, setUrl] = useState("");
  const [busy, reading] = useState("");
  const [failed, fail] = useState(false);
  const [open, toggle] = useState(false);
  const full = session.data.dishes.length >= 12;
  async function read() {
    if (!url) {
      return;
    }
    reading(url);
    fail(false);
    try {
      const recipe = await session.read(url);
      if (recipe.failure) {
        throw Error();
      }
      setUrl("");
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
              onChange={(event) => setUrl(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !busy && !full) {
                  void read();
                }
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
            onSubmit={async (event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              await session.paste(String(form.get("dish")), String(form.get("text")));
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
            onClick={() => session.roast()}
            disabled={session.data.dishes.length > 7}
          >
            Add a sample Sunday roast
          </button>
        </div>
      </div>
    </div>
  );
}
function numeric(value: number, min: number, max: number, change: (amount: number) => void) {
  return (
    <input
      key={value}
      type="number"
      min={min}
      max={max}
      defaultValue={value}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.currentTarget.blur();
        }
      }}
      onBlur={(event) => {
        const enteredValue = event.target.valueAsNumber;
        if (event.target.validity.valid && Number.isInteger(enteredValue) && enteredValue !== value) {
          change(enteredValue);
        } else {
          event.target.value = String(value);
        }
      }}
    />
  );
}
function EditStep({ session, step }: { session: Live; step: Step }) {
  const last = display(session.data).last(step);
  return (
    <li>
      <p className="step-quote">
        <Quote step={step} />
      </p>
      <div className="step-vals">
        <label>min {numeric(step.minutes, 1, 600, (minutes) => session.step({ ...step, minutes }))}</label>
        {step.place === "oven" && (
          <label>°C {numeric(step.tempC!, 50, 300, (tempC) => session.step({ ...step, tempC }))}</label>
        )}
        <label>
          <select
            value={step.place}
            onChange={(event) => {
              const place = event.target.value as Step["place"];
              void session.step({
                ...step,
                place,
                tempC: place === "oven" ? (step.tempC ?? 180) : undefined,
                isRest: place === "counter" && step.isRest,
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
            checked={step.handsOn}
            onChange={(event) => session.step({ ...step, handsOn: event.target.checked })}
          />{" "}
          hands on
        </label>
      </div>
      {step.assumed && <p className="step-note">About {step.recipeMinutes} min, not stated in the recipe.</p>}
      {step.tempAssumed && <p className="step-note">Oven temperature not stated in the recipe.</p>}
      {step.editedBy && <p className="step-note">Edited.</p>}
      {last && (
        <p className="step-note last">
          This {step.place} took {last.measuredMinutes} min last time.
        </p>
      )}
    </li>
  );
}
export function Plan({ session }: { session: Live }) {
  const board = session.data;
  const { time, title, cook } = display(board, session.cookId);
  const first = board.tickets[0];
  const [copied, setCopied] = useState(false);
  const [qr, show] = useState("");
  const link = location.origin + "/k/" + board.kitchen.code;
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
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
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
      <Settings session={session} />
      <h2>Dishes</h2>
      <Recipes session={session} />
      <div className="dishes gap-m">
        {board.dishes.map((dish) => {
          const steps = board.steps.filter((step) => step.dishId === dish._id);
          return (
            <article className="ticket dish" key={dish._id}>
              <header>
                <h3 className="t-what">{dish.name}</h3>
                <p className="t-when">
                  {steps.length} {steps.length === 1 ? "step" : "steps"} ·{" "}
                  {duration(steps.reduce((totalMinutes, step) => totalMinutes + step.minutes, 0))}
                </p>
              </header>
              <ol className="steps">
                {steps.map((step) => (
                  <EditStep key={step._id} step={step} session={session} />
                ))}
              </ol>
              <div className="dish-foot step-vals">
                <label>
                  cook{" "}
                  <select
                    value={dish.cookId ?? ""}
                    onChange={(event) =>
                      session.owner(dish._id, (event.target.value as Id<"cooks">) || undefined)
                    }
                  >
                    <option value="">Anyone</option>
                    {board.cooks.map((member) => (
                      <option key={member._id} value={member._id}>
                        {cook(member._id)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  can wait{" "}
                  {numeric(dish.holdMin, 0, Number.MAX_SAFE_INTEGER, (minutes) =>
                    session.edit(dish._id, dish.name, minutes),
                  )}{" "}
                  min
                </label>
                <button className="linkish" type="button" onClick={() => session.remove(dish._id)}>
                  Remove
                </button>
              </div>
            </article>
          );
        })}
      </div>
      <h2>Timetable</h2>
      <Timeline session={session} />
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
            {board.cooks
              .filter(
                (member) =>
                  member._id === session.cookId ||
                  board.online.some((presence) => presence.userId === member._id),
              )
              .map((member) => cook(member._id))
              .join(", ")}
          </p>
        </div>
      </div>
      <div className="start">
        <button
          className="btn btn-primary"
          type="button"
          disabled={!board.dishes.length}
          onClick={() => session.start()}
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
