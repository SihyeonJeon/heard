export type Step = {
  id: string;
  text: string;
  place: "counter" | "hob" | "oven";
  minutes: number;
  ovenTempC?: number;
  handsOn: boolean;
};
export type Dish = {
  id: string;
  name: string;
  holdMin: number;
  steps: Step[];
  cookId?: string;
};
type Kitchen = {
  ovens: { id: string; shelves: number }[];
  hobRings: number;
  shareWithinC: number;
  preheatMin: number;
};
type Fixed = {
  stepId: string;
  startMin: number;
  endMin: number;
  ovenId?: string;
  cookId?: string;
};
type Slot = Fixed & { dish: Dish; step: Step; crowded: boolean };
type Pair = { dishId: string; withDishId: string; sharedOverride: boolean };
type Clash = Omit<Pair, "sharedOverride"> & {
  kind: "temperature" | "rings" | "shelves";
  fromMin: number;
  toMin: number;
  wantC?: number;
  haveC?: number;
};
type Ticket = {
  kind: "do" | "in" | "out" | "preheat";
  fireMin: number;
  dishId: string;
  stepId: string;
  suggestedCookId: string;
  ovenId?: string;
  tempC?: number;
  ovenToC?: number;
};
const length = (d: Dish, oven = false) =>
  d.steps.reduce(
    (n, s) => n + (!oven || s.place === "oven" ? s.minutes : 0),
    0,
  );
