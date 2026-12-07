// Small pieces of human text that know nothing of snapshots, requests or reviews: the cut of a
// long name and the English count. A leaf — imports only its sibling.
import { ORIGIN_MARK, TIME_MARK } from "./normalize.js";

/** Masked time and the version's own address (normalize.ts) read as words, and long names are cut. */
export const clip = (raw: string, n = 40) => {
  const s = raw.replaceAll(TIME_MARK, "⟨time⟩").replaceAll(ORIGIN_MARK, "⟨version URL⟩");
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};

/** «1 item», «0 items», «2 items»: English has two forms, one for exactly 1. */
export function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

/** «5 items»: the number and the form of the word for it. */
export const counted = (n: number, one: string, many: string): string =>
  `${n} ${plural(n, one, many)}`;
