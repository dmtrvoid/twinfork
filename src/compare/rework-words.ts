// A reworked element says what
// changed inside it as lines «was → is», read off its inner changes and its two trees:
// - one block that left and one that came at the same place — one line «one button «skip» → three buttons «Skip · Hold ·
//   Move»» (slot rows); one that came alone — «+ button «Me» at the start»; one that left alone — «− …»;
// - an element inside that changed — its words («~ button «move 2.2» · look changed (classes)»);
// - the size or place of one inside: its own item («↔ … wider: 52 → 162 px»), or — as context, no item — a size that
//   moved by at least LAYOUT_INNER_MIN_PX («↔ text «Mon» narrower: 46 → 40 px»).
// Each line also has its `shape`: the same words with the elements in both versions said by their kind and class — what
// alike elements of a group say once (`groupLines`). Pure.
import { clip, plural } from "../text/labels.js";
import { LAYOUT_INNER_MIN_PX } from "../text/rules.js";
import { kindsOf, noun } from "./labels.js";
import type { SnapNode } from "./protocol.js";
import type { DiffItem, ExplainLine } from "./types.js";

/** What of a tree the words read: its nodes in preorder. */
export interface Laid {
  n: SnapNode[];
}

/** Lines of context (sizes that are no item) at most: a card that narrowed as a whole is said by its own item. */
const CONTEXT_MAX = 4;

const NUMBER = [
  "no",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
];

/** «button», «text», «element»: the kind of an element in the middle of a sentence. */
const kindOf = (x: SnapNode): string => {
  const n = noun(x);
  return n.startsWith("Element") || n.startsWith("Heading")
    ? (n.split(" ")[0] as string).toLowerCase()
    : n.toLowerCase();
};

/** What a person reads on the element: its words, else its label. */
const wordsOf = (x: SnapNode): string => x.text || x.label || x.name || "";

/** An element in both versions, by its words («text «Mon»»), or — in a shape — by its kind and class («text .pos»). */
function refOf(x: SnapNode, shape: boolean): string {
  const words = wordsOf(x);
  if (!shape && words) return `${kindOf(x)} «${clip(words, 30)}»`;
  return `${kindOf(x)}${x.classes[0] ? ` .${x.classes[0]}` : ""}`;
}

/** The first node past `root`'s subtree: in preorder its descendants follow it, the first node outside has a parent before it. */
export function endOf(t: Laid, root: number): number {
  let k = root + 1;
  while (k < t.n.length && (t.n[k] as SnapNode).parent >= root) k++;
  return k;
}

/** The meaningful elements of a block that hold no meaningful element: what a person sees in it. */
function leavesOf(t: Laid, root: number): SnapNode[] {
  const end = endOf(t, root);
  const held = new Set<number>();
  for (let i = root + 1; i < end; i++) {
    if (!(t.n[i] as SnapNode).meaningful) continue;
    for (let p = (t.n[i] as SnapNode).parent; p >= root; p = (t.n[p] as SnapNode).parent)
      if ((t.n[p] as SnapNode).meaningful) {
        held.add(p);
        break;
      }
  }
  const out: SnapNode[] = [];
  for (let i = root; i < end; i++) {
    const x = t.n[i] as SnapNode;
    if (x.meaningful && !held.has(i)) out.push(x);
  }
  return out;
}

/**
 * «three buttons «Skip · Hold · Move»»: the blocks as their elements, counted, by their kind and words; one element alone
 * — «button «Me»», unless `counted` (the side of a «→» line: «one button … → three buttons …»).
 */
function blocks(t: Laid, roots: readonly number[], counted = false): string {
  const leaves = roots.flatMap((r) => leavesOf(t, r));
  if (!leaves.length) return "an element";
  const kinds = new Set(leaves.map(kindOf));
  const one = kinds.size === 1 ? ([...kinds][0] as string) : "element";
  const n = leaves.length;
  const words = leaves.map(wordsOf).filter(Boolean);
  const said = words.length > 4 ? [...words.slice(0, 4), "…"] : words;
  const count = n === 1 && !counted ? one : `${NUMBER[n] ?? n} ${plural(n, one, kindsOf(one))}`;
  return said.length ? `${count} «${said.map((w) => clip(w, 24)).join(" · ")}»` : count;
}

