// What the
// screen already knows that makes a merge fail — so the dialog says it before the press and offers no merge, and the head
// does not say «ready to merge». A pure function of what the keeper told (the review's remembered refusal, the pair's
// `behind`, its snapshot), so its table runs in node (merge-block.test.ts). The merge's own refusal is the server's
// (src/review/merge.ts) and is not changed: this only reads the same facts earlier.
import type { Pair } from "../../../../types.js";

/**
 * Why a merge cannot pass: a conflict with main (its files), a review of uncommitted changes, or the branch began on another
 * one's work that is not in main yet.
 */
export type MergeBlock =
  | { kind: "earlier"; from: string }
  | { kind: "conflict"; main: string; files: string[] }
  | { kind: "uncommitted" };

/** What is known: the conflict the last merge stopped on, the pair's own knowledge of main and of a snapshot. */
export interface MergeKnowledge {
  /** `ReviewFile.conflict`: the refusal the review remembers; absent or no files — none. */
  remembered?: { main: string; files: string[] } | undefined;
  behind?: Pair["behind"] | undefined;
  snapshot?: Pair["snapshot"] | undefined;
  start?: Pair["start"] | undefined;
}

/**
 * The reason a merge now would fail, as far as the screen knows; null — nothing known (the merge may still refuse by what
 * only the server sees). The branch this one began on comes first: nothing done here lets the merge pass before that one is
 * merged. Then a snapshot of uncommitted work: the merge refuses it before it looks at main. A
 * conflict: the remembered refusal, else the pair's knowledge that a merge of the branch into main would conflict (main
 * moved before the review started: `behind.conflict`; after: `behind.main.conflicts`).
 */
export function mergeBlockOf(k: MergeKnowledge): MergeBlock | null {
  if (k.start) return { kind: "earlier", from: k.start.from };
  if (k.snapshot) return { kind: "uncommitted" };
  if (k.remembered?.files.length) return { kind: "conflict", ...k.remembered };
  if (k.behind?.conflict?.files.length) return { kind: "conflict", ...k.behind.conflict };
  const files = k.behind?.main?.conflicts;
  if (files?.length) return { kind: "conflict", main: k.behind?.main?.name ?? "main", files };
  return null;
}
