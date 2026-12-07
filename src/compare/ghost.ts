// The ghost of base — where the
// selected element and the elements inside it stood in base, drawn over the branch as a dashed frame with the numbers of
// what moved («→ 30 px · ↔ 46 → 40»). Only for the subject of the check (`highlight.ts`): its element against the one
// it stands in, its parts against it, by at least LAYOUT_INNER_MIN_PX; what below it went down as a whole is one label
// («below ↓ 16 px»). The frame is the other version's box relative to an element both versions have (`at`), so the agent
// draws it from that element's live box, wherever the page is scrolled. Pure.
import { clip } from "../text/labels.js";
import { LAYOUT_INNER_MIN_PX } from "../text/rules.js";
import { went } from "./dimensions.js";
import type { Mark, SnapNode, Snapshot } from "./protocol.js";
import { endOf } from "./rework-words.js";
import type { DiffItem } from "./types.js";

type Box = { x: number; y: number; w: number; h: number };

/** Ghosts of the parts at most: a card that moved as a whole is said by its own frame. */
const GHOSTS_MAX = 6;

const rel = (x: SnapNode, at: SnapNode): Box => ({
  x: x.rect.x - at.rect.x,
  y: x.rect.y - at.rect.y,
  w: x.rect.w,
  h: x.rect.h,
});

const px = (n: number) => Math.round(Math.abs(n));

/** Less apart than a line of the card says: the same. */
const tiny = (p: number, q: number) => Math.abs(p - q) < LAYOUT_INNER_MIN_PX;

/** «Mon → 30 px · ↔ 46 → 40 px»: the words of an element, how far it went and what its sides became. */
function said(name: string, was: Box, now: Box): string | null {
  const parts: string[] = [];
  const dx = went(was.x, was.w, now.x, now.w);
  const dy = went(was.y, was.h, now.y, now.h);
  if (Math.abs(dx) >= LAYOUT_INNER_MIN_PX) parts.push(`${dx > 0 ? "→" : "←"} ${px(dx)} px`);
  if (Math.abs(dy) >= LAYOUT_INNER_MIN_PX) parts.push(`${dy > 0 ? "↓" : "↑"} ${px(dy)} px`);
  if (Math.abs(now.w - was.w) >= LAYOUT_INNER_MIN_PX)
    parts.push(`↔ ${Math.round(was.w)} → ${Math.round(now.w)} px`);
  if (Math.abs(now.h - was.h) >= LAYOUT_INNER_MIN_PX)
    parts.push(`↕ ${Math.round(was.h)} → ${Math.round(now.h)} px`);
  if (!parts.length) return null;
  return name ? `${clip(name, 14)} ${parts.join(" · ")}` : parts.join(" · ");
}

/** The nearest ancestor of `i` both versions have: base index → branch index. */
function holder(
  base: Snapshot,
  i: number,
  b2r: ReadonlyMap<number, number>,
): [number, number] | null {
  for (let p = (base.nodes[i] as SnapNode).parent; p >= 0; p = (base.nodes[p] as SnapNode).parent) {
    const b = b2r.get(p);
    if (b !== undefined) return [p, b];
  }
  return null;
}

/**
 * The ghost marks of the branch for the subject item: its element against its holder, the meaningful elements inside it
 * both versions have against it, and one label for what stands after it in its holder and went down as a whole. `b2r` — base → branch of every
 * element both versions have.
 */
