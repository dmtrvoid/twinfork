// The size and the place of an ordinary element: which of the
// matched elements changed them by themselves. A page that shifted is mostly a cascade — one block grew and all below
// went down, a panel narrowed and all inside it narrowed — and a cascade gives no item, only its cause does:
// - a width comes from above: a box that keeps to its parent's width follows it, the outermost box says it;
// - a height comes from below: a box that keeps hugging what is inside it follows that, the element that grew says it;
// - a place is the place among the neighbours: an element that keeps its relation to an earlier neighbour or to its
//   parent's edge follows them, one a later neighbour grew against gave way to it, the first one that did neither says it;
// - blocks put side by side that stood one under another take new places and widths together: their parent says it.
// What changed in the content (a text, an element added, moved or removed) explains the geometry around it: that
// change is its own item already. `compared.ts` cannot hold this: it sees one element at a time; here are the trees and
// the pairs. The agent only measures (`SnapNode.place`), and the fingerprint only has to notice.
import { hasMask } from "../text/normalize.js";
import {
  GEOMETRY_PLACE_MIN_PX,
  GEOMETRY_SIZE_MIN_PX,
  GEOMETRY_SIZE_MIN_SHARE,
  GEOMETRY_SMALL_MAX_PX,
  GEOMETRY_SMALL_MIN_PX,
  GEOMETRY_SMALL_MIN_SHARE,
  OWN_CODE_MIN_PX,
} from "../text/rules.js";
import { layoutChanged } from "./compared.js";
import { fieldWords, noun } from "./labels.js";
import type { GeometryKind, SnapNode } from "./protocol.js";
import type { FieldChange } from "./types.js";

/** What of a tree the rule reads (`diff.ts` has more). */
export interface Laid {
  n: SnapNode[];
}

/** An element's own change of size or place: its item's kind, the line under its name and the changes. */
export interface OwnGeometry {
  kind: GeometryKind;
  detail: string;
  changes: FieldChange[];
}

type Axis = "x" | "y";
type Spot = { x: number; y: number };

/** The side of a box along an axis. */
const SIDE = { x: "w", y: "h" } as const;

/** Off by less than a change of place is: a relation holds. */
const holds = (a: number, b: number) => Math.abs(a - b) < GEOMETRY_PLACE_MIN_PX;

/** Moved by as much as a change of place is. */
const off = (d: number) => Math.abs(d) >= GEOMETRY_PLACE_MIN_PX;

/** How far apart two equal lengths may read: a place is in whole pixels, a box's side is not. */
const ROUNDING_PX = 1;

/** A size that changed enough: both thresholds, by the larger of the two (either way round the same). */
const sizeOff = (p: number, q: number) => {
  const d = Math.abs(p - q);
  const big = Math.max(p, q);
  // A small element (a bar, a dot, an icon) by its own finer rule: a few px are a third of it.
  if (big <= GEOMETRY_SMALL_MAX_PX)
    return d >= GEOMETRY_SMALL_MIN_PX && d >= GEOMETRY_SMALL_MIN_SHARE * big;
  return d >= GEOMETRY_SIZE_MIN_PX && d >= GEOMETRY_SIZE_MIN_SHARE * big;
};

/**
 * How finely the relations of an element are read: a cascade's thresholds, or — the branch's own code draws it
 * (`own-code.ts`) — a few px, `OWN_CODE_MIN_PX`. The causes (a neighbour that came, new content)
 * explain a place or a size at either fineness.
 */
type Fineness = {
  holds: (a: number, b: number) => boolean;
  off: (d: number) => boolean;
  sizeOff: (p: number, q: number) => boolean;
};
const CASCADE: Fineness = { holds, off, sizeOff };
const OWN_CODE: Fineness = {
  holds: (a, b) => Math.abs(a - b) < OWN_CODE_MIN_PX,
  off: (d) => Math.abs(d) >= OWN_CODE_MIN_PX,
  sizeOff: (p, q) => Math.abs(p - q) >= OWN_CODE_MIN_PX,
};

const boxed = (x: SnapNode) => x.rect.w > 0 || x.rect.h > 0;

/** In the flow of the page as the snapshot measured it: seen, with a place in its parent. */
const inFlow = (x: SnapNode) => x.visible && boxed(x) && x.place !== undefined;