/** «wider: 52 → 162 px», «shorter: 31 → 47 px»: a side that changed. */
function sideWords(side: "w" | "h", p: number, q: number): string {
  const word = side === "w" ? (q > p ? "wider" : "narrower") : q > p ? "taller" : "shorter";
  return `${word}: ${Math.round(p)} → ${Math.round(q)} px`;
}

/** «moved 30 px right»: a place that changed along an axis. */
function placeWords(axis: "x" | "y", p: number, q: number): string {
  const way = axis === "y" ? (q > p ? "down" : "up") : q > p ? "right" : "left";
  return `moved ${Math.round(Math.abs(q - p))} px ${way}`;
}

/** The reworked element: its node in each version, its inner changes. */
export interface Reworked {
  base: number;
  branch: number;
  children: readonly DiffItem[];
}

type Placed = ExplainLine & { pos: number };

/** A line that names an element in both versions: by its words, and in its shape by its kind. */
const lineOf = (
  sign: ExplainLine["sign"],
  ref: (shape: boolean) => string,
  tail: string,
  pos: number,
  at: { base: number[]; branch: number[] },
): Placed => ({ sign, text: `${ref(false)} ${tail}`, shape: `${ref(true)} ${tail}`, pos, at });

/**
 * The lines of a reworked element; empty — none could be made (its «N changes inside» stays). `b2r`, `r2b` — the nodes
 * of every element in both versions, base → branch and back.
 */
