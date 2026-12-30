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
      if (character === "(") {
        depth++;
      }
      const visible = depth === 0;
      if (character === ")") {
        depth = Math.max(0, depth - 1);
      }
      return visible ? character : " ";
    })
    .join("");
  return Array.from(masked.matchAll(duration));
}
function countMinutes(matches: RegExpMatchArray[]) {
  return matches.reduce((sum, match) => {
    if (match[1]) {
      return sum + Math.max(Number(match[1]), Number(match[2]));
    }
    if (match[3]) {
      return sum + Number(match[3]) * 60 + Number(match[4] ?? 0);
    }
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
    if (!run.length) {
      return;
    }
    const timed = run.some((instruction) => instruction.timed);
    if (final && !timed && steps.length) {
      return;
    }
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
    if (instruction.tempC !== undefined) {
      previousTemperature = instruction.tempC;
    }
    if (!instruction.timed && /^(pre-?heat|heat)\b.*\boven\b/i.test(sentence)) {
      continue;
    }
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
  if (!steps.length) {
    return undefined;
  }
  const last = steps.findLast((step) => step.place !== "counter");
  return last ? (last.place === "oven" ? 10 : 20) : 60;
}
type ObjectData = Record<string, unknown>;
function findRecipe(data: unknown): ObjectData | undefined {
  if (!data || typeof data !== "object") {
    return;
  }
  const object = data as ObjectData;
  if ([object["@type"]].flat().includes("Recipe")) {
    return object;
  }
  for (const item of Object.values(object)) {
    const found = findRecipe(item);
    if (found) {
      return found;
    }
  }
}
function lines(input: unknown): string[] {
  if (typeof input === "string") {
    return [input];
  }
  if (Array.isArray(input)) {
    return input.flatMap(lines);
  }
  if (!input || typeof input !== "object") {
    return [];
  }
  const instruction = input as ObjectData;
  return lines(instruction.itemListElement ?? instruction.text);
}
export function extract(html: string) {
  for (const match of html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const recipe = findRecipe(JSON.parse(match[1]));
      if (recipe) {
        const { name, recipeYield, prepTime, cookTime, totalTime, recipeInstructions } = recipe;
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
  const normalize = (text: string) =>
    text.replace(/\s+/g, " ").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").trim();
  const page = normalize(markdown);
  return steps.filter((instruction) => page.includes(normalize(instruction))).join("\n");
}

function temperature(sentence: string) {
  const matches = Array.from(sentence.matchAll(/\b(\d{2,3})\s*°?\s*(C|F)\b/gi))
    .map((match) => {
      const fahrenheit = match[2].toUpperCase() === "F";
      return {
        match,
        value: fahrenheit ? Math.round((+match[1] - 32) / 9) * 5 : +match[1],
        fan:
          /\bfan *$/i.test(sentence.slice(0, match.index)) ||
          /^ *fan\b/i.test(sentence.slice(match.index + match[0].length)),
      };
    })
    .filter((candidate) => candidate.value >= 100 && candidate.value <= 300);
  const setting = matches.find((candidate) => !candidate.fan) ?? matches[0];
  return setting;
}
export function marks(sentence: string) {
  const matches = durations(sentence);
  const temp = temperature(sentence)?.match;
  if (temp) {
    matches.push(temp);
  }
  return matches
    .sort((left, right) => left.index - right.index)
    .map((match) => [match.index, match.index + match[0].length]);
}
