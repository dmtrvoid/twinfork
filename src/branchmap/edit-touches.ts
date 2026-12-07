// What
// the changed lines of a file say of an edit the comparison found nothing for. «The screen is the same» claimed more
// than the tool knows; what it can tell is read here, from the diff alone. A pure leaf: the map of the branch asks it,
// the count and the screens read its answer (`FileGroup.touches`).
import { clip } from "../text/labels.js";
import { sameMoments } from "../text/moments.js";
import { middles } from "./edit-shape.js";
import type { DiffFile, EditTouches } from "./types.js";

/** Keep at most this many lines of text per file and side (`changedFiles`): past them the lines say nothing whole. */
export const MAX_TEXT = 400;

/** What a comparison of a file's two sides needs to know of its language. */
interface Syntax {
  /** `//` comments. */
  slashes?: boolean;
  /** `/* … *\/` comments. */
  block?: boolean;
  /** `#` comments, a whole line only: a `#` inside a line is often no comment (a colour, an anchor). */
  hash?: boolean;
  /** `--` comments. */
  dashes?: boolean;
  /** `<!-- … -->` comments. */
  html?: boolean;
  /** Indentation carries meaning, and the diff's lines are trimmed: only a comment alone is nothing. */
  indent?: boolean;
  /** JavaScript and its kin: a trailing comma, `{" "}`, the order of imports. */
  js?: boolean;
  /** Types are gone at run time. */
  types?: boolean;
}

const SYNTAXES: Array<[RegExp, Syntax]> = [
  [/\.(?:[cm]?ts|tsx)$/, { slashes: true, block: true, js: true, types: true }],
  [/\.(?:[cm]?js|jsx)$/, { slashes: true, block: true, js: true }],
  [/\.(?:vue|svelte|astro)$/, { slashes: true, block: true, html: true, js: true, types: true }],
  [/\.(?:css|pcss)$/, { block: true }],
  [/\.(?:scss|less)$/, { slashes: true, block: true }],
  [/\.(?:sass|styl)$/, { slashes: true, indent: true }],
  [/\.(?:html?|xml|svg|hbs|ejs)$/, { html: true }],
  [
    /\.(?:go|java|kts?|rs|c|cc|cpp|h|hpp|cs|swift|php|prisma|scala|dart)$/,
    { slashes: true, block: true },
  ],
  [/\.sql$/, { dashes: true, block: true }],
  [
    /(?:^|\/)\.env[^/]*$|\.(?:ya?ml|toml|ini|cfg|conf|sh|bash|zsh|py|rb|properties)$|(?:^|\/)(?:Dockerfile|Makefile)[^/]*$|(?:^|\/)\.[a-z]+ignore$/,
    { hash: true, indent: true },
  ],
];

const syntaxOf = (path: string): Syntax => SYNTAXES.find(([re]) => re.test(path))?.[1] ?? {};

/** Where the reader of one side's lines stands: inside a comment that opened on an earlier line. */
interface Open {
  block: boolean;
  html: boolean;
  /** The comment opened by `{/*`: its `}` closes with it. */
  jsx: boolean;
}

/** The end of the string that opens at `from`; -1 — it does not close on this line. */
function stringEnd(line: string, from: number): number {
  const quote = line[from];
  for (let i = from + 1; i < line.length; i++) {
    if (line[i] === "\\") i++;
    else if (line[i] === quote) return i;
  }
  return -1;
}

/** An opened tag with only text since it, and its closing further on the line: what stands there is text, not a comment. */
const TAG_OPEN_BEFORE = /<\p{L}[^<>]*>[^<>]*$/u;
const TAG_CLOSES_AFTER = /^[^<>]*<\//;
const inTagText = (line: string, at: number): boolean =>
  TAG_OPEN_BEFORE.test(line.slice(0, at)) && TAG_CLOSES_AFTER.test(line.slice(at));
const gluedToWord = (line: string, at: number): boolean =>
  at > 0 && /[\p{L}\p{N}]/u.test(line[at - 1] as string);

/**
 * `line` without its comments, strings left whole; `open` carries a comment over to the next line. Review of the second
 * batch, 5: a doubt is code. A mark in the text between tags, one glued to a word (`src/*.ts`), one in a template that goes on
 * to another line: no comment. A mark on a line of its own stays one: `// a` in a template or in JSX text cannot be told from
 * a comment by its line, and the rule is that such a line holds no comment.
 */