const overlaps = (a: Slot, b: Slot) =>
  a.startMin < b.endMin && b.startMin < a.endMin;
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export function range(n: number, min: number, max: number) {
  if (!Number.isInteger(n) || n < min || n > max) throw Error("Out of range");
  return n;
}
export function plan(
  k: Kitchen,
  input: Dish[],
  cooks: { id: string; name: string }[],
  {
    now,
    fixed = [],
    shared = [],
  }: { now?: number; fixed?: Fixed[]; shared?: Pair[] } = {},
) {
  range(k.ovens.length, 1, 4);
  k.ovens.forEach((o) => range(o.shelves, 1, 4));
  range(k.hobRings, 1, 8);
  range(input.length, 1, 12);
  range(cooks.length, 1, 8);
  for (const d of input) {
    range(d.steps.length, 1, 30);
    for (const s of d.steps) {
      range(s.minutes, 1, 600);
      if (s.place === "oven" || s.ovenTempC !== undefined)
        range(s.ovenTempC!, 50, 300);
    }
  }
  const dishes = [...input].sort(
    (a, b) =>
      length(b, true) - length(a, true) ||
      length(b) - length(a) ||
      compare(a.name, b.name),
  );
  const ovens = [...k.ovens].sort((a, b) => compare(a.id, b.id));
  const placed: Slot[] = [],
    clashes: Clash[] = [],
    waits: { dishId: string; minutes: number }[] = [];
  const started = new Map(fixed.map((s) => [s.stepId, s]));
  const ends = new Map<Dish, number>();
  let serveShiftMin = 0;
  function conflicts(s: Slot, limit: number) {
    const found: Clash[] = [];
    const others = placed.filter(
      (o) =>
        o.step.place === s.step.place &&
        o.ovenId === s.ovenId &&
        overlaps(s, o),
    );
    function add(
      o: Slot,
      kind: Clash["kind"],
      fromMin = Math.max(s.startMin, o.startMin),
      toMin = Math.min(s.endMin, o.endMin),
    ) {
      found.push({
        dishId: s.dish.id,
        withDishId: o.dish.id,
        kind,
        fromMin,
        toMin,
        ...(s.ovenId
          ? { wantC: s.step.ovenTempC, haveC: o.step.ovenTempC }
          : {}),
      });
    }
    for (const o of others) {
      if (
        s.ovenId &&
        Math.abs(s.step.ovenTempC! - o.step.ovenTempC!) > k.shareWithinC &&
        !shared.some(
          (p) =>
            p.sharedOverride &&
            [p.dishId, p.withDishId].every(
              (id) => id === s.dish.id || id === o.dish.id,
            ),
        )
      )
        add(o, "temperature");
    }
    const times = [
      ...new Set([
        s.startMin,
        s.endMin,
        ...others.flatMap((o) => [
          Math.max(o.startMin, s.startMin),
          Math.min(o.endMin, s.endMin),
        ]),
      ]),
    ].sort((a, b) => a - b);
    for (let i = 1; i < times.length; i++) {
      const active = others.filter(
        (o) => o.startMin < times[i] && o.endMin > times[i - 1],
      );
      if (active.length >= limit) {
        const last = active.at(-1)!,
          prev = found.at(-1);
        if (
          prev &&
          prev.kind !== "temperature" &&
          prev.withDishId === last.dish.id &&
          prev.toMin === times[i - 1]
        )
          prev.toMin = times[i];
        else add(last, s.ovenId ? "shelves" : "rings", times[i - 1], times[i]);
      }
    }
    return found;
  }
  for (const dish of dishes) {
    const first = started.get(dish.steps[0].id);
    if (!first) {
      if (now !== undefined)
        serveShiftMin = Math.max(serveShiftMin, now + length(dish));
      continue;
    }
    let at = first.startMin;
    for (const step of dish.steps) {
      const f = started.get(step.id);
      const s: Slot = {
        dish,
        step,
        stepId: step.id,
        startMin: at,
        endMin: at + step.minutes,
        crowded: false,
        ...f,
      };
      if (step.place === "oven" && !s.ovenId)
        s.ovenId =
          ovens.find(
            (o) => !conflicts({ ...s, ovenId: o.id }, o.shelves).length,
          )?.id ?? ovens[0].id;
      placed.push(s);
      at = s.endMin;
    }
    ends.set(dish, at);
    serveShiftMin = Math.max(serveShiftMin, at);
  }
  for (const dish of dishes) {
    if (ends.has(dish)) {
      const minutes = serveShiftMin - ends.get(dish)!;
      if (minutes > dish.holdMin) waits.push({ dishId: dish.id, minutes });
      continue;
    }
    let fallback: { slots: Slot[]; issues: Clash[] } | undefined;
    for (let delay = 0; delay <= dish.holdMin; delay++) {
      let at = serveShiftMin - delay - length(dish);
      if (now !== undefined && at < now) break;
      const issues: Clash[] = [];
      const slots = dish.steps.map((step) => {
        const s: Slot = {
          dish,
          step,
          stepId: step.id,
          startMin: at,
          endMin: at + step.minutes,
          crowded: false,
        };
        at = s.endMin;
        if (step.place === "hob") issues.push(...conflicts(s, k.hobRings));
        if (step.place === "oven") {
          const options = ovens.map((o) => ({
            id: o.id,
            bad: conflicts({ ...s, ovenId: o.id }, o.shelves),
          }));
          const cost = (o: (typeof options)[number]) =>
            new Set(o.bad.map((c) => c.withDishId)).size;
          const best = options.sort((a, b) => cost(a) - cost(b))[0];
          s.ovenId = best.id;
          issues.push(...best.bad);
        }
        return s;
      });
      if (!delay || !issues.length) fallback = { slots, issues };
      if (!issues.length) break;
    }
    placed.push(...fallback!.slots);
    clashes.push(...fallback!.issues);
  }
  placed.sort((a, b) => dishes.indexOf(a.dish) - dishes.indexOf(b.dish));
  const team = cooks.map(({ id }) => ({
    id,
    minutes: 0,
    count: 0,
    busyUntil: -Infinity,
  }));
  const chronological = [...placed].sort((a, b) => a.startMin - b.startMin);
  for (const s of chronological
    .filter((s) => s.step.handsOn)
    .sort(
      (a, b) => Number(started.has(b.stepId)) - Number(started.has(a.stepId)),
    )) {
    const free = team.filter((c) => c.busyUntil <= s.startMin);
    s.crowded = !free.length;
    const c =
      team.find((c) => c.id === s.cookId) ??
      free.find((c) => c.id === s.dish.cookId) ??
      [...(free.length ? free : team)].sort((a, b) => a.minutes - b.minutes)[0];
    s.cookId = c.id;
    c.minutes += s.endMin - s.startMin;
    c.busyUntil = Math.max(c.busyUntil, s.endMin);
  }
  const tickets: Ticket[] = [];
  const kinds = ["preheat", "out", "do", "in"];
  function ticket(s: Slot, kind: Ticket["kind"], fireMin: number) {
    const t: Ticket = {
      stepId: s.stepId,
      dishId: s.dish.id,
      fireMin,
      kind,
      suggestedCookId: s.cookId ?? "",
    };
    if (s.ovenId) {
      t.ovenId = s.ovenId;
      t.tempC = s.step.ovenTempC;
      const same = chronological.filter((o) => o.ovenId === s.ovenId);
      const temp = (m: number) =>
        Math.max(
          ...same
            .filter((o) => o.startMin <= m && m < o.endMin)
            .map((o) => o.step.ovenTempC!),
        );
      if (kind === "preheat") t.tempC = temp(s.startMin);
      const before =
          fireMin === same[0].startMin ? temp(fireMin) : temp(fireMin - 1),
        after = temp(fireMin);
      if (
        (kind === "in" || kind === "out") &&
        Number.isFinite(after) &&
        before !== after
      )
        t.ovenToC = after;
    }
    tickets.push(t);
  }
  for (const s of placed) {
    const next = s.dish.steps[s.dish.steps.indexOf(s.step) + 1];
    if (s.ovenId && chronological.find((o) => o.ovenId === s.ovenId) === s)
      ticket(s, "preheat", s.startMin - k.preheatMin);
    if (s.step.handsOn) ticket(s, "do", s.startMin);
    else if (s.step.place === "counter" && s.dish.steps[0] === s.step)
      ticket(s, "in", s.startMin);
    else if (s.step.place !== "counter") {
      ticket(s, "in", s.startMin);
      if (!next || (!next.handsOn && next.place === "counter"))
        ticket(s, "out", s.endMin);
    }
  }
  tickets.sort(
    (a, b) =>
      a.fireMin - b.fireMin || kinds.indexOf(a.kind) - kinds.indexOf(b.kind),
  );
  const holder = new Map<string, string>();
  function suggest(t: Ticket) {
    const dish = dishes.find((d) => d.id === t.dishId)!;
    return (
      dish.cookId ??
      chronological.findLast(
        (s) => s.dish === dish && s.cookId && s.endMin <= t.fireMin,
      )?.cookId ??
      holder.get(dish.id) ??
      [...team].sort((a, b) => a.count - b.count)[0].id
    );
  }
  for (const t of tickets) {
    if (t.kind === "preheat") continue;
    t.suggestedCookId ||= suggest(t);
    holder.set(t.dishId, t.suggestedCookId);
    team.find((c) => c.id === t.suggestedCookId)!.count++;
  }
  for (const t of tickets.filter((t) => t.kind === "preheat")) {
    t.suggestedCookId = tickets.find(
      (o) => o.stepId === t.stepId && (o.kind === "do" || o.kind === "in"),
    )!.suggestedCookId;
  }
  return {
    steps: placed.map(({ dish, step, ...s }) => s),
    tickets,
    clashes,
    waits,
    firstFireMin: tickets[0]?.fireMin ?? 0,
    serveShiftMin,
  };
}
