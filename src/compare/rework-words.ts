// A reworked element says what
// changed inside it as lines «was → is», read off its inner changes and its two trees:
// - one block that left and one that came at the same place — one line «one button «skip» → three buttons «Skip · Hold ·
//   Move»» (slot rows); one that came alone — «+ button «Me» at the start»; one that left alone — «− …»;
// - an element inside that changed — its words («~ button «move 2.2» · look changed (classes)»);
// - the size or place of one inside: its own item («↔ … wider: 52 → 162 px»), or — as context, no item — a size that
//   moved by at least LAYOUT_INNER_MIN_PX («↔ text «Mon» narrower: 46 → 40 px»).
// Each line also has its `shape`: the same words with the elements in both versions said by their kind and class — what
// alike elements of a group say once (`groupLines`). Pure.
import { EXPLAIN } from "../text/explain-words.js";
import { clip, plural } from "../text/labels.js";
import { LAYOUT_INNER_MIN_PX, LOOK_COLOURS, LOOK_FONT, LOOK_LAYOUT } from "../text/rules.js";
import { kindsOf, noun } from "./labels.js";
import type { SnapNode } from "./protocol.js";
import type { DiffItem, ExplainLine, FieldChange } from "./types.js";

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
export function endOf(t: { n: readonly SnapNode[] }, root: number): number {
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

/** What names an element in code: its own names, its label. */
const namesOf = (x: SnapNode): string[] =>
  [...x.classes, x.testid, x.id, x.name, x.attrs["aria-label"]].flatMap((n) => (n ? [n] : []));

/** What the code of these blocks, and of all inside them, is told by. */
function aboutOf(blocks: ReadonlyArray<readonly [Laid, number]>): ExplainLine["about"] {
  const names = new Set<string>();
  const words = new Set<string>();
  for (const [t, root] of blocks)
    for (let i = root; i < endOf(t, root); i++) {
      const x = t.n[i] as SnapNode;
      for (const n of namesOf(x)) names.add(n);
      if (x.meaningful && x.text) words.add(clip(x.text, 80));
    }
  return { names: [...names].slice(0, ABOUT_MAX), words: [...words].slice(0, ABOUT_MAX) };
}

/** A block that left, as a line of its own. */
const leftAlone = (t: Laid, i: number): ExplainLine => ({
  sign: "−",
  text: blocks(t, [i]),
  shape: refOf(t.n[i] as SnapNode, true),
  at: { base: [i], branch: [] },
  about: aboutOf([[t, i]]),
});

/** A block that came, as a line of its own: `where` — its place, as an element says it and as its shape does. */
const cameAlone = (t: Laid, i: number, where: (shape: boolean) => string): ExplainLine => ({
  sign: "+",
  text: `${blocks(t, [i])} ${where(false)}`,
  shape: `${refOf(t.n[i] as SnapNode, true)} ${where(true)}`,
  at: { base: [], branch: [i] },
  about: aboutOf([[t, i]]),
});

/** What no style changes of an element: it is written in the code that draws it. */
const isWritten = ({ field, name }: FieldChange): boolean =>
  field === "text" ||
  field === "tag" ||
  field === "state" ||
  (field === "attr" && name !== LOOK_COLOURS && name !== LOOK_FONT && name !== LOOK_LAYOUT);

/** The sizes and colours in the element's look that base did not have: «#1a5fb4», «600». */
const cameInLook = (changes: DiffItem["changes"]): string[] =>
  changes.flatMap(({ field, before, after }) => {
    if (field !== "attr") return [];
    const valuesIn = (look = "") => look.match(/[\p{L}\p{N}.]*\p{N}[\p{L}\p{N}.]*/gu) ?? [];
    const was = new Set(valuesIn(before));
    return valuesIn(after).filter((v) => !was.has(v));
  });

/** Names kept of one line: a whole page inside a card says no more than its first elements. */
const ABOUT_MAX = 40;

/** A line as it is known again: in another snapshot, in an alike element. */
export const lineKey = (l: Pick<ExplainLine, "sign" | "shape">): string => `${l.sign}${l.shape}`;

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
  const whereOf = (slot: number) => (shape: boolean) =>
    slot < 0 ? "at the start" : `after ${refOf(A.n[slot] as SnapNode, shape)}`;
  const slotInBranch = (i: number) => slotOf(B, i, card.branch, (k) => r2b.get(k));
  const came = new Map<number, number[]>();
  const left = new Map<number, number[]>();
  for (const c of card.children) {
    if (c.kind === "added" && c.branch !== undefined) {
      const slot = slotInBranch(c.branch);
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
    const where = whereOf(slot);
    const about = aboutOf([
      ...(gone ?? []).map((i) => [A, i] as const),
      ...(now ?? []).map((i) => [B, i] as const),
    ]);
    const split = [
      ...(gone ?? []).map((i) => leftAlone(A, i)),
      ...(now ?? []).map((i) => cameAlone(B, i, where)),
    ];
    const told = { pos, at, about, ...(split.length > 1 ? { split } : {}) };
    if (gone && now) {
      const text = `${blocks(A, gone, true)} → ${blocks(B, now, true)}`;
      lines.push({ sign: "→", text, shape: text, ...told });
    } else if (now) {
      const what = blocks(B, now);
      lines.push({
        sign: "+",
        text: `${what} ${where(false)}`,
        shape: `${what} ${where(true)}`,
        ...told,
      });
    } else if (gone) {
      const text = blocks(A, gone);
      lines.push({ sign: "−", text, shape: text, ...told });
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
    const about = aboutChange(A.n[c.base] as SnapNode, y, c.changes);
    const look = (now: string[]) => ({ ...about, look: { wears: namesOf(y), now } });
    const first = lines.length;
    if (c.changes.some((f) => f.field !== "size" && f.field !== "place"))
      lines.push({
        ...lineOf("~", ref, `· ${c.detail}`, c.branch, at),
        about: c.changes.some(isWritten) ? about : look(cameInLook(c.changes)),
      });
    for (const f of c.changes) {
      const [p, q] = [Number(f.before), Number(f.after)];
      if (f.field === "size" && (f.name === "width" || f.name === "height"))
        lines.push({
          ...lineOf("↔", ref, sideWords(f.name === "width" ? "w" : "h", p, q), c.branch, at),
          about: look([`${Math.round(q)}px`]),
        });
      else if (f.field === "place" && (f.name === "x" || f.name === "y"))
        lines.push({
          ...lineOf("↔", ref, placeWords(f.name, p, q), c.branch, at),
          about: look([]),
        });
    }
    if (about.gone && c.branch !== card.branch) {
      const { base, branch } = c;
      const pair = [leftAlone(A, base), cameAlone(B, branch, whereOf(slotInBranch(branch)))];
      for (const [k, line] of lines.slice(first).entries()) line.pair = k ? [] : pair;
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
    if (!x.visible || !y.visible || x.moving || y.moving) continue;
    for (const side of ["w", "h"] as const) {
      if (context >= CONTEXT_MAX || Math.abs(y.rect[side] - x.rect[side]) < LAYOUT_INNER_MIN_PX)
        continue;
      const at = { base: [a], branch: [b] };
      const words = sideWords(side, x.rect[side], y.rect[side]);
      lines.push({
        ...lineOf("↔", (shape) => refOf(y, shape), words, b, at),
        about: {
          names: [...new Set([...namesOf(x), ...namesOf(y)])],
          words: [],
          look: { wears: namesOf(y), now: [`${Math.round(y.rect[side])}px`] },
        },
      });
      context++;
    }
  }

  // What came, left or took another's place first, then what changed in place, then sizes and places; each in page order.
  const rank = (l: ExplainLine) => (l.sign === "~" ? 1 : l.sign === "↔" ? 2 : 0);
  return lines
    .sort((p, q) => rank(p) - rank(q) || p.pos - q.pos)
    .map(({ pos: _p, ...line }) => line);
}

/** What edits are told by in a line: the line, or each of its blocks; of an element that is two (`apart`) — each of the two. */
export const unitsOf = (line: ExplainLine, apart: ReadonlySet<string>): readonly ExplainLine[] =>
  line.pair && apart.has(lineKey(line)) ? line.pair : (line.split ?? [line]);

/**
 * Some of an element's lines, those `picked`: a line whose every block is — as it stands, else its blocks that are, each a line
 * of its own. `apart` — the lines of an element two edits made of two (`ExplainLine.pair`). Of elements folded ×N (`count`) the blocks that say the same are one line, those of other words each their own.
 */
export function pickLines(
  lines: readonly ExplainLine[],
  picked: (key: string) => boolean,
  count: number,
  apart: ReadonlySet<string> = new Set(),
): ExplainLine[] {
  const out: ExplainLine[] = [];
  const same = new Map<string, { line: ExplainLine; of: number }>();
  for (const line of lines) {
    const units = unitsOf(line, apart);
    const mine = units.filter((u) => picked(lineKey(u)));
    if (units !== line.pair && mine.length === units.length) {
      out.push(line);
      continue;
    }
    for (const unit of mine) {
      const says = [lineKey(unit), ...(unit.about?.words ?? [])].join("\n");
      const had = same.get(says);
      if (had) {
        had.of += line.of ?? 1;
        Object.assign(had.line, alsoAt(had.line, unit));
        continue;
      }
      const first = { ...unit };
      same.set(says, { line: first, of: line.of ?? 1 });
      out.push(first);
    }
  }
  for (const { line, of } of same.values()) if (of < count) line.text += EXPLAIN.inOf(of, count);
  return out;
}

/** The lines as an edit is told by them: one of several blocks — each block; none for lines kept before they said what they are about. */
export const linesToTell = (
  lines: readonly ExplainLine[],
): Array<{ key: string; pair?: string[] } & NonNullable<ExplainLine["about"]>> =>
  lines
    .flatMap((l) => l.split ?? [l])
    .flatMap((l) =>
      l.about
        ? [{ key: lineKey(l), ...l.about, ...(l.pair ? { pair: l.pair.map(lineKey) } : {}) }]
        : [],
    );

/** An element in both versions that changed: the names one of them has alone and the values that changed; none such — its own. */
function aboutChange(
  x: SnapNode,
  y: SnapNode,
  changes: DiffItem["changes"],
): NonNullable<ExplainLine["about"]> {
  const [was, now] = [namesOf(x), namesOf(y)];
  const gone = was.filter((n) => !now.includes(n));
  const came = now.filter((n) => !was.includes(n));
  const values = changes.flatMap((c) =>
    c.field === "size" || c.field === "place" ? [] : [c.before, c.after],
  );
  const said = values.filter((v): v is string => !!v).map((v) => clip(v, 80));
  const names = gone.length || came.length ? [...gone, ...came] : now;
  return {
    names,
    ...(gone.length && came.length ? { gone } : {}),
    words: [...new Set(said)],
  };
}

/** `line` standing where `more`, the same line of an alike element, stands as well: the nodes of both, block by block. */
function alsoAt(line: ExplainLine, more: ExplainLine): ExplainLine {
  const each = (own: ExplainLine[] | undefined, others: ExplainLine[] | undefined) =>
    own?.map((l, k) => {
      const same = others?.[k];
      return same && lineKey(same) === lineKey(l) ? alsoAt(l, same) : l;
    });
  const split = each(line.split, more.split);
  const pair = each(line.pair, more.pair);
  return {
    ...line,
    ...(line.at && more.at
      ? {
          at: {
            base: [...new Set([...line.at.base, ...more.at.base])],
            branch: [...new Set([...line.at.branch, ...more.at.branch])],
          },
        }
      : {}),
    ...(split ? { split } : {}),
    ...(pair ? { pair } : {}),
  };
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
        had.line = alsoAt(had.line, line);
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
      ...(line.at ? { at: line.at } : {}),
      ...(line.about ? { about: line.about } : {}),
      ...(line.split ? { split: line.split } : {}),
      ...(line.pair ? { pair: line.pair } : {}),
    }));
}

/** The lines as one line under the item's name and as the agent reads them («+ … · → … · ↔ …»), or by `sep` (a callout). */
export const explainDetail = (lines: readonly ExplainLine[], sep = " · "): string =>
  lines.map((l) => `${l.sign} ${l.text}`).join(sep);
