import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ConvexProvider } from "convex/react";
import * as Sentry from "@sentry/react";
import { client, useRoute, useDinner } from "./data/useDinner";
import { Cook } from "./screens/Cook";
import { Plan } from "./screens/Plan";
import { Symbols } from "./Symbols";
import { display, type Live } from "./display";
import "@fontsource-variable/roboto-flex";
import "./styles.css";
const dsn = import.meta.env.VITE_SENTRY_DSN;
if (dsn)
  Sentry.init({
    dsn,
    sendDefaultPii: false,
    beforeSend(event) {
      delete event.request;
      delete event.user;
      delete event.breadcrumbs;
      delete event.extra;
      return event;
    },
  });
type Route = ReturnType<typeof useRoute>;
const path = location.pathname;
function nextHour() {
  const d = new Date(Date.now() + 7200000);
  if (d.getMinutes() || d.getSeconds() || d.getMilliseconds()) d.setHours(d.getHours() + 1);
  return d.setMinutes(0, 0, 0);
}
const link = (
  <a className="btn btn-primary" href="/new">
    Plan your dinner
  </a>
);
const bar = (
  <header className="bar">
    <a className="wordmark" href="/">
      Heard
    </a>
  </header>
);
function Home({ k, failed = false }: { k?: Live; failed?: boolean }) {
  const b = k?.data,
    d = b?.dinner,
    served = d?.status === "served";
  const [changed, mark] = useState(false);
  useEffect(() => {
    if (b?.calls.some((c) => c.cookId === k?.cookId)) mark(true);
  }, [b, k?.cookId]);
  return (
    <div className="home">
      <header className="top">
        <h1>Five dishes. One oven. Hot at seven.</h1>
        {link}
      </header>
      <main className="phones">
        {["Sam", "You", "Priya"].map((name) => {
          const pretend = name !== "You",
            c = b?.cooks.find((c) => c.name === name);
          return (
            <section className={pretend ? "phone pretend" : "phone you"} inert={pretend} key={name}>
              <p className="phone-label">
                {pretend ? (
                  <>
                    {name}’s phone <span>pretend</span>
                  </>
                ) : (
                  "Your phone"
                )}
              </p>
              <div className="phone-frame">
                {k && c && <Cook k={{ ...k, cookId: c._id }} home pretend={pretend} />}
              </div>
            </section>
          );
        })}
      </main>
      <p className="prompt">
        {failed
          ? "The sample kitchen did not start. Reload to try again."
          : served
            ? "Dinner is served. Plan your own."
            : changed && b
              ? "Every phone moved. Dinner at " + display(b).time(b.dinner.serveAt) + "."
              : "Tell the kitchen the potatoes need 20 more."}
      </p>
      {served ? (
        <p className="fine">
          <button className="linkish" type="button" onClick={() => location.reload()}>
            Run the sample again
          </button>
        </p>
      ) : (
        <p className="fine">A sample Sunday roast on a fast clock. No sign-up.</p>
      )}
    </div>
  );
}
function Form({ route, k }: { route: Route; k?: ReturnType<typeof useDinner> }) {
  const b = k?.data,
    names = b?.cooks.map((c) => c.name) ?? [],
    full = names.length >= 8;
  const [busy, set] = useState(false);
  return (
    <div className="page">
      {bar}
      {route.unknown ? (
        <>
          <h1>No kitchen at this link.</h1>
          {link}
        </>
      ) : (
        <>
          <h1>{b ? "Dinner at " + display(b).time(b.dinner.serveAt) + "." : "Start a kitchen."}</h1>
          <p className="lede">
            {b
              ? new Intl.ListFormat("en-GB").format(names) +
                (names.length === 1 ? " is" : " are") +
                " cooking. Type your first name to get your jobs on this phone."
              : "Type your first name. You get a link to share with whoever cooks with you."}
          </p>
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              const name = String(new FormData(e.currentTarget).get("name")).trim();
              if (!name) return;
              set(true);
              try {
                if (k) await k.join(name);
                else
                  await route.host(
                    { name: "Heard", shelves: [2], hobRings: 4, shareWithinC: 10, preheatMin: 15 },
                    name,
                    nextHour(),
                  );
              } finally {
                set(false);
              }
            }}
          >
            <label className="field">
              <span>First name</span>
              <span className="input-row">
                <input name="name" className="input" type="text" autoComplete="given-name" required />
                <button className="btn btn-primary" type="submit" disabled={busy || full}>
                  {k ? "Join the kitchen" : "Start"}
                </button>
              </span>
            </label>
          </form>
          {full && <p className="step-note">This kitchen has 8 cooks.</p>}
        </>
      )}
    </div>
  );
}
function Served({ k, route }: { k: Live; route: Route }) {
  const b = k.data,
    d = b.dinner,
    { time } = display(b);
  return (
    <div className="page">
      {bar}
      <h1>Dinner was at {time(d.servedAt!)}.</h1>
      <p className="served-times">
        Planned for {time(d.plannedServeAt)}.
        {d.serveMin > 0 && " The timetable moved " + d.serveMin + " min while you cooked."}
      </p>
      <h2>What this kitchen learned</h2>
      {b.measures.length ? (
        <div className="measures">
          {b.measures.map((m) => (
            <div className="measure" key={m._id}>
              <b>{b.dishes.find((x) => x.name.toLowerCase().trim() === m.dishName)?.name ?? m.dishName}</b>
              <span>
                recipe<strong className="num">{m.recipeMinutes} min</strong>
              </span>
              <span>
                this {m.place}
                <strong className="num">{m.measuredMinutes} min</strong>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="lede">No dish was timed from in to out.</p>
      )}
      <div className="start">
        <a
          className="btn btn-primary"
          href={path}
          onClick={(e) => {
            e.preventDefault();
            void route.host(b.kitchen.code, b.cooks.find((c) => c._id === k.cookId)!.name, nextHour());
          }}
        >
          Plan the next dinner
        </a>
        <p>Next time these times show beside the recipe’s.</p>
      </div>
    </div>
  );
}
function Dinner({ route }: { route: Route }) {
  const k = useDinner(route.refData!);
  const [, update] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => update((x) => x + 1), 250);
    return () => clearInterval(timer);
  }, []);
  const d = k.data?.dinner;
  useEffect(() => {
    document.body.classList.toggle("plain", path !== "/" && (!k.cookId || d?.status !== "cooking"));
  }, [d?.status, k.cookId]);
  if (!k.data) return path === "/" ? <Home /> : null;
  if (!k.cookId) return <Form route={route} k={k} />;
  const live = { ...k, cookId: k.cookId, data: k.data };
  if (path === "/") return <Home k={live} />;
  if (d?.status === "planning") return <Plan k={live} />;
  return d?.status === "served" ? <Served k={live} route={route} /> : <Cook k={live} />;
}
function App() {
  const route = useRoute();
  useEffect(() => {
    if (path === "/new" || route.unknown) document.body.className = "plain";
  }, [route.unknown]);
  return (
    <>
      <Symbols />
      {route.refData ? (
        <Dinner key={route.refData.dinnerId} route={route} />
      ) : path === "/" ? (
        <Home failed={route.failed} />
      ) : path === "/new" || route.unknown ? (
        <Form route={route} />
      ) : null}
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <ConvexProvider client={client}>
    <App />
  </ConvexProvider>,
);
