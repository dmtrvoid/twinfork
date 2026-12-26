// What of a reworked element the chosen edit made, as places on the page: the nodes its own lines are about. The lens shows
// that place instead of the whole element, and the page rings it alone. Pure.
import { SIDES, type Side } from "../types.js";
import type { Rect, SnapNode } from "./protocol.js";
import type { DiffItem, ExplainLine, ItemKind } from "./types.js";

/** The nodes an edit made, per version: in every element folded ×N (`all`), and in the one the lens shows (`inside`). */
export interface EditPart {
  /** Only came — base has nothing of it; only left; else it is in both. */
  kind: "added" | "removed" | "changed";
  all: Record<Side, number[]>;
  inside: Record<Side, number[]>;
}

/** The part as the screen reads it: whose it is, what it says, how large it is in each version (null — not there). */
export interface PartView {
  uid: string;
  /** The edit it is of. */
  edit: string;
  kind: EditPart["kind"];
  /** Its own name, and its kind for the tile. */
  label: string;
  tile: ItemKind;
  /** The edit's own lines of the element, one after another: in every element folded with it. */
  said: string;
  /** The changes inside the element that are it (`DiffItem.id`). */
  changes: string[];
  boxes: Record<Side, { w: number; h: number } | null>;
}

const drawn = (n: SnapNode | undefined): n is SnapNode => !!n && n.rect.w > 0 && n.rect.h > 0;

/** Whether node `i` is inside `root`, not `root` itself. */
export function isInside(nodes: readonly SnapNode[], i: number, root: number): boolean {
  for (let p = nodes[i]?.parent ?? -1; p >= root; p = nodes[p]?.parent ?? -1)
    if (p === root) return true;
  return false;
}

/**
 * The nodes the edit's own `lines` are about. Null — the edit is about the element itself (its frame, its size), a line does not say
 * where it is, or no version draws any of it in the element the lens shows (`root`): then the whole element is what there is to show.
 */
export function editPart(
  item: DiffItem,
  lines: readonly ExplainLine[],
  nodes: Record<Side, readonly SnapNode[]>,
  root: Record<Side, number>,
): EditPart | null {
  if (!lines.length || lines.some((l) => !l.at)) return null;
  const pick = (side: Side) => {
    const own = new Set([root[side], ...(item.repeat?.[side] ?? [])]);
    const at = [...new Set(lines.flatMap((l) => l.at?.[side] ?? []))];
    return at.some((i) => own.has(i)) ? null : at.filter((i) => drawn(nodes[side][i]));
  };
  const [base, branch] = [pick("base"), pick("branch")];
  if (!base || !branch) return null;
  const all = { base, branch };
  const inside = {
    base: base.filter((i) => isInside(nodes.base, i, root.base)),
    branch: branch.filter((i) => isInside(nodes.branch, i, root.branch)),
  };
  if (SIDES.every((side) => !inside[side].length)) return null;
  const kind = !inside.base.length ? "added" : !inside.branch.length ? "removed" : "changed";
  return { kind, all, inside };
}

/** The changes inside `item` that stand at the part's nodes, or in them. */
export const changesOf = (
  item: DiffItem,
  part: EditPart,
  nodes: Record<Side, readonly SnapNode[]>,
): DiffItem[] =>
  (item.children ?? []).filter((c) =>
    SIDES.some((side) => {
      const i = c[side];
      return (
        i !== undefined &&
        part.inside[side].some((root) => root === i || isInside(nodes[side], i, root))
      );
    }),
  );

/** The box round the nodes, in the window the snapshot was taken in; null — none is drawn. */
export function boxOf(nodes: readonly SnapNode[], at: readonly number[]): Rect | null {
  const rects = at.flatMap((i) => (drawn(nodes[i]) ? [(nodes[i] as SnapNode).rect] : []));
  if (!rects.length) return null;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    w: Math.max(...rects.map((r) => r.x + r.w)) - x,
    h: Math.max(...rects.map((r) => r.y + r.h)) - y,
  };
}
