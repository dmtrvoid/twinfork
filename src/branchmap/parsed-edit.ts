// A changed JS or TS file of a branch, parsed — its tree with what nothing runs set apart, and the nodes
// an edit of it is told by. A pure leaf for edit-place.ts (oxc-parser: the keeper's side only).
import { parseSync } from "oxc-parser";
import { clip } from "../text/labels.js";
import { MAX_TEXT } from "./edit-touches.js";
import { erasedWhole, TYPE_KEYS } from "./runs-as.js";
import { isNode, lineStarts, type Node, WRAPPER } from "./scopes.js";
import type { DiffFile } from "./types.js";

/** The part of a diff's file that is read. `removedLines` — to find what changed inside a line; without it, whole lines. */
export type Edit = Pick<DiffFile, "path" | "hunks"> &
  Partial<Pick<DiffFile, "status" | "removedLines">>;

export interface File {
  path: string;
  text: string;
  program: Node;
  starts: number[];
  parents: Map<Node, Node>;
  /** What an edit is told by: nodes with no nodes inside, in the order of the text. */
  leaves: Node[];
  /** Every node, outer before inner. */
  nodes: Node[];
  /** Comments and types: nothing runs there. */
  silent: Array<{ start: number; end: number }>;
  /** Identifiers by name. */
  names: Map<string, Node[]>;
  /** `"use server"` at the top. */
  server: boolean;
}

export const list = (v: unknown): Node[] => (Array.isArray(v) ? v.filter(isNode) : []);
export const node = (v: unknown): Node | null => (isNode(v) ? v : null);

export function read(path: string, text: string): File | null {
  // A `.js` file with JSX (older React apps): JSX only adds to the language, so the second reading guesses nothing.
  const program = parsed(path, text) ?? (/\.js$/.test(path) ? parsed(`${path}x`, text) : null);
  if (!program) return null;
  const file: File = {
    path,
    text,
    program: program.program,
    starts: lineStarts(text),
    parents: new Map(),
    leaves: [],
    nodes: [],
    silent: program.comments,
    names: new Map(),
    server: hasDirective(program.program, "use server"),
  };
  const walk = (n: Node, parent: Node | null): void => {
    if (parent) file.parents.set(n, parent);
    file.nodes.push(n);
    let inner = false;
    for (const [k, v] of Object.entries(n)) {
      if (k === "parent") continue;
      for (const c of Array.isArray(v) ? v : [v]) {
        if (!isNode(c)) continue;
        if (TYPE_KEYS.has(k) || erasedWhole(c)) {
          file.silent.push(c);
          continue;
        }
        inner = true;
        walk(c, n);
      }
    }
    if (n.type === "Identifier" || n.type === "JSXIdentifier") {
      const name = String(n.name);
      const known = file.names.get(name);
      if (known) known.push(n);
      else file.names.set(name, [n]);
    }
    if (!inner && n.type !== "Program" && n.type !== "JSXEmptyExpression") file.leaves.push(n);
  };
  walk(file.program, null);
  file.leaves.sort((a, b) => a.start - b.start);
  return file;
}

export function parsed(path: string, text: string) {
  try {
    const r = parseSync(path, text);
    if (r.errors.length) return null;
    const comments = r.comments.map((c) => ({ start: c.start, end: c.end }));
    /** The names it gives out; what `export *` hands on is not among them. */
    const exported = r.module.staticExports.flatMap((x) =>
      x.entries.flatMap((e) => (e.exportName.name ? [e.exportName.name] : [])),
    );
    return { program: r.program as unknown as Node, comments, exported };
  } catch {
    return null;
  }
}

/** `"use server"` as the first statements of a program or of a function's body. */
export const hasDirective = (n: Node | null, words: string): boolean =>
  list(n?.body).some((s) => s.directive === words);

/** A node as written, on one line, cut (of a long one the start is enough: spaces run together). */
export const source = (file: File, n: Node) =>
  clip(file.text.slice(n.start, Math.min(n.end, n.start + 400)).replace(/\s+/g, " "), 60);

// ---------- What changed ----------

/** A changed piece of the text; `whole` — its lines, not what differs inside one; `gap` — nothing is left of it. */
export interface Range {
  from: number;
  to: number;
  line: number;
  whole: boolean;
  gap?: true;
}

/**
 * What the hunks changed. A hunk that replaces as many lines as it adds is read line by line, so `if (x) return 500` →
 * `503` is the return and not the condition; the diff's removed lines are trimmed and without blank ones.
 */
