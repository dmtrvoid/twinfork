// What a «values differ» item calls its field and its rows: a table cell by its column's header
// («Amount»), any other element by its kind and class («Text .money»); each row by its own words —
// a heading in it, else its first text that is not the changed element («Figma seats», «Website»).
// Pure, over the snapshot's nodes and their children (diff.ts gives its tree).
import { nameClass, noun } from "./labels.js";
import type { SnapNode } from "./protocol.js";

/** The nodes of a snapshot and the children of each, in page order. */
export interface Nodes {
  n: SnapNode[];
  kids: number[][];
}

const CELL = new Set(["cell", "gridcell", "columnheader", "rowheader"]);
const isCell = (x: SnapNode | undefined) => CELL.has(x?.role ?? "");

/** The first node under `root` (itself included), page order, that `pred` takes. */
function first(t: Nodes, root: number, pred: (x: SnapNode) => boolean): SnapNode | undefined {
  const x = t.n[root];
  if (!x) return undefined;
  if (pred(x)) return x;
  for (const k of t.kids[root] ?? []) {
    const hit = first(t, k, pred);
    if (hit) return hit;
  }
  return undefined;
}

const ancestor = (t: Nodes, i: number, pred: (x: SnapNode) => boolean): number => {
  for (let p = t.n[i]?.parent ?? -1; p >= 0; p = t.n[p]?.parent ?? -1)
    if (pred(t.n[p] as SnapNode)) return p;
  return -1;
};

/** The cells right under a row, in order. */
export const cellsOf = (t: Nodes, row: number): number[] =>
  (t.kids[row] ?? []).filter((k) => isCell(t.n[k]));

/** The words of each column's header in the table `row` stands in; none — no table, or no header row in it. */
export function headsOf(t: Nodes, row: number, memo: Map<number, string[]>): string[] {
  const table = ancestor(t, row, (p) => p.role === "table" || p.role === "grid");
  if (table < 0) return [];
  const hit = memo.get(table);
  if (hit) return hit;
  const head = headRow(t, table);
  const out = head ? cellsOf(t, head.i).map((th) => wordsUnder(t, th)) : [];
  memo.set(table, out);
  return out;
}

const headRow = (t: Nodes, table: number): SnapNode | undefined =>
  first(t, table, (r) => (t.kids[r.i] ?? []).some((k) => t.n[k]?.role === "columnheader"));

export const wordsUnder = (t: Nodes, i: number): string =>
  [t.n[i]?.text ?? "", ...(t.kids[i] ?? []).map((k) => wordsUnder(t, k))]
    .filter((w) => w !== "")
    .join(" ");

/** The header of the column a cell (or an element right inside one) stands in; "" — none. */
export function columnOf(t: Nodes, i: number): string {
  const x = t.n[i];
  const cell = isCell(x) ? i : x && isCell(t.n[x.parent]) ? x.parent : -1;
  const row = t.n[cell]?.parent ?? -1;
  if (cell < 0 || row < 0) return "";
  const at = cellsOf(t, row).indexOf(cell);
  const table = ancestor(t, row, (p) => p.role === "table" || p.role === "grid");
  if (table < 0) return "";
  const head = headRow(t, table);
  const th = head && cellsOf(t, head.i)[at];
  return th === undefined ? "" : (first(t, th, (h) => !!h.text)?.text ?? "");
}

/** The field of a «values differ» item: its column, else the element's kind and class. */
export function fieldOf(t: Nodes, i: number): { field: string; column: boolean } {
  const column = columnOf(t, i);
  if (column) return { field: column, column: true };
  const x = t.n[i] as SnapNode;
  const cls = nameClass(x.classes);
  return { field: `${noun(x)}${cls ? ` .${cls}` : ""}`, column: false };
}

/**
 * Each changed element's row: the child of the elements' nearest common ancestor it lies in, named
 * by a heading in it, else by its first text outside the changed element; "" — the row has no words.
 */
export function rowNames(t: Nodes, at: number[]): string[] {
  const chain = (i: number) => {
    const out = [i];
    for (let p = t.n[i]?.parent ?? -1; p >= 0; p = t.n[p]?.parent ?? -1) out.push(p);
    return out.reverse();
  };
  const chains = at.map(chain);
  let depth = 0;
  while (chains.every((c) => c.length > depth + 1 && c[depth] === chains[0]?.[depth])) depth++;
  return at.map((i, k) => {
    const row = chains[k]?.[depth] ?? i;
    const inside = (x: SnapNode) => x.i === i || chain(x.i).includes(i);
    const named =
      first(t, row, (x) => x.role === "heading" && !!x.text && !inside(x)) ??
      first(t, row, (x) => !!x.text && !inside(x));
    return named?.text ?? "";
  });
}
