// Was a change of a branch told as reasons shown to the person, and what its main button does by that — one answer for the card, the
// lens, the card at the place, the parts' rows and A. Only what was shown is accepted: until its way is over the accept waits, and
// where nothing shows it there is none. Pure.
import type { ResultLine } from "../../../../scenarios/replay-types.js";

/** `on-the-way` — its way is walked, or is about to be: the accept is there and waits. */
export type Shown = "yes" | "on-the-way" | "no";

/** What is known of the way to a change, or to a part of it with a way of its own. */
export interface Walk {
  /** It has steps. */
  way: boolean;
  /** Its way ended at its place on this commit, in this tab. */
  seen: boolean;
  /** How its way ended last. */
  verdict: Pick<ResultLine, "ok" | "cancelled"> | undefined;
  /** It is walked now, or will be with no press of the person's. */
  coming: boolean;
}

export function shownOf({ way, seen, verdict, coming }: Walk): Shown {
  if (seen) return "yes";
  if (!way) return "no";
  // Got there, and the versions have not met on that page yet.
  if (verdict?.ok) return "on-the-way";
  return !verdict && coming ? "on-the-way" : "no";
}

/** A part on the change's own screen: `met` — it was seen there; `away` — that screen came, and the part is not on it. */
export function partShownOf(whole: Shown, part: { met: boolean; away: boolean }): Shown {
  if (part.met) return "yes";
  if (whole !== "yes") return whole;
  return part.away ? "no" : "on-the-way";
}

/** The change whole was shown: itself, and each of its parts still to be decided (`null` — decided). */
export const allShown = (whole: Shown, parts: readonly (Shown | null)[]): boolean =>
  whole === "yes" && parts.every((p) => p === null || p === "yes");

/** The change, or a part of it that is still to be decided. */
export interface Target {
  shown: Shown;
  way: boolean;
  /** Its steps stopped by themselves: the agent's to mend — or the data's, when that is not what the review began with (`data`). */
  stopped: boolean;
  data: boolean;
  /** The agent can be asked to show it: it is on the branch, and was not asked yet. */
  ask: boolean;
}

/** What the main button does; `part` — to that part, by its number from 0. `wait` — the accept, once it is shown. */
export type Main =
  | { is: "accept" | "wait" }
  | { is: "show" | "put-back" | "ask"; part?: number }
  | { is: "none" };

function mainOfOne(t: Target, part?: number): Main {
  if (t.shown === "yes") return { is: "accept" };
  if (t.shown === "on-the-way") return { is: "wait" };
  const at = part === undefined ? {} : { part };
  if (t.way && !t.stopped) return { is: "show", ...at };
  if (t.way && t.data) return { is: "put-back", ...at };
  return t.ask ? { is: "ask", ...at } : { is: "none" };
}

/** Of a part alone: what the lens on it, or its row, offers. */
export const mainOfPart = (t: Target, part: number): Main => mainOfOne(t, part);

/**
 * Of the change whole: taken once it and every part still to be decided (`parts`; null — decided) was shown. Until then the first
 * thing that brings the person on: what can be shown goes before what the agent is to be asked for.
 */
export function mainOf(whole: Target, parts: readonly (Target | null)[]): Main {
  if (whole.shown !== "yes") return mainOfOne(whole);
  const left = parts.flatMap((t, j) => (t && t.shown !== "yes" ? [mainOfOne(t, j)] : []));
  const first = (...is: Main["is"][]) => left.find((m) => is.includes(m.is));
  return first("wait") ?? first("show", "put-back") ?? first("ask") ?? left[0] ?? { is: "accept" };
}
