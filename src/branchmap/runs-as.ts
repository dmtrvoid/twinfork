// What a JS or TS file runs as. «Types hold nothing» (README, «Off the
// page») is a promise of what the compiler erases, so an edit is judged on the parsed file (oxc-parser, as the import
// graph), not on the look of its lines: the syntax tree with the types erased, without positions and comments. What a
// program says in its text — strings, templates, regular expressions, JSX text — is compared as it is, so a quote in a
// text, a line break the parser reads as the end of a statement or a comment's mark inside a template are no special
// cases. The keeper's side only: the portal's bundle reaches edit-touches.ts, which gets the result as data.
import { parseSync } from "oxc-parser";
import { pinnedDiff } from "../git/diff-text.js";
import { runGit } from "../git/index.js";
import { type Ran, RETYPED, UNREAD, type Versions } from "./edit-touches.js";
import type { DiffFile } from "./types.js";

const PARSED = /\.[cm]?[jt]sx?$/;
/** A file of declarations: nothing in it runs, but a `const enum` tsc puts into the files that use it. */
const DECLARATION_FILE = /\.d\.[cm]?ts$/;
/**
 * Comments a build reads: JSX pragmas, a pure call's mark, webpack's and Vite's words in `import()`. The rest of the
 * comments are nothing.
 */
