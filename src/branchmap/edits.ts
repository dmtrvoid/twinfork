// A branch's diff as edits: one edit — one cause in the code. In doubt whether it is one cause or two, it is two: one more
// click, where one edit of two would hide a change under the accept of another. Pure: the diff and both texts in, edits out.
// What always holds (I9): every changed line of both sides is in exactly one edit — `cutProblems` says where it is not.

import { posix } from "node:path";
import { isLockfile, unshownKind } from "./diff.js";
import { codePieces } from "./edit-code.js";
import { homesOf } from "./edit-homes.js";
import { jsonPieces } from "./edit-json.js";
import { markupPieces } from "./edit-markup.js";
import {
  type Around,
  changedLines,
  type EditedFile,
  type EditTier,
  hunksOf,
  Joined,
  type Lines,
  newPiece,
  type Piece,
  plain,
  type Side,
  wordsOf,
} from "./edit-piece.js";
import { plainPieces } from "./edit-plain.js";
import { isMigrationCode, SCHEMA_FILE, schemaPieces } from "./edit-schema.js";
import { SECTIONS_FILE, sectionPieces } from "./edit-sections.js";
import { STYLE_FILE, stylePieces } from "./edit-style.js";
import { MARKUP_FILE } from "./markup.js";
import { JS_FILE } from "./scopes.js";

export type { EditedFile, EditTier, Lines };
export { hunksOf };

/** Lines of one file an edit holds: a hunk or a part of one. */
export interface EditPart extends Lines {
  file: string;
}

export interface BranchEdit {
  tier: EditTier;
  parts: EditPart[];
  /** Words of the screen written in its lines: those that went and those that came. Empty — the code says none there. */
  words: { was: string[]; now: string[] };
  /** Other code that runs as it did: names, a function taken out. */
  rewritten?: true;
}

/** An edit as the lines it holds: what a cut of a diff is checked by. */
export type Cut = Pick<BranchEdit, "tier" | "parts">;

/**
 * `roots` — the folders of the project's services and packages (`readDiff`): what kind a file is is read below them.
 * `loaded` — the texts the app loads (`readDiff`): not documents, each whole one edit.
 */
export function editsOf(
  files: readonly EditedFile[],
  roots: readonly string[],
  loaded: ReadonlySet<string> = new Set(),
): BranchEdit[] {
  const notCode = (f: EditedFile) => unshownKind(f.path, roots) !== null || TOOLS.test(f.path);
  const inBasket = (f: EditedFile) => notCode(f) && !loaded.has(f.path);
  const around = aroundOf(files, (f) => !inBasket(f) && !isLockfile(f.path));
  // Nothing but documents changed: they are the branch's whole edit, and a site may draw them as its pages.
  const documents = files.every((f) => notCode(f) || isLockfile(f.path));
  const pieces = files.flatMap((f) => {
    const isText = loaded.has(f.path) || (documents && unshownKind(f.path, roots) === "doc");
    if (isText && f.hunks.length) return [wholeFile(f, "item")];
    const tier = inBasket(f) ? "basket" : "item";
    if (!f.hunks.length) return [lineless(f, tier)];
    // With no text to compare nothing says that it changes nothing.
    return tier === "basket" || f.untold ? [wholeFile(f, tier)] : piecesOf(f, around);
  });
  withBlanks(files, pieces);
  const groups = grouped(pieces).map((g) => ({ group: g, tier: tierOf(g, pieces) }));
  const edits = groups.filter((g) => g.tier !== "basket");
  // The basket asks for no decision: what of a file is in it is one row, whatever it is made of.
  const basket = new Map<string, Piece[]>();
  for (const { group, tier } of groups) {
    const file = group[0]?.file ?? "";
    if (tier === "basket") basket.set(file, [...(basket.get(file) ?? []), ...group]);
  }
  for (const group of basket.values()) edits.push({ group, tier: "basket" });
  return edits
    .map(({ group, tier }) => ({
      tier,
      parts: partsOf(files, group),
      words: wordsIn(group),
      ...(isRewritten(group) ? { rewritten: true as const } : {}),
    }))
    .filter((e) => e.parts.length > 0);
}

