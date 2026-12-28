// Element-level comparison of two snapshots of the same page: base and branch.
//
// Matching never relies on position as the main signal. Identity tiers come first —
// data-testid, stable id, name, role + text — each used only when the key is unique on both
// sides. Structure fills the rest: children of matched parents are aligned around the
// already matched ones (LCS in each gap), wrappers are inferred from matched children. In rows of
// one template a text is the value of its place: one that turned up in another row is matched again
// by place (`jumpedRows`). Everything left unmatched is added or removed; matched elements are
// compared field by field, their size and place with their neighbours (`geometry.ts`), their
// order among them (`reordered`).

import { EXPLAIN } from "../text/explain-words.js";
import { idsIn } from "../text/ids.js";
import { clip, plural } from "../text/labels.js";
import { maskIds } from "../text/normalize.js";
import {
  DIALOG_ROLES,
  LCS_MAX,
  LIST_ROLES,
  LOOK_LAYOUT,
  REWORK_MAX_SIZE,
  REWORK_MIN_INNER,
  REWORK_TAGS,
  REWRITTEN_BELOW,
  REWRITTEN_MIN_ELEMENTS,
} from "../text/rules.js";
import type { Side } from "../types.js";
import { IDENTITY, TIERS } from "./anchor.js";
import {
  attrAndStateChanges,
  compareNodes,
  lookOf,
  looseSig,
  mapTexts,
  rootLookChanges,
  seenUnderBody,
  strictSig,
  testidChange,
  textsOf,
} from "./compared.js";
import { blockContent, blockWords } from "./content.js";
import { editOf, splitOff } from "./fold-edit.js";
import { cellsOf, columnOf, fieldOf, headsOf, rowNames, wordsUnder } from "./fold-names.js";
import { besideOf, nearest, ownGeometry } from "./geometry.js";
import {
  changeDetail,
  foldLabel,
  GEOMETRY_WORD,
  geometryLabel,
  isTailUnsaid,
  nameClass,
  namedLabel,
  nodeKey,
  nodeLabel,
  noun,
  orderDetail,
  valuesDifferDetail,
  valuesDifferLabel,
} from "./labels.js";
import type { OwnCode } from "./own-code.js";
import {
  isGeometryKind,
  type SnapNode,
  type Snapshot,
  type Truncated,
  type Uncompared,
} from "./protocol.js";
import { followRenames, renamedSlugs } from "./renamed-ids.js";
import { explainDetail, explainRework, groupLines } from "./rework-words.js";
import { signInGate } from "./sign-in.js";
import type { AreaGroup, DiffItem, ExplainLine, FieldChange, PageDiff } from "./types.js";

interface Tree {
  s: Snapshot;
  n: SnapNode[];
  kids: number[][];
  /** Has a meaningful element in its subtree (itself included). */
  rich: boolean[];
  /** Meaningful elements in the subtree, itself included. */
  size: number[];
  /** Alignment signatures, built once: LCS compares them in its inner loop. */
  strict: string[];
  loose: string[];
}

/** Adds to the list under a key, the list made when it is the first. */
function pushTo<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function tree(s: Snapshot): Tree {
  const n = s.nodes;
  const kids: number[][] = n.map(() => []);
  for (const x of n) if (x.parent >= 0) kids[x.parent]?.push(x.i);
  const rich = n.map((x) => x.meaningful);
  const size: number[] = n.map((x) => (x.meaningful ? 1 : 0));
  // Preorder indexes: children come after parents, so one reverse pass sums subtrees.
  for (let i = n.length - 1; i > 0; i--) {
    const p = n[i]?.parent ?? -1;
    if (p < 0) continue;
    rich[p] = (rich[p] ?? false) || (rich[i] ?? false);
    size[p] = (size[p] ?? 0) + (size[i] ?? 0);
  }
  const strict = n.map(strictSig);
  const loose = n.map(looseSig);
  return { s, n, kids, rich, size, strict, loose };
}

// ---------- ids a version generated on its own ----------

/** The generated ids a snapshot shows, and the elements that show one. */
function idsShown(s: Snapshot): { ids: Set<string>; at: number[] } {
  const ids = new Set<string>();
  const at: number[] = [];
  for (const x of s.nodes) {
    let some = false;
    for (const t of textsOf(x)) {
      if (!t) continue;
      for (const f of idsIn(t)) {
        ids.add(f.id);
        some = true;
      }
    }
    if (some) at.push(x.i);
  }
  return { ids, at };
}

/**
 * The two snapshots as the diff matches and compares them:
 * a generated id only one version shows is masked in every text of the element — a project whose
 * seed generates ids (a real project: uuids) names each entity anew in each version, in a link's `href`, a
 * testid, a caption. An id both versions show stays as it is: there it names the same thing in both,
 * so a link to another one of them is a change (a seed with fixed ids). What the agent acts on — the
 * snapshots themselves, their anchors and links — keeps the real ids. Base's ids built from words the branch renamed
 * are put as the branch has them.
 */
function comparable(base0: Snapshot, branch: Snapshot): [Snapshot, Snapshot] {
  // Ids built from words the branch renamed follow the rename (`renamed-ids.ts`): the rename is the item, not its ids.
  const base = followRenames(base0, renamedSlugs(base0, branch));
  const a = idsShown(base);
  const b = idsShown(branch);
  if (!a.at.length && !b.at.length) return [base, branch];
  const both = new Set([...a.ids].filter((id) => b.ids.has(id)));
  const mask = (v: string) => maskIds(v, both);
  const masked = (s: Snapshot, at: number[]): Snapshot => {
    if (!at.length) return s;
    const nodes = s.nodes.slice();
    for (const i of at) nodes[i] = mapTexts(nodes[i] as SnapNode, mask);
    return { ...s, nodes };
  };
  return [masked(base, a.at), masked(branch, b.at)];
}

/** The label of node `x` of tree `t`, with the words of the elements inside it. */
function labelIn(t: Tree, x: SnapNode): string {
  const words: string[] = [];
  const walk = (i: number) => {
    for (const k of t.kids[i] ?? []) {
      const y = node(t, k);
      if (y.text) words.push(y.text);
      walk(k);
    }
  };
  if (x.text) walk(x.i);
  return nodeLabel(x, words.join(" "));
}

const node = (t: Tree, i: number): SnapNode => {
  const x = t.n[i];
  if (!x) throw new Error(`no node ${i}`);
  return x;
};

class Matching {
  b2r = new Map<number, number>();
  r2b = new Map<number, number>();
  /** Base elements a key only they have paired (the tiers): the pairs the structure only supposes are not among them. */
  keyed = new Set<number>();
  link(b: number, r: number) {
    if (this.b2r.has(b) || this.r2b.has(r)) return false;
    this.b2r.set(b, r);
    this.r2b.set(r, b);
    return true;
  }
}

// ---------- identity tiers ----------

type KeyFn = (x: SnapNode) => string | null;

function keyIndex(t: Tree, key: KeyFn, taken: Map<number, number>): Map<string, number[]> {
  const map = new Map<string, number[]>();
  for (const x of t.n) {
    if (taken.has(x.i)) continue;
    const k = key(x);
    if (!k) continue;
    pushTo(map, k, x.i);
  }
  return map;
}

/** Elements the words tier (role + text) leaves to the structure, base and branch indexes (`jumpedRows`). */
interface Barred {
  base: Set<number>;
  branch: Set<number>;
}

/** The tiers in order; the pairs the words tier made (base → branch), for `jumpedRows`. */
function matchByKeys(A: Tree, B: Tree, m: Matching, barred: Barred): Map<number, number> {
  const words = new Map<number, number>();
  for (const key of TIERS) {
    const byWords = !IDENTITY.includes(key);
    const ka = keyIndex(A, key, m.b2r);
    const kb = keyIndex(B, key, m.r2b);
    for (const [k, la] of ka) {
      const lb = kb.get(k);
      if (la.length !== 1 || lb?.length !== 1) continue;
      const [a, b] = [la[0] as number, lb[0] as number];
      if (byWords && (barred.base.has(a) || barred.branch.has(b))) continue;
      if (!m.link(a, b)) continue;
      m.keyed.add(a);
      if (byWords) words.set(a, b);
    }
  }
  return words;
}

/**
 * The node at `i`'s place under `row` — the same tag and classes, the n-th of them among its
 * siblings, at every level down from the row — found under `other` in `u`; -1 when there is none.
 */
function placeIn(t: Tree, row: number, i: number, u: Tree, other: number): number {
  const path: Array<[string, number]> = [];
  for (let x = i; x !== row; x = node(t, x).parent) {
    const { parent, sig } = node(t, x);
    path.push([sig, (t.kids[parent] ?? []).filter((k) => node(t, k).sig === sig).indexOf(x)]);
  }
  let at = other;
  for (const [sig, n] of path.reverse()) {
    const next = (u.kids[at] ?? []).filter((k) => node(u, k).sig === sig)[n];
    if (next === undefined) return -1;
    at = next;
  }
  return at;
}