function stripComments(line: string, s: Syntax, open: Open): string {
  let out = "";
  let i = 0;
  while (i < line.length) {
    if (open.block) {
      const end = line.indexOf("*/", i);
      if (end < 0) return out;
      i = end + 2;
      open.block = false;
      if (open.jsx && line[i] === "}") i++;
      open.jsx = false;
      continue;
    }
    if (open.html) {
      const end = line.indexOf("-->", i);
      if (end < 0) return out;
      i = end + 3;
      open.html = false;
      continue;
    }
    const c = line[i] as string;
    if (c === '"' || c === "'" || c === "`") {
      const end = stringEnd(line, i);
      if (end >= 0) {
        out += line.slice(i, end + 1);
        i = end + 1;
        continue;
      }
      if (c === "`") return out + line.slice(i);
    }
    // A JSX comment takes its braces with it.
    if (s.js && s.block && line.startsWith("{/*", i)) {
      open.block = true;
      open.jsx = true;
      i += 3;
      continue;
    }
    if (s.block && line.startsWith("/*", i) && !gluedToWord(line, i) && !inTagText(line, i)) {
      open.block = true;
      i += 2;
      continue;
    }
    if (s.html && line.startsWith("<!--", i)) {
      open.html = true;
      i += 4;
      continue;
    }
    // After a space or at the start only: `http://a.example` in a text is no comment.
    const after = i === 0 || /\s/.test(line[i - 1] as string);
    if (after && s.slashes && line.startsWith("//", i) && !inTagText(line, i)) return out;
    if (after && s.dashes && line.startsWith("--", i)) return out;
    if (i === 0 && s.hash && c === "#") return "";
    out += c;
    i++;
  }
  return out;
}

/**
 * What may be a line inside a doc comment whose opening the diff does not have: `* Returns the sum.`, not `* price;`. It may
 * as well be a line of markdown in a template: only the lines above it in the file tell (`opensAbove`).
 */
const IN_DOC_COMMENT = /^\*(?:\/|\s*$|\s+[\p{L}@`].*[^;]$|\s+[\p{L}@`]$)/u;

/** Line `at` (1-based) of `lines`: going up over lines that start with a star, a comment stands open. */
function opensAbove(lines: readonly string[], at: number): boolean {
  for (let i = at - 2; i >= 0; i--) {
    const line = (lines[i] as string).trim();
    const opens = line.lastIndexOf("/*");
    if (opens >= 0) return !line.includes("*/", opens);
    if (!line.startsWith("*") || line.startsWith("*/")) return false;
  }
  return false;
}

type Numbered = DiffFile["addedLines"];

function withoutComments(
  lines: readonly string[],
  s: Syntax,
  numbered: Numbered,
  fileLines: () => readonly string[] | null,
): string[] {
  /** Every place of this line in the diff is inside a comment, as far as the branch's file says; not known — it is code. */
  const inComment = (line: string): boolean => {
    const at = (numbered ?? []).filter((n) => n.text === line);
    const text = at.length ? fileLines() : null;
    return !!text && at.every((n) => opensAbove(text, n.line));
  };
  const open: Open = { block: false, html: false, jsx: false };
  return lines.map((line) => {
    const doc = s.block && !open.block && !open.html && IN_DOC_COMMENT.test(line);
    const rest = doc && inComment(line) ? (line.startsWith("*/") ? line.slice(2) : "") : line;
    return stripComments(rest, s, open).trim();
  });
}

