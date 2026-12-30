const values: Record<string, number> = {
  five: 5,
  ten: 10,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
};
function clean(s: string) {
  return s
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
function forms(name: string) {
  const n = clean(name);
  return [n, n + "s", n + "es", n.replace(/es$/, ""), n.replace(/s$/, "")];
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
      (w) =>
        w.length >= 4 &&
        !skip.has(w) &&
        names.filter((n) => clean(n).split(" ").includes(w)).length === 1,
    ),
  ];
}
export function parseCall(
  text: string,
  dishes: { id: string; name: string; running: boolean }[],
) {
  const s = clean(text);
  if (s === "heard") return { action: "heard" } as const;
  const next = s.match(/^whats next for (.+)$/);
  if (next) return { action: "next", name: next[1] } as const;
  const candidates = dishes
    .flatMap((dish) =>
      terms(
        dish.name,
        dishes.map((d) => d.name),
      )
        .flatMap(forms)
        .map((name) => ({ dish, name })),
    )
    .sort((a, b) => b.name.length - a.name.length);
  const found = candidates.find((c) =>
    (" " + s + " ").includes(" " + c.name + " "),
  );
  if (!found) return null;
  const {
    dish: { id: dishId, running },
    name,
  } = found;
  const tail = (" " + s + " ").split(" " + name + " ")[1] ?? "";
  const more = tail.match(
    /\bneeds? (\d+|five|ten|fifteen|twenty|thirty) more\b/,
  );
  if (more)
    return {
      action: "more",
      dishId,
      minutes: values[more[1]] ?? Number(more[1]),
    } as const;
  const event = tail.match(/\b(out|done|ready|in)\b/)?.[1];
  if (event === "ready")
    return { action: running ? "done" : "clarify", dishId } as const;
  if (event === "in" || event === "out" || event === "done")
    return { action: event, dishId } as const;
  return null;
}
