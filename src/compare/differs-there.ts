// Whether the versions differ where a change is looked at. «Shown» is said of a change the person can tell the versions apart by: that
// its steps were done and its place is on the page says nothing of that — a page both versions have is there in both. Pure.

import { SIDES } from "../types.js";
import { type CodeOf, shares } from "./change-numbers.js";
import type { EditIndex } from "./edit-rows.js";
import type { Entry } from "./list.js";
import type { At, Nodes } from "./parts-here.js";
import type { SnapNode } from "./protocol.js";
import type { DiffItem, PageDiff } from "./types.js";

/**
 * Whose a difference is, of the change asked for: `own` — an edit of it made it, or may have; `others` — only edits that are the point
 * of other changes did, for sure; `unknown` — nobody can say.
 */
export type Whose = "own" | "others" | "unknown";

export function whoseIs(e: Entry, code: CodeOf | undefined, index: EditIndex | null): Whose {
  const of = index?.of.get(e.uid);
  if (!code || !of?.length) return "unknown";
  const edits = index?.edits.flatMap(({ id, subject }) =>
    subject.kind === "edit" && of.includes(id) ? [subject] : [],
  );
  if (!edits?.length) return "unknown";
  const by = (pieces: CodeOf["own"]) => (s: (typeof edits)[number]) =>
    s.parts.some((line) => pieces.some((p) => shares(line, p)));
  if (edits.some(by(code.own))) return "own";
  const sure = (s: (typeof edits)[number]) =>
    !s.maybe.includes(e.uid) && !s.byDefault?.includes(e.uid);
  return edits.every((s) => sure(s) && by(code.others)(s)) ? "others" : "unknown";
}

/**
 * The two pages differ as a whole, wherever one looks: a page one version alone has, a rewritten one, one that a version alone did not
 * draw. The same error in both, a sign-in that failed, neither drawn — there they are alike.
 */
export const apartAsWhole = ({ state, notDrawn }: Pick<PageDiff, "state" | "notDrawn">): boolean =>
  state === "new-page" ||
  state === "rewritten" ||
  (state === "not-drawn" && !(notDrawn?.base && notDrawn.branch));

/** A difference on screen: its elements in the two snapshots, and whose it is. */
export interface Here {
  item: DiffItem;
  whose: Whose;
}

/** What the page draws by itself: the comparison reads none of it, and the person's eyes are all there is. */
const UNREAD_TAGS = new Set(["canvas", "iframe"]);

/** `i` stands inside `of`. */
export function inside(i: number, of: number, nodes: readonly SnapNode[]): boolean {
  let p = nodes[i]?.parent ?? -1;
  while (p > of) p = nodes[p]?.parent ?? -1;
  return p === of;
}

const leaves = (item: DiffItem): DiffItem[] =>
  item.children?.length ? [item, ...item.children.flatMap(leaves)] : [item];

/** Kinds of a difference that are of the element whole: what stands in it is told by them too. */
const OF_THE_WHOLE = new Set<DiffItem["kind"]>(["added", "removed", "reworked"]);

/**
 * Whether the versions differ at the place `at`: one of them does not draw it, or a difference is of it, stands in it, or is of the
 * block it stands in. One difference another change made for sure says nothing of this one; a line's own look (`changed`) round the
 * place — only when this very change made it: a page's frame that differs is no showing of what stands in it.
 */
export function differsThere(at: At, nodes: Nodes, here: readonly Here[]): boolean {
  const on = SIDES.filter((side) => at[side] !== undefined);
  if (on.length === 1) return true;
  return on.some((side) => {
    const [place, all] = [at[side], nodes[side]];
    if (place === undefined || !all) return false;
    const unread = (n: SnapNode) =>
      n.visible && UNREAD_TAGS.has(n.tag) && (n.i === place || inside(n.i, place, all));
    if (all.some(unread)) return true;
    return here.some(({ item, whose }) => {
      // Of a block with several differences in it nobody can say that none is this change's.
      if (whose === "others" && item.kind !== "reworked") return false;
      return leaves(item).some((x) =>
        [x[side], ...(x.repeat?.[side] ?? []), ...(x.repeat?.fills?.[side] ?? [])].some((i) => {
          if (i === undefined) return false;
          if (i === place || inside(i, place, all)) return true;
          return (OF_THE_WHOLE.has(x.kind) || whose === "own") && inside(place, i, all);
        }),
      );
    });
  });
}