/** One matched element in its holder's flow: both versions' nodes and places in the holder's box. */
interface Member {
  a: number;
  b: number;
  x: SnapNode;
  y: SnapNode;
  at: Spot;
  to: Spot;
}

const grown = (m: Member, axis: Axis) => m.y.rect[SIDE[axis]] - m.x.rect[SIDE[axis]];

/** The elements of one matched ancestor (their holder), through what has no pair in between, in the order of the page. */
interface Flow {
  pa: number;
  /** The holder's boxes, base and branch. */
  PA: SnapNode;
  PB: SnapNode;
  /** How much the holder's box grew. */
  dP: Spot;
  /** Its own words changed: the elements among them stand where the words now end. */
  words: boolean;
  /** The branch's own code draws the holder: how far apart its elements stand is said there. */
  own: boolean;
  members: Member[];
}

/** A box in its holder's flow: its spot in the holder's box and its sides. */
interface Box {
  at: Spot;
  w: number;
  h: number;
}

/** The trees, and what changed in the content (base indexes). */
interface Causes {
  A: Laid;
  B: Laid;
  /** The element and everything around it up to the root: a text, a value, an element that came or left inside. */
  content: Set<number>;
  /** A holder something entered or left: all its flow gave way to it. */
  shaken: Set<number>;
  /**
   * What entered (`came`, branch boxes) or left (`left`, base boxes) a shaken holder's flow, by the holder (base index):
   * the outermost new or gone boxes only (the room a neighbour takes explains its row, no more).
   */
  came: Map<number, Box[]>;
  left: Map<number, Box[]>;
}

/** The nearest matched ancestor. */
export function nearest(t: Laid, i: number, map: ReadonlyMap<number, number>): number {
  for (let p = (t.n[i] as SnapNode).parent; p >= 0; p = (t.n[p] as SnapNode).parent)
    if (map.has(p)) return p;
  return -1;
}

/** The element's spot in its holder's box, through what has no pair in between; null — not known. */
function spotIn(t: Laid, i: number, holder: number): Spot | null {
  const out = { x: 0, y: 0 };
  for (let c = i; c !== holder && c >= 0; c = (t.n[c] as SnapNode).parent) {
    const n = t.n[c] as SnapNode;
    if (n.place) {
      out.x += n.place.x;
      out.y += n.place.y;
    } else if (boxed(n)) return null; // pinned: it rides the scroll
  }
  return out;
}

/** The box an element's `place` is measured from: a box of no size (display: contents) passes it on. */
function boxOf(t: Laid, i: number): SnapNode {
  let n = t.n[i] as SnapNode;
  while (!boxed(n) && n.parent >= 0) n = t.n[n.parent] as SnapNode;
  return n;
}

/** The attributes and states of a pair: the content as the page says it, without what a stylesheet alone can change. */
function sameValues(x: SnapNode, y: SnapNode): boolean {
  const same = (p: Record<string, string> = {}, q: Record<string, string> = {}) => {
    for (const k of new Set([...Object.keys(p), ...Object.keys(q)]))
      if (p[k] !== q[k]) return false;
    return true;
  };
  return same(x.attrs, y.attrs) && same(x.state, y.state);
}

/** Which nodes have a matched node inside them or are one. */
function holdsMatched(t: Laid, map: ReadonlyMap<number, number>): boolean[] {
  const has = t.n.map(() => false);
  for (let i = t.n.length - 1; i >= 0; i--) {
    const p = (t.n[i] as SnapNode).parent;
    if (map.has(i)) has[i] = true;
    if (p >= 0 && has[i]) has[p] = true;
  }
  return has;
}

/** Whether the branch's own code draws the element (its base and branch index). */
type OwnBy = (a: number, b: number) => boolean;