export function changedRanges(file: File, edit: Edit): Range[] {
  const lineAt = (n: number) => {
    const from = file.starts[n - 1] ?? file.text.length;
    const raw = file.text.slice(from, file.starts[n] ?? file.text.length);
    return { from: from + (raw.length - raw.trimStart().length), text: raw.trim() };
  };
  const all = edit.removedLines ?? [];
  // The diff keeps the first lines only: past them what was removed is not known.
  const last = all.length >= MAX_TEXT ? (all.at(-1)?.line ?? 0) : Number.POSITIVE_INFINITY;
  const out: Range[] = [];
  for (const h of edit.hunks) {
    const before = h.lines === 0 ? h.start + 1 : h.start;
    const removed =
      edit.removedLines && before < last
        ? all.filter((l) => l.line === before).map((l) => l.text)
        : undefined;
    if (h.lines === 0) {
      // Only blank lines or comments went: nothing.
      if (removed?.every((t) => /^(?:\/\/|\/\*|\*)/.test(t))) continue;
      const at = file.starts[h.start] ?? file.text.length;
      const line = Math.max(1, Math.min(before, file.starts.length));
      out.push({ from: at, to: at, line, whole: false, gap: true });
      continue;
    }
    const added = Array.from({ length: h.lines }, (_, i) => h.start + i)
      .map((n) => ({ line: n, ...lineAt(n) }))
      .filter((l) => l.text !== "");
    const paired = removed?.length === added.length;
    for (const [i, l] of added.entries()) {
      const was = paired ? removed?.[i] : undefined;
      if (was === undefined)
        out.push({ from: l.from, to: l.from + l.text.length, line: l.line, whole: true });
      else
        for (const [a, b] of inLine(was, l.text))
          out.push({ from: l.from + a, to: l.from + b, line: l.line, whole: false });
    }
  }
  return out;
}

/** Words, spaces and signs of a line. */
const tokensOf = (s: string): string[] => s.match(/[\p{L}\p{N}_$]+|\s+|[^\p{L}\p{N}_$\s]/gu) ?? [];

/** A line of more than this many pairs of words is read whole (a table of data, a bundle). */
const PAIRS = 200_000;
/** The end of a statement, a list's comma, spaces: nothing is told by them. */
const PLAIN = /^[\s,;]*$/;

/**
 * What differs in a line, word by word (the longest common run of words), as ranges of the new one; an empty range — only
 * something that went. `f(a ?? 0)` → `g(f(a ?? 0))` is `g(` and `)`, not the `0`.
 */
function inLine(was: string, now: string): Array<[number, number]> {
  const [a, b] = [tokensOf(was), tokensOf(now)];
  if (a.length * b.length > PAIRS) return [[0, now.length]];
  // most[i][j] — the longest common run of a[i…] and b[j…].
  const most = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  const of = (i: number, j: number) => most[i]?.[j] ?? 0;
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      (most[i] as number[])[j] =
        a[i] === b[j] ? of(i + 1, j + 1) + 1 : Math.max(of(i + 1, j), of(i, j + 1));
  const out: Array<[number, number]> = [];
  let [from, to, went] = [0, 0, ""];
  const close = () => {
    if (!PLAIN.test(now.slice(from, to)) || !PLAIN.test(went)) out.push([from, to]);
    went = "";
  };
  let [i, j] = [0, 0];
  while (i < a.length || j < b.length) {
    const [x, y] = [a[i], b[j]];
    if (x !== undefined && x === y) {
      close();
      i++;
      j++;
      from = to += x.length;
    } else if (x !== undefined && (y === undefined || of(i + 1, j) >= of(i, j + 1))) {
      went += x;
      i++;
    } else {
      to += y?.length ?? 0;
      j++;
    }
  }
  close();
  return out;
}

/** The nodes a changed piece is told by: the leaves in it, else (an operator, a keyword) the innermost node around it. */
export function nodesIn(file: File, r: Range): Node[] {
  if (r.from === r.to && file.silent.some((s) => s.start < r.from && s.end > r.from)) return [];
  if (r.gap) return [innermost(file, (n) => n.start < r.from && n.end > r.from) ?? file.program];
  let text = file.text.slice(r.from, r.to);
  for (const s of file.silent) {
    const [a, b] = [Math.max(s.start, r.from), Math.min(s.end, r.to)];
    if (a < b) text = text.slice(0, a - r.from) + " ".repeat(b - a) + text.slice(b - r.from);
  }
  if (r.from !== r.to && !text.trim()) return [];
  const leaves: Node[] = [];
  for (let i = firstAfter(file.leaves, r.from); i < file.leaves.length; i++) {
    const n = file.leaves[i] as Node;
    if (n.start >= r.to) break;
    // An identifier's own range holds its type: `name?: string`.
    const end = n.type === "Identifier" ? n.start + String(n.name).length : n.end;
    const [a, b] = [Math.max(n.start, r.from), Math.min(end, r.to)];
    if (a < b && /\S/.test(file.text.slice(a, b))) leaves.push(n);
  }
  if (leaves.length) return leaves;
  // Closing brackets and tags of their own line.
  if (r.whole && /^[\s(){}[\];,<>/]*$/.test(text)) return [];
  const around = innermost(file, (n) => n.start <= r.from && n.end >= r.to);
  return around ? [around] : [];
}

/** The index of the first leaf that ends past `at`: leaves stand one after another. */
function firstAfter(leaves: readonly Node[], at: number): number {
  let [lo, hi] = [0, leaves.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((leaves[mid] as Node).end > at) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

function innermost(file: File, test: (n: Node) => boolean): Node | null {
  let best: Node | null = null;
  // Of two as small, the one the piece stands after: what was cut off belonged to it.
  for (const n of file.nodes)
    if (test(n) && (!best || n.end - n.start < best.end - best.start)) best = n;
  return best;
}

export const isCall = (n: Node): boolean =>
  n.type === "CallExpression" || n.type === "NewExpression";

/** Out of `(…)`, `… as T`, `await …`. */
export function unwrapped(n: Node | null): Node | null {
  let out = n;
  while (out && (WRAPPER.has(out.type) || /^(?:Await|Chain)Expression$/.test(out.type)))
    out = node(out.type === "AwaitExpression" ? out.argument : out.expression);
  return out;
}