export function ghostMarks(
  item: DiffItem,
  base: Snapshot,
  branch: Snapshot,
  b2r: ReadonlyMap<number, number>,
  /** The lens is about the element only — what went below it is not said there. */
  { below = true }: { below?: boolean } = {},
): Mark[] {
  if (item.base === undefined || item.branch === undefined) return [];
  const A = base.nodes;
  const B = branch.nodes;
  const out: Mark[] = [];
  const mark = (i: number, at: number, box: Box, label: string): Mark => ({
    i,
    kind: item.kind,
    style: "ghost",
    ghost: { at, box, label },
  });
  const ghost = (a: number, b: number, at: [number, number], name: boolean) => {
    const [x, y] = [A[a] as SnapNode, B[b] as SnapNode];
    const [pa, pb] = [A[at[0]] as SnapNode, B[at[1]] as SnapNode];
    if (!x.visible || !y.visible) return;
    const was = rel(x, pa);
    const label = said(name ? y.text || y.label || "" : "", was, rel(y, pb));
    if (label) out.push(mark(b, at[1], was, label));
  };
  const up = holder(base, item.base, b2r);
  if (up) ghost(item.base, item.branch, up, false);
  // Its parts: the meaningful elements inside it both versions have, at most GHOSTS_MAX. Parts that only went the same
  // way by the same (its content moved as a whole, a cascade) are one label on the first of them: «inside ↓ 4 px».
  const moved = new Map<string, { b: number; was: Box; now: Box; n: number }>();
  const [pa, pb] = [A[item.base] as SnapNode, B[item.branch] as SnapNode];
  let parts = 0;
  const end = endOf({ n: A }, item.base);
  for (let a = item.base + 1; a < end && parts < GHOSTS_MAX; a++) {
    const b = b2r.get(a);
    if (b === undefined) continue;
    const [x, y] = [A[a] as SnapNode, B[b] as SnapNode];
    if (!x.meaningful || !x.visible || !y.visible) continue;
    const [was, now] = [rel(x, pa), rel(y, pb)];
    if (tiny(was.w, now.w) && tiny(was.h, now.h) && !(tiny(was.x, now.x) && tiny(was.y, now.y))) {
      const key = `${Math.round(now.x - was.x)}|${Math.round(now.y - was.y)}`;
      const had = moved.get(key);
      if (had) had.n++;
      else moved.set(key, { b, was, now, n: 1 });
      continue;
    }
    const label = said(y.text || y.label || "", was, now);
    if (label) {
      out.push(mark(b, item.branch, was, label));
      parts++;
    }
  }
  for (const m of moved.values()) {
    const name = m.n > 1 ? "" : B[m.b]?.text || B[m.b]?.label || "";
    const words = said(name, m.was, m.now);
    if (words) out.push(mark(m.b, item.branch, m.was, m.n > 1 ? `inside ${words}` : words));
  }
  // Below it, in the holder it stands in: the first element both versions have that went down — one label for all.
  if (up && below) {
    const [pa, pb] = [A[up[0]] as SnapNode, B[up[1]] as SnapNode];
    for (let a = item.base + 1, end = endOf({ n: A }, up[0]); a < end; a++) {
      const x = A[a] as SnapNode;
      const b = b2r.get(a);
      if (b === undefined || x.parent !== up[0] || !x.visible) continue;
      const dy = (B[b] as SnapNode).rect.y - pb.rect.y - (x.rect.y - pa.rect.y);
      if (Math.abs(dy) < LAYOUT_INNER_MIN_PX) continue;
      out.push(mark(b, up[1], rel(x, pa), `below ${dy > 0 ? "↓" : "↑"} ${px(dy)} px`));
      break;
    }
  }
  return out;
}

/**
 * Layout by dimension lines (extended to an item that is itself resized or shifted): where the element
 * stood in base and stands in the branch, from the branch element's top left — base's box placed by the holder both versions
 * have, as its ghost is — and the holder's corner its place is measured from. None — not on both sides, hidden, or no holder in common.
 */
export function selfBoxes(
  item: DiffItem,
  base: Snapshot,
  branch: Snapshot,
  b2r: ReadonlyMap<number, number>,
): { was: Box; now: Box; origin: { x: number; y: number } } | null {
  if (item.base === undefined || item.branch === undefined) return null;
  const up = holder(base, item.base, b2r);
  const [x, y] = [base.nodes[item.base], branch.nodes[item.branch]];
  const [pa, pb] = up ? [base.nodes[up[0]], branch.nodes[up[1]]] : [];
  if (!x || !y || !pa || !pb || !x.visible || !y.visible) return null;
  const [was, now] = [rel(x, pa), rel(y, pb)];
  return {
    was: { x: was.x - now.x, y: was.y - now.y, w: was.w, h: was.h },
    now: { x: 0, y: 0, w: now.w, h: now.h },
    // the holder's corner: a drawing places the element from it
    origin: { x: -now.x, y: -now.y },
  };
}