/** Reads the trees once: every holder's flow, and what changed in the content. */
function flowsOf(
  A: Laid,
  B: Laid,
  b2r: ReadonlyMap<number, number>,
  r2b: ReadonlyMap<number, number>,
  moved: ReadonlySet<number>,
  own: OwnBy | undefined,
): { flows: Flow[]; causes: Causes } {
  const content = new Set<number>();
  const mark = (a: number) => {
    for (let p = a; p >= 0 && !content.has(p); p = (A.n[p] as SnapNode).parent) content.add(p);
  };
  const shaken = new Set<number>();
  const shake = (a: number) => {
    if (a < 0) return;
    shaken.add(a);
    mark(a);
  };

  // What only one version has. A wrapper with matched elements inside it is no new content, what they are in is.
  const came = new Map<number, Box[]>();
  const left = new Map<number, Box[]>();
  /** The box of node `i` in its holder `h` (keyed `key`, base), if it is the outermost of what only `t` has. */
  const keep = (
    into: Map<number, Box[]>,
    t: Laid,
    held: boolean[],
    i: number,
    h: number,
    key: number,
  ) => {
    const x = t.n[i] as SnapNode;
    if (key < 0 || x.parent < 0 || !held[x.parent]) return;
    const at = spotIn(t, i, h);
    if (at) pushBox(into, key, { at, w: x.rect.w, h: x.rect.h });
  };
  const inA = holdsMatched(A, b2r);
  A.n.forEach((x, i) => {
    if (inA[i] || !inFlow(x)) return;
    const pa = nearest(A, i, b2r);
    shake(pa);
    keep(left, A, inA, i, pa, pa);
  });
  const inB = holdsMatched(B, r2b);
  B.n.forEach((y, i) => {
    if (inB[i] || !inFlow(y)) return;
    const pb = nearest(B, i, r2b);
    const pa = r2b.get(pb) ?? -1;
    shake(pa);
    keep(came, B, inB, i, pb, pa);
  });

  const members = new Map<number, Member[]>();
  for (const a of [...b2r.keys()].sort((p, q) => p - q)) {
    const b = b2r.get(a) as number;
    const x = A.n[a] as SnapNode;
    const y = B.n[b] as SnapNode;
    // Masked words are the same to compare, not to lay out: an id that wraps otherwise explains the box around it.
    const wrapped =
      hasMask(x.text) &&
      (Math.abs(x.rect.w - y.rect.w) > ROUNDING_PX || Math.abs(x.rect.h - y.rect.h) > ROUNDING_PX);
    if (x.text !== y.text || x.tail !== y.tail || !sameValues(x, y) || wrapped) mark(a);
    const pa = nearest(A, a, b2r);
    const pb = nearest(B, b, r2b);
    if (moved.has(a)) {
      shake(pa);
      shake(r2b.get(pb) ?? -1);
      continue;
    }
    if (pa < 0 || b2r.get(pa) !== pb) continue;
    if (inFlow(x) !== inFlow(y)) {
      shake(pa);
      continue;
    }
    if (!inFlow(x)) continue;
    const at = spotIn(A, a, pa);
    const to = spotIn(B, b, pb);
    if (!at || !to) continue;
    const list = members.get(pa);
    if (list) list.push({ a, b, x, y, at, to });
    else members.set(pa, [{ a, b, x, y, at, to }]);
  }

  const flows = [...members].map(([pa, list]): Flow => {
    const pb = b2r.get(pa) as number;
    const PA = boxOf(A, pa);
    const PB = boxOf(B, pb);
    return {
      pa,
      PA,
      PB,
      dP: { x: PB.rect.w - PA.rect.w, y: PB.rect.h - PA.rect.h },
      words: (A.n[pa] as SnapNode).text !== (B.n[pb] as SnapNode).text,
      own: own?.(pa, pb) === true,
      members: list,
    };
  });
  return { flows, causes: { A, B, content, shaken, came, left } };
}

function pushBox(map: Map<number, Box[]>, key: number, box: Box) {
  const list = map.get(key);
  if (list) list.push(box);
  else map.set(key, [box]);
}

/** Two boxes on one line along x: they overlap across it. */
const oneLine = (p: Box, q: Box) => p.at.y < q.at.y + q.h && q.at.y < p.at.y + p.h;

/** What came into or left the element's line: where it stood (its version's x), its width — negative for one that left. */
interface Room {
  x: number;
  w: number;
}

/**
 * The neighbours that came into or left the line the element stands on in its
 * holder; empty — nothing came or left on its line (the old rule holds then: a holder shaken elsewhere moves its flow as
 * a whole).
 */
