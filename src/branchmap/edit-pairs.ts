// Which atom of base became which of the branch. A part of edit-code.ts.

import { type Atom, inTemplate } from "./edit-atoms.js";
import { childrenOf } from "./edit-names.js";
import type { EditedFile, Joined } from "./edit-piece.js";
import { isNode, type Node } from "./scopes.js";

export const KEYWORDS = new Set(
  "const let var return if else for of in while new typeof await async function class import export from default null undefined true false type interface extends as void string number boolean this throw try catch finally switch case break continue".split(
    " ",
  ),
);

/** What a text is told by: not its tags, attributes' names and keywords. */
export const content = (text: string): string[] =>
  partsOf(text.replace(/<\/?[\w.-]+/g, " ").replace(/\b[\w-]+=(?=["'{])/g, " ")).filter(
    (w) => !KEYWORDS.has(w),
  );

/** Words and numbers. */
const partsOf = (text: string): string[] => text.match(/[\p{L}\p{N}_$-]+/gu) ?? [];

export const textOf = (a: Atom): string => a.lines.map((n) => a.v.lines[n - 1] ?? "").join("\n");

export function alike(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const left = new Map<string, number>();
  for (const w of a) left.set(w, (left.get(w) ?? 0) + 1);
  let both = 0;
  for (const w of b) {
    const n = left.get(w) ?? 0;
    if (n) {
      both++;
      left.set(w, n - 1);
    }
  }
  return (2 * both) / (a.length + b.length);
}

/** What the unit is, for two of a kind: `<h1>`, `const rows`, `ReturnStatement`. */
export function label(n: Node | null): string {
  if (!n) return "";
  if (n.type === "JSXElement") return `<${jsxName((n.openingElement as Node).name)}>`;
  if (/^Export(?:Named|Default)Declaration$/.test(n.type) && isNode(n.declaration))
    return label(n.declaration);
  // Two imports are one in two versions only when they read one module.
  if (isNode(n.source)) return `${n.type} ${String(n.source.value)}`;
  return n.type;
}

export const jsxName = (n: unknown): string =>
  !isNode(n)
    ? ""
    : n.type === "JSXMemberExpression"
      ? `${jsxName(n.object)}.${jsxName(n.property)}`
      : n.type === "JSXNamespacedName"
        ? `${jsxName(n.namespace)}:${jsxName(n.name)}`
        : String(n.name ?? "");

/** Below this two pieces have too little in common to be one piece in two versions. */
export const ALIKE = 0.34;

/** A unit whose first line did not change is the same unit in both versions, whichever of its lines did in each. */
export function sameUnits(
  f: EditedFile,
  olds: readonly Atom[],
  news: readonly Atom[],
  sets: Joined<Atom>,
): void {
  /** The line of the branch an unchanged line of base is. */
  const nowAt = (line: number): number | null => {
    let shift = 0;
    for (const h of f.hunks) {
      if (h.oldStart > line) break;
      if (h.oldEnd >= line) return null;
      shift += h.end - h.start - (h.oldEnd - h.oldStart);
    }
    return line + shift;
  };
  const first = (a: Atom) => (a.node && !a.whole && !a.kind ? a.v.lineOf(a.node.start) : null);
  for (const o of olds) {
    const line = first(o);
    const there = line === null ? null : nowAt(line);
    if (there === null) continue;
    const n = news.find((x) => first(x) === there && label(x.node) === label(o.node));
    // A long text of a template is cut as git cut it: its parts are not one thing.
    if (n && !inTemplate(o.v, o.lines[0] ?? 0) && !inTemplate(n.v, n.lines[0] ?? 0))
      sets.join(n, o);
  }
}

/** Pairs base's atoms with the branch's; what comes back — those paired by their place alone: to be proved by what they run. */
export function pairAtoms(
  was: readonly Atom[],
  now: readonly Atom[],
  sets: Joined<Atom>,
  hunks: number,
): Set<Atom> {
  const guessed = new Set<Atom>();
  for (let h = 0; h < hunks; h++) {
    const all = (atoms: readonly Atom[]) =>
      atoms.filter((a) => a.hunks.has(h)).map((a) => ({ a, words: content(textOf(a)) }));
    let olds = all(was);
    let news = all(now);
    if (!olds.length || !news.length) continue;
    const kindOf = (a: Atom) => a.kind ?? "code";
    const match = (o: (typeof olds)[number], n: (typeof news)[number]): void => {
      sets.join(n.a, o.a);
      olds = olds.filter((x) => x !== o);
      news = news.filter((x) => x !== n);
    };
    // The same lines further in: an element got a wrapper around it.
    for (const o of olds) {
      const lines = o.a.lines.map((n) => (o.a.v.lines[n - 1] ?? "").trim()).filter(Boolean);
      const into = news.find(({ a }) => {
        const have = new Set(a.lines.map((n) => (a.v.lines[n - 1] ?? "").trim()));
        return (
          o.words.length > 0 && a.lines.length > lines.length && lines.every((l) => have.has(l))
        );
      });
      if (into) {
        sets.join(into.a, o.a);
        olds = olds.filter((x) => x !== o);
      }
    }
    const met = (x: { a: Atom }, others: readonly { a: Atom }[]) =>
      others.some((y) => sets.top(y.a) === sets.top(x.a));
    const [left, right] = [olds.filter((o) => !met(o, news)), news.filter((n) => !met(n, olds))];
    [olds, news] = [left, right];
    const ranked = olds
      .flatMap((o) =>
        news.map((n) => ({
          o,
          n,
          score:
            kindOf(o.a) === kindOf(n.a) && !otherModules(o.a, n.a)
              ? alike(o.words, n.words) + (holds(n.a, label(o.a.node)) ? 0.1 : 0)
              : 0,
        })),
      )
      .filter((x) => x.score >= ALIKE)
      .sort((a, b) => b.score - a.score);
    for (const { o, n } of ranked) {
      if (!olds.includes(o) || !news.includes(n)) continue;
      match(o, n);
    }
    // The only one of its kind on both sides: what stood there was replaced.
    for (const o of [...olds]) {
      const same = (x: { a: Atom }) =>
        label(x.a.node) === label(o.a.node) && kindOf(x.a) === kindOf(o.a);
      const [n, more] = news.filter(same);
      if (!n || more || olds.filter(same).length > 1) continue;
      if (isOwnThing(o.a)) guessed.add(o.a);
      match(o, n);
    }
    const [o, o2] = olds;
    const [n, n2] = news;
    // The only two left: one stands where the other stood.
    if (
      o &&
      n &&
      !o2 &&
      !n2 &&
      !otherModules(o.a, n.a) &&
      kindOf(o.a) === kindOf(n.a) &&
      isPage(o.a) === isPage(n.a)
    ) {
      if (isOwnThing(o.a) && isOwnThing(n.a)) guessed.add(o.a);
      sets.join(n.a, o.a);
    }
  }
  return guessed;
}

/** The unit is of that kind, or has one right inside: it got a wrapper. */
const holds = (a: Atom, kind: string): boolean =>
  label(a.node) === kind ||
  (a.whole && !!a.node && childrenOf(a.node).some(([, c]) => label(c) === kind));

const otherModules = (a: Atom, b: Atom): boolean =>
  (!!a.node?.source || !!b.node?.source) && label(a.node) !== label(b.node);

/** `{open && …}`, `const [open] = …`: with nothing in common two of them are two things, not one replaced. */
const isOwnThing = (a: Atom): boolean =>
  /^JSXExpressionContainer$|Declaration$/.test(label(a.node));

export const isPage = (a: Atom): boolean => !!a.node && a.node.type.startsWith("JSX");
