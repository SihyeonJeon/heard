import type { Step } from "../convex/engine";
const duration =
  /(\d+)\s*(?:-|–|to)\s*(\d+)\s*(?:minutes|mins?)\b|(\d+)\s*(?:hours?|hrs?)\b(?:\s*(?:and\s*)?(\d+)\s*(?:minutes|mins?)\b)?|(\d+)\s*(?:minutes|mins?)\b/gi;
export function parseRecipe(text: string) {
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  let previous: number | undefined;
  return sentences.flatMap((sentence, index) => {
    const times = Array.from(sentence.matchAll(duration));
    const minutes = times.reduce(
      (m, t) => m + (t[1] ? Math.max(+t[1], +t[2]) : t[3] ? +t[3] * 60 + Number(t[4] || 0) : +t[5]),
      0,
    );
    const setting = temperature(sentence);
    const temp = setting?.value;
    if (temp !== undefined) previous = temp;
    if (!times.length && /^(pre-?heat|heat)\b.*\boven\b/i.test(sentence)) return [];
    const isRest =
      index === sentences.length - 1 && times.length > 0 && /\b(rest|stand|leave to rest)\b/i.test(sentence);
    const place: Step["place"] = isRest
      ? "counter"
      : temp !== undefined || /\b(roast|bake|oven|grill|broil)\b/i.test(sentence)
        ? "oven"
        : /(?:^|[^\p{L}])(boil|simmer|fry|sauté|saute|pan|saucepan|hob|stovetop|steam)(?!\p{L})/iu.test(
              sentence,
            )
          ? "hob"
          : "counter";
    const handsOn =
      place !== "oven" && !/\b(simmer|boil|rest|stand|cool|chill|marinate|leave)\b/i.test(sentence);
    const span = times[0] ?? setting?.m;
    return [
      {
        sentence,
        place,
        handsOn,
        isRest,
        minutes: times.length ? minutes : handsOn ? 5 : 10,
        assumed: !times.length,
        tempC: place === "oven" ? (previous ?? 180) : undefined,
        tempAssumed: place === "oven" && temp === undefined,
        spanStart: span?.index,
        spanEnd: span ? span.index! + span[0].length : undefined,
      },
    ];
  });
}
export function hold(steps: { place: Step["place"]; isRest: boolean }[]) {
  const last = steps.findLast((s) => !s.isRest);
  return last ? { oven: 10, hob: 20, counter: 60 }[last.place] : undefined;
}
type ObjectData = Record<string, unknown>;
function findRecipe(data: unknown): ObjectData | undefined {
  if (!data || typeof data !== "object") return;
  const d = data as ObjectData;
  if ([d["@type"]].flat().includes("Recipe")) return d;
  for (const item of Object.values(d)) {
    const found = findRecipe(item);
    if (found) return found;
  }
}
function lines(input: unknown): string[] {
  if (typeof input === "string") return [input];
  if (Array.isArray(input)) return input.flatMap(lines);
  if (!input || typeof input !== "object") return [];
  const d = input as ObjectData;
  return lines(d.itemListElement ?? d.text);
}
export function extract(html: string) {
  for (const m of html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const d = findRecipe(JSON.parse(m[1]));
      if (d) {
        const { name, recipeYield, prepTime, cookTime, totalTime, recipeInstructions } = d;
        return {
          title: String(name ?? ""),
          recipeYield,
          prepTime,
          cookTime,
          totalTime,
          text: lines(recipeInstructions).join("\n"),
        };
      }
    } catch {
      continue;
    }
  }
}
export function verified(markdown: string, steps: string[]) {
  const normalize = (s: string) => s.replace(/\s+/g, " ").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").trim();
  const page = normalize(markdown);
  return steps.filter((s) => page.includes(normalize(s))).join("\n");
}

function temperature(sentence: string) {
  const matches = Array.from(sentence.matchAll(/\b(\d{2,3})\s*°?\s*(C|F)\b/gi))
    .map((m) => {
      const fahrenheit = m[2].toUpperCase() === "F";
      return {
        m,
        value: fahrenheit ? Math.round((+m[1] - 32) / 9) * 5 : +m[1],
        fan:
          /\bfan *$/i.test(sentence.slice(0, m.index)) ||
          /^ *fan\b/i.test(sentence.slice(m.index + m[0].length)),
      };
    })
    .filter((x) => x.value >= 100 && x.value <= 300);
  const setting = matches.find((x) => !x.fan) ?? matches[0];
  return setting;
}
export function marks(sentence: string) {
  const matches = Array.from(sentence.matchAll(duration)),
    temp = temperature(sentence)?.m;
  if (temp) matches.push(temp);
  return matches.sort((a, b) => a.index - b.index).map((m) => [m.index, m.index + m[0].length]);
}