function roomsOn(n: Member, f: Flow, c: Causes): Room[] {
  const came = c.came.get(f.pa) ?? [];
  const left = c.left.get(f.pa) ?? [];
  if (!came.length && !left.length) return [];
  const branch = { at: n.to, w: n.y.rect.w, h: n.y.rect.h };
  const base = { at: n.at, w: n.x.rect.w, h: n.x.rect.h };
  return [
    ...came.filter((b) => oneLine(b, branch)).map((b) => ({ x: b.at.x, w: b.w })),
    ...left.filter((b) => oneLine(b, base)).map((b) => ({ x: b.at.x, w: -b.w })),
  ];
}

/**
 * The room of each that came, or left, on its side: its width and a gap of the row (less than a change of place). The
 * snapshot does not have the row's gap; a gap a change of place is wide reads as the element's own.
 */
const roomOf = (rooms: readonly Room[], came: boolean): number =>
  rooms.reduce(
    (sum, r) => (r.w > 0 === came ? sum + Math.abs(r.w) + GEOMETRY_PLACE_MIN_PX : sum),
    0,
  );

/** How far the rooms move what stands beyond them, as a span [lo, hi]: each one's width, and its gap at most. */
function span(rooms: readonly Room[]): [number, number] {
  let lo = 0;
  let hi = 0;
  for (const r of rooms) {
    lo += r.w > 0 ? r.w : r.w - GEOMETRY_PLACE_MIN_PX;
    hi += r.w > 0 ? r.w + GEOMETRY_PLACE_MIN_PX : r.w;
  }
  return [lo, hi];
}

/** It stays on its line: not wrapped onto another one (a reflow moves it as a whole, the old rule). */
const staysOnLine = (n: Member) => !off(n.to.y - n.at.y);

/** On one line along an axis: their boxes overlap across it, in the branch. */
function sameLine(o: Member, n: Member, axis: Axis): boolean {
  const across = axis === "x" ? "y" : "x";
  const side = SIDE[across];
  return (
    o.to[across] < n.to[across] + n.y.rect[side] && n.to[across] < o.to[across] + o.y.rect[side]
  );
}

/** What took the room of the element: a neighbour on its line grown by at least as much, the other way. */
const tookIt = (o: Member, n: Member, axis: Axis) =>
  sameLine(o, n, axis) &&
  grown(o, axis) * grown(n, axis) < 0 &&
  Math.abs(grown(n, axis)) <= Math.abs(grown(o, axis)) + ROUNDING_PX;

/** A column takes the width of its widest cell: a cell follows what changed in any row of its table. */
function tableChanged(n: Member, c: Causes): boolean {
  if (n.x.role !== "cell" && n.x.role !== "columnheader") return false;
  for (let p = n.x.parent; p >= 0; p = (c.A.n[p] as SnapNode).parent) {
    const role = (c.A.n[p] as SnapNode).role;
    if (role === "table" || role === "grid") return c.content.has(p);
  }
  return false;
}

/**
 * A width follows the content, a neighbour that came or left, the parent's width, a neighbour that took it. An earlier
 * neighbour takes it whatever made it grow; a later one only with new content — else two columns a stylesheet set anew
 * would excuse each other and both be silent.
 */
function widthFollows(n: Member, k: number, f: Flow, c: Causes, t = CASCADE): boolean {
  if (c.content.has(n.a) || tableChanged(n, c)) return true;
  const dw = grown(n, "x");
  if (c.shaken.has(f.pa) && neighbourWidth(n, dw, f, c)) return true;
  if (t.off(f.dP.x)) {
    if (t.holds(dw, f.dP.x)) return true;
    if (t.holds((n.y.rect.w / f.PB.rect.w) * f.PA.rect.w, n.x.rect.w)) return true; // the same share of it
  }
  return f.members.some((o, j) => j !== k && tookIt(o, n, "x") && (j < k || c.content.has(o.a)));
}

/**
 * A neighbour that came or left explains a width (the guest's button 52 → 162 px beside a new 22 px
 * «Me» is a change): only in a parent of the same width, on the element's line, toward the room it took (came — narrower,
 * left — wider) and by no more than that room (`roomOf`). Nothing came or left on its line, or it wrapped onto another:
 * the holder moved as a whole, as before.
 */
