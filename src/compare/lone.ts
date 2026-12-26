// The page one version has whole and the other has nothing of: it is looked at alone, there is nothing to set beside it. Everything
// else stands side by side — an element added or removed, a dialog behind a new button, the same page rewritten from scratch.
// One answer for the list and for the reasons of a branch. Pure.
import type { Side } from "../types.js";
import type { PageDiff } from "./types.js";

/**
 * The version whose page the other one has not; null — both have it, or it is not known yet. `beyond` — the branch went on from
 * something it added, where base could not follow.
 */
export function loneSide(diff: Pick<PageDiff, "state" | "gone">, beyond: boolean): Side | null {
  if (diff.state === "new-page") return "branch";
  if (diff.gone) return "base";
  // A screen behind what the branch added, with next to nothing of base's. A page both came to by one way is base's, rewritten.
  return beyond && diff.state === "rewritten" ? "branch" : null;
}
