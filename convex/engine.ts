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
  ended?: boolean;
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
const length = (dish: Dish, oven = false) =>
  dish.steps.reduce((minutes, step) => minutes + (!oven || step.place === "oven" ? step.minutes : 0), 0);
const overlaps = (left: Slot, right: Slot) => left.startMin < right.endMin && right.startMin < left.endMin;
const compare = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);

// Rejects non-integers and values outside the inclusive bounds.
export function range(value: number, min: number, max: number) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw Error("Out of range");
  }
  return value;
}

// Keeps running dishes fixed and places remaining work around them after each call.
export function plan(
  kitchen: Kitchen,
  input: Dish[],
  cooks: { id: string; name: string }[],
  { now, fixed = [], shared = [] }: { now?: number; fixed?: Fixed[]; shared?: Pair[] } = {},
) {
  range(kitchen.ovens.length, 1, 4);
  kitchen.ovens.forEach((oven) => range(oven.shelves, 1, 4));
  range(kitchen.hobRings, 1, 8);
  range(input.length, 1, 12);
  range(cooks.length, 1, 8);
  for (const dish of input) {
    range(dish.steps.length, 1, 30);
    for (const step of dish.steps) {
      range(step.minutes, 1, 600);
      if (step.place === "oven" || step.ovenTempC !== undefined) {
        range(step.ovenTempC!, 50, 300);
      }
    }
  }
  const started = new Map(fixed.map((fixedStep) => [fixedStep.stepId, fixedStep]));
  const pending = new Map<Dish, Dish>();
  for (const dish of input) {
    const running = dish.steps.some((step) => {
      const timing = started.get(step.id);
      return timing && !timing.ended;
    });
    const steps = dish.steps.filter((step) => !started.has(step.id));
    if (!running && steps.length) {
      pending.set(dish, { ...dish, steps });
    }
  }
  const dishes = [...input].sort((first, second) => {
    const left = pending.get(first) ?? first;
    const right = pending.get(second) ?? second;
    return (
      length(right, true) - length(left, true) ||
      length(right) - length(left) ||
      compare(left.name, right.name)
    );
  });
  const ovens = [...kitchen.ovens].sort((left, right) => compare(left.id, right.id));
  const placed: Slot[] = [];
  const clashes: Clash[] = [];
  const waits: { dishId: string; minutes: number }[] = [];
  const earliest = new Map<Dish, number>();
  const ends = new Map<Dish, number>();
  let serveShiftMin = 0;
  function conflicts(slot: Slot, limit: number) {
    const found: Clash[] = [];
    const others = placed.filter(
      (other) =>
        other.step.place === slot.step.place && other.ovenId === slot.ovenId && overlaps(slot, other),
    );
    function add(
      other: Slot,
      kind: Clash["kind"],
      fromMin = Math.max(slot.startMin, other.startMin),
      toMin = Math.min(slot.endMin, other.endMin),
    ) {
      found.push({
        dishId: slot.dish.id,
        withDishId: other.dish.id,
        kind,
        fromMin,
        toMin,
        ...(slot.ovenId ? { wantC: slot.step.ovenTempC, haveC: other.step.ovenTempC } : {}),
      });
    }
    for (const other of others) {
      if (
        slot.ovenId &&
        Math.abs(slot.step.ovenTempC! - other.step.ovenTempC!) > kitchen.shareWithinC &&
        !shared.some(
          (pair) =>
            pair.sharedOverride &&
            [pair.dishId, pair.withDishId].every((id) => id === slot.dish.id || id === other.dish.id),
        )
      ) {
        add(other, "temperature");
      }
    }
    const times = [
      ...new Set([
        slot.startMin,
        slot.endMin,
        ...others.flatMap((other) => [
          Math.max(other.startMin, slot.startMin),
          Math.min(other.endMin, slot.endMin),
        ]),
      ]),
    ].sort((left, right) => left - right);
    for (let boundary = 1; boundary < times.length; boundary++) {
      const active = others.filter(
        (other) => other.startMin < times[boundary] && other.endMin > times[boundary - 1],
      );
      if (active.length >= limit) {
        const last = active.at(-1)!;
        const prev = found.at(-1);
        if (
          prev &&
          prev.kind !== "temperature" &&
          prev.withDishId === last.dish.id &&
          prev.toMin === times[boundary - 1]
        ) {
          prev.toMin = times[boundary];
        } else {
          add(last, slot.ovenId ? "shelves" : "rings", times[boundary - 1], times[boundary]);
        }
      }
    }
    return found;
  }
  for (const dish of dishes) {
    const remaining = pending.get(dish);
    let at = -Infinity;
    for (const step of dish.steps) {
      const fixedStep = started.get(step.id);
      if (remaining && !fixedStep) {
        break;
      }
      const slot: Slot = {
        dish,
        step,
        stepId: step.id,
        startMin: at,
        endMin: at + step.minutes,
        crowded: false,
        ...(fixedStep && {
          startMin: fixedStep.startMin,
          endMin: fixedStep.endMin,
          ovenId: fixedStep.ovenId,
          cookId: fixedStep.cookId,
        }),
      };
      if (step.place === "oven" && !slot.ovenId) {
        slot.ovenId =
          ovens.find((oven) => !conflicts({ ...slot, ovenId: oven.id }, oven.shelves).length)?.id ??
          ovens[0].id;
      }
      if (slot.step.place !== "counter") {
        clashes.push(
          ...conflicts(
            slot,
            slot.ovenId ? ovens.find((oven) => oven.id === slot.ovenId)!.shelves : kitchen.hobRings,
          ),
        );
      }
      placed.push(slot);
      at = slot.endMin;
    }
    if (remaining) {
      const earliestStart = Math.max(now ?? -Infinity, at);
      earliest.set(dish, earliestStart);
      serveShiftMin = Math.max(serveShiftMin, earliestStart + length(remaining));
      continue;
    }
    ends.set(dish, at);
    serveShiftMin = Math.max(serveShiftMin, at);
  }
  for (const dish of dishes) {
    if (ends.has(dish)) {
      const minutes = serveShiftMin - ends.get(dish)!;
      if (minutes > dish.holdMin) {
        waits.push({ dishId: dish.id, minutes });
      }
      continue;
    }
    const remaining = pending.get(dish)!;
    let fallback: { slots: Slot[]; issues: Clash[] } | undefined;
    for (let delay = 0; delay <= dish.holdMin; delay++) {
      let at = serveShiftMin - delay - length(remaining);
      if (at < earliest.get(dish)!) {
        break;
      }
      const issues: Clash[] = [];
      const slots = remaining.steps.map((step) => {
        const slot: Slot = {
          dish,
          step,
          stepId: step.id,
          startMin: at,
          endMin: at + step.minutes,
          crowded: false,
        };
        at = slot.endMin;
        if (step.place === "hob") {
          issues.push(...conflicts(slot, kitchen.hobRings));
        }
        if (step.place === "oven") {
          const options = ovens.map((oven) => ({
            id: oven.id,
            clashes: conflicts({ ...slot, ovenId: oven.id }, oven.shelves),
          }));
          const conflictingDishCount = (option: (typeof options)[number]) =>
            new Set(option.clashes.map((clash) => clash.withDishId)).size;
          const best = options.sort(
            (left, right) => conflictingDishCount(left) - conflictingDishCount(right),
          )[0];
          slot.ovenId = best.id;
          issues.push(...best.clashes);
        }
        return slot;
      });
      if (!delay || !issues.length) {
        fallback = { slots, issues };
      }
      if (!issues.length) {
        break;
      }
    }
    placed.push(...fallback!.slots);
    clashes.push(...fallback!.issues);
  }
  placed.sort((left, right) => dishes.indexOf(left.dish) - dishes.indexOf(right.dish));
  const team = cooks.map(({ id }) => ({
    id,
    minutes: 0,
    count: 0,
    busyUntil: -Infinity,
  }));
  const chronological = [...placed].sort((left, right) => left.startMin - right.startMin);
  for (const slot of chronological
    .filter((slot) => slot.step.handsOn)
    .sort((left, right) => Number(started.has(right.stepId)) - Number(started.has(left.stepId)))) {
    const free = team.filter((cook) => cook.busyUntil <= slot.startMin);
    slot.crowded = !free.length;
    const assignedCook =
      team.find((cook) => cook.id === slot.cookId) ??
      free.find((cook) => cook.id === slot.dish.cookId) ??
      [...(free.length ? free : team)].sort((left, right) => left.minutes - right.minutes)[0];
    slot.cookId = assignedCook.id;
    assignedCook.minutes += slot.endMin - slot.startMin;
    assignedCook.busyUntil = Math.max(assignedCook.busyUntil, slot.endMin);
  }
  const tickets: Ticket[] = [];
  const kinds = ["preheat", "out", "do", "in"];
  function ticket(slot: Slot, kind: Ticket["kind"], fireMin: number) {
    const ticket: Ticket = {
      stepId: slot.stepId,
      dishId: slot.dish.id,
      fireMin,
      kind,
      suggestedCookId: slot.cookId ?? "",
    };
    if (slot.ovenId) {
      ticket.ovenId = slot.ovenId;
      ticket.tempC = slot.step.ovenTempC;
      const same = chronological.filter((other) => other.ovenId === slot.ovenId);
      const temp = (minute: number) =>
        Math.max(
          ...same
            .filter((other) => other.startMin <= minute && minute < other.endMin)
            .map((other) => other.step.ovenTempC!),
        );
      if (kind === "preheat") {
        ticket.tempC = temp(slot.startMin);
      }
      const before = fireMin === same[0].startMin ? temp(fireMin) : temp(fireMin - 1);
      const after = temp(fireMin);
      if ((kind === "in" || kind === "out") && Number.isFinite(after) && before !== after) {
        ticket.ovenToC = after;
      }
    }
    tickets.push(ticket);
  }
  for (const slot of placed) {
    const next = slot.dish.steps[slot.dish.steps.indexOf(slot.step) + 1];
    if (slot.ovenId && chronological.find((other) => other.ovenId === slot.ovenId) === slot) {
      ticket(slot, "preheat", slot.startMin - kitchen.preheatMin);
    }
    if (slot.step.handsOn) {
      ticket(slot, "do", slot.startMin);
    } else if (slot.step.place === "counter" && slot.dish.steps[0] === slot.step) {
      ticket(slot, "in", slot.startMin);
    } else if (slot.step.place !== "counter") {
      ticket(slot, "in", slot.startMin);
      if (!next || (!next.handsOn && next.place === "counter")) {
        ticket(slot, "out", slot.endMin);
      }
    }
  }
  tickets.sort(
    (left, right) => left.fireMin - right.fireMin || kinds.indexOf(left.kind) - kinds.indexOf(right.kind),
  );
  const holder = new Map<string, string>();
  function suggest(ticket: Ticket) {
    const dish = dishes.find((candidate) => candidate.id === ticket.dishId)!;
    return (
      dish.cookId ??
      chronological.findLast((slot) => slot.dish === dish && slot.cookId && slot.endMin <= ticket.fireMin)
        ?.cookId ??
      holder.get(dish.id) ??
      [...team].sort((left, right) => left.count - right.count)[0].id
    );
  }
  for (const ticket of tickets) {
    if (ticket.kind === "preheat") {
      continue;
    }
    ticket.suggestedCookId ||= suggest(ticket);
    holder.set(ticket.dishId, ticket.suggestedCookId);
    team.find((cook) => cook.id === ticket.suggestedCookId)!.count++;
  }
  for (const ticket of tickets.filter((ticket) => ticket.kind === "preheat")) {
    ticket.suggestedCookId = tickets.find(
      (job) => job.stepId === ticket.stepId && (job.kind === "do" || job.kind === "in"),
    )!.suggestedCookId;
  }
  return {
    steps: placed.map(({ dish, step, ...timing }) => timing),
    tickets,
    clashes,
    waits,
    firstFireMin: tickets[0]?.fireMin ?? 0,
    serveShiftMin,
  };
}