export function explainRework(
  card: Reworked,
  A: Laid,
  B: Laid,
  b2r: ReadonlyMap<number, number>,
  r2b: ReadonlyMap<number, number>,
): ExplainLine[] {
  const lines: Placed[] = [];

  // What came and what left, by the place it stands at: after the nearest element of both versions before it, not
  // one it is inside of.
  const slotOf = (t: Laid, i: number, root: number, matched: (k: number) => number | undefined) => {
    const above = new Set<number>();
    for (let p = (t.n[i] as SnapNode).parent; p > root; p = (t.n[p] as SnapNode).parent)
      above.add(p);
    for (let k = i - 1; k > root; k--) {
      const base = matched(k);
      if (base !== undefined && !above.has(k)) return base;
    }
    return -1;
  };
  const came = new Map<number, number[]>();
  const left = new Map<number, number[]>();
  for (const c of card.children) {
    if (c.kind === "added" && c.branch !== undefined) {
      const slot = slotOf(B, c.branch, card.branch, (k) => r2b.get(k));
      came.set(slot, [...(came.get(slot) ?? []), c.branch]);
    } else if (c.kind === "removed" && c.base !== undefined) {
      const slot = slotOf(A, c.base, card.base, (k) => (b2r.has(k) ? k : undefined));
      left.set(slot, [...(left.get(slot) ?? []), c.base]);
    }
  }
  for (const slot of new Set([...left.keys(), ...came.keys()])) {
    const gone = left.get(slot);
    const now = came.get(slot);
    const pos = (slot < 0 ? card.branch : (b2r.get(slot) ?? card.branch)) + 0.5;
    const at = { base: gone ?? [], branch: now ?? [] };
    if (gone && now) {
      const text = `${blocks(A, gone, true)} → ${blocks(B, now, true)}`;
      lines.push({ sign: "→", text, shape: text, pos, at });
    } else if (now) {
      const what = blocks(B, now);
      const where = (shape: boolean) =>
        slot < 0 ? "at the start" : `after ${refOf(A.n[slot] as SnapNode, shape)}`;
      lines.push({
        sign: "+",
        text: `${what} ${where(false)}`,
        shape: `${what} ${where(true)}`,
        pos,
        at,
      });
    } else if (gone) {
      const text = blocks(A, gone);
      lines.push({ sign: "−", text, shape: text, pos, at });
    }
  }

  // An element inside that changed: its words; its own size or place — that line. The card's own change (a tag, a class
  // of its own) is said of the card itself.
  const said = new Set<number>();
  for (const c of card.children) {
    if (c.base === undefined || c.branch === undefined || c.kind === "moved") continue;
    said.add(c.base);
    const y = B.n[c.branch] as SnapNode;
    // An element whose words are the change is named by its kind: «text .money · $588.00 → $108.00», not its new words twice.
    const worded = c.changes.some((f) => f.field === "text");
    const ref = (shape: boolean) =>
      c.branch === card.branch ? "itself" : refOf(y, shape || worded);
    const at = { base: [c.base], branch: [c.branch] };
    if (c.changes.some((f) => f.field !== "size" && f.field !== "place"))
      lines.push(lineOf("~", ref, `· ${c.detail}`, c.branch, at));
    for (const f of c.changes) {
      const [p, q] = [Number(f.before), Number(f.after)];
      if (f.field === "size" && (f.name === "width" || f.name === "height"))
        lines.push(lineOf("↔", ref, sideWords(f.name === "width" ? "w" : "h", p, q), c.branch, at));
      else if (f.field === "place" && (f.name === "x" || f.name === "y"))
        lines.push(lineOf("↔", ref, placeWords(f.name, p, q), c.branch, at));
    }
  }

  // Context: the size of an element inside that moved by at least LAYOUT_INNER_MIN_PX, said by no item of its own.
  let context = 0;
  const end = endOf(A, card.base);
  for (let a = card.base + 1; a < end && context < CONTEXT_MAX; a++) {
    const x = A.n[a] as SnapNode;
    const b = x.meaningful && !said.has(a) ? b2r.get(a) : undefined;
    if (b === undefined) continue;
    const y = B.n[b] as SnapNode;
    if (!x.visible || !y.visible) continue;
    for (const side of ["w", "h"] as const) {
      if (context >= CONTEXT_MAX || Math.abs(y.rect[side] - x.rect[side]) < LAYOUT_INNER_MIN_PX)
        continue;
      lines.push(
        lineOf("↔", (shape) => refOf(y, shape), sideWords(side, x.rect[side], y.rect[side]), b, {
          base: [a],
          branch: [b],
        }),
      );
      context++;
    }
  }

  // What came, left or took another's place first, then what changed in place, then sizes and places; each in page order.
  const rank = (l: ExplainLine) => (l.sign === "~" ? 1 : l.sign === "↔" ? 2 : 0);
  return lines
    .sort((p, q) => rank(p) - rank(q) || p.pos - q.pos)
    .map(({ pos: _p, ...line }) => line);
}

/** A line of a group's card: in how many of its members it is said. */
export interface GroupLine extends ExplainLine {
  of: number;
}

/**
 * What alike elements of a group say: the lines by their
 * shape, the most said first, each in how many members. Its words where every member says it alike, else its shape.
 */
export function groupLines(members: ReadonlyArray<readonly ExplainLine[]>): GroupLine[] {
  const byShape = new Map<
    string,
    { line: ExplainLine; texts: Set<string>; of: number; first: number }
  >();
  for (const lines of members)
    for (const [k, line] of lines.entries()) {
      const had = byShape.get(line.shape);
      if (had) {
        had.texts.add(line.text);
        had.of++;
      } else byShape.set(line.shape, { line, texts: new Set([line.text]), of: 1, first: k });
    }
  return [...byShape.values()]
    .sort((p, q) => q.of - p.of || p.first - q.first)
    .map(({ line, texts, of }) => ({
      sign: line.sign,
      text: texts.size === 1 ? line.text : line.shape,
      shape: line.shape,
      of,
    }));
}

/** The lines as one line under the item's name and as the agent reads them («+ … · → … · ↔ …»), or by `sep` (a callout). */
export const explainDetail = (lines: readonly ExplainLine[], sep = " · "): string =>
  lines.map((l) => `${l.sign} ${l.text}`).join(sep);