const TYPE_HEAD =
  /^(?:export\s+)?(?:declare\s+)?(?:type\s+[\p{L}_$][\p{L}\p{N}_$]*\s*(?:<[^=]*>\s*)?=|interface\s+[\p{L}_$][\p{L}\p{N}_$]*)|^import\s+type\s|^export\s+type\s*\{/u;
/** A member of a type over several lines: `id?: number;`, and no string or value: a text of another hunk is not one. */
const TYPE_MEMBER = /^(?:readonly\s+)?[\p{L}_$][\p{L}\p{N}_$]*\??\s*:\s*[^"'`=]*[;,]?$|^[|&]\s/u;

const depthOf = (line: string) =>
  [...line].reduce((d, c) => d + (c === "{" ? 1 : c === "}" ? -1 : 0), 0);

/**
 * Where each changed line of a side stands: lines of one run follow one another in the file (a hunk of `-U0`). Lines told
 * of with no number: each a run of its own.
 */
function runsOf(f: DiffFile, side: "plus" | "minus"): string[] {
  const lines = f[side];
  const numbered = side === "plus" ? f.addedLines : f.removedLines;
  const told = numbered?.length === lines.length && numbered.every((n, i) => n.text === lines[i]);
  if (!numbered || !told) return lines.map((_l, i) => `line ${i}`);
  // A removed line carries the number of the branch's line it stood before: one number for all of its hunk.
  if (side === "minus") return numbered.map((n) => `before ${n.line}`);
  return numbered.map(
    (n) => `hunk ${f.hunks.findIndex((h) => n.line >= h.start && n.line < h.start + h.lines)}`,
  );
}

/**
 * `lines` without the declarations of types, read from the diff's lines alone (no parse of the file at hand): whole ones,
 * members of one whose head is in the same run. Past the run the file's own lines stand between, the closing brace
 * among them: a line there that looks like a member is a value (a value, not a member).
 */
function withoutTypes(lines: readonly string[], runs: readonly string[]): string[] {
  let depth = 0;
  let run: string | undefined;
  return lines.map((line, i) => {
    if (!line) return line;
    if (runs[i] !== run) depth = 0;
    run = runs[i];
    if (TYPE_HEAD.test(line)) {
      depth = Math.max(0, depthOf(line));
      return "";
    }
    if (depth > 0) {
      if (TYPE_MEMBER.test(line)) return "";
      if (/^\}[;,]?$/.test(line)) {
        depth--;
        return "";
      }
      depth = 0;
    }
    return line;
  });
}

const TOKEN = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|[\p{L}\p{N}_$]+|\S/gu;
const BLANK_STRING = /^(["'`])\s*\1$/;
const CLOSING = new Set(["}", ")", "]"]);

/** What a side says with the whitespace gone: a string is one token, so what is inside it still counts. */
function tokensOf(lines: readonly string[], s: Syntax): string[] {
  const all = lines.flatMap((l) => l.match(TOKEN) ?? []);
  if (!s.js) return all;
  const out: string[] = [];
  for (let i = 0; i < all.length; i++) {
    const t = all[i] as string;
    // `{" "}`: a whitespace node, the comparison reads the text around it.
    if (t === "{" && BLANK_STRING.test(all[i + 1] ?? "") && all[i + 2] === "}") {
      i += 2;
      continue;
    }
    // A trailing comma is the formatter's.
    if (t === "," && CLOSING.has(all[i + 1] ?? "")) continue;
    out.push(t);
  }
  return out;
}

/** An import with names. One with an effect of its own (`import "./a.css"`) keeps its order: it counts. */
const NAMED_IMPORT = /^import\s+[^"']+\s+from\s+["'][^"']+["'];?$/;

function reorderedImports(minus: readonly string[], plus: readonly string[]): boolean {
  if (!minus.length || minus.length !== plus.length) return false;
  if (![...minus, ...plus].every((l) => NAMED_IMPORT.test(l))) return false;
  const sorted = (lines: readonly string[]) => [...lines].sort().join("\n");
  return sorted(minus) === sorted(plus);
}

/**
 * Base's and the branch's version of a JS or TS file as they run —
 * the parsed tree with the types erased (`versionsAt`, runs-as.ts, read from the diff's commits). The parser stays on the
 * keeper's side: the portal's bundle reaches this leaf, which gets the result as data.
 */
export type Ran = readonly [base: string, branch: string];

/**
 * A version of the file could not be read from its commit.
 * What runs is not known, and a doubt holds the merge: the file is code, not judged by the weaker rule of its lines.
 */
export const UNREAD = "unread";
/**
 * The file changed its kind — a symlink became a file, a file a
 * submodule (`git diff --raw`'s modes). What a path held is not what it holds: the file is code, whatever its lines say.
 */
export const RETYPED = "retyped";
/**
 * What the keeper read of a changed file: both versions as they run (JS or TS), that one could not be read, or that
 * the file changed its kind.
 */
export type Versions = Ran | typeof UNREAD | typeof RETYPED;

function touchesNothing(
  f: DiffFile,
  s: Syntax,
  fileText: () => string | null,
  ran: Ran | undefined,
): boolean {
  // No hunk: a rename on its own is nothing — unless what runs is another (`a.ts` → `a.d.ts`); a change of mode, a
  // binary file are not known to be.
  if (!f.hunks.length) return f.status === "renamed" && (!ran || ran[0] === ran[1]);
  // What runs, parsed, says it whole: types, comments, layout, the order of named imports; the lines only without it.
  if (ran) return ran[0] === ran[1];
  return linesSayNothing(f, s, fileText, s.types === true);
}

const sameTokens = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((t, i) => t === b[i]);

/** What the changed lines alone say: comments, whitespace, the order of imports; `types` — the diff's look of types too. */
function linesSayNothing(
  f: DiffFile,
  s: Syntax,
  fileText: () => string | null,
  types: boolean,
): boolean {
  if (f.plus.length >= MAX_TEXT || f.minus.length >= MAX_TEXT) return false;
  let split: readonly string[] | null | undefined;
  const fileLines = () => {
    if (split === undefined) split = fileText()?.split("\n") ?? null;
    return split;
  };
  const code = (side: "plus" | "minus") => {
    const lines = withoutComments(
      f[side],
      s,
      side === "plus" ? f.addedLines : f.removedLines,
      fileLines,
    );
    return (types ? withoutTypes(lines, runsOf(f, side)) : lines).filter(Boolean);
  };
  const plus = code("plus");
  const minus = code("minus");
  if (s.indent) return !plus.length && !minus.length;
  const a = tokensOf(minus, s);
  const b = tokensOf(plus, s);
  // The same words in the same order, but taken from one place and put in another: a line moved, not a line rewrapped.
  const moved = a.length > 0 && f.hunks.some((h) => h.lines === 0);
  if (!moved && sameTokens(a, b)) return true;
  return s.js === true && reorderedImports(minus, plus);
}

/** Lines replaced one for one, those that differ; none — the two sides are of different lengths. */
function replacedLines(f: DiffFile): Array<[string, string]> {
  if (f.plus.length !== f.minus.length) return [];
  return f.minus.flatMap((a, i): Array<[string, string]> => {
    const b = f.plus[i] as string;
    return a === b ? [] : [[a, b]];
  });
}

const STYLES_AND_PICTURES =
  /\.(?:s?css|less|sass|styl|pcss|png|jpe?g|gif|webp|avif|ico|bmp|svg|woff2?|ttf|otf)$/;
/** Attributes that say how something looks, and the shape of an svg's parts: what `limits.ts` promises no item of. */
const LOOK_ATTR =
  /^(?:style|color|fill|stroke|stroke-width|strokeWidth|stroke-dasharray|strokeDasharray|opacity|transform|d|r|rx|ry|cx|cy|x1|x2|y1|y2|points|viewBox)$/;

/** The attribute the place after `prefix` stands in: the last `name=` with no other `=` since. */
const attrAt = (prefix: string): string | undefined =>
  /([\w-]+)\s*=\s*(?:\{\{?|["'`])?[^=]*$/.exec(prefix)?.[1];

function inLook(a: string, b: string): boolean {
  const { start } = middles(a, b);
  const attr = attrAt(a.slice(0, start));
  return attr !== undefined && LOOK_ATTR.test(attr);
}

const NO_SCREEN_WORDS = /^(?:import\b|export\s.*\sfrom\s)/;
/** Text between tags, on one line or after a tag the line only closes: `<p>Save</p>`, `>Save</button>`. */
const BETWEEN_TAGS =
  /(?:^|<\/?[\p{L}][\w.:-]*(?:\s[^<>]*)?)>\s*([^<>{}]*\p{L}[^<>{}]*?)\s*(?=<|\{|$)/gu;
/** JSX text on a line of its own: `Hint for card {n}, revised`; a line of code has more signs, or starts with a keyword. */
const JSX_TEXT = /^\p{L}[^=;(){}<>]*(?:\{[^{}]*\}[^=;(){}<>]*)*$/u;
const KEYWORD =
  /^(?:return|const|let|var|function|export|import|if|else|for|while|do|switch|case|default|type|interface|class|async|await|new|throw|try|catch|finally|break|continue|yield)\b/;
const STRING = /["'`]([^"'`]*\p{L}[^"'`]{2,})["'`]/gu;
/** Of a comparison: `x === "paid"`, `case "paid":` (the word of a condition is the code's). */
export const COMPARED_BEFORE = /(?:[=!]==?|\bcase)\s*$/;
export const COMPARED_AFTER = /^\s*[=!]==?/;
/** An attribute's value, which the comparison reads when it is on screen, or a path. */
const ATTR_BEFORE = /[\w-]=\{?$/;
/** A word of the code more often than of the screen: no space, no capital, no letter beyond ASCII. */
const CODE_WORD = /^[a-z0-9_$./@:#-]+$/;

/** The words a line would put on the screen. */
function wordsOfLine(line: string): string[] {
  if (NO_SCREEN_WORDS.test(line)) return [];
  const out: string[] = [];
  for (const m of line.matchAll(BETWEEN_TAGS)) if (m[1]) out.push(m[1].trim());
  if (JSX_TEXT.test(line) && !KEYWORD.test(line)) out.push(line);
  for (const m of line.matchAll(STRING)) {
    const word = (m[1] as string).trim();
    const at = m.index ?? 0;
    const before = line.slice(0, at);
    const after = line.slice(at + m[0].length);
    if (COMPARED_BEFORE.test(before) || COMPARED_AFTER.test(after)) continue;
    if (ATTR_BEFORE.test(before) || CODE_WORD.test(word)) continue;
    out.push(word);
  }
  return out;
}

/** Every word for the screen the branch added and removed, all its files: a text moved between files is no new text. */
export interface ScreenWords {
  plus: Set<string>;
  minus: Set<string>;
}

export function screenWordsOf(files: readonly Pick<DiffFile, "plus" | "minus">[]): ScreenWords {
  return {
    plus: new Set(files.flatMap((f) => f.plus.flatMap(wordsOfLine))),
    minus: new Set(files.flatMap((f) => f.minus.flatMap(wordsOfLine))),
  };
}

/** How long the card's line about the change may be, on each side of the arrow. */
const CHANGE_MAX = 40;

/**
 * What a person reads as the thing that changed around `[start, end)` of a line: the text between tags («Due Oct 3»), the
 * string it is in («rgb(37, 99, 235)»), else the run of characters («qtySum»), not the differing characters alone.
 */
function wholeAround(line: string, start: number, end: number): string {
  const before = line.slice(0, start);
  const open = before.lastIndexOf(">");
  const close = line.indexOf("<", end);
  if (open > before.lastIndexOf("<") && close >= 0) return line.slice(open + 1, close).trim();
  for (const quote of ['"', "'", "`"]) {
    const opened = before.split(quote).length % 2 === 0;
    const closes = line.indexOf(quote, end);
    if (opened && closes >= 0) return line.slice(before.lastIndexOf(quote) + 1, closes);
  }
  const STOP = /[\s<>{}"'`;,]/;
  let a = start;
  let b = end;
  while (a > 0 && !STOP.test(line[a - 1] as string)) a--;
  while (b < line.length && !STOP.test(line[b] as string)) b++;
  return line.slice(a, b);
}

function changeIn(a: string, b: string): { from: string; to: string } | null {
  const m = middles(a, b);
  const from = wholeAround(a, m.start, m.start + m.old.length);
  const to = wholeAround(b, m.start, m.start + m.now.length);
  return from || to ? { from: clip(from, CHANGE_MAX), to: clip(to, CHANGE_MAX) } : null;
}

export interface EditRead {
  touches: EditTouches;
  /** The first line replaced, what differs in it: «12:30 → 12:31». */
  change: { from: string; to: string } | null;
  /** `touches: "text"`: the first words that changed. */
  text: string | null;
}

/**
 * `fileText` — the branch's file, asked only when a line needs it; none — what a line alone cannot say is code. `ran` —
 * the two versions as they run; absent — the diff's lines alone tell what is nothing; `UNREAD` — a version could not be
 * read, `RETYPED` — the file changed its kind: code.
 */
export function readEdit(
  f: DiffFile,
  words: ScreenWords,
  fileText: () => string | null = () => null,
  ran?: Versions,
): EditRead {
  const s = syntaxOf(f.path);
  const known = ran === UNREAD || ran === RETYPED ? null : ran;
  if (known !== null && touchesNothing(f, s, fileText, known))
    return { touches: "nothing", change: null, text: null };
  const pairs = replacedLines(f);
  const first = pairs[0];
  const change = first ? changeIn(first[0], first[1]) : null;
  if (known === null) return { touches: "code", change, text: null };
  // The comparison reads dates; what it takes as one is a moment a few seconds off.
  const oneLine = (line: string) => line.replace(/\s+/g, " ").trim();
  if (pairs.length && pairs.every(([a, b]) => sameMoments(oneLine(a), oneLine(b))))
    return { touches: "masked", change, text: null };
  if (
    STYLES_AND_PICTURES.test(f.path) ||
    (pairs.length > 0 && pairs.every(([a, b]) => inLook(a, b)))
  )
    return { touches: "style", change, text: null };
  const text =
    f.plus.flatMap(wordsOfLine).find((w) => !words.minus.has(w)) ??
    f.minus.flatMap(wordsOfLine).find((w) => !words.plus.has(w));
  return text
    ? { touches: "text", change: null, text: clip(text, CHANGE_MAX) }
    : { touches: "code", change, text: null };
}