/**
 * In a structure of one template — rows, cells,
 * cards — a text is the value of its place. A pair the words tier made across two rows of one template,
 * both kept in both versions, whose places are open in the other row on both sides (nothing there,
 * or another such pair), is two values changed, not an element that walked over — and the place left
 * behind is no «removed», the one it took no «added». Barred from the words tier, the two are paired by
 * the structure, by place. An element that left its row with its place there taken still moves.
 */
function jumpedRows(A: Tree, B: Tree, m: Matching, words: Map<number, number>): Barred {
  const out: Barred = { base: new Set(), branch: new Set() };
  const jumps: Array<{ a: number; b: number; ra: number; rb: number; ca: number; cb: number }> = [];
  for (const [a, b] of words) {
    // The rows: the nearest kept ancestor of each, and its counterpart in the other version.
    const ra = nearest(A, a, m.b2r);
    const rb = nearest(B, b, m.r2b);
    const cb = m.b2r.get(ra);
    const ca = m.r2b.get(rb);
    if (cb === undefined || ca === undefined || cb === rb) continue;
    const sig = node(A, ra).sig;
    if ([node(B, rb), node(B, cb), node(A, ca)].some((x) => x.sig !== sig)) continue;
    jumps.push({ a, b, ra, rb, ca, cb });
  }
  const left = { base: new Set(jumps.map((j) => j.a)), branch: new Set(jumps.map((j) => j.b)) };
  const open = (i: number, map: Map<number, number>, gone: Set<number>) =>
    i >= 0 && (!map.has(i) || gone.has(i));
  for (const j of jumps) {
    if (!open(placeIn(A, j.ra, j.a, B, j.cb), m.r2b, left.branch)) continue;
    if (!open(placeIn(B, j.rb, j.b, A, j.ca), m.b2r, left.base)) continue;
    out.base.add(j.a);
    out.branch.add(j.b);
  }
  return out;
}

// ---------- structural alignment ----------

/** Identity keys of a node's subtree; two containers with keyed content in common or none. */
function keysUnder(t: Tree, i: number, memo: Map<number, Set<string>>): Set<string> {
  const hit = memo.get(i);
  if (hit) return hit;
  const out = new Set<string>();
  const x = node(t, i);
  for (const f of IDENTITY) {
    const k = f(x);
    if (k) out.add(k);
  }
  for (const k of t.kids[i] ?? []) for (const v of keysUnder(t, k, memo)) out.add(v);
  memo.set(i, out);
  return out;
}

/** Longest common subsequence of two short lists under an equality. */
function lcs<T>(a: T[], b: T[], eq: (x: T, y: T) => boolean): Array<[T, T]> {
  if (!a.length || !b.length || a.length * b.length > LCS_MAX) return [];
  const w = b.length + 1;
  const d = new Uint16Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      d[i * w + j] = eq(a[i] as T, b[j] as T)
        ? (d[(i + 1) * w + j + 1] ?? 0) + 1
        : Math.max(d[(i + 1) * w + j] ?? 0, d[i * w + j + 1] ?? 0);
    }
  }
  const out: Array<[T, T]> = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (eq(a[i] as T, b[j] as T)) {
      out.push([a[i] as T, b[j] as T]);
      i++;
      j++;
    } else if ((d[(i + 1) * w + j] ?? 0) >= (d[i * w + j + 1] ?? 0)) i++;
    else j++;
  }
  return out;
}

/**
 * The stand-in for LCS on lists too long for it: in page order, each element of `a` takes the
 * first element of `b` with the same key after the last one taken. Exact when the keys are alike
 * (rows of one template), approximate otherwise — the diff says so.
 */
function inOrder(
  a: number[],
  b: number[],
  keyA: string[],
  keyB: string[],
  ok: (x: number, y: number) => boolean,
): Array<[number, number]> {
  const at = new Map<string, number[]>();
  b.forEach((y, j) => {
    const k = keyB[y] as string;
    pushTo(at, k, j);
  });
  const next = new Map<string, number>();
  const out: Array<[number, number]> = [];
  let last = -1;
  for (const x of a) {
    const k = keyA[x] as string;
    const list = at.get(k);
    if (!list) continue;
    let q = next.get(k) ?? 0;
    while (
      q < list.length &&
      ((list[q] as number) <= last || !ok(x, b[list[q] as number] as number))
    )
      q++;
    next.set(k, q + 1);
    if (q >= list.length) continue;
    last = list[q] as number;
    out.push([x, b[last] as number]);
  }
  return out;
}