// ---------- Files → pieces ----------

/** Files the app never runs: what they change is in the basket, a row per file. */
const TOOLS =
  /(?:^|\/)(?:\.(?:github|gitlab|circleci|husky|vscode|idea|changeset|storybook)\/|(?:tsconfig[^/]*\.json|jsconfig\.json|biome\.jsonc?|renovate\.json|\.editorconfig|\.gitignore|\.gitattributes|\.gitlab-ci\.yml|\.nvmrc|\.node-version|\.prettier[^/]*|\.eslint[^/]*|\.stylelint[^/]*|\.lintstaged[^/]*|\.git-blame-ignore-revs|(?:eslint|prettier|stylelint|commitlint|vitest|jest|playwright|cypress|lint-staged)\.config\.[cm]?[jt]s|CODEOWNERS|LICENSE)$)/;

/** A file with no changed line — a picture, a file only moved: it is a change of the branch all the same. */
function lineless(f: EditedFile, tier: EditTier): Piece {
  const p = newPiece(f.path, tier);
  // A picture goes with whoever names it; a file only moved is itself what its importers changed for.
  if (f.from === undefined)
    p.follows = ["+", "-"].map((s) => `${s}file:${f.path.split("/").pop()}`);
  return p;
}

function piecesOf(f: EditedFile, around: Around): Piece[] {
  if (isLockfile(f.path)) return [{ ...wholeFile(f, "item"), follows: ["+deps", "-deps"] }];
  // A migration in code runs whole: its way up and its way back are one change of the database.
  if (isMigrationCode(f.path) && (f.base === null || f.branch === null))
    return [wholeFile(f, "item")];
  if (JS_FILE.test(f.path)) return codePieces(f, around) ?? plainPieces(f, around);
  if (SECTIONS_FILE.test(f.path)) return sectionPieces(f, around) ?? markupPieces(f, around);
  if (MARKUP_FILE.test(f.path)) return markupPieces(f, around);
  if (STYLE_FILE.test(f.path)) return stylePieces(f, around);
  if (SCHEMA_FILE.test(f.path)) return schemaPieces(f, around);
  const json = f.path.endsWith(".json") ? jsonPieces(f, around) : null;
  return json ?? plainPieces(f, around);
}

function wholeFile(f: EditedFile, tier: EditTier): Piece {
  const p = newPiece(f.path, tier);
  for (const n of changedLines(f, "+").keys()) p.now.add(n);
  for (const n of changedLines(f, "-").keys()) p.was.add(n);
  return p;
}

/** What the files say of each other: which of them a module is, and which words only one version has — of the files `said`. */
function aroundOf(files: readonly EditedFile[], said: (f: EditedFile) => boolean): Around {
  const bare = (p: string) => p.replace(/\.(?:d\.)?[cm]?[jt]sx?$/, "").replace(/\/index$/, "");
  const byPath = new Map(
    files.flatMap((f) =>
      [f.from, f.path].flatMap((p) =>
        p ? [[p, f.path] as const, [bare(p), f.path] as const] : [],
      ),
    ),
  );
  const words: Record<Side, Set<string>> = { "+": new Set(), "-": new Set() };
  for (const f of files.filter(said)) {
    for (const w of wordsOf(f.branch ?? "")) words["+"].add(plain(w));
    for (const w of wordsOf(f.base ?? "")) words["-"].add(plain(w));
  }
  const moduleOf: Around["moduleOf"] = (importer, module) => {
    if (!/^\.\.?(?:\/|$)/.test(module)) return undefined;
    const at = posix.join(posix.dirname(importer), module);
    return byPath.get(at) ?? byPath.get(bare(at));
  };
  return {
    moduleOf,
    ...homesOf(files, moduleOf),
    fresh: (side, word) => !words[side === "+" ? "-" : "+"].has(plain(word)),
  };
}

// ---------- Pieces → edits ----------

/** Names two pieces may both bring without being one edit: only a piece that takes one ties it. */
const needsTaker = (name: string): boolean => /^(?:mv:|lost:|[+-](?:w|p):)|\*$/.test(name);