function neighbourWidth(n: Member, dw: number, f: Flow, c: Causes): boolean {
  if (!staysOnLine(n)) return true;
  const rooms = roomsOn(n, f, c);
  if (!rooms.length) return true;
  if (off(f.dP.x)) return false;
  // What came squeezes it by no more than the room it took; what left lets it widen by no more than the room it gave.
  return dw >= -roomOf(rooms, true) - ROUNDING_PX && dw <= roomOf(rooms, false) + ROUNDING_PX;
}

/** Keeps hugging what is inside it: as far from its children's far edge as before. */
function hugs(n: Member, c: Causes): boolean {
  const pad = (t: Laid, i: number) => {
    const self = t.n[i] as SnapNode;
    let far = Number.NEGATIVE_INFINITY;
    // In preorder a node's descendants follow it, and the first node outside its subtree has a parent before it.
    for (let k = i + 1; k < t.n.length; k++) {
      const x = t.n[k] as SnapNode;
      if (x.parent < i) break;
      if (x.parent === i && inFlow(x)) far = Math.max(far, (x.place?.y ?? 0) + x.rect.h);
    }
    return far === Number.NEGATIVE_INFINITY ? null : self.rect.h - far;
  };
  const p = pad(c.A, n.a);
  const q = pad(c.B, n.b);
  return p !== null && q !== null && holds(p, q);
}

/** A height follows the content, a neighbour that came or left, a narrower box wrapping, what is inside it, the row. */
function heightFollows(n: Member, k: number, f: Flow, c: Causes, t = CASCADE): boolean {
  if (c.content.has(n.a) || c.shaken.has(f.pa)) return true;
  const dw = grown(n, "x");
  const dh = grown(n, "y");
  if (t.off(dw) && dw * dh < 0) return true;
  if (hugs(n, c)) return true;
  // One row, the same growth: the first of them, or the one with new content, is why.
  return f.members.some(
    (o, j) =>
      j !== k && sameLine(o, n, "x") && t.holds(grown(o, "y"), dh) && (j < k || c.content.has(o.a)),
  );
}

/**
 * It gave way to later neighbours on its line, standing beyond it: they grew toward it by at least as much, whatever
 * made them grow. Moved away from those that shrank — only for new words of theirs: a stylesheet's margin of its own looks
 * just the same (the neighbour narrows to make room), and that is the element's item.
 */
function gaveWay(n: Member, axis: Axis, k: number, f: Flow, c: Causes): boolean {
  const d = n.to[axis] - n.at[axis];
  let room = 0;
  for (const o of f.members.slice(k + 1)) {
    if (!sameLine(o, n, axis) || o.to[axis] < n.to[axis]) continue;
    const g = grown(o, axis);
    if (d < 0 ? g > 0 : g < 0 && c.content.has(o.a)) room += Math.abs(g);
  }
  return Math.abs(d) <= room + ROUNDING_PX;
}

/**
 * The room between the element and its nearest earlier neighbour on its line along the axis — the one that stands before
 * it in both versions — opened by as much as a change of place; or closed so in a holder the branch's own code draws. By
 * geometry alone a room that closed is not told: an element that grew toward its neighbour keeping its far edge (a
 * right-aligned button wider by its words) looks just the same. With nothing new inside it, the holder's code closed it.
 */
function gapChanged(n: Member, axis: Axis, k: number, f: Flow, c: Causes, t: Fineness): boolean {
  const side = SIDE[axis];
  const o = f.members
    .slice(0, k)
    .filter(
      (m) =>
        sameLine(m, n, axis) &&
        m.at[axis] + m.x.rect[side] <= n.at[axis] + ROUNDING_PX &&
        m.to[axis] + m.y.rect[side] <= n.to[axis] + ROUNDING_PX,
    )
    .at(-1);
  if (!o) return false;
  const was = n.at[axis] - o.at[axis] - o.x.rect[side];
  const now = n.to[axis] - o.to[axis] - o.y.rect[side];
  return t.off(now - was) && (now > was || (f.own && !c.content.has(n.a)));
}

/**
 * A place on an axis follows a neighbour that came or left, words before it, a reflow, the parent's edge, an earlier
 * neighbour, a later one it gave way to.
 */
