import type { Step } from "../convex/engine";
const duration =
  /(\d+)\s*(?:-|–|to)\s*(\d+)\s*(?:minutes|mins?)\b|(\d+)\s*(?:hours?|hrs?)\b(?:\s*(?:and\s*)?(\d+)\s*(?:minutes|mins?)\b)?|(\d+)\s*(?:minutes|mins?)\b/gi;
export function sentences(text: string) {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}
function durations(sentence: string) {
  let depth = 0;
  const masked = sentence
    .split("")
    .map((character) => {
      if (character === "(") depth++;
      const visible = depth === 0;
      if (character === ")") depth = Math.max(0, depth - 1);
      return visible ? character : " ";
    })
    .join("");
  return Array.from(masked.matchAll(duration));
}
function countMinutes(matches: RegExpMatchArray[]) {
  return matches.reduce((sum, match) => {
    if (match[1]) return sum + Math.max(Number(match[1]), Number(match[2]));
    if (match[3]) return sum + Number(match[3]) * 60 + Number(match[4] ?? 0);
    return sum + Number(match[5]);
  }, 0);
}
function classify(sentence: string) {
  const matches = durations(sentence);
  const setting = temperature(sentence);
  const oven = setting !== undefined || /\b(roast|bake|oven|grill|broil)\b/i.test(sentence);
  const hob = /(?:^|[^\p{L}])(boil|simmer|fry|sauté|saute|pan|saucepan|hob|stovetop|steam)(?!\p{L})/iu.test(
    sentence,
  );
  const place: Step["place"] = oven ? "oven" : hob ? "hob" : "counter";
  const unattended =
    oven || /\b(simmer|boil|rest|stand|cool|chill|marinate|leave|prove|rise|soak)\b/i.test(sentence);
  return {
    sentence,
    place,
    unattended,
    minutes: countMinutes(matches),
    timed: matches.length > 0,
    tempC: setting?.value,
  };
}
type Instruction = ReturnType<typeof classify>;
type Reduced = {
  sentence: string;
  minutes: number;
  place: Step["place"];
  handsOn: boolean;
  tempC?: number;
  tempAssumed: boolean;
  assumed: boolean;
  isRest: boolean;
};
export function parseRecipe(text: string) {
  const steps: Reduced[] = [];
  let previousTemperature: number | undefined;
  const run: Instruction[] = [];
  function flush(final: boolean) {
    if (!run.length) return;
    const timed = run.some((instruction) => instruction.timed);
    if (final && !timed && steps.length) return;
    const minutes = timed
      ? run.reduce((total, instruction) => total + instruction.minutes, 0)
      : run.length <= 2
        ? 5
        : run.length <= 5
          ? 10
          : 15;
    steps.push({
      sentence: run.map((instruction) => instruction.sentence).join(" "),
      minutes,
      place: run.some((instruction) => instruction.place === "hob" && instruction.timed) ? "hob" : "counter",
      handsOn: true,
      tempAssumed: false,
      assumed: !timed,
      isRest: false,
    });
    run.length = 0;
  }
  for (const sentence of sentences(text)) {
    const instruction = classify(sentence);
    if (instruction.tempC !== undefined) previousTemperature = instruction.tempC;
    if (!instruction.timed && /^(pre-?heat|heat)\b.*\boven\b/i.test(sentence)) continue;
    if (!instruction.timed || !instruction.unattended) {
      run.push(instruction);
      continue;
    }
    flush(false);
    const oven = instruction.place === "oven";
    steps.push({
      sentence,
      minutes: instruction.minutes,
      place: instruction.place,
      handsOn: false,
      tempC: oven ? (previousTemperature ?? 180) : undefined,
      tempAssumed: oven && instruction.tempC === undefined,
      assumed: false,
      isRest: false,
    });
  }
  flush(true);
  const last = steps.at(-1);
  if (last && !last.handsOn && /\b(rest|stand|leave to rest)\b/i.test(last.sentence)) {
    last.place = "counter";
    last.isRest = true;
    last.tempC = undefined;
    last.tempAssumed = false;
  }
  return steps.map((step) => {
    const [spanStart, spanEnd] = marks(step.sentence)[0] ?? [];
    return { ...step, spanStart, spanEnd };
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
  const matches = durations(sentence),
    temp = temperature(sentence)?.m;
  if (temp) matches.push(temp);
  return matches.sort((a, b) => a.index - b.index).map((m) => [m.index, m.index + m[0].length]);
}