function grouped(pieces: readonly Piece[]): Piece[][] {
  const sets = new Joined<Piece>(pieces);
  const index = (of: (p: Piece) => Iterable<string>) => {
    const out = new Map<string, Piece[]>();
    for (const p of pieces) for (const n of of(p)) out.set(n, [...(out.get(n) ?? []), p]);
    return out;
  };
  const takes = index((p) => p.takes);
  for (const [name, givers] of index((p) => p.gives)) {
    // A key of an answer is read in another file — the server's answer, the page's code. In one file names tie by themselves.
    const apart = /^[+-]w:/.test(name);
    const takers = (takes.get(name) ?? []).filter(
      (t) => !givers.includes(t) && !(apart && givers.some((g) => g.file === t.file)),
    );
    if (needsTaker(name) && !takers.length) continue;
    for (const p of [...givers, ...takers]) sets.join(givers[0] as Piece, p);
  }
  for (const same of index((p) => p.with).values())
    for (const p of same) sets.join(same[0] as Piece, p);

  // Then those with no cause of their own, each to the edit that has most to do with it.
  const strong = sets.groups();
  const groupOf = new Map(strong.flatMap((g) => g.map((p): [Piece, Piece[]] => [p, g])));
  const leads = (p: Piece) => p.follows === undefined;
  const size = (g: readonly Piece[]) => g.reduce((n, p) => n + p.now.size + p.was.size, 0);
  for (const own of strong) {
    if (own.some(leads)) continue;
    const votes = new Map<Piece[], number>();
    for (const name of new Set(own.flatMap((p) => p.follows ?? [])))
      for (const t of followed(name, pieces, takes)) {
        const g = groupOf.get(t) as Piece[];
        if (g !== own && g.some(leads))
          votes.set(g, (votes.get(g) ?? 0) + (t.reads.get(name) ?? 1));
      }
    // As many of both: to the edit it is a part of more — the bigger one.
    const [best] = [...votes].sort((a, b) => b[1] - a[1] || size(b[0]) - size(a[0]));
    if (best) sets.join(best[0][0] as Piece, own[0] as Piece);
  }
  return sets.groups();
}

/** The pieces a name of `follows` speaks of: takers of it, a changed line (`@+path:12`), a whole file (`+f:path`). */
function followed(
  name: string,
  pieces: readonly Piece[],
  takes: ReadonlyMap<string, Piece[]>,
): Piece[] {
  const line = /^@([+-])(.+):(\d+)$/.exec(name);
  if (line) {
    const n = Number(line[3]);
    return pieces.filter((p) => p.file === line[2] && (line[1] === "+" ? p.now : p.was).has(n));
  }
  const file = /^[+-]f:(.+)$/.exec(name)?.[1];
  if (file) return pieces.filter((p) => p.file === file);
  return takes.get(name) ?? [];
}

/** Names a framework calls by itself: no line of the project takes them. */
const CALLED =
  /^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|loader|action|meta|links|headers|config|middleware|proxy|metadata|viewport|generate\w+|get(?:Server|Static)\w+|handler|main|register|setup|load|actions|entries)$/;

function tierOf(group: readonly Piece[], all: readonly Piece[]): EditTier {
  const items = group.filter((p) => p.tier !== "basket");
  if (!items.length) return "basket";
  const idle = new Set(items.flatMap((p) => p.idle ?? []));
  const unused =
    items.every((p) => p.idle && !CALLED.test(p.idle.split(":").at(-1) ?? "")) &&
    !all.some((p) => !group.includes(p) && [...p.takes].some((t) => idle.has(t)));
  return unused ? "nothing" : "item";
}

