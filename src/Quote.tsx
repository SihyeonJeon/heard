import type { Step } from "./display";
import { marks } from "./recipe";
export function Quote({ step: s }: { step: Step }) {
  let last = 0;
  const words = marks(s.sentence).flatMap(([from, to]) => {
    const preceding = s.sentence.slice(last, from);
    last = to;
    return [preceding, <mark key={from}>{s.sentence.slice(from, to)}</mark>];
  });
  return (
    <>
      “{words}
      {s.sentence.slice(last)}”
    </>
  );
}
