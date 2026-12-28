// The page one version has whole and the other has nothing of: it is looked at alone, there is nothing to set beside it. Everything
// else stands side by side — an element added or removed, a dialog behind a new button, the same page rewritten from scratch.
// One answer for the list and for the reasons of a branch. Pure.
import type { Side } from "../types.js";
import type { PageDiff } from "./types.js";

/**
 * What the agent says of the screen its steps end on, by the diff: `new` — the diff adds it whole, `changed` — base has it, whatever
 * became of what is on it (a filter, a default, other data). Two pages alone cannot tell a list narrowed to nothing from a new screen.
 */
export const SCREEN_SAID = ["new", "changed"] as const;
export type ScreenSaid = (typeof SCREEN_SAID)[number];

/**
 * The version whose page the other one has not; null — both have it, or it is not known yet. `beyond` — the branch went on from
 * something it added, where base could not follow. `said` — the agent's word for this screen: how much of the two pages is alike
 * decides nothing then. A page a version answered it has not stays alone whatever is said.
 */
export function loneSide(
  diff: Pick<PageDiff, "state" | "gone">,
  beyond: boolean,
  said?: ScreenSaid,
): Side | null {
  if (diff.state === "new-page") return "branch";
  if (diff.gone) return "base";
  if (said === "changed") return null;
  if (said === "new") return beyond || diff.state === "rewritten" ? "branch" : null;
  // A screen behind what the branch added, with next to nothing of base's. A page both came to by one way is base's, rewritten.
  return beyond && diff.state === "rewritten" ? "branch" : null;
}
