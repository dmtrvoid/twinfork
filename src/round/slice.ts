// What a round brought, item by item — the «Round N» tab. Pure and browser-safe: the review's round marks (`firstIn`, `changedIn`, `gone`) and the
// round's code the branch map read (`BranchMap.round`, round/touched.ts) → the kind of each item in the round, and the accepts «↶ Undo K» takes.

import { verdictOf } from "../review/thread.js";
import type { ReviewItem } from "../review/types.js";
import type { RoundCode } from "./touched.js";

/**
 * The tab's sections: changed on screen; code touched · same on screen (precise); only a file of its page changed
 * (folded, never undone in bulk); new; gone.
 */
export type RoundKind = "changed" | "code" | "page" | "new" | "gone";

/**
 * How an item of the round is drawn on the page (frame pa): its tag at the number, and its frame in the kind's colour —
 * the page's own kinds: amber changed, blue (moved's) for code, green (added's) for new.
 */
export const roundLook = (
  kind: RoundKind,
): { round: RoundKind; kind?: "changed" | "moved" | "added" } => {
  const tone = PAGE_KIND[kind];
  return tone ? { round: kind, kind: tone } : { round: kind };
};

const PAGE_KIND: Record<RoundKind, "changed" | "moved" | "added" | undefined> = {
  changed: "changed",
  code: "moved",
  page: undefined,
  new: "added",
  gone: undefined,
};

/** The sections in the tab's order. */
export const ROUND_KINDS: readonly RoundKind[] = ["changed", "code", "page", "new", "gone"];

/** A kind with something to decide: all but «gone» (told, never counted, never a stop of J / K). */
export const toDecide = (kind: RoundKind): boolean => kind !== "gone";

export interface RoundSlice {
  /** The round (2, 3, …). */
  n: number;
  /** Item id → its kind in the round; an item the round brought nothing to is not here. */
  kinds: Map<string, RoundKind>;
  /** The round's code (its commits, what it touched, the shared files); absent — not read yet for this round. */
  code?: RoundCode;
}

/**
 * The kind of an item in round `n`: gone in it, first seen in it, its look changed in it — else what the round's code
 * touched of it. A file of the branch is judged by its look alone (its accept stands on its changed lines).
 */
export function roundKindOf(item: ReviewItem, n: number, code?: RoundCode): RoundKind | undefined {
  if (item.gone === n) return "gone";
  if (item.gone !== undefined) return undefined;
  if (item.firstIn === n) return "new";
  if (item.changedIn === n) return "changed";
  const touch = code?.n === n ? code.touched[item.id] : undefined;
  if (!touch) return undefined;
  return touch.how === "precise" ? "code" : "page";
}

/** The round on screen as the tab reads it; null — round 1 (there is no round before it to compare with). */
export function roundSlice(
  items: Iterable<ReviewItem>,
  n: number,
  code?: RoundCode,
): RoundSlice | null {
  if (n < 2) return null;
  const kinds = new Map<string, RoundKind>();
  for (const i of items) {
    const kind = roundKindOf(i, n, code);
    if (kind) kinds.set(i.id, kind);
  }
  return { n, kinds, ...(code?.n === n ? { code } : {}) };
}

/**
 * What «↶ Undo K» takes back: the accepts the round's code touched precisely that still stand. An accept the round
 * changed on screen has come off by itself, or (an edit whose own lines are the same) stands (its accept is of its lines); one
 * only a file of its page touched is the person's to judge, one by one.
 */
export function undoableIn(
  slice: RoundSlice | null,
  byId: ReadonlyMap<string, ReviewItem>,
): string[] {
  if (!slice) return [];
  return [...slice.kinds].flatMap(([id, kind]) => {
    const item = byId.get(id);
    return kind === "code" && item && verdictOf(item) === "accepted" ? [id] : [];
  });
}