function placeFollows(n: Member, axis: Axis, k: number, f: Flow, c: Causes, t = CASCADE): boolean {
  // A parent that changed its width reflows what is in it — at a cascade's threshold whatever the fineness: a few px of
  // rounding is no reflow, and must not explain the own code's few px away.
  if (f.words || off(f.dP.x)) return true;
  if (c.shaken.has(f.pa) && neighbourPlace(n, axis, k, f, c)) return true;
  // Something entered or left its own flow: a first child's margin now collapses through it, or no longer does.
  if (c.shaken.has(n.a)) return true;
  const side = SIDE[axis];
  const d = n.to[axis] - n.at[axis];
  const dp = f.dP[axis];
  const [pa, pb] = [f.PA.rect[side], f.PB.rect[side]];
  const [w0, w1] = [n.x.rect[side], n.y.rect[side]];
  // The parent's padding: its first child, in a parent that grew by more and says so itself.
  if (k === 0 && d * dp > 0 && Math.abs(d) <= Math.abs(dp) && t.sizeOff(pa, pb)) return true;
  // The gap before it changed: an element stretched to the far edge keeps that edge — the parent's and its neighbours' —
  // whatever pushed its near edge, so only its near edge says why it moved (80 px inside a window).
  const near = gapChanged(n, axis, k, f, c, t);
  // The far edge or the middle of the parent. Of a parent that grew it says nothing: a hugging one keeps to its last
  // child whatever moved it.
  if ((axis === "x" || !t.off(dp)) && !near) {
    if (t.holds(pb - n.to[axis] - w1, pa - n.at[axis] - w0)) return true;
    if (t.holds(n.to[axis] + (w1 - pb) / 2, n.at[axis] + (w0 - pa) / 2)) return true;
  }
  const follows = f.members.slice(0, k).some((o) => {
    const [s0, s1] = [o.x.rect[side], o.y.rect[side]];
    const now = n.to[axis] - o.to[axis];
    const was = n.at[axis] - o.at[axis];
    return (
      t.holds(now, was) || // the same near edge
      t.holds(now - s1, was - s0) || // right after it
      (!near && t.holds(now + w1 - s1, was + w0 - s0)) || // the same far edge
      (!near && t.holds(now + (w1 - s1) / 2, was + (w0 - s0) / 2)) // the same middle
    );
  });
  return follows || gaveWay(n, axis, k, f, c);
}

/**
 * A neighbour that came or left explains a place (the same narrowing as `neighbourWidth`): along its
 * line, by the room of what came or left before it (`span`: the position «Mon» 30 px right of a new 22 px «Me» and its
 * 8 px gap). Down the page, off its line, or with nothing come or gone on its line: the holder moved as a whole, as before.
 * Not explained here — the other relations may still explain it (its parent's edge, an earlier neighbour).
 */
function neighbourPlace(n: Member, axis: Axis, k: number, f: Flow, c: Causes): boolean {
  if (axis === "y" || !staysOnLine(n)) return true;
  const rooms = roomsOn(n, f, c);
  if (!rooms.length) return true;
  // It keeps to its nearest neighbour before it on its line (where that one's far edge went), and the room of what came
  // or left between them moves it on: «Sign out» after a longer «You are signed in as …» and a new «Change password».
  // No such neighbour: the start of the line.
  const o = f.members
    .slice(0, k)
    .filter((m) => sameLine(m, n, "x") && m.to.x < n.to.x)
    .at(-1);
  const far = o ? o.to.x + o.y.rect.w - (o.at.x + o.x.rect.w) : 0;
  const between = rooms.filter((r) =>
    r.w > 0 ? r.x < n.to.x && (!o || r.x > o.to.x) : r.x < n.at.x && (!o || r.x > o.at.x),
  );
  const [lo, hi] = span(between);
  const d = n.to.x - n.at.x - far;
  return d >= lo - ROUNDING_PX && d <= hi + ROUNDING_PX;
}

const sized = (name: "width" | "height", p: number, q: number): FieldChange => ({
  field: "size",
  name,
  before: `${Math.round(p)}`,
  after: `${Math.round(q)}`,
});

const placed = (name: Axis, m: Member): FieldChange => ({
  field: "place",
  name,
  before: `${m.at[name]}`,
  after: `${m.to[name]}`,
});

/** «960 → 193 px wide · 33 → 64 px tall», «16 px down»: what changed of one field, in the dictionary's words. */
const lines = (changes: FieldChange[], field: FieldChange["field"]) =>
  changes
    .filter((c) => c.field === field)
    .map((c) => fieldWords(c).line)
    .join(" · ");