/** How many of an increasing list are below `v`. */
function below(sorted: number[], v: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((sorted[mid] as number) < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** The key with the most votes, or -1. */
function argmax(votes: Map<number, number>): number {
  let best = -1;
  let n = 0;
  for (const [k, v] of votes) if (v > n) [best, n] = [k, v];
  return best;
}

/** Indexes (into `seq`) of a longest strictly increasing subsequence. */
function lis(seq: number[]): Set<number> {
  const tails: number[] = [];
  const prev = new Array<number>(seq.length).fill(-1);
  for (let k = 0; k < seq.length; k++) {
    const v = seq[k] as number;
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((seq[tails[mid] as number] as number) < v) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) prev[k] = tails[lo - 1] as number;
    tails[lo] = k;
  }
  const keep = new Set<number>();
  let k = tails.length ? (tails[tails.length - 1] as number) : -1;
  while (k >= 0) {
    keep.add(k);
    k = prev[k] as number;
  }
  return keep;
}

class Aligner {
  /** Some gap was too long for LCS: its children were paired in order. */
  approx = false;
  private done = new Set<number>();
  private memoA = new Map<number, Set<string>>();
  private memoB = new Map<number, Set<string>>();
  private headsA = new Map<number, string[]>();
  private headsB = new Map<number, string[]>();
  private words: [number[], number[]] | null = null;
  constructor(
    private A: Tree,
    private B: Tree,
    private m: Matching,
  ) {}

  /** Containers whose keyed content is disjoint are different elements, even if alike. */
  private compatible(a: number, b: number): boolean {
    const ka = keysUnder(this.A, a, this.memoA);
    const kb = keysUnder(this.B, b, this.memoB);
    if (!ka.size || !kb.size) return true;
    for (const k of ka) if (kb.has(k)) return true;
    return false;
  }

  /**
   * Containers whose matched content went to the same container on the other side are the
   * same container, wherever it stands — so a reordered list keeps its items' identity.
   */
  private byContent(ga: number[], gb: number[], parentB: number) {
    const { A, B, m } = this;
    const inGap = new Set(gb);
    for (const x of ga) {
      const votes = new Map<number, number>();
      const walk = (i: number) => {
        for (const k of A.kids[i] ?? []) {
          const r = m.b2r.get(k);
          if (r !== undefined) {
            let top = r;
            while (top >= 0 && node(B, top).parent !== parentB) top = node(B, top).parent;
            if (inGap.has(top)) votes.set(top, (votes.get(top) ?? 0) + 1);
          } else walk(k);
        }
      };
      walk(x);
      const best = argmax(votes);
      if (best >= 0 && node(A, x).tag === node(B, best).tag) m.link(x, best);
    }
  }

  /** Pairs of two gaps under one signature: LCS, or in order when the gap is too long for it. */
  private pair(ga: number[], gb: number[], sig: "strict" | "loose"): Array<[number, number]> {
    const { A, B } = this;
    const sa = A[sig];
    const sb = B[sig];
    const ok = (x: number, y: number) => this.compatible(x, y);
    if (ga.length * gb.length <= LCS_MAX) {
      return lcs(ga, gb, (x, y) => sa[x] === sb[y] && ok(x, y));
    }
    this.approx = true;
    return inOrder(ga, gb, sa, sb, ok);
  }

  /**
   * The cells of a row stand in the columns their table's header names. A column put in, taken out or moved shifts
   * the cells after it: alike cells paired in order would be of two columns («Status → Delivery», a button «removed» that
   * is there). Columns are told by a header only they have; a row whose cells fit the header worse than their own order
   * (only the header's words swapped places) is left to the order, and so is a row of other cells (a span).
   */
  private byColumn(a: number, b: number) {
    const { A, B, m } = this;
    if (node(A, a).role !== "row" || node(B, b).role !== "row") return;
    const ha = headsOf(A, a, this.headsA);
    const hb = headsOf(B, b, this.headsB);
    if (!ha.length || !hb.length) return;
    if (ha.length === hb.length && ha.every((h, k) => h === hb[k])) return;
    const ca = cellsOf(A, a);
    const cb = cellsOf(B, b);
    if (ca.length !== ha.length || cb.length !== hb.length) return;
    const once = (all: string[], h: string) => all.indexOf(h) === all.lastIndexOf(h);
    const columns = ha.flatMap((h, k) => {
      const l = hb.indexOf(h);
      return l >= 0 && once(ha, h) && once(hb, h) ? [[k, l] as const] : [];
    });
    this.words ??= [wordsHash(A), wordsHash(B)];
    const [wa, wb] = this.words;
    const same = (k: number, l: number) => {
      const w = wa[ca[k] as number];
      return !!w && w === wb[cb[l] as number];
    };
    const named = columns.filter(([k, l]) => same(k, l)).length;
    const placed = ca.filter((_, k) => k < cb.length && same(k, k)).length;
    if (named < placed) return;
    for (const [k, l] of columns) {
      const [x, y] = [ca[k] as number, cb[l] as number];
      if (node(A, x).tag === node(B, y).tag) m.link(x, y);
    }
  }

  align(a: number, b: number) {
    if (this.done.has(a)) return;
    this.done.add(a);
    this.byColumn(a, b);
    const { A, B, m } = this;
    const ca = A.kids[a] ?? [];
    const cb = B.kids[b] ?? [];
    const posB = new Map(cb.map((x, k) => [x, k]));
    const anchors: Array<[number, number]> = [];
    ca.forEach((x, k) => {
      const r = m.b2r.get(x);
      const j = r === undefined ? undefined : posB.get(r);
      if (j !== undefined) anchors.push([k, j]);
    });
    const kept = lis(anchors.map(([, j]) => j));
    const fixed = anchors.filter((_, k) => kept.has(k));
    let i0 = -1;
    let j0 = -1;
    for (const [i1, j1] of [...fixed, [ca.length, cb.length] as [number, number]]) {
      const ga = ca.slice(i0 + 1, i1).filter((x) => !m.b2r.has(x));
      const gb = cb.slice(j0 + 1, j1).filter((x) => !m.r2b.has(x));
      if (ga.length && gb.length) {
        this.byContent(ga, gb, b);
        const sa = ga.filter((x) => !m.b2r.has(x));
        const sb = gb.filter((x) => !m.r2b.has(x));
        for (const [x, y] of this.pair(sa, sb, "strict")) m.link(x, y);
        const ra = ga.filter((x) => !m.b2r.has(x));
        const rb = gb.filter((x) => !m.r2b.has(x));
        for (const [x, y] of this.pair(ra, rb, "loose")) m.link(x, y);
      }
      i0 = i1;
      j0 = j1;
    }
    this.alikeAcross(ca, cb);
    for (const x of ca) {
      const y = m.b2r.get(x);
      if (y !== undefined && node(B, y).parent === b) this.align(x, y);
    }
  }

  /**
   * Alike elements left on either side of what matched here (a column swapped, the numbers in it repeating over the
   * rows): the same words in one parent are one element in another place, not one that left and one that came.
   */
  private alikeAcross(ca: number[], cb: number[]) {
    const { A, B, m } = this;
    const left = new Map<string, number[]>();
    for (const x of [...ca].reverse()) {
      if (m.b2r.has(x) || !node(A, x).text) continue;
      pushTo(left, A.strict[x] as string, x);
    }
    if (!left.size) return;
    for (const y of cb) {
      if (m.r2b.has(y)) continue;
      const x = left.get(B.strict[y] as string)?.pop();
      if (x !== undefined) m.link(x, y);
    }
  }

  /** Align under every matched pair, then infer unmatched parents from matched children. */
  run() {
    const { A, B, m } = this;
    for (let round = 0; round < 3; round++) {
      for (const [a, b] of [...m.b2r]) this.align(a, b);
      let inferred = false;
      for (let x = A.n.length - 1; x > 0; x--) {
        if (m.b2r.has(x)) continue;
        const votes = new Map<number, number>();
        for (const k of A.kids[x] ?? []) {
          const r = m.b2r.get(k);
          if (r === undefined) continue;
          const p = node(B, r).parent;
          if (p >= 0) votes.set(p, (votes.get(p) ?? 0) + 1);
        }
        const best = argmax(votes);
        if (best < 0 || m.r2b.has(best)) continue;
        if (node(A, x).tag !== node(B, best).tag) continue;
        if (m.link(x, best)) inferred = true;
      }
      if (!inferred) break;
    }
  }
}

/** The page's `<body>`. */
const bodyOf = (t: Tree): SnapNode | undefined =>
  (t.kids[0] ?? []).map((k) => node(t, k)).find((x) => x.tag === "body");

/**
 * The matching, and whether some of it was paired in order (`approx`). Texts that turned up in another
 * row of one template are matched again by place (`jumpedRows`) — a round or two, rarely any.
 */
function match(A: Tree, B: Tree): { m: Matching; approx: boolean } {
  const ba = bodyOf(A)?.i;
  const bb = bodyOf(B)?.i;
  const barred: Barred = { base: new Set(), branch: new Set() };
  for (let round = 0; ; round++) {
    const m = new Matching();
    if (A.n.length && B.n.length) m.link(0, 0);
    if (ba !== undefined && bb !== undefined) m.link(ba, bb);
    const words = matchByKeys(A, B, m, barred);
    const aligner = new Aligner(A, B, m);
    aligner.run();
    const jumped = round < 2 ? jumpedRows(A, B, m, words) : null;
    if (!jumped?.base.size) return { m, approx: aligner.approx };
    for (const a of jumped.base) barred.base.add(a);
    for (const b of jumped.branch) barred.branch.add(b);
  }
}

// ---------- the order of neighbours ----------

/** The words of each subtree, as one number whatever their order; 0 — no words. */
function wordsHash(t: Tree): number[] {
  const out = t.n.map((x) => {
    const words = `${x.text}${x.label ?? ""}`;
    let h = 0;
    for (let k = 0; k < words.length; k++) h = Math.imul(h ^ words.charCodeAt(k), 0x01000193);
    return h >>> 0;
  });
  // Preorder: children come after parents.
  for (let i = t.n.length - 1; i > 0; i--) {
    const p = node(t, i).parent;
    if (p >= 0) out[p] = ((out[p] ?? 0) + (out[i] ?? 0)) >>> 0;
  }
  return out;
}

/**
 * The pairs that are surely one element in both versions: a key only it has paired them, or all their words are the
 * same. What the structure paired by what was left in a gap (a row gone from the top, a new one at the end) walked
 * nowhere, nor did a row with the same name and other values (one row
 * removed, another added with its label): that is its changed values, and a list sorted by a value that changed gives
 * no «moved» of its own.
 */
function surePairs(A: Tree, B: Tree, m: Matching): Set<number> {
  const sure = new Set(m.keyed);
  const [wa, wb] = [wordsHash(A), wordsHash(B)];
  for (const [a, b] of m.b2r) if (wa[a] && wa[a] === wb[b]) sure.add(a);
  return sure;
}

/** An element that changed places among its neighbours. */
interface Reordered {
  /** Its parent, base index. */
  parent: number;
  /** The neighbour it now stands by, of those that stayed in order (branch index), and whether after it. */
  by: number;
  after: boolean;
  /** It went further along its parent. */
  later: boolean;
}

/** At the same spot of its parent in both versions: only the document's order differs (grid areas, `order`). */
function samePlace(x: SnapNode, y: SnapNode, px: SnapNode, py: SnapNode): boolean {
  const off = (axis: "x" | "y") =>
    Math.abs(y.rect[axis] - py.rect[axis] - (x.rect[axis] - px.rect[axis]));
  return off("x") < 1 && off("y") < 1;
}

/**
 * The elements that changed places among their neighbours, by base index, and only them — those
 * outside the longest increasing run of each parent's children, so two that swapped are one, and a new row beside them
 * none. Only what a person can see and the diff is sure of takes part: elements with a meaningful one inside, visible in
 * both versions, surely one element (`surePairs`). One pass over the pairs and a sort per parent: the page's size is
 * all it costs.
 */
function reordered(
  A: Tree,
  B: Tree,
  m: Matching,
  pairs: Array<[number, number]>,
): Map<number, Reordered> {
  const kids = new Map<number, number[]>();
  for (const [a, b] of pairs) {
    const x = node(A, a);
    const y = node(B, b);
    if (x.parent < 0 || m.b2r.get(x.parent) !== y.parent) continue;
    if (!x.visible || !y.visible || !(A.rich[a] || B.rich[b])) continue;
    pushTo(kids, x.parent, a);
  }
  const out = new Map<number, Reordered>();
  // Nearly every page has every parent in order: then nothing more is read.
  let sure: Set<number> | null = null;
  for (const [pa, all] of kids) {
    const inPlace = all.every(
      (a, k) => !k || (m.b2r.get(a) as number) > (m.b2r.get(all[k - 1] as number) as number),
    );
    if (inPlace) continue;
    sure ??= surePairs(A, B, m);
    const as = all.filter((a) => sure?.has(a));
    const bs = as.map((a) => m.b2r.get(a) as number);
    const run = lis(bs);
    if (run.size === as.length) continue;
    const stayA = as.filter((_, k) => run.has(k));
    const stayB = bs.filter((_, k) => run.has(k));
    const px = node(A, pa);
    const py = node(B, m.b2r.get(pa) as number);
    as.forEach((a, k) => {
      const b = bs[k] as number;
      if (run.has(k) || samePlace(node(A, a), node(B, b), px, py)) return;
      const now = below(stayB, b);
      out.set(a, {
        parent: pa,
        by: stayB[Math.max(0, now - 1)] as number,
        after: now > 0,
        later: now > below(stayA, a),
      });
    });
  }
  return out;
}

// ---------- items ----------
// (Matched elements are compared field by field in compared.ts.)

interface Draft extends DiffItem {
  /** Order on the page (branch preorder, base-only items slotted after their neighbour). */
  pos: number;
  /** Node owning the item, for nesting: [side, index]. */
  at: ["base" | "branch", number];
  /** A place among its neighbours is what changed (`reordered`). */
  order?: Reordered;
  /** Words that turned into a link or a button (or back) inside their holder — a fold says them all. */
  became?: Became;
}

/** Words that turned into a link or a button inside an element of both versions with the same words (`becameOf`). */
interface Became {
  /** What a person calls the holder: «column header», «heading». */
  where: string;
  /** «link» or «button». */
  what: string;
  words: string;
  href?: string;
}

function ancestors(t: Tree, i: number): number[] {
  const out: number[] = [];
  for (let p = node(t, i).parent; p >= 0; p = node(t, p).parent) out.push(p);
  return out;
}

/**
 * The meaningful element that names an added, removed or moved block — all of it changed: an
 * interactive one first, then any. A reworked block is named by `blockName`.
 */
function headOf(t: Tree, root: number): SnapNode {
  const self = node(t, root);
  if (self.meaningful) return self;
  const order = meaningfulIn(t, root);
  return (
    order.find((x) =>
      ["textbox", "combobox", "checkbox", "radio", "button"].includes(x.role ?? ""),
    ) ??
    order.find((x) => x.role === "heading") ??
    order[0] ??
    self
  );
}

/** Roles whose own words are compared as theirs: a link, a button (a field's label is its caption's, not its own). */
const CARRIERS = new Set(["link", "button"]);
/** A fold named by its rows' words names this many of them, then «and N more». */
const FOLD_WORDS = 3;

/**
 * The words of a heading or a column header are all a link's (or a button's) inside it — the inner
 * element's own item says a change of them; the outer one saying it too would be the same change twice.
 */
function wordsCarried(t: Tree, i: number): boolean {
  const self = node(t, i);
  if (!self.text) return false;
  return meaningfulIn(t, i).some(
    (d) => d.i !== i && CARRIERS.has(d.role ?? "") && d.text === self.text,
  );
}

/** What a person calls the element that holds the words. */
const HOLDER_WORDS: Record<string, string> = {
  columnheader: "column header",
  rowheader: "row header",
  heading: "heading",
  summary: "summary",
  caption: "caption",
  label: "label",
  legend: "legend",
};

/**
 * A link or a button that came (or left) inside an element of both versions with the same words — a
 * column header, a heading — is those words turned into a link: «column header “Notes” was text in base — a link in
 * branch · href ?sort=notes». Null when it is not that.
 */
function becameOf(t: Tree, head: SnapNode, map: Map<number, number>, other: Tree): Became | null {
  if (!CARRIERS.has(head.role ?? "") || !head.text) return null;
  const p = head.parent;
  const q = p >= 0 ? map.get(p) : undefined;
  if (q === undefined) return null;
  const holder = node(t, p);
  if (holder.text !== head.text || node(other, q).text !== head.text) return null;
  return {
    where: HOLDER_WORDS[holder.role ?? ""] ?? HOLDER_WORDS[holder.tag] ?? holder.tag,
    what: head.role === "button" ? "button" : "link",
    words: head.text,
    ...(head.attrs.href ? { href: head.attrs.href } : {}),
  };
}

/** «column header “Notes” was text in base — a link in branch · href ?sort=notes»; a fold of several says them all. */
function becameDetail(all: readonly Became[], side: "base" | "branch"): string {
  const [b] = all;
  if (!b) return "";
  const many = all.length > 1;
  const words = all.map((x) => `“${x.words}”`).join(", ");
  const what = many ? `${b.what}s` : `a ${b.what}`;
  const where = many ? `${b.where}s ${words} were` : `${b.where} ${words} was`;
  const href = !many && b.href ? ` · href ${b.href}` : "";
  return side === "branch"
    ? `${where} text in base — ${what} in branch${href}`
    : `${where} ${what} in base — text in branch${href}`;
}

/** The meaningful elements of a subtree, in the order of the page. */
function meaningfulIn(t: Tree, root: number): SnapNode[] {
  const order: SnapNode[] = [];
  const walk = (i: number) => {
    const x = node(t, i);
    if (x.meaningful) order.push(x);
    for (const k of t.kids[i] ?? []) walk(k);
  };
  walk(root);
  return order;
}

/**
 * What names a box that changed its size or place: itself, else the heading inside, else the first words in it — not
 * its first button, as `headOf` has it for a block that came or left: this box is what the person sees.
 */
function wordsOf(t: Tree, root: number): SnapNode {
  const self = node(t, root);
  if (self.meaningful) return self;
  const order = meaningfulIn(t, root);
  return order.find((x) => x.role === "heading") ?? order[0] ?? self;
}

/**
 * The name of a block of changes (a reworked card): its own aria-label, its own words, the heading
 * inside, else the first element in it that changed (`inner`, the block's items) — not its first
 * button or a part that stayed the same (the demo's Summary was «Cell “Net”» while Net did not change).
 */
function blockName(A: Tree, B: Tree, b: number, inner: Draft[], m: Matching): string {
  const self = node(B, b);
  const aria = self.attrs["aria-label"] || self.label;
  if (aria) return namedLabel(self, aria);
  if (self.meaningful && (self.text || self.name)) return labelIn(B, self);
  let heading: SnapNode | undefined;
  const walk = (i: number) => {
    const x = node(B, i);
    if (x.role === "heading" && x.text) heading = x;
    for (const k of B.kids[i] ?? []) if (!heading) walk(k);
  };
  walk(b);
  // One known by its testid alone is named by the words on the page — its heading, else the first
  // words of an element in both versions (a slot row by its day «Mon», not by «Me» that came).
  if (self.meaningful) {
    const words = heading?.text ?? stayingWords(B, b, m);
    return words ? namedLabel(self, words) : labelIn(B, self);
  }
  if (heading) return namedLabel(heading, heading.text);
  const first = inner.reduce<Draft | undefined>((p, d) => (p && p.pos <= d.pos ? p : d), undefined);
  if (!first) return labelIn(B, self);
  // An added or removed block inside is named by its head, without «and N more».
  return first.head === undefined
    ? first.label
    : labelIn(treeOf(first, A, B), node(treeOf(first, A, B), first.head));
}

/** The words of the first meaningful element inside `b` that both versions have; "" — none. */
function stayingWords(B: Tree, b: number, m: Matching): string {
  const x = meaningfulIn(B, b).find((y) => y.i !== b && m.r2b.has(y.i) && (y.text || y.label));
  return x ? x.text || (x.label as string) : "";
}

/**
 * Meaningful elements of a block, not counting the head's own caption (label[for] etc.) nor a picture without a name
 * inside a link or a button: the icon is a part of its control, not a second element («Button “Learn” and 1 more» was
 * one tab with its icon, 2026-12-19). `all` — with the icons, as they were counted before.
 */
function blockSize(t: Tree, root: number, head: SnapNode): { n: number; all: number } {
  let n = 0;
  let all = 0;
  const walk = (i: number, inControl: boolean) => {
    const x = node(t, i);
    const icon = inControl && (x.tag === "svg" || x.tag === "img") && !x.label && !x.testid;
    if (x.meaningful && !(x !== head && head.label && x.text === head.label)) {
      all++;
      if (!icon) n++;
    }
    for (const k of t.kids[i] ?? []) walk(k, inControl || CARRIERS.has(x.role ?? ""));
  };
  walk(root, false);
  return { n: Math.max(1, n), all: Math.max(1, all) };
}

/** The name of a block of `n` elements by its head's. */
const sizedLabel = (label: string, n: number): string =>
  n > 1 ? `${label} and ${n - 1} more` : label;

/** Nothing to show yet: a snapshot is missing, or a version is still signing in. */
export function emptyDiff(base?: Snapshot | null, branch?: Snapshot | null): PageDiff {
  return {
    state: "loading",
    matchRate: 0,
    items: [],
    groups: [],
    counts: { changed: 0, added: 0, removed: 0 },
    pairs: [],
    seq: { base: base?.seq ?? -1, branch: branch?.seq ?? -1 },
  };
}

const strip = ({ pos: _p, at: _a, order: _o, became: _b, ...it }: Draft): DiffItem => it;

/** How many elements each kind of these items stands for: a fold counts its rows. */
export function summarize(items: readonly DiffItem[]): PageDiff["counts"] {
  const counts = { changed: 0, added: 0, removed: 0 };
  for (const it of items) {
    const n = it.repeat?.count ?? 1;
    if (it.kind === "added") counts.added += n;
    else if (it.kind === "removed") counts.removed += n;
    else counts.changed += n;
  }
  return counts;
}

const treeOf = (d: Draft, A: Tree, B: Tree) => (d.at[0] === "branch" ? B : A);

/** The address of a web app's home page. */
export const HOME_PATH = "/";

/** A version on a sign-in form where the app should be (`signInGate`): not a page of the app. */
const SIGN_IN = { how: "signin" } as const;

/**
 * How each version's home page (`HOME_PATH`) looked in this session: its looks (`lookOf`, the fingerprint
 * without the address), every settled one seen — at most `HOME_LOOKS_MAX`, the first never dropped.
 */
export type HomeLooks = Record<Side, ReadonlySet<string>>;

/** Meaningful elements a page needs to be more than an error document's text (an «Internal Server Error» line, a stack). */
const DREW_MIN = 10;

/**
 * Both versions drew a page under the same 5xx document: neither is blank or under an overlay, and each has more than an
 * error page's few elements — the client drew the app over its server's error answer.
 */
function drewDespite(base: Snapshot, branch: Snapshot): boolean {
  const drew = (s: Snapshot) => !s.broken && s.nodes.filter((n) => n.meaningful).length >= DREW_MIN;
  return base.status >= 500 && drew(base) && drew(branch);
}

/**
 * `own` — the elements the branch's own code draws in each snapshot (`own-code.ts`): their own shift or size is an item from
 * a few px. A version's set of another snapshot (`seq`) is not of these nodes and is not read.
 */
export function diffSnapshots(
  base: Snapshot | null,
  branch: Snapshot | null,
  home?: HomeLooks,
  own?: OwnCode,
): PageDiff {
  const empty = emptyDiff(base, branch);
  if (!base || !branch) return empty;
  if (base.login === "failed" || branch.login === "failed")
    return { ...empty, state: "login-failed" };
  // The login form of a version that is still signing in is not a page to compare.
  if (base.login === "trying" || branch.login === "trying") return empty;
  // The same error from both servers is no page to compare, and no «no difference» either — unless both drew a page under
  // a 5xx document all the same (a Next.js app answers a route with `__next_error__`, the client draws the editor):
  // that page is compared, and the code goes with it.
  const sameError = base.status >= 400 && base.status === branch.status;
  if (sameError && !drewDespite(base, branch))
    return { ...empty, state: "both-error", errorStatus: base.status };
  const despite = sameError ? { errorStatus: base.status } : {};
  // A version that did not draw the page — blank, under an error overlay, on a sign-in page or under the app's own error
  // line (e.g. base on a «Sign in to this instance» page, five «removed» items of a red «Uncaught Error» bar) — has
  // no elements to miss: «visible on base» for each of the other's would be a lie. A sign-in page on both sides is the
  // page under review, compared as any. Blank while still loading is a page on its way: the list waits, and says who
  // has drawn nothing yet (`notDrawn` on a «loading» diff).
  const gated = signInGate(base) !== signInGate(branch);
  const baseBroken = base.broken ?? (gated && signInGate(base) ? SIGN_IN : undefined);
  const branchBroken = branch.broken ?? (gated && signInGate(branch) ? SIGN_IN : undefined);
  if (baseBroken || branchBroken) {
    const notDrawn = {
      ...(baseBroken ? { base: baseBroken } : {}),
      ...(branchBroken ? { branch: branchBroken } : {}),
    };
    const onItsWay = (s: Snapshot) => s.broken?.how === "blank" && s.loading;
    if (onItsWay(base) || onItsWay(branch)) return { ...empty, notDrawn };
    return { ...empty, state: "not-drawn", notDrawn };
  }

  const [A, B] = comparable(base, branch).map(tree) as [Tree, Tree];
  const { m, approx } = match(A, B);

  // Matched meaningful elements decide whether a list makes sense at all.
  const mA = A.n.filter((x) => x.meaningful).length;
  const mB = B.n.filter((x) => x.meaningful).length;
  let both = 0;
  for (const [a, b] of m.b2r) if (node(A, a).meaningful || node(B, b).meaningful) both++;
  const matchRate = Math.max(mA, mB) ? Math.min(1, both / Math.max(mA, mB)) : 1;
  const pairs = [...m.b2r].sort((p, q) => p[0] - q[0]);

  const newPage = lacksPage(base, branch, home, matchRate);
  const gone =
    !newPage &&
    lacksPage(branch, base, home && { base: home.branch, branch: home.base }, matchRate);

  const drafts: Draft[] = [];
  const counter = new Map<string, number>();
  const uid = (k: string) => {
    const n = (counter.get(k) ?? 0) + 1;
    counter.set(k, n);
    return n === 1 ? k : `${k}#${n}`;
  };

  // Base-only positions: right after the nearest preceding matched element (one pass).
  const before: number[] = [];
  let lastMatched = -0.5;
  for (const x of A.n) {
    before[x.i] = lastMatched + 0.5;
    const r = m.b2r.get(x.i);
    if (r !== undefined) lastMatched = r;
  }
  const slot = (a: number) => before[a] ?? 0;

  // Changed and moved.
  const tested: DiffItem[] = [];
  const order = lis(pairs.map(([, b]) => b));
  const inOrder = new Set(pairs.filter((_, k) => order.has(k)).map(([a]) => a));
  const amongNeighbours = reordered(A, B, m, pairs);
  const changedItem = (a: number, b: number, changes: FieldChange[]): Draft => {
    const x = node(A, a);
    const y = node(B, b);
    return {
      id: uid(`changed:${nodeKey(y)}`),
      kind: "changed",
      label: x.text && !y.text ? labelIn(A, x) : labelIn(B, y),
      detail: changeDetail(changes),
      key: nodeKey(y),
      area: y.area,
      base: a,
      branch: b,
      changes,
      childCount: 0,
      pos: b,
      at: ["branch", b],
    };
  };
  /** A block inside both: two wrappers with no name paired by their place alone may hold other things, each laid out its own way. */
  const sameBlocks = (a: number, b: number) =>
    (A.kids[a] ?? []).some((k) => {
      const mate = m.b2r.get(k);
      return mate !== undefined && node(B, mate).parent === b;
    });
  // A moved element carries its subtree: descendants are not moved on their own.
  const movedSet = new Set<number>();
  for (const [a, b] of pairs) {
    const x = node(A, a);
    const y = node(B, b);
    if (a === 0 || x.tag === "body") {
      const look =
        a === 0
          ? rootLookChanges(seenUnderBody(x, bodyOf(A)), seenUnderBody(y, bodyOf(B)))
          : rootLookChanges(x, y);
      if (look.length) drafts.push(changedItem(a, b, look));
      continue;
    }
    const nmaA = nearest(A, a, m.b2r);
    const nmaB = nearest(B, b, m.r2b);
    const parentMoved = m.b2r.get(nmaA) !== nmaB;
    const sameParent = m.b2r.get(x.parent) === y.parent;
    const swapped = amongNeighbours.get(a);
    const moved =
      (A.rich[a] || B.rich[b]) && (parentMoved || (!sameParent && !inOrder.has(a)) || !!swapped);
    const ownMoved = moved && !ancestors(A, a).some((p) => movedSet.has(p));
    if (ownMoved) {
      movedSet.add(a);
      const up = y.rect.y < x.rect.y;
      drafts.push({
        id: uid(`moved:${nodeKey(y)}`),
        kind: "moved",
        label: swapped ? placedLabel(B, b) : labelIn(B, headOf(B, b)),
        detail: swapped
          ? placedDetail(B, b, swapped)
          : x.area !== y.area
            ? `from “${x.area}” to “${y.area}”`
            : `moved ${up ? "up" : "down"}`,
        key: nodeKey(y),
        area: y.area,
        base: a,
        branch: b,
        changes: [],
        childCount: B.size[b] ?? 0,
        pos: b,
        at: ["branch", b],
        ...(swapped ? { order: swapped } : {}),
      });
    }
    // A wrapper only gives structure; its state (a <details open>, a dialog) and attributes (a form's address) are still the page's.
    const changes = (
      x.meaningful || y.meaningful ? compareNodes(x, y) : attrAndStateChanges(x, y)
    ).filter(
      (c) =>
        !(c.field === "text" && !c.name && wordsCarried(A, a) && wordsCarried(B, b)) &&
        !(c.name === LOOK_LAYOUT && !sameBlocks(a, b)),
    );
    if (!changes.length) {
      // A new testid alone is no item, held apart as the item it was — unless its size or place
      // is one (below).
      const tid = testidChange(x, y);
      if (tid)
        tested.push({
          id: uid(`testid:${nodeKey(y)}`),
          kind: "changed",
          label: labelIn(B, y),
          detail: changeDetail([tid]),
          key: nodeKey(y),
          area: y.area,
          base: a,
          branch: b,
          changes: [tid],
          childCount: 0,
        });
      continue;
    }
    drafts.push(changedItem(a, b, changes));
  }

  // An ordinary element's own size and place: a cascade gives no item (geometry.ts). One element, one item: changed in
  // other ways too, its item says this as well, first of what only its look says. A wrapper is named by what is in it.
  const ownBase = own?.base?.seq === base.seq ? own.base.nodes : null;
  const ownBranch = own?.branch?.seq === branch.seq ? own.branch.nodes : null;
  const byOwnCode =
    ownBase || ownBranch
      ? (a: number, b: number) => !!ownBase?.has(a) || !!ownBranch?.has(b)
      : undefined;
  for (const [a, geo] of ownGeometry(A, B, m.b2r, m.r2b, movedSet, byOwnCode)) {
    const b = m.b2r.get(a) as number;
    if (node(A, a).tag === "body" || !(A.rich[a] || B.rich[b])) continue;
    const had = drafts.find((d) => d.kind === "changed" && d.base === a);
    if (had) {
      // A picture has its size said already, by its own finer rule.
      const adds = geo.changes.filter(
        (c) => c.field !== "size" || !had.changes.some((f) => f.field === "size"),
      );
      const look = had.changes.findIndex((c) => c.field === "class");
      had.changes.splice(look < 0 ? had.changes.length : look, 0, ...adds);
      had.detail = changeDetail(had.changes);
      continue;
    }
    const y = node(B, b);
    const named = wordsOf(B, b);
    const ownFile = ownBranch?.get(b) ?? ownBase?.get(a);
    drafts.push({
      id: uid(`${geo.kind}:${nodeKey(y)}`),
      kind: geo.kind,
      label: geometryLabel(geo.kind, named, labelIn(B, named)),
      detail: geo.detail,
      key: nodeKey(y),
      area: y.area,
      base: a,
      branch: b,
      changes: geo.changes,
      childCount: 0,
      pos: b,
      at: ["branch", b],
      ...(ownFile ? { ownFile } : {}),
    });
  }

  // What changed only its testid is held apart under «Hidden», in page order.
  const sized = new Set(tested.length ? drafts.map((d) => d.base) : []);
  const testOnly = tested
    .filter((t) => !sized.has(t.base))
    .sort((p, q) => (p.branch ?? 0) - (q.branch ?? 0));

  // Added and removed: one item per largest block with nothing matched inside — unless the
  // other version's snapshot was cut right there (its counterpart is `partial`): unknown, not
  // added or removed.
  const cutThere = (t: Tree, i: number, map: Map<number, number>, other: Tree) => {
    for (let p = node(t, i).parent; p >= 0; p = node(t, p).parent) {
      const q = map.get(p);
      if (q !== undefined) return node(other, q).partial === true;
    }
    return false;
  };
  const blocks = (t: Tree, map: Map<number, number>, other: Tree) => {
    const matchedInside = t.n.map(() => false);
    for (let i = t.n.length - 1; i >= 0; i--) {
      if (map.has(i)) matchedInside[i] = true;
      const p = node(t, i).parent;
      if (p >= 0 && matchedInside[i]) matchedInside[p] = true;
    }
    const roots = new Set<number>();
    for (const x of t.n) {
      if (!x.meaningful || map.has(x.i)) continue;
      let top = x.i;
      for (
        let p = x.parent;
        p > 0 && !matchedInside[p] && node(t, p).tag !== "body";
        p = node(t, p).parent
      )
        top = p;
      roots.add(top);
    }
    return [...roots].filter((r) => !cutThere(t, r, map, other));
  };
  for (const r of blocks(B, m.r2b, A)) {
    const head = headOf(B, r);
    const { n, all } = blockSize(B, r, head);
    const became = n === 1 ? becameOf(B, head, m.r2b, A) : null;
    const words = (size: number) => ({
      label: sizedLabel(labelIn(B, head), size),
      detail:
        size > 1
          ? `block · ${size} ${plural(size, "element", "elements")}`
          : became
            ? becameDetail([became], "branch")
            : "",
    });
    drafts.push({
      id: uid(`added:${nodeKey(head)}`),
      kind: "added",
      ...words(n),
      ...(all > n ? { signedAs: words(all) } : {}),
      ...(became ? { became } : {}),
      key: nodeKey(head),
      area: node(B, r).area,
      branch: r,
      changes: [],
      childCount: n,
      head: head.i,
      pos: r,
      at: ["branch", r],
    });
  }
  for (const r of blocks(A, m.b2r, B)) {
    const head = headOf(A, r);
    const { n, all } = blockSize(A, r, head);
    const becameBack = n === 1 ? becameOf(A, head, m.b2r, B) : null;
    const label = labelIn(A, head);
    drafts.push({
      id: uid(`removed:${nodeKey(head)}`),
      kind: "removed",
      label: sizedLabel(label, n),
      detail: becameBack ? becameDetail([becameBack], "base") : "visible on base",
      ...(all > n
        ? { signedAs: { label: sizedLabel(label, all), detail: "visible on base" } }
        : {}),
      ...(becameBack ? { became: becameBack } : {}),
      key: nodeKey(head),
      area: node(A, r).area,
      base: r,
      changes: [],
      childCount: n,
      head: head.i,
      pos: slot(r),
      at: ["base", r],
    });
  }

  // An added block stands on what is inside it: every block of a fold. A block inside a
  // reworked element is one of its changes and signs as one — it gets none.
  const items = foldRepeats(foldReworked(foldOrder(drafts), A, B, m), A, B).map((d) => {
    if (d.kind !== "added" && d.kind !== "removed") return d;
    const [side, root] = d.at;
    return {
      ...d,
      ...(side === "branch" ? { content: blockContent(B.n, d.repeat?.branch ?? [root]) } : {}),
      ...(d.childCount > 1 ? { says: blockWords(treeOf(d, A, B).n, root) } : {}),
    };
  });
  items.sort((p, q) => p.pos - q.pos);

  const groups: AreaGroup[] = [];
  for (const it of items) {
    const g = groups.find((x) => x.area === it.area);
    if (g) g.items.push(it.id);
    else groups.push({ area: it.area, items: [it.id] });
  }

  const enough = mA >= REWRITTEN_MIN_ELEMENTS && mB >= REWRITTEN_MIN_ELEMENTS;
  const state = newPage
    ? "new-page"
    : enough && matchRate < REWRITTEN_BELOW
      ? "rewritten"
      : "normal";

  const truncated = cutOf(base.truncated, branch.truncated);
  const same = pairs.filter(([a, b]) => {
    const drawing = base.nodes[a]?.drawing;
    return drawing !== undefined && drawing === branch.nodes[b]?.drawing;
  }).length;
  const uncompared = mostUncompared(base.uncompared, branch.uncompared, same);
  return {
    state,
    matchRate,
    items: items.map(strip),
    groups,
    counts: summarize(items),
    pairs,
    seq: { base: base.seq, branch: branch.seq },
    ...(truncated ? { truncated } : {}),
    ...(approx ? { approx: true as const } : {}),
    ...(uncompared ? { uncompared } : {}),
    ...(testOnly.length ? { testOnly } : {}),
    ...(gone ? { gone: true as const } : {}),
    ...despite,
  };
}

/** The first version has no page at the address where the second has one. `home` — the looks of the first as `base`. */
const lacksPage = (
  one: Snapshot,
  two: Snapshot,
  home: HomeLooks | undefined,
  matchRate: number,
): boolean =>
  (one.status === 404 || (one.notFound && !two.notFound) || drawsHome(one, two, home, matchRate)) &&
  two.status < 400;

/**
 * Base has no page here and its router draws its home instead (an SPA's fallback route): base
 * looks here as its home did, the branch looks like neither version's home The branch drawing a home too is the same fallback in both: compared.
 */
function drawsHome(
  base: Snapshot,
  branch: Snapshot,
  home: HomeLooks | undefined,
  matchRate: number,
): boolean {
  if (!home?.base.size || base.path === HOME_PATH || branch.notFound) return false;
  // At the home's own route with a choice in the address («/?sort=name») the branch's page
  // is the home sorted — most of its elements match base's: the same page, compared as usual. A view of its own there
  // («/?view=currencies», chapter 06) matches little: a new page, as at an address base has no page for.
  if (routeOf(base.path) === HOME_PATH && matchRate >= SAME_PAGE_ABOVE) return false;
  if (!home.base.has(lookOf(base))) return false;
  const look = lookOf(branch);
  return !home.base.has(look) && !home.branch.has(look);
}

/** At the home's route with a choice in the address, the branch's page matching base's home this much is the home itself. */
const SAME_PAGE_ABOVE = 0.7;

/** A path without its query and fragment: «/?sort=name#top» → «/». */
const routeOf = (path: string): string => path.split(/[?#]/)[0] || "/";

/** The cut of the page: the fewer elements taken and the larger page of the two versions. */
function cutOf(a?: Truncated, b?: Truncated): Truncated | undefined {
  if (!a || !b) return a ?? b;
  return { nodes: Math.min(a.nodes, b.nodes), of: Math.max(a.of, b.of) };
}

/**
 * What either version does not compare: the larger count of each kind. `same` — svgs with words the two draw alike: those are
 * compared. undefined — nothing is left.
 */
function mostUncompared(
  a: Uncompared | undefined,
  b: Uncompared | undefined,
  same: number,
): Uncompared | undefined {
  const out = { closed: 0, frames: 0, canvases: 0, svgText: 0, ...(a ?? b) };
  if (a && b)
    for (const k of Object.keys(b) as Array<keyof Uncompared>) out[k] = Math.max(a[k], b[k]);
  out.svgText -= same;
  return Object.values(out).some((n) => n > 0) ? out : undefined;
}

/**
 * What tells one of alike elements from another, to a person: its own words, else the heading inside, else the first
 * words in it — not its test id, which rows of one template share.
 */
function telling(t: Tree, root: number): SnapNode {
  const self = node(t, root);
  if (self.label || self.text) return self;
  const order = meaningfulIn(t, root);
  return (
    order.find((x) => x.role === "heading" && x.text) ??
    order.find((x) => x.label || x.text) ??
    self
  );
}

/** The name of an element that changed places: `telling`, a heading by its words too, as nothing else says them. */
function placedLabel(B: Tree, b: number): string {
  const named = telling(B, b);
  return named.role === "heading" && named.text ? namedLabel(named, named.text) : labelIn(B, named);
}

/** The line of an element that changed places: which way it went, and the neighbour it stands by now. */
function placedDetail(B: Tree, b: number, r: Reordered): string {
  const self = node(B, b);
  const by = node(B, r.by);
  const named = telling(B, r.by);
  return orderDetail(
    besideOf(self.rect, self, by.rect, by) ?? (r.after ? "below" : "above"),
    r.later,
    named.label || named.text || named.name || named.testid || "",
  );
}

/**
 * The elements of one parent that changed places are one change of its order: one item, named by the first of them as
 * base has them, the others its repeats. Before the cards fold: an order changed inside a
 * card is one of its changes.
 */
function foldOrder(drafts: Draft[]): Draft[] {
  const byParent = new Map<number, Draft[]>();
  for (const d of drafts) {
    if (!d.order) continue;
    pushTo(byParent, d.order.parent, d);
  }
  if (!byParent.size) return drafts;
  const one = new Map<Draft, Draft | null>();
  for (const list of byParent.values()) {
    const [first, ...rest] = list as [Draft, ...Draft[]];
    one.set(
      first,
      rest.length
        ? { ...first, id: `${first.id}×`, repeat: { count: list.length, ...repeated(list) } }
        : first,
    );
    for (const d of rest) one.set(d, null);
  }
  return drafts.flatMap((d) => {
    const it = one.get(d);
    return it === undefined ? [d] : it ? [it] : [];
  });
}

/** The nodes of items in one repeat: each item's, or those it folded already. */
const repeated = (list: Draft[]) => ({
  base: list.flatMap((d) => d.repeat?.base ?? (d.base === undefined ? [] : [d.base])),
  branch: list.flatMap((d) => d.repeat?.branch ?? (d.branch === undefined ? [] : [d.branch])),
});

/** A dialog over the page — a card like REWORK_TAGS: its role, or aria-modal whatever the role. */
const isDialog = (n: SnapNode) => DIALOG_ROLES.has(n.role ?? "") || n.modal === true;

/** Inner changes of a card-like element fold into one «reworked» item. */
function foldReworked(drafts: Draft[], A: Tree, B: Tree, m: Matching): Draft[] {
  // What stands inside what, read once: many rows with a change in each are many cards to ask about many drafts.
  const under = { base: new Map<number, Draft[]>(), branch: new Map<number, Draft[]>() };
  const ownOf = new Map<number, Draft[]>();
  const place = new Map<Draft, number>();
  drafts.forEach((d, k) => {
    place.set(d, k);
    const t = treeOf(d, A, B);
    for (const p of ancestors(t, d.at[1])) pushTo(under[d.at[0]], p, d);
    if ((d.kind === "changed" || isGeometryKind(d.kind)) && d.base !== undefined)
      pushTo(ownOf, d.base, d);
  });
  const candidates = [...m.b2r]
    .filter(([a, b]) => {
      const x = node(A, a);
      const y = node(B, b);
      return (
        (x.testid || y.testid || REWORK_TAGS.has(y.tag) || isDialog(y)) &&
        Math.max(A.size[a] ?? 0, B.size[b] ?? 0) <= REWORK_MAX_SIZE
      );
    })
    // Outermost first, so a card wins over its own parts.
    .sort((p, q) => ancestors(B, p[1]).length - ancestors(B, q[1]).length);
  const used = new Set<Draft>();
  const out: Draft[] = [];
  /** Inner changes spread over several same-template children: a list of alike items. */
  const repeatedInside = (b: number, inner: Draft[]) => {
    const bySig = new Map<string, Set<number>>();
    for (const d of inner) {
      if (d.at[0] !== "branch") continue;
      let c = d.at[1];
      while (c >= 0 && node(B, c).parent !== b) c = node(B, c).parent;
      if (c < 0) continue;
      const sig = node(B, c).sig;
      const set = bySig.get(sig) ?? new Set<number>();
      set.add(c);
      bySig.set(sig, set);
    }
    return [...bySig.values()].some((s) => s.size >= 2);
  };
  for (const [a, b] of candidates) {
    if (LIST_ROLES.has(node(B, b).role ?? "")) continue;
    const inner = [...(under.branch.get(b) ?? []), ...(under.base.get(a) ?? [])]
      .filter((d) => !used.has(d))
      .sort((p, q) => (place.get(p) as number) - (place.get(q) as number));
    if (repeatedInside(b, inner)) continue;
    const own = ownOf.get(a)?.find((d) => d.branch === b && !used.has(d));
    const tagChanged = own?.changes.some((c) => c.field === "tag") ?? false;
    if (inner.length < REWORK_MIN_INNER && !(tagChanged && inner.length)) continue;
    const y = node(B, b);
    const children = (own ? [own, ...inner] : inner).map(strip);
    // What changed inside, as lines «was → is»; «N changes inside» where none could be made.
    const explain = explainRework({ base: a, branch: b, children }, A, B, m.b2r, m.r2b);
    out.push({
      id: `reworked:${nodeKey(y)}`,
      kind: "reworked",
      label: blockName(A, B, b, inner, m),
      detail: explain.length
        ? explainDetail(explain)
        : `${children.length} ${plural(children.length, "change", "changes")} inside`,
      ...(explain.length ? { explain } : {}),
      key: nodeKey(y),
      area: y.area,
      base: a,
      branch: b,
      changes: [],
      childCount: children.length,
      children,
      pos: b,
      at: ["branch", b],
    });
    for (const d of inner) used.add(d);
    if (own) used.add(own);
  }
  return [...drafts.filter((d) => !used.has(d)), ...out];
}

/**
 * The lines of reworked rows folded ×N — what each says, once (`groupLines`), a line not every row
 * says with « · in K of N»; null — a row has none.
 */
function foldLines(list: readonly Draft[], count: number): ExplainLine[] | null {
  if (list.some((d) => !d.explain?.length)) return null;
  return groupLines(list.map((d) => d.explain ?? [])).map(
    ({ sign, text, shape, of, at, about, split, pair }) => ({
      sign,
      text: of < list.length ? `${text}${EXPLAIN.inOf(of, count)}` : text,
      shape,
      of,
      // Where it stands in every row that says it.
      ...(at ? { at } : {}),
      ...(about ? { about } : {}),
      ...(split ? { split } : {}),
      ...(pair ? { pair } : {}),
    }),
  );
}

/** What came into the folded reworked rows from `from` on (branch) or left them (base): their children and their folds'. */
function foldFills(
  list: readonly Draft[],
  from: number,
): { base: number[]; branch: number[] } | null {
  const base: number[] = [];
  const branch: number[] = [];
  for (const d of list.slice(from)) {
    for (const c of d.children ?? []) {
      if (c.kind === "added" && c.branch !== undefined) branch.push(c.branch);
      else if (c.kind === "removed" && c.base !== undefined) base.push(c.base);
    }
    base.push(...(d.repeat?.fills?.base ?? []));
    branch.push(...(d.repeat?.fills?.branch ?? []));
  }
  return base.length || branch.length ? { base, branch } : null;
}

/** A change that has values to show: size differs by nature, a change past the 200th character has them where the text was kept. */
const valued = (c: FieldChange) => c.field !== "size" && c.field !== "place" && !isTailUnsaid(c);

/**
 * The same change in several elements built from one template — one item ×N. One field changed in
 * N of them, not all the same way, is one item too: «<field> changed in N rows · values differ»
 * with every row's values (from two rows on); ×N still promises one and the same before → after.
 * A row with another edit is no row of the group: another column is another field,
 * and within a column the few rows that did something else (`splitOff`) leave: each an item with its own accept.
 */
function foldRepeats(drafts: Draft[], A: Tree, B: Tree): Draft[] {
  /** The template and the changed fields; with `values` — their before → after too. */
  const sigOf = (d: Draft, values: boolean) => {
    const t = treeOf(d, A, B);
    const x = node(t, d.at[1]);
    const parent = x.parent >= 0 ? node(t, x.parent).sig : "";
    const fields = d.changes
      .map((c) =>
        values && valued(c)
          ? `${c.field}:${c.name ?? ""}:${c.before ?? ""}→${c.after ?? ""}`
          : `${c.field}:${c.name ?? ""}`,
      )
      .join(",");
    // Reworked cards differ in modifier classes (priority, state): their testid is the template. A column that changed
    // places is its header and its cells: one thing to a person, two templates.
    const self =
      d.kind === "reworked" && x.testid ? `${x.tag}[${x.testid}]` : d.order ? noun(x) : x.sig;
    return `${d.kind}|${self}|${parent}|${fields}`;
  };
  const bySig = new Map<string, Draft[]>();
  for (const d of drafts) {
    if (d.kind === "moved" && !d.order) continue;
    const k = sigOf(d, false);
    pushTo(bySig, k, d);
  }
  const out: Draft[] = [];
  const folded = new Set<Draft>();
  const allSame = (list: Draft[]) => new Set(list.map((d) => sigOf(d, true))).size === 1;
  /** What a row did to its values, whatever they were. */
  const editIn = (d: Draft) =>
    d.changes
      .filter(valued)
      .map((c) => `${c.field}:${c.name ?? ""}:${editOf(c.before ?? "", c.after ?? "")}`)
      .join(",");
  /**
   * The name of a fold whose rows each have their own words: its kind and the class that names it (`.menu-item`); a
   * framework's utility names nothing (`.font-bold`, `.[&_svg]:pointer-events-none`), so then the rows' own words.
   */
  const foldName = (list: Draft[], x: SnapNode, word: string): string => {
    const cls = nameClass(x.classes);
    if (cls) return `${noun(x)} .${cls}${word}`;
    const words = list.map((d) => wordsUnder(treeOf(d, A, B), d.at[1]));
    if (words.some((w) => !w)) return `${noun(x)}${word}`;
    const shown = words.slice(0, FOLD_WORDS).map((w) => `“${clip(w, 24)}”`);
    const more = words.length > FOLD_WORDS ? ` and ${words.length - FOLD_WORDS} more` : "";
    return `${noun(x)}s ${shown.join(", ")}${more}${word}`;
  };

  /** The one item of rows that stay together; `oneEdit` — others left them, and they all did the same. */
  const foldRows = (list: Draft[], oneEdit: boolean): Draft => {
    const first = list[0] as Draft;
    const repeat = {
      count: list.reduce((n, d) => n + (d.repeat?.count ?? 1), 0),
      ...repeated(list),
    };
    if (!allSame(list)) return valuesDiffer(list, repeat, treeOf(first, A, B), oneEdit);
    // Instances differ in their own text (initials, names): name the element, not one of them. Of elements that
    // changed places a name is what tells which: the first of them says it, the line under it says beside whom.
    const x = node(treeOf(first, A, B), first.at[1]);
    const sameText = list.every((d) => node(treeOf(d, A, B), d.at[1]).text === x.text);
    const word = isGeometryKind(first.kind) ? ` ${GEOMETRY_WORD[first.kind]}` : "";
    // Reworked cards of one testid named by their own words are named as all of them: by the testid.
    const label =
      first.kind === "reworked"
        ? list.some((d) => d.label !== first.label)
          ? labelIn(treeOf(first, A, B), x)
          : first.label
        : sameText || first.kind === "moved"
          ? first.label
          : list.every((d) => d.became)
            ? `${noun(x)}s ${list.map((d) => `“${d.became?.words}”`).join(", ")}`
            : foldName(list, x, word);
    // A fold of reworked rows says what its rows say — a line not every row says, in how many — and fills what
    // came into or left every row, not the first only.
    const reworked = first.kind === "reworked";
    const lines = reworked ? foldLines(list, repeat.count) : null;
    // Sizes and places are no values of `allSame`: alike elements moved each its own distance are one fold, said by the
    // first. Its accept stands on every element (the line stays the first's). Only when they differ: a fold of one change
    // keeps the signature its stored accepts were made with.
    const each = list.flatMap((d) => d.repeat?.changes ?? [d.changes]);
    const differ = new Set(each.map((c) => JSON.stringify(c))).size > 1;
    const fills = reworked ? foldFills(list, 1) : null;
    // Headers that all turned into links are said by their words, not as «Link · same in all».
    const inRows = sameText ? "same in all" : "one in each row";
    const became = list.every((d) => d.became) ? list.map((d) => d.became as Became) : null;
    const detail = became
      ? becameDetail(became, first.kind === "removed" ? "base" : "branch")
      : first.kind === "added" || first.kind === "removed"
        ? inRows
        : first.detail;
    // The words the fold had while its icons were counted (`signedAs`): none of its elements was then «became».
    const before = first.signedAs && {
      label: sameText ? first.signedAs.label : foldName(list, x, word),
      detail: inRows,
    };
    return {
      ...first,
      label,
      ...(before ? { signedAs: before } : {}),
      id: first.repeat ? first.id : `${first.id}×`,
      ...(lines ? { detail: explainDetail(lines), explain: lines } : { detail }),
      repeat: { ...repeat, ...(fills ? { fills } : {}), ...(differ ? { changes: each } : {}) },
    };
  };
  for (const list of bySig.values()) {
    if (list.length < 2) continue;
    for (const d of list) folded.add(d);
    if (allSame(list)) {
      out.push(foldRows(list, false));
      continue;
    }
    const columns = new Map<string, Draft[]>();
    for (const d of list) pushTo(columns, columnOf(treeOf(d, A, B), d.at[1]), d);
    const parts = [...columns.values()].flatMap((rows) => splitOff(rows, editIn));
    for (const part of parts) {
      const oneEdit = parts.length > 1 && new Set(part.map(editIn)).size === 1;
      out.push(part.length > 1 ? foldRows(part, oneEdit) : (part[0] as Draft));
    }
  }
  return [...drafts.filter((d) => !folded.has(d)), ...out];
}

/**
 * Alike elements whose one field changed each its own way: one item named after the field, with
 * each row's name and values. The field shown is the first whose values are not the same in all. `oneEdit` — its rows
 * all did one thing, e.g. «changed in 9 rows»: no «values differ» to tell.
 */
function valuesDiffer(
  list: Draft[],
  repeat: Omit<NonNullable<Draft["repeat"]>, "values" | "oneEdit">,
  t: Tree,
  oneEdit: boolean,
): Draft {
  const first = list[0] as Draft;
  const pick = (d: Draft, k: number) => d.changes[k] as FieldChange;
  const pair = (c: FieldChange) => `${c.before ?? ""}→${c.after ?? ""}`;
  const k = Math.max(
    0,
    first.changes.findIndex((c, j) => valued(c) && list.some((d) => pair(pick(d, j)) !== pair(c))),
  );
  const at = list.map((d) => d.at[1]);
  const rows = rowNames(t, at);
  const x = node(t, first.at[1]);
  // An attribute says itself: the column or the class is where it stands, not what changed.
  const said = pick(first, k);
  const { field, column } =
    said.field === "attr" && said.name ? { field: said.name, column: false } : fieldOf(t, x.i);
  return {
    ...first,
    id: `${first.id}×`,
    label: oneEdit ? foldLabel(field, list.length) : valuesDifferLabel(field, list.length),
    detail: valuesDifferDetail(field, column, nodeKey(x)),
    repeat: {
      ...repeat,
      values: list.map((d, j) => ({
        row: rows[j] ?? "",
        before: pick(d, k).before ?? "",
        after: pick(d, k).after ?? "",
      })),
      ...(oneEdit ? { oneEdit: true as const } : {}),
    },
  };
}
