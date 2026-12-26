// The code of one change of a branch told as reasons, as the strip under the site shows it: its files by the role the writer
// gave them, and out of a file's diff its own lines alone. A file's diff holds what other changes did there too: those lines
// are left out and only counted — never drawn as this change's. Pure.

import type { Fragment, FragmentRole, Named, Reason, ReasonsFile } from "../reasons/types.js";
import type { CodeFile, CodeLine } from "./code.js";

/** A piece of the change in one file, with the lines of it that are the change's. */
interface Piece {
  of: Fragment;
  lines: Named["lines"];
}

export interface ReasonFile {
  path: string;
  /** The strongest of its pieces' roles: a file with a main place is a main file. */
  role: FragmentRole;
  /** Only the branch has it / only base has it / both do. */
  is: "new" | "deleted" | "changed";
  /** The change's own lines. */
  added: number;
  removed: number;
  pieces: Piece[];
  /** Places of the file that are other changes', and those no change names. */
  others: number;
  untold: number;
  /** The other changes that name some of these very lines too. */
  also: string[];
}

export interface ReasonTabs {
  main: ReasonFile[];
  needed: ReasonFile[];
  tests: ReasonFile[];
}

const STRENGTH: Record<FragmentRole, number> = { main: 0, supporting: 1, test: 2 };

const within = (lines: Named["lines"], n: number) =>
  !lines || lines.some(([from, to]) => n >= from && n <= to);

/** The branch's lines of `f` that `lines` holds. */
const ownAdded = (f: Fragment, lines: Named["lines"]): number[] => {
  const out: number[] = [];
  for (let n = f.start; n <= f.end; n++) if (within(lines, n)) out.push(n);
  return out;
};

/** The change's own lines of `f` in the branch's file, as stretches; none — the piece only removes. */
export function ownStretches(f: Fragment, lines: Named["lines"]): [number, number][] {
  const out: [number, number][] = [];
  for (const n of ownAdded(f, lines)) {
    const last = out.at(-1);
    if (last && last[1] === n - 1) last[1] = n;
    else out.push([n, n]);
  }
  return out;
}

/** Both hold the same changed line of `f`; of a piece with nothing added — the piece. */
const meet = (f: Fragment, a: Named["lines"], b: Named["lines"]): boolean =>
  f.end < f.start || ownAdded(f, a).some((n) => within(b, n));

/** The files of a change, in the order it was told. */
export function filesOf(
  reason: Pick<Reason, "fragments">,
  file: Pick<ReasonsFile, "fragments"> & { reasons: Pick<Reason, "name" | "fragments">[] },
): ReasonFile[] {
  const byId = new Map(file.fragments.map((f) => [f.id, f]));
  const out = new Map<string, ReasonFile>();
  for (const x of reason.fragments) {
    const of = byId.get(x.id);
    if (!of) continue;
    const at = out.get(of.file) ?? {
      path: of.file,
      role: x.role,
      // No line of the branch's file is left to stand at: the file went.
      is: of.added ? "new" : of.start === 0 ? "deleted" : "changed",
      added: 0,
      removed: 0,
      pieces: [],
      others: 0,
      untold: 0,
      also: [],
    };
    out.set(of.file, at);
    at.pieces.push({ of, lines: x.lines });
    if (STRENGTH[x.role] < STRENGTH[at.role]) at.role = x.role;
    at.added += ownAdded(of, x.lines).length;
    at.removed += of.lines.filter((l) => l.startsWith("-")).length;
  }
  /** Whoever else names the piece, by its id. */
  const named = new Map<string, { by: string; lines: Named["lines"] }[]>();
  for (const r of file.reasons)
    if (r !== reason)
      for (const x of r.fragments)
        named.set(x.id, [...(named.get(x.id) ?? []), { by: r.name, lines: x.lines }]);
  for (const f of file.fragments) {
    const at = out.get(f.file);
    if (!at) continue;
    const mine = at.pieces.find((p) => p.of === f);
    const rest = named.get(f.id) ?? [];
    if (!mine) {
      if (rest.length) at.others++;
      else at.untold++;
      continue;
    }
    // What the piece removed made way for each of its stretches: those lines are of every change that names one.
    const removes = f.lines.some((l) => l.startsWith("-"));
    const shared = rest.filter((r) => meet(f, mine.lines, r.lines));
    for (const { by } of removes ? rest : shared) if (!at.also.includes(by)) at.also.push(by);
    // Another change's stretch of the same piece is a place of its own.
    if (shared.length < rest.length) at.others++;
  }
  return [...out.values()];
}

/** The files as the strip's tabs: the main ones — those with a base to compare first —, what they need, the tests. */
export function tabsOf(files: readonly ReasonFile[]): ReasonTabs {
  const of = (role: FragmentRole) => files.filter((f) => f.role === role);
  const main = of("main");
  return {
    main: [...main.filter((f) => f.is === "changed"), ...main.filter((f) => f.is !== "changed")],
    needed: of("supporting"),
    tests: of("test"),
  };
}

/**
 * The change's own lines out of the file's diff, each run with the unchanged line before and after it. A line of another
 * change — of another place, or of another stretch of the same one — is in none of them.
 */
export function linesOf(file: ReasonFile, code: CodeFile): CodeLine[][] {
  const own = (l: CodeLine): boolean =>
    file.pieces.some(({ of, lines }) =>
      l.kind === "+"
        ? l.branch !== null && l.branch >= of.start && l.branch <= of.end && within(lines, l.branch)
        : l.kind === "-" && l.base !== null && l.base >= of.oldStart && l.base <= of.oldEnd,
    );
  return code.hunks.flatMap((hunk) => {
    const mine = hunk.map(own);
    const out: CodeLine[][] = [];
    let run: CodeLine[] | null = null;
    hunk.forEach((l, i) => {
      const beside = l.kind === " " && (mine[i - 1] || mine[i + 1]);
      if (!mine[i] && !beside) {
        run = null;
        return;
      }
      if (!run) {
        run = [];
        out.push(run);
      }
      run.push(l);
    });
    return out;
  });
}

/** At most `most` lines of the hunks, from the top; the last one may be cut. */
export function firstLines(
  hunks: readonly (readonly CodeLine[])[],
  most: number,
): (readonly CodeLine[])[] {
  const out: (readonly CodeLine[])[] = [];
  let left = most;
  for (const h of hunks) {
    if (left <= 0) break;
    out.push(h.length > left ? h.slice(0, left) : h);
    left -= h.length;
  }
  return out;
}

/** The number of a changed line in its own version: of an added one the branch's, of a removed one base's; null — unchanged. */
const numberOf = (l: CodeLine): { side: "base" | "branch"; n: number } | null => {
  if (l.kind === "+" && l.branch !== null) return { side: "branch", n: l.branch };
  if (l.kind === "-" && l.base !== null) return { side: "base", n: l.base };
  return null;
};

/**
 * The lines a comment takes when the person presses the number `from` and lets go at `to`: changed lines in a row on one side of
 * one drawn run, `from` always among them. A line that is not the change's, or did not change, ends them.
 */
export function pickedLines(
  hunk: readonly CodeLine[],
  side: "base" | "branch",
  from: number,
  to: number,
): { from: number; to: number } {
  const own = new Set(
    hunk.flatMap((l) => {
      const at = numberOf(l);
      return at?.side === side ? [at.n] : [];
    }),
  );
  const step = to < from ? -1 : 1;
  let end = from;
  while (end !== to && own.has(end + step)) end += step;
  return { from: Math.min(from, end), to: Math.max(from, end) };
}
