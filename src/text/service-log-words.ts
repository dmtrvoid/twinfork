// The words of the services' log shown under the pages, and of the card of the change that is seen in it. A leaf.
import { counted, plural } from "./labels.js";

export const SERVICE_LOG_WORDS = {
  head: (service: string, after: string) => `Log of ${service} after ${after}`,
  /** What the line came after, where the way has no steps. */
  opening: (path: string) => `opening ${path}`,
  nothing: "nothing written",
  /** On the card: how much there is to look at. */
  differ(logs: readonly { lines: number }[]): string {
    const n = logs.reduce((sum, l) => sum + l.lines, 0);
    return `${counted(n, "line", "lines")} of the log ${plural(n, "differs", "differ")}`;
  },
  /** Every step was done, and the log does not tell the versions apart. */
  not: (why: "unread" | "silent" | "alike", words: string) =>
    ({
      unread: "every step done, but the log of the services could not be read",
      silent: `every step done, but no version wrote a line with “${words}” to its log`,
      alike: `every step done, but both versions wrote the same lines with “${words}” to the log`,
    })[why],
} as const;