const BUILD_COMMENT =
  /@jsx(?:Frag|ImportSource|Runtime)?\b|[#@]__(?:PURE|NO_SIDE_EFFECTS)__|\bwebpack[A-Z]\w*|@vite-ignore/;

type Node = { type: string; start: number; end: number; [k: string]: unknown };
const isNode = (v: unknown): v is Node =>
  !!v && typeof v === "object" && typeof (v as Node).type === "string";

/** Erased whole, with all that is inside: declarations of types, signatures without a body. */
const TYPE_DECLARATION = new Set([
  "TSInterfaceDeclaration",
  "TSTypeAliasDeclaration",
  "TSDeclareFunction",
  "TSIndexSignature",
  "TSAbstractMethodDefinition",
  "TSAbstractPropertyDefinition",
  "TSAbstractAccessorProperty",
  "TSNamespaceExportDeclaration",
]);
/** An expression with a type on it: what runs is the expression. Parentheses: the tree already has the order. */
const WRAPPER = new Set([
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSNonNullExpression",
  "TSTypeAssertion",
  "TSInstantiationExpression",
]);
/** Keys of a node that hold its types: an annotation, `<T>`, a type's arguments, `implements`. */
export const TYPE_KEYS = new Set([
  "typeAnnotation",
  "typeParameters",
  "typeArguments",
  "returnType",
  "superTypeArguments",
  "implements",
]);
/** Where a node stands and how its text was written: not what it is. */
const NOT_MEANING = new Set(["start", "end", "range", "loc", "raw"]);

/** A `const enum` in `v`, at any depth: tsc inlines its values into the code that uses them. */
const holdsConstEnum = (v: unknown): boolean =>
  Array.isArray(v)
    ? v.some(holdsConstEnum)
    : !!v &&
      typeof v === "object" &&
      (((v as Node).type === "TSEnumDeclaration" && (v as Node).const === true) ||
        Object.values(v).some(holdsConstEnum));

/**
 * A statement or member that emits nothing. What holds a `const enum` is a value under `declare` too (a `declare
 * namespace`, a `declare module`): its values are inlined.
 */
export function erasedWhole(n: Node): boolean {
  if (/^Export(?:Named|Default)Declaration$/.test(n.type) && isNode(n.declaration))
    return erasedWhole(n.declaration);
  if (n.declare === true) return !holdsConstEnum(n);
  if (TYPE_DECLARATION.has(n.type)) return true;
  if (n.importKind === "type" && /^(?:Import|TSImportEquals)Declaration$|Specifier$/.test(n.type))
    return true;
  if (n.exportKind === "type" && /^Export(?:Named|All)Declaration$|Specifier$/.test(n.type))
    return true;
  // An overload of a method: `h(): void;`.
  return (
    n.type === "MethodDefinition" &&
    isNode(n.value) &&
    n.value.type === "TSEmptyBodyFunctionExpression"
  );
}

/** What a JSX text says, as JSX reads it: lines trimmed where they break, blank ones dropped (Babel's rule). */
function jsxText(value: string): string {
  const lines = value.split(/\r\n|\n|\r/);
  let lastFull = 0;
  lines.forEach((l, i) => {
    if (/[^ \t]/.test(l)) lastFull = i;
  });
  let out = "";
  lines.forEach((raw, i) => {
    let line = raw.replace(/\t/g, " ");
    if (i > 0) line = line.replace(/^ +/, "");
    if (i < lines.length - 1) line = line.replace(/ +$/, "");
    if (line) out += i === lastFull ? line : `${line} `;
  });
  return out;
}

/** The formatter's `{" "}`: one ASCII space, the same child as a space of JSX text. Any other string is a value. */
const isSpace = (n: unknown): boolean => isNode(n) && n.type === "Literal" && n.value === " ";

/**
 * The children of a JSX element: its texts beside each other as one (a `{" "}` is a space of text, a `{/* *\/}` nothing),
 * the ASCII whitespace in them run together as the page runs it; U+00A0 and the rest are characters. A string in an
 * expression is a value, compared as written (`white-space: pre-line` shows its line breaks).
 */
export function jsxRun(children: readonly unknown[]): Array<{ text: string } | { node: Node }> {
  const out: Array<{ text: string } | { node: Node }> = [];
  for (const c of children) {
    if (!isNode(c)) continue;
    const inner = c.type === "JSXExpressionContainer" && isNode(c.expression) ? c.expression : null;
    if (inner?.type === "JSXEmptyExpression") continue;
    const text = c.type === "JSXText" ? jsxText(String(c.value)) : isSpace(inner) ? " " : null;
    const last = out[out.length - 1];
    if (text === null) out.push({ node: c });
    else if (last && "text" in last) last.text += text;
    else out.push({ text });
  }
  return out
    .map((p) => ("text" in p ? { text: p.text.replace(/[ \t\r\n]+/g, " ") } : p))
    .filter((p) => !("text" in p) || p.text !== "");
}

/**
 * The same as data. A text of whitespace alone at the start or the end, beside an element, is left out: the formatter's
 * `{" "}` before a line break, which no line of the page shows.
 */
function jsxChildren(children: unknown[], erase: boolean): unknown[] {
  const texts = jsxRun(children);
  const blankBesideElement = (i: number, beside: number) => {
    const p = texts[i];
    return !!p && "text" in p && p.text === " " && !!texts[beside] && !("text" in texts[beside]);
  };
  if (blankBesideElement(0, 1)) texts.shift();
  if (blankBesideElement(texts.length - 1, texts.length - 2)) texts.pop();
  return texts.map((p) => ("text" in p ? ["#text", p.text] : canon(p.node, erase)));
}

/**
 * Imports with names, side by side: their order is no edit. One with an effect of its own (`import "./a.css"`)
 * keeps its place and ends the run.
 */
function programBody(body: unknown[], erase: boolean): unknown[] {
  const out: unknown[] = [];
  let run: string[] = [];
  const flush = () => {
    out.push(...run.sort().map((s) => JSON.parse(s)));
    run = [];
  };
  for (const s of body) {
    const c = canon(s, erase);
    if (c === undefined) continue;
    // Names left once the types are erased: `import { type A } from "./polyfill"` is there for its effect.
    const named =
      isNode(s) &&
      s.type === "ImportDeclaration" &&
      Array.isArray(s.specifiers) &&
      s.specifiers.some((x) => !erase || !isNode(x) || x.importKind !== "type");
    if (named) run.push(JSON.stringify(c));
    else {
      flush();
      out.push(c);
    }
  }
  flush();
  return out;
}

/** The tree as data: its kind and its meaning, key by key; undefined — it emits nothing. */
function canon(v: unknown, erase: boolean): unknown {
  if (Array.isArray(v)) return v.map((x) => canon(x, erase)).filter((x) => x !== undefined);
  if (typeof v === "bigint") return `${v}n`;
  if (!v || typeof v !== "object") return v;
  if (!isNode(v)) return Object.entries(v).map(([k, x]) => [k, canon(x, erase)]);
  const n = v;
  if (erase && erasedWhole(n)) return undefined;
  if ((erase && WRAPPER.has(n.type)) || n.type === "ParenthesizedExpression")
    return canon(n.expression, erase);
  if (n.type === "Literal")
    return ["Literal", typeof n.value, n.regex ? canon(n.regex, erase) : canon(n.value, erase)];
  if (n.type === "TemplateLiteral")
    return ["TemplateLiteral", templateTexts(n), canon(n.expressions, erase)];
  const out: unknown[] = [n.type];
  for (const [k, x] of Object.entries(n)) {
    if (k === "type" || NOT_MEANING.has(k) || (erase && TYPE_KEYS.has(k))) continue;
    const c = !Array.isArray(x)
      ? canon(x, erase)
      : k === "children" && /^JSX(?:Element|Fragment)$/.test(n.type)
        ? jsxChildren(x, erase)
        : k === "body" && n.type === "Program"
          ? programBody(x, erase)
          : canon(x, erase);
    out.push(k, c === undefined ? null : c);
  }
  // A file with nothing left to run is no script and no module: `export interface` alone makes the parser say module.
  const body = out.indexOf("body");
  if (n.type === "Program" && Array.isArray(out[body + 1]) && !(out[body + 1] as unknown[]).length)
    out.splice(out.indexOf("sourceType"), 2);
  return out;
}

const rawOf = (q: unknown) => String((isNode(q) && (q.value as { raw?: unknown })?.raw) ?? "");
/** A tag in a template's text — `<div`, `</p>`, `<br/>`: the template is markup. */
export const MARKUP = /<\/?[A-Za-z][\w:-]*(?=[\s/>]|$)/;

const quasisOf = (n: Node): unknown[] => (Array.isArray(n.quasis) ? n.quasis : []);
/** The template is a piece of a page. */
export const isMarkupTemplate = (n: Node): boolean =>
  quasisOf(n).some((q) => MARKUP.test(rawOf(q)));

/**
 * The texts of a template literal as written. In one of markup only, a line break with the indent around it reads as one:
 * the formatter's re-indent between tags, which HTML runs together. In any other — YAML,
 * markdown, a letter — spaces and line breaks are compared as they are.
 */
export function templateTexts(n: Node): string[] {
  const markup = isMarkupTemplate(n);
  return quasisOf(n).map((q) =>
    markup ? rawOf(q).replace(/[ \t]*(?:\r?\n[ \t]*)+/g, "\n") : rawOf(q),
  );
}

/** Each comment a build reads, and what it stands before: the node, as the tree has it (a `#__PURE__` marks one call). */
function buildComments(
  program: Node,
  comments: ReadonlyArray<{ value: string; end: number }>,
  erase: boolean,
) {
  const read = comments.filter((c) => BUILD_COMMENT.test(c.value));
  if (!read.length) return [];
  const starts: Node[] = [];
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (isNode(v)) {
      starts.push(v);
      for (const [k, x] of Object.entries(v)) if (k !== "type") walk(x);
    } else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(program.body);
  starts.sort((a, b) => a.start - b.start);
  return read.map((c) => {
    const next = starts.find((s) => s.start >= c.end);
    return [c.value.trim(), next ? (canon(next, erase) ?? null) : null];
  });
}

const hasDecorator = (v: unknown): boolean =>
  Array.isArray(v)
    ? v.some(hasDecorator)
    : !!v &&
      typeof v === "object" &&
      ((v as Node).type === "Decorator" || Object.values(v).some(hasDecorator));

/**
 * What `text` at `path` runs as, as a string to compare; null — not JS or TS, or it does not parse. In a file with a
 * decorator the types stay: with `emitDecoratorMetadata` an annotation, and the alias it names, are metadata at run time.
 * A `.d.ts` keeps its `const enum`s only.
 */
export function runsAs(path: string, text: string): string | null {
  if (!PARSED.test(path)) return null;
  let parsed: ReturnType<typeof parseSync>;
  try {
    parsed = parseSync(path, text);
  } catch {
    return null;
  }
  if (parsed.errors.length) return null;
  const program = parsed.program as unknown as Node;
  const erase = !hasDecorator(program.body);
  if (DECLARATION_FILE.test(path)) {
    const enums = (program.body as Node[]).filter(holdsConstEnum);
    return JSON.stringify(["declarations", canon(enums, false)]);
  }
  return JSON.stringify([canon(program, erase), buildComments(program, parsed.comments, erase)]);
}

/** A member of a type's body by what a person reads as its name: `borderVariant`, `onClick`; a signature without a name — its text. */
function memberName(m: Node, text: string): string {
  const key = m.key;
  if (isNode(key) && key.type === "Identifier") return String(key.name);
  if (isNode(key) && key.type === "Literal") return String(key.value);
  return text.slice(m.start, m.end).replace(/\s+/g, " ");
}

/**
 * The members of each exported interface and type literal of the file, by the declaration's name: the part of a type a
 * component's users read (`ComponentProps.borderVariant`). Erased at run time, yet it is the public face of the file: a
 * member added or taken away is an edit of the API, not «types only». null — not TS or it does not parse.
 */
export function exportedTypeMembers(path: string, text: string): Map<string, Set<string>> | null {
  if (!/\.[cm]?tsx?$/.test(path) || DECLARATION_FILE.test(path)) return null;
  let parsed: ReturnType<typeof parseSync>;
  try {
    parsed = parseSync(path, text);
  } catch {
    return null;
  }
  if (parsed.errors.length) return null;
  const out = new Map<string, Set<string>>();
  for (const s of (parsed.program as unknown as Node).body as unknown[]) {
    if (
      !isNode(s) ||
      !/^Export(?:Named|Default)Declaration$/.test(s.type) ||
      !isNode(s.declaration)
    )
      continue;
    const d = s.declaration;
    const body =
      d.type === "TSInterfaceDeclaration" && isNode(d.body)
        ? d.body
        : d.type === "TSTypeAliasDeclaration" &&
            isNode(d.typeAnnotation) &&
            d.typeAnnotation.type === "TSTypeLiteral"
          ? d.typeAnnotation
          : null;
    const members = body && (body.body ?? body.members);
    if (!Array.isArray(members) || !isNode(d.id)) continue;
    out.set(String(d.id.name), new Set(members.filter(isNode).map((m) => memberName(m, text))));
  }
  return out;
}

/** The names a type of both versions gained or lost, `Type+name` and `Type-name`; none — the members stand as they were. */
function memberChanges(path: string, base: string, branch: string): string[] {
  const a = exportedTypeMembers(path, base);
  const b = exportedTypeMembers(path, branch);
  if (!a || !b) return [];
  const out: string[] = [];
  for (const [name, was] of a) {
    const now = b.get(name);
    if (!now) continue; // the declaration itself came or went: not a member
    for (const m of now) if (!was.has(m)) out.push(`${name}+${m}`);
    for (const m of was) if (!now.has(m)) out.push(`${name}-${m}`);
  }
  return out;
}

/**
 * Both versions of a changed file as they run (`runsAs`); null — either does not parse. A member added to or taken from
 * an exported type is an edit of the API: the branch's side carries it, so the two never read as the same.
 */
function versionsAsRun(
  f: Pick<DiffFile, "path" | "from">,
  base: string,
  branch: string,
): Ran | null {
  const a = runsAs(f.from ?? f.path, base);
  const b = a === null ? null : runsAs(f.path, branch);
  if (a === null || b === null) return null;
  const changed = memberChanges(f.path, base, branch);
  return [a, changed.length ? `${b}\u0000type members: ${changed.join(" ")}` : b];
}

/** At most this many bytes of versions in one `git cat-file --batch`: well under a git command's output limit (runner.ts). */
const BATCH_BYTES = 8 * 1024 * 1024;
/** `git cat-file --batch-check`'s and `--batch`'s line of a blob: «<sha> blob <size>». */
const BLOB_LINE = /^([0-9a-f]+) blob (\d+)$/;

/**
 * The text of each object `names` names («<rev>:<path>»),
 * trimmed as `git show` of it is (`fileAt`) — `trimmed: false` keeps the lines where they are; null — it could not be read (no such object, git failed). Git processes one
 * after another, however many names: `cat-file --batch-check` says each object and its size, then `cat-file --batch`
 * brings the bytes, as many objects per process as BATCH_BYTES holds. Two `git show` a file at once, without a bound,
 * made what a branch of hundreds of files reads depend on how busy the machine was.
 */
export async function textsAt(
  root: string,
  names: readonly string[],
  trimmed = true,
): Promise<Array<string | null>> {
  const out: Array<string | null> = names.map(() => null);
  // A name with a line break cannot be asked line by line: not read.
  const asked = names.flatMap((name, i) => (/[\r\n]/.test(name) ? [] : [{ name, i }]));
  if (!asked.length) return out;
  let listed: string[];
  try {
    const check = await runGit(root, ["cat-file", "--batch-check"], {
      input: `${asked.map((a) => a.name).join("\n")}\n`,
    });
    listed = check.stdout.split("\n");
  } catch {
    return out;
  }
  const chunks: Array<Array<{ i: number; sha: string }>> = [];
  let bytes = Number.POSITIVE_INFINITY;
  asked.forEach(({ i }, k) => {
    const m = BLOB_LINE.exec(listed[k] ?? "");
    if (!m?.[1]) return; // «<name> missing»: not read
    const size = Number(m[2]);
    if (bytes + size > BATCH_BYTES) {
      chunks.push([]);
      bytes = 0;
    }
    bytes += size;
    chunks.at(-1)?.push({ i, sha: m[1] });
  });
  for (const chunk of chunks) {
    let data: Buffer;
    try {
      const input = `${chunk.map((b) => b.sha).join("\n")}\n`;
      data = (await runGit(root, ["cat-file", "--batch"], { input, binary: true })).stdout;
    } catch {
      continue; // these stay unread
    }
    // «<sha> blob <size>\n<bytes>\n» per object, in the order asked.
    let at = 0;
    for (const { i, sha } of chunk) {
      const nl = data.indexOf(10, at);
      const m = nl < 0 ? null : BLOB_LINE.exec(data.subarray(at, nl).toString());
      if (m?.[1] !== sha) break;
      const end = nl + 1 + Number(m[2]);
      if (end > data.length) break;
      const text = data.subarray(nl + 1, end).toString("utf8");
      out[i] = trimmed ? text.trim() : text;
      at = end + 1;
    }
  }
  return out;
}

/** A changed path of `git diff --raw -z`: the modes of its two versions (`000000` — none there), its status' letter. */
export interface RawChange {
  was: string;
  now: string;
  status: string;
  path: string;
  /** The path before, of a rename or a copy. */
  from?: string;
}

/** `git diff --raw -z --no-abbrev`: «:<old mode> <new mode> <old sha> <new sha> <status>\0<path>\0», a rename — two paths. */
export function rawChanges(out: string): RawChange[] {
  const changes: RawChange[] = [];
  const t = out.split("\0");
  for (let i = 0; i < t.length; i++) {
    const m = /^:(\d{6}) (\d{6}) [0-9a-f]+ [0-9a-f]+ ([A-Z])\d*$/.exec(t[i] ?? "");
    if (!m) continue;
    const [, was = "", now = "", status = ""] = m;
    const from = status === "R" || status === "C" ? t[++i] : undefined;
    const path = t[++i];
    if (path) changes.push({ was, now, status, path, ...(from ? { from } : {}) });
  }
  return changes;
}

/** A mode of `git diff --raw` as the kind of thing at the path: a file (any mode bits), a symlink, a submodule, none. */
export const kindOf = (mode: string) =>
  mode === "120000"
    ? "link"
    : mode === "160000"
      ? "submodule"
      : mode === "000000"
        ? "none"
        : mode.slice(0, 2);

/**
 * The paths whose kind changed between the commits — a symlink became
 * a file, a file a submodule. Git writes such a change as two diffs of one path (deleted, then added), and the map read
 * the second: an added file, base's version empty. One `git diff --raw`; null — git could not say.
 */
async function kindsChanged(
  root: string,
  base: string,
  branch: string,
): Promise<Set<string> | null> {
  let raw: string;
  try {
    raw = (await runGit(root, pinnedDiff("--raw", "-z", "--no-abbrev", "-M", base, branch))).stdout;
  } catch {
    return null;
  }
  const out = new Set<string>();
  for (const { was, now, path, from } of rawChanges(raw)) {
    if (was === "000000" || now === "000000" || kindOf(was) === kindOf(now)) continue;
    for (const p of [from, path]) if (p) out.add(p);
  }
  return out;
}

/**
 * The versions of each changed JS or TS file as they run, read from the diff's own commits (`base`, `branch`), not from a
 * worktree that may have moved on: base's at `f.from` for a rename, an added file's base and a deleted file's branch
 * empty. Keyed by the file's path; one that does not parse is not in it (its lines tell), one a version of which could
 * not be read is `UNREAD` (it is code). Any changed file, JS or not, that changed its kind (`kindsChanged`) is
 * `RETYPED` (it is code).
 */
export async function versionsAt(
  root: string,
  base: string,
  branch: string,
  files: readonly DiffFile[],
): Promise<Map<string, Versions>> {
  const retyped = await kindsChanged(root, base, branch);
  const out = new Map<string, Versions>();
  for (const f of files) {
    if (retyped === null) out.set(f.path, UNREAD);
    else if (retyped.has(f.path) || (f.from !== undefined && retyped.has(f.from)))
      out.set(f.path, RETYPED);
  }
  const names: string[] = [];
  /** The index of a version's name in `names`; null — the version is empty (added, deleted). */
  const ask = (name: string | null) => (name === null ? null : names.push(name) - 1);
  const wanted = files
    .filter((f) => !out.has(f.path) && PARSED.test(f.from ?? f.path) && PARSED.test(f.path))
    .map((f) => ({
      f,
      a: ask(f.status === "added" ? null : `${base}:${f.from ?? f.path}`),
      b: ask(f.status === "deleted" ? null : `${branch}:${f.path}`),
    }));
  const texts = await textsAt(root, names);
  for (const { f, a, b } of wanted) {
    const was = a === null ? "" : texts[a];
    const now = b === null ? "" : texts[b];
    if (was == null || now == null) {
      out.set(f.path, UNREAD);
      continue;
    }
    const ran = versionsAsRun(f, was, now);
    if (ran) out.set(f.path, ran);
  }
  return out;
}
