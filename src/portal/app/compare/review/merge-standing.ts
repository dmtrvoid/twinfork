// Where the merge stands, as the screen says it — one answer for the head, the card, the dialog and the buttons. What the
// review itself holds is the keeper's (`Readiness.holds`, src/review/readiness.ts); here it is joined with what only the
// screen knows: the pair's code, a conflict with main, versions that do not answer, the page in front being compared. Pure,
// so its table runs in node (merge-standing.test.ts). A screen never says «ready to merge» but by `ready` of this.
import type { Readiness } from "../../../../review/types.js";
import { type Held, HOLD_WORDS } from "../../../../text/hold-words.js";
import type { MergeBlock } from "./merge-block";

/**
 * `over` — the branch's code is not what the review looked at, or the branch is merged away (review/list-ready.ts): neither
 * ready nor anything to force; `conflict`, `uncommitted`, `earlier` — the merge cannot pass (merge-block.ts); `undecided` — something
 * is left to decide; `paused` — neither version answers; `comparing` — the page in front is not compared yet;
 * `not-compared`, `untold`, `unread` — the keeper's holds once everything is accepted.
 */
export type MergeStanding =
  | "ready"
  | "over"
  | "conflict"
  | "uncommitted"
  | "earlier"
  | "undecided"
  | Held;

export interface StandingKnowledge {
  /** The keeper's; null — the review has not come yet. */
  readiness: Pick<Readiness, "holds" | "ready"> | null;
  /** The pair as the list reads it makes the merge refuse (`saysReadyToMerge`). */
  over: boolean;
  block: MergeBlock | null;
  /** Neither version answers. */
  paused: boolean;
  /** The page in front is being compared now (`comparingNow`). */
  comparing: boolean;
}

export function mergeStandingOf(k: StandingKnowledge): MergeStanding {
  // Places the screen cannot prove wait for the person too («I checked these N myself» or «Send back»): never «over».
  if (
    !k.readiness ||
    k.readiness.holds.includes("undecided") ||
    k.readiness.holds.includes("unproven")
  )
    return "undecided";
  if (k.block) return k.block.kind;
  if (k.over) return "over";
  if (k.paused) return "paused";
  if (k.comparing) return "comparing";
  if (k.readiness.holds.includes("not-compared")) return "not-compared";
  if (k.readiness.holds.includes("untold")) return "untold";
  if (k.readiness.holds.includes("unread")) return "unread";
  // Not ready and held by nothing: the keeper knows the branch is merged away before the pair's own event says it.
  return k.readiness.ready ? "ready" : "over";
}

/** Everything is accepted, and something «Merge anyway» goes past holds the merge. */
export const isHeld = (s: MergeStanding): s is Held => Object.hasOwn(HOLD_WORDS, s);

/** Everything is accepted and the merge is the person's to take — ready, or held. */
export const isDecided = (s: MergeStanding): boolean => s === "ready" || isHeld(s);
