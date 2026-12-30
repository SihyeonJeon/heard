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
if (dsn) {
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
}
type Route = ReturnType<typeof useRoute>;
const path = location.pathname;
function nextHour() {
  const startTime = new Date(Date.now() + 7200000);
  if (startTime.getMinutes() || startTime.getSeconds() || startTime.getMilliseconds()) {
    startTime.setHours(startTime.getHours() + 1);
  }
  return startTime.setMinutes(0, 0, 0);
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
function Home({ session, failed = false }: { session?: Live; failed?: boolean }) {
  const board = session?.data;
  const dinner = board?.dinner;
  const served = dinner?.status === "served";
  const [changed, mark] = useState(false);
  useEffect(() => {
    if (board?.calls.some((call) => call.cookId === session?.cookId)) {
      mark(true);
    }
  }, [board, session?.cookId]);
  return (
    <div className="home">
      <header className="top">
        <h1>Five dishes. One oven. Hot at seven.</h1>
        {link}
      </header>
      <main className="phones">
        {["Sam", "You", "Priya"].map((name) => {
          const pretend = name !== "You";
          const member = board?.cooks.find((candidate) => candidate.name === name);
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
                {session && member && (
                  <Cook session={{ ...session, cookId: member._id }} home pretend={pretend} />
                )}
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
            : changed && board
              ? "Every phone moved. Dinner at " + display(board).time(board.dinner.serveAt) + "."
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
function Form({ route, session }: { route: Route; session?: ReturnType<typeof useDinner> }) {
  const board = session?.data;
  const names = board?.cooks.map((member) => member.name) ?? [];
  const full = names.length >= 8;
  const [busy, setBusy] = useState(false);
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
          <h1>
            {board ? "Dinner at " + display(board).time(board.dinner.serveAt) + "." : "Start a kitchen."}
          </h1>
          <p className="lede">
            {board
              ? new Intl.ListFormat("en-GB").format(names) +
                (names.length === 1 ? " is" : " are") +
                " cooking. Type your first name to get your jobs on this phone."
              : "Type your first name. You get a link to share with whoever cooks with you."}
          </p>
          <form
            className="form"
            onSubmit={async (event) => {
              event.preventDefault();
              const name = String(new FormData(event.currentTarget).get("name")).trim();
              if (!name) {
                return;
              }
              setBusy(true);
              try {
                if (session) {
                  await session.join(name);
                } else {
                  await route.host(
                    { name: "Heard", shelves: [2], hobRings: 4, shareWithinC: 10, preheatMin: 15 },
                    name,
                    nextHour(),
                  );
                }
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="field">
              <span>First name</span>
              <span className="input-row">
                <input name="name" className="input" type="text" autoComplete="given-name" required />
                <button className="btn btn-primary" type="submit" disabled={busy || full}>
                  {session ? "Join the kitchen" : "Start"}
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
function Served({ session, route }: { session: Live; route: Route }) {
  const board = session.data;
  const dinner = board.dinner;
  const { time } = display(board);
  return (
    <div className="page">
      {bar}
      <h1>Dinner was at {time(dinner.servedAt!)}.</h1>
      <p className="served-times">
        Planned for {time(dinner.plannedServeAt)}.
        {dinner.serveMin > 0 && " The timetable moved " + dinner.serveMin + " min while you cooked."}
      </p>
      <h2>What this kitchen learned</h2>
      {board.measures.length ? (
        <div className="measures">
          {board.measures.map((measure) => (
            <div className="measure" key={measure._id}>
              <b>
                {board.dishes.find((dish) => dish.name.toLowerCase().trim() === measure.dishName)?.name ??
                  measure.dishName}
              </b>
              <span>
                recipe<strong className="num">{measure.recipeMinutes} min</strong>
              </span>
              <span>
                this {measure.place}
                <strong className="num">{measure.measuredMinutes} min</strong>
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
          onClick={(event) => {
            event.preventDefault();
            void route.host(
              board.kitchen.code,
              board.cooks.find((member) => member._id === session.cookId)!.name,
              nextHour(),
            );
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
  const session = useDinner(route.refData!);
  const [, update] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => update((tick) => tick + 1), 250);
    return () => clearInterval(timer);
  }, []);
  const dinner = session.data?.dinner;
  useEffect(() => {
    document.body.classList.toggle(
      "plain",
      path !== "/" && (!session.cookId || dinner?.status !== "cooking"),
    );
  }, [dinner?.status, session.cookId]);
  if (!session.data) {
    return path === "/" ? <Home /> : null;
  }
  if (!session.cookId) {
    return <Form route={route} session={session} />;
  }
  const live = { ...session, cookId: session.cookId, data: session.data };
  if (path === "/") {
    return <Home session={live} />;
  }
  if (dinner?.status === "planning") {
    return <Plan session={live} />;
  }
  return dinner?.status === "served" ? <Served session={live} route={route} /> : <Cook session={live} />;
}
function App() {
  const route = useRoute();
  useEffect(() => {
    if (path === "/new" || route.unknown) {
      document.body.className = "plain";
    }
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
