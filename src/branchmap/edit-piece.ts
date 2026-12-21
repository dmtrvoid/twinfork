// A piece of an edit: the least of a diff that stands for itself — a statement, an element with its own attributes and
// words, a rule of a stylesheet, a statement of a migration — with the names it gives and takes. The readers of one
// language (edit-code.ts, edit-style.ts, edit-schema.ts) make pieces; edits.ts ties them, and knows no language.
/** Changed lines of both versions, 1-based; an empty side is the empty range right after line N: `[N + 1, N]`. */
export interface Lines {
  start: number;
  end: number;
  oldStart: number;
  oldEnd: number;
}

/** A file the branch changed: its text in both versions (null — not there, or not text) and the hunks of `git diff -U0`. */
export interface EditedFile {
  path: string;
  /** Its path in base, when the branch moved it. */
  from?: string;
  /** Its text; null — the version has no such file, unless `untold` says otherwise. */
  base: string | null;
  branch: string | null;
  /**
   * The file is there and its text is not: a submodule (a commit of another repository), or git did not hand it over. Both texts
   * are null then, and nothing of it can be proven harmless.
   */
  untold?: "submodule" | "unread";
  hunks: Lines[];
}

/**
 * `item` — may change what the app shows or does; `nothing` — runs, but nothing takes it; `basket` — cannot change
 * behaviour by nature (tests, comments, formatting, types only, developer tools).
 */
export type EditTier = "item" | "nothing" | "basket";

/** The hunks of one file's `git diff -U0`. */
export function hunksOf(diff: string): Lines[] {
  // `-8,0`: nothing of that side, right after line 8.
  const side = (from: string | undefined, count: string | undefined): [number, number] => {
    const n = Number(count ?? 1);
    const start = Number(from) + (n === 0 ? 1 : 0);
    return [start, start + n - 1];
  };
  return [...diff.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map((m) => {
    const [oldStart, oldEnd] = side(m[1], m[2]);
    const [start, end] = side(m[3], m[4]);
    return { start, end, oldStart, oldEnd };
  });
}

/*
 * The names of `gives` and `takes`, after the side they are on (`+` came, `-` went):
 *   x:file:name    what a file gives out          b:file:scope/name  a name inside a file
 *   n:name         an export by its name alone, for a module that is not told apart (a workspace's package)
 *   p:fn:param     a parameter; `#` — a plain one  m:file:type:key    a member of a type
 *   k:key          a member of a type, by its key  w:key              a key of an answer, read in another file
 *   c:class        a class of a style             v:--name, frames:…  a variable, an animation
 *   t:table        a table or a column, however it is written        a:/api/*  an address of the server
 *   j:key          a text of a JSON file          dep:name, file:name  a package, a picture
 *   async:file:fn  a function that became async   g:word             a name of a language no reader knows
 * and without a side, for both versions say it: mv:text (what moved), lost:… (a word that went over to a line beside),
 * db:table.column (a migration and the schema), made:file:name (made by this migration), col:… (a column of a table).
 */

export interface Piece {
  file: string;
  /** Its changed lines in the branch's version and in base's. */
  now: Set<number>;
  was: Set<number>;
  tier: EditTier;
  /** Names the diff brings (`+…`) or takes away (`-…`) here; whoever takes one is the same edit. */
  gives: Set<string>;
  takes: Set<string>;
  /** How many times it reads an imported name: the import goes where it serves most. */
  reads: Map<string, number>;
  /** The words of the screen written on its lines, in the branch's version and in base's. */
  says: Record<Side, Set<string>>;
  /** Pieces with one of these in common are one edit, whoever brought it. */
  with: Set<string>;
  /**
   * It has no cause of its own (an import, a comment): it goes with the piece that takes most of these names, and ties
   * nobody to nobody.
   */
  follows?: string[];
  /** A function the diff brings, by its name in `gives`: when nobody takes it, nothing runs it. */
  idle?: string;
}

/** `+` — the branch's version, `-` — base's. */
export type Side = "+" | "-";

/** What a reader of one file knows of the rest of the diff. */
export interface Around {
  /** The changed file a module is, read from `importer`; undefined — not changed, or a package. */
  moduleOf(importer: string, module: string): string | undefined;
  /** The changed file that declares `name` the changed module `path` gives out: itself, or one behind its `export *`. */
  homeOf(side: Side, path: string, name: string): string;
  /** A changed file and every changed one its `export *` hands on. */
  behind(side: Side, path: string): string[];
  /** The word is nowhere in the other version of the changed files: the diff brings it (`+`) or takes it away (`-`). */
  fresh(side: Side, word: string): boolean;
}

export const newPiece = (file: string, tier: EditTier = "item"): Piece => ({
  file,
  now: new Set(),
  was: new Set(),
  tier,
  gives: new Set(),
  takes: new Set(),
  reads: new Map(),
  says: { "+": new Set(), "-": new Set() },
  with: new Set(),
});

/** A name whichever way it is written: `audit_log`, `auditLog`, `AuditLog`. */
export const plain = (name: string): string => name.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

/** The words of a text as names are written in code and in styles: `total-banner__label`, `--accent`, `payeeId`. */
export const wordsOf = (text: string): string[] =>
  text.match(/[\p{L}\p{N}_$-]*[\p{L}_$][\p{L}\p{N}_$-]*/gu) ?? [];

/** The changed lines of a side, each with the index of its hunk. */
export function changedLines(f: EditedFile, side: Side): Map<number, number> {
  const out = new Map<number, number>();
  f.hunks.forEach((h, i) => {
    const [a, b] = side === "+" ? [h.start, h.end] : [h.oldStart, h.oldEnd];
    for (let n = a; n <= b; n++) out.set(n, i);
  });
  return out;
}

/**
 * The hunks that put code they do not touch into a comment or took it out — `/*` above it and `*\/` under it — by the name of
 * what they did: one thing has one name. `turned` — an unchanged line runs in one version and is a comment in the other.
 */
export function commentedOut(
  f: EditedFile,
  turned: (now: number, was: number) => boolean,
): Map<number, string> {
  const out = new Map<number, string>();
  const lines = (f.branch ?? "").split("\n");
  f.hunks.forEach((h, i) => {
    const next = f.hunks[i + 1];
    const shift = h.end - h.oldEnd;
    let [any, last] = [false, false];
    for (let n = h.end + 1; n < (next?.start ?? lines.length + 1); n++) {
      if (!lines[n - 1]?.trim()) continue;
      last = turned(n, n - shift);
      any ||= last;
    }
    if (!any) return;
    const name = out.get(i) ?? `commented ${i}`;
    out.set(i, name);
    if (next && last) out.set(i + 1, name);
  });
  return out;
}

/** Sets that grow together: `join(a, b)`, then `groups()`. */
export class Joined<T> {
  private up = new Map<T, T>();
  constructor(items: Iterable<T>) {
    for (const x of items) this.up.set(x, x);
  }
  top(x: T): T {
    let t = x;
    for (let u = this.up.get(t) as T; u !== t; u = this.up.get(t) as T) t = u;
    this.up.set(x, t);
    return t;
  }
  join(a: T, b: T): void {
    const [x, y] = [this.top(a), this.top(b)];
    if (x !== y) this.up.set(y, x);
  }
  groups(): T[][] {
    const out = new Map<T, T[]>();
    for (const x of this.up.keys()) {
      const t = this.top(x);
      const g = out.get(t);
      if (g) g.push(x);
      else out.set(t, [x]);
    }
    return [...out.values()];
  }
}
