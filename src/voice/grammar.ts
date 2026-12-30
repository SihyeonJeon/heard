const values: Record<string, number> = {
  five: 5,
  ten: 10,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
};
function clean(input: string) {
  return input
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
function forms(name: string) {
  const normalized = clean(name);
  return [
    normalized,
    normalized + "s",
    normalized + "es",
    normalized.replace(/es$/, ""),
    normalized.replace(/s$/, ""),
  ];
}
const skip = new Set(
  "roast roasted baked boiled fried steamed grilled mashed best easy perfect classic ultimate homemade with".split(
    " ",
  ),
);
export function terms(name: string, names: string[]) {
  const words = clean(name).split(" ");
  return [
    name,
    ...words.filter(
      (word) =>
        word.length >= 4 &&
        !skip.has(word) &&
        names.filter((dishName) => clean(dishName).split(" ").includes(word)).length === 1,
    ),
  ];
}
export function parseCall(text: string, dishes: { id: string; name: string; running: boolean }[]) {
  const normalized = clean(text);
  if (normalized === "heard") {
    return { action: "heard" } as const;
  }
  const next = normalized.match(/^whats next for (.+)$/);
  if (next) {
    return { action: "next", name: next[1] } as const;
  }
  const candidates = dishes
    .flatMap((dish) =>
      terms(
        dish.name,
        dishes.map((dish) => dish.name),
      )
        .flatMap(forms)
        .map((name) => ({ dish, name })),
    )
    .sort((left, right) => right.name.length - left.name.length);
  const found = candidates.find((candidate) => (" " + normalized + " ").includes(" " + candidate.name + " "));
  if (!found) {
    return null;
  }
  const {
    dish: { id: dishId, running },
    name,
  } = found;
  const tail = (" " + normalized + " ").split(" " + name + " ")[1] ?? "";
  const more = tail.match(/\bneeds? (\d+|five|ten|fifteen|twenty|thirty) more\b/);
  if (more) {
    return {
      action: "more",
      dishId,
      minutes: values[more[1]] ?? Number(more[1]),
    } as const;
  }
  const event = tail.match(/\b(out|done|ready|in)\b/)?.[1];
  if (event === "ready") {
    return { action: running ? "done" : "clarify", dishId } as const;
  }
  if (event === "in" || event === "out" || event === "done") {
    return { action: event, dishId } as const;
  }
  return null;
}