/** Which side of `o` the box stands on; null — they overlap. */
export function besideOf(at: Spot, self: SnapNode, oat: Spot, o: SnapNode): string | null {
  if (at.y >= oat.y + o.rect.h) return "below";
  if (at.y + self.rect.h <= oat.y) return "above";
  if (at.x >= oat.x + o.rect.w) return "right of";
  if (at.x + self.rect.w <= oat.x) return "left of";
  return null;
}

/** «right of the heading»: said only when the side of its neighbour is another one than it was. */
function sideChanged(m: Member, o: Member): string | null {
  const was = besideOf(m.at, m.x, o.at, o.x);
  const now = besideOf(m.to, m.y, o.to, o.y);
  if (!was || !now || was === now) return null;
  const name = o.y.role === "heading" ? "heading" : noun(o.y).toLowerCase();
  const word = o.y.meaningful ? name : "block";
  return `${now} the ${word}`;
}

/**
 * The elements that changed their size or place by themselves, by base index. `moved` — the elements the alignment
 * already called moved (base indexes): they and what is inside them are not read here, their neighbours follow them.
 * One element, one item: it went to another side of its neighbour — «moved»; else a size says it; else its place.
 * `own` — the element (base and branch index) is drawn by the branch's own code (`own-code.ts`): its shift or size is a
 * change from `OWN_CODE_MIN_PX`, not from the thresholds of a cascade.
 */
/** A box that ends before the page begins: nothing of it can be scrolled into view. */
const offPage = (r: { x: number; y: number; w: number; h: number }) =>
  r.y + r.h <= 0 || r.x + r.w <= 0;

export function ownGeometry(
  A: Laid,
  B: Laid,
  b2r: ReadonlyMap<number, number>,
  r2b: ReadonlyMap<number, number>,
  moved: ReadonlySet<number>,
  own?: OwnBy,
): Map<number, OwnGeometry> {
  const { flows, causes } = flowsOf(A, B, b2r, r2b, moved, own);
  const carried = (a: number) => {
    for (let p = a; p >= 0; p = (A.n[p] as SnapNode).parent) if (moved.has(p)) return true;
    return false;
  };
  const out = new Map<number, OwnGeometry>();
  for (const f of flows) {
    if (carried(f.pa)) continue;
    const relaid = layoutChanged(f.PA, f.PB);
    f.members.forEach((m, k) => {
      if (relaid && !own?.(m.a, m.b)) return;
      // Wholly above or left of the page in both versions (a skip link kept at `top: -100%` until focused): no one sees
      // it move — a page grown below it carried it further off (bakerydemo, 2026-12-13).
      if (offPage(m.x.rect) && offPage(m.y.rect)) return;
      // On its way in one of the snapshots: what it did to its neighbours is read all the same.
      if (m.x.moving || m.y.moving) return;
      const t = own?.(m.a, m.b) === true ? OWN_CODE : CASCADE;
      const wide = t.sizeOff(m.x.rect.w, m.y.rect.w) && !widthFollows(m, k, f, causes, t);
      const tall = t.sizeOff(m.x.rect.h, m.y.rect.h) && !heightFollows(m, k, f, causes, t);
      const across = t.off(m.to.x - m.at.x) && !placeFollows(m, "x", k, f, causes, t);
      const along = t.off(m.to.y - m.at.y) && !placeFollows(m, "y", k, f, causes, t);
      if (!wide && !tall && !across && !along) return;
      const changes = [
        ...(wide ? [sized("width", m.x.rect.w, m.y.rect.w)] : []),
        ...(tall ? [sized("height", m.x.rect.h, m.y.rect.h)] : []),
        ...(across ? [placed("x", m)] : []),
        ...(along ? [placed("y", m)] : []),
      ];
      const neighbour = f.members[k - 1];
      const side = (across || along) && neighbour ? sideChanged(m, neighbour) : null;
      if (side) out.set(m.a, { kind: "shifted", detail: side, changes });
      else if (wide || tall)
        out.set(m.a, { kind: "resized", detail: lines(changes, "size"), changes });
      else out.set(m.a, { kind: "shifted", detail: lines(changes, "place"), changes });
    });
  }
  return out;
}