/** A blank line has no cause: it goes with the line before it in its hunk, else with the one after. */
function withBlanks(files: readonly EditedFile[], pieces: Piece[]): void {
  for (const f of files) {
    const mine = pieces.filter((p) => p.file === f.path);
    const owner = new Map<string, Piece>();
    for (const p of mine) {
      for (const n of p.now) owner.set(`+${n}`, p);
      for (const n of p.was) owner.set(`-${n}`, p);
    }
    for (const h of f.hunks) {
      const units = unitsOf(h);
      let last: Piece | undefined;
      for (const [i, u] of units.entries()) {
        const own = owner.get(u);
        if (own) {
          last = own;
          continue;
        }
        const next = units.slice(i).find((x) => owner.has(x));
        let p = last ?? (next ? owner.get(next) : undefined);
        if (!p) {
          p = newPiece(f.path, "basket");
          p.with.add(`format:${f.path}`);
          pieces.push(p);
        }
        (u[0] === "+" ? p.now : p.was).add(Number(u.slice(1)));
        last = p;
      }
    }
  }
}

/** All that runs of it runs as it did (edit-code.ts marks such pieces). */
const isRewritten = (group: readonly Piece[]): boolean => {
  const run = group.filter((p) => p.tier !== "basket" && !p.follows);
  return (
    run.some((p) => p.with.has(`rewritten:${p.file}`)) &&
    run.every((p) => p.idle || p.with.has(`rewritten:${p.file}`))
  );
};

/** What the edit says on the screen: not the words both versions have. */
function wordsIn(group: readonly Piece[]): BranchEdit["words"] {
  const now = new Set(group.flatMap((p) => [...p.says["+"]]));
  const was = new Set(group.flatMap((p) => [...p.says["-"]]));
  return { was: [...was].filter((w) => !now.has(w)), now: [...now].filter((w) => !was.has(w)) };
}

/** A group's lines as parts of the hunks: runs of lines one after another. */
function partsOf(files: readonly EditedFile[], group: readonly Piece[]): EditPart[] {
  const parts: EditPart[] = [];
  for (const f of files) {
    const mine = group.filter((p) => p.file === f.path);
    if (!mine.length) continue;
    const now = new Set(mine.flatMap((p) => [...p.now]));
    const was = new Set(mine.flatMap((p) => [...p.was]));
    // No line of it: the file itself.
    if (!f.hunks.length) parts.push({ file: f.path, start: 1, end: 0, oldStart: 1, oldEnd: 0 });
    for (const h of f.hunks) {
      const news = runsOf(h.start, h.end, now);
      const olds = runsOf(h.oldStart, h.oldEnd, was);
      for (let i = 0; i < Math.max(news.length, olds.length); i++) {
        const [start, end] = news[i] ?? [h.start, h.start - 1];
        const [oldStart, oldEnd] = olds[i] ?? [h.oldStart, h.oldStart - 1];
        parts.push({ file: f.path, start, end, oldStart, oldEnd });
      }
    }
  }
  return parts;
}

function runsOf(from: number, to: number, held: ReadonlySet<number>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let n = from; n <= to; n++) {
    if (!held.has(n)) continue;
    const last = out.at(-1);
    if (last && last[1] === n - 1) last[1] = n;
    else out.push([n, n]);
  }
  return out;
}

/** The changed lines of a range by name: `+12` of the branch's version, `-7` of base's. */
export function unitsOf(l: Lines): string[] {
  const out: string[] = [];
  for (let n = l.start; n <= l.end; n++) out.push(`+${n}`);
  for (let n = l.oldStart; n <= l.oldEnd; n++) out.push(`-${n}`);
  return out;
}

/** I9: the changed lines that are in no edit, in two, or in an edit and not in the diff; empty — the diff is cut whole. */
export function cutProblems(
  files: readonly EditedFile[],
  edits: readonly Pick<Cut, "parts">[],
): string[] {
  const held = new Map<string, number>();
  for (const f of files)
    for (const h of f.hunks) for (const u of unitsOf(h)) held.set(`${f.path} ${u}`, 0);
  const problems: string[] = [];
  for (const e of edits)
    for (const p of e.parts)
      for (const u of unitsOf(p)) {
        const key = `${p.file} ${u}`;
        const n = held.get(key);
        if (n === undefined) problems.push(`${key} is not a changed line`);
        else held.set(key, n + 1);
      }
  for (const [key, n] of held) if (n !== 1) problems.push(`${key} is in ${n} edits`);
  return problems;
}
