// The panel's tabs, one list for the chips of the open panel (`Filter`) and the icons of the folded rail (`RailTabs`).
import { ROUND_WORDS } from "../../../../text/round-words.js";
import type { ItemFilter } from "../review/state";

export interface FilterCounts {
  unseen: number;
  remarks: number;
  /** Everything the list holds. */
  listed: number;
  /** The «Round N» tab; absent — the first round has no tab. */
  round?: { n: number; count: number };
}

/**
 * The tabs in their order: key, word, count. «Round N» stands between «Comments» and «All»; `short` —
 * the bottom panel's head, one line from 768 px: «R2», as the folded rail says it.
 */
export const filterOptions = (
  c: FilterCounts,
  short = false,
): Array<[ItemFilter, string, number]> => [
  ["unseen", "Decide", c.unseen],
  ["remarks", "Comments", c.remarks],
  ...(c.round
    ? [
        [
          "round",
          short ? ROUND_WORDS.rail(c.round.n) : ROUND_WORDS.tab(c.round.n),
          c.round.count,
        ] as [ItemFilter, string, number],
      ]
    : []),
  ["all", "All", c.listed],
];
