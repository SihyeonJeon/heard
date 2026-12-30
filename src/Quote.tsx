import type { Step } from "./display";
import { marks, sentences } from "./recipe";
export function Quote({ step, ticket = false }: { step: Step; ticket?: boolean }) {
  const parts = sentences(step.sentence);
  const shortened = ticket && parts.length > 1;
  const text = shortened ? parts[0] : step.sentence;
  let last = 0;
  const words = marks(text).flatMap(([from, to]) => {
    const preceding = text.slice(last, from);
    last = to;
    return [preceding, <mark key={from}>{text.slice(from, to)}</mark>];
  });
  return (
    <>
      “{words}
      {text.slice(last)}
      {shortened ? " …" : ""}”
    </>
  );
}
