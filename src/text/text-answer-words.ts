// The words of a server's text answer shown over the pages, and of the card of the change that is seen in it. A leaf.
import { counted, plural } from "./labels.js";

export const TEXT_ANSWER_WORDS = {
  head: (path: string) => `Server's answer · ${path}`,
  alike: (lines: number) => `… ${counted(lines, "line", "lines")} alike`,
  /** Past what is shown. */
  more: (lines: number) => `… ${counted(lines, "more line differs", "more lines differ")}`,
  /** On the card: how much there is to look at. */
  differ(texts: readonly { lines: number }[]): string {
    const n = texts.reduce((sum, t) => sum + t.lines, 0);
    const of = texts.length === 1 ? "the answer" : `${texts.length} answers`;
    return `${counted(n, "line", "lines")} of ${of} ${plural(n, "differs", "differ")}`;
  },
} as const;
