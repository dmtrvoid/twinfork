// «2 to show · 1 to accept · 2 to read» — after «N of M accepted» in the head of the panel, of a branch told as reasons too: each a
// button to the first of its own (left.ts). What there is none of is not said.
import { LEFT, MERGE } from "../../../../text/pile-words.js";
import { type Left, useGoToLeft } from "./left";
import type { Count } from "./state";

type Numbers = Pick<Count, "toShow" | "toAccept" | "toRead">;

const NUMBERS: ReadonlyArray<[Left, (c: Numbers) => number, (n: number) => string, string?]> = [
  ["show", (c) => c.toShow, LEFT.toShow, MERGE.showNext],
  ["accept", (c) => c.toAccept, LEFT.toAccept],
  ["read", (c) => c.toRead, LEFT.toRead, MERGE.readNext],
];

/** The same as words: a tight line says the whole of it on hover. */
export const leftSaid = (count: Numbers): string[] =>
  NUMBERS.flatMap(([, of, words]) => (of(count) ? [words(of(count))] : []));

/** `opens` — false: there is nothing to open yet, the numbers are plain. */
export function LeftCount({ count, opens = true }: { count: Numbers; opens?: boolean }) {
  const go = useGoToLeft();
  const shown = NUMBERS.filter(([, of]) => of(count) > 0);
  return shown.map(([kind, of, words, hint]) => (
    <span key={kind}>
      {" · "}
      {opens ? (
        <button
          type="button"
          className="cursor-pointer font-medium text-foreground underline decoration-dotted underline-offset-2"
          title={hint}
          data-left={kind}
          onClick={() => go(kind)}
        >
          {words(of(count))}
        </button>
      ) : (
        <span data-left={kind}>{words(of(count))}</span>
      )}
    </span>
  ));
}
