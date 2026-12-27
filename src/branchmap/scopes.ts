// The function or component a hunk is in, for the place of a root in the code (the branch
// map names its hunks with it, src/data/locate.ts says it). A JS/TS file is parsed (oxc-parser, as
// the import graph): the innermost named function its first line is in — a hunk between two
// functions is in none, one that adds a function above its first line (its doc comment) is that
// function's (the nearest declaration above,
// braces not counted, named such a hunk by the function before it). Any other file, and a JS/TS
// file that does not parse: the nearest declaration above — Go's func, Python's def, JS/TS
// declarations, arrows and methods.
import { parseSync } from "oxc-parser";
import type { DiffFile } from "./types.js";

const SCOPE: RegExp[] = [
  /\bfunction\s*\*?\s*([A-Za-z_$][\w$]*)\s*[<(]/,
  /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*(?::[^=]+)?=>|[A-Za-z_$][\w$]*\s*=>)/,
  /\bfunc\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*\(/,
  /\bdef\s+([A-Za-z_]\w*)\s*\(/,
  /^\s*(?:(?:public|private|protected|static|async|override)\s+)*([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*(?::[^{]+)?\{\s*$/,
];
const NOT_SCOPE = new Set(["if", "for", "while", "switch", "catch", "return", "with"]);

/** The enclosing function of each hunk, from the text of the branch's file at `path`. */
export function withScopes(
  hunks: DiffFile["hunks"],
  text: string,
  path: string,
): DiffFile["hunks"] {
  const named = JS_FILE.test(path) ? functionsOf(path, text) : null;
  const scope = named ? parsedScope(named, lineStarts(text), text.length) : nearestAbove(text);
  return hunks.map((h) => {
    const name = scope(h);
    return name ? { ...h, scope: name } : h;
  });
}

/** The nearest declaration at or above the hunk's first line. */
function nearestAbove(text: string) {
  const lines = text.split("\n");
  return (h: Hunk): string | undefined => {
    for (let n = Math.min(h.start, lines.length) - 1; n >= 0; n--) {
      for (const re of SCOPE) {
        const name = re.exec(lines[n] ?? "")?.[1];
        if (name && !NOT_SCOPE.has(name)) return name;
      }
    }
    return undefined;
  };
}

type Hunk = DiffFile["hunks"][number];
/** A named function of a parsed file: its name, where it is (offsets in the text) and its plain parameters by position. */
type Named = { name: string; start: number; end: number; params: Array<string | null> };
export type Node = { type: string; start: number; end: number; [k: string]: unknown };

export const JS_FILE = /\.[cm]?[jt]sx?$/;
export const FUNCTION = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
]);
/** Wrappers a function is named through: `(…)`, `… as T`, `… satisfies T`, `…!`. */
export const WRAPPER = new Set([
  "ParenthesizedExpression",
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSNonNullExpression",
]);

export const isNode = (v: unknown): v is Node =>
  !!v && typeof v === "object" && typeof (v as Node).type === "string";

/** Every node under `n`, `n` first. */
export function* walk(n: Node): Generator<Node> {
  yield n;
  for (const [k, v] of Object.entries(n)) {
    if (k === "parent") continue;
    for (const c of Array.isArray(v) ? v : [v]) if (isNode(c)) yield* walk(c);
  }
}

/** The node is in the other, or is it. */
export const inside = (n: Node, outer: Node): boolean =>
  n.start >= outer.start && n.end <= outer.end;

/** An identifier's name, a key's (`rates() {}`, `"rates": …`, `this.rates = …`); computed — none. */
export function nameOf(n: unknown, computed?: unknown): string | undefined {
  if (!isNode(n) || computed) return undefined;
  if (n.type === "Identifier" || n.type === "PrivateIdentifier") return String(n.name);
  if (n.type === "Literal" && typeof n.value === "string") return n.value;
  if (n.type === "MemberExpression") return nameOf(n.property, n.computed);
  return undefined;
}

/**
 * A wrapper whose function takes the name of what it is assigned to: `memo(…)`, `forwardRef(…)`,
 * `useCallback(…)`, `React.memo(…)` — a call of a plain name or of React's, not `items.map(…)`.
 */
function namesItsArgument(call: Node): boolean {
  const callee = call.callee as Node;
  if (callee.type === "Identifier") return true;
  return callee.type === "MemberExpression" && nameOf(callee.object) === "React";
}

/** The named functions of a JS/TS file; null — it does not parse. */
function functionsOf(path: string, text: string): Named[] | null {
  let program: Node;
  try {
    const parsed = parseSync(path, text);
    if (parsed.errors.length) return null;
    program = parsed.program as unknown as Node;
  } catch {
    return null;
  }
  const out: Named[] = [];
  const walk = (n: Node, name?: string): void => {
    if (FUNCTION.has(n.type)) {
      const own = nameOf(n.id) ?? name;
      if (own) out.push({ name: own, start: n.start, end: n.end, params: paramsOf(n) });
    } else if (
      WRAPPER.has(n.type) ||
      (n.type === "CallExpression" && name && namesItsArgument(n))
    ) {
      for (const arg of n.type === "CallExpression" ? (n.arguments as unknown[]) : [n.expression])
        if (isNode(arg)) walk(arg, name);
      if (n.type === "CallExpression") walk(n.callee as Node);
      return;
    }
    // What gives the function under it its name: a declarator, a key, an assignment.
    const named: [unknown, string | undefined] | null =
      n.type === "VariableDeclarator"
        ? [n.init, nameOf(n.id)]
        : n.type === "Property" || n.type === "MethodDefinition" || n.type === "PropertyDefinition"
          ? [n.value, nameOf(n.key, n.computed)]
          : n.type === "AssignmentExpression"
            ? [n.right, nameOf(n.left)]
            : null;
    for (const [k, v] of Object.entries(n)) {
      if (k === "parent") continue;
      for (const c of Array.isArray(v) ? v : [v]) {
        if (isNode(c)) walk(c, named && c === named[0] ? named[1] : undefined);
      }
    }
  };
  walk(program);
  return out;
}

/** A function's parameters by position: the name of a plain one (`page`, `page = 1`), null — a pattern or a rest. */
const paramsOf = (fn: Node): Array<string | null> =>
  (Array.isArray(fn.params) ? fn.params : []).map((p: unknown) =>
    isNode(p) && p.type === "AssignmentPattern" ? (nameOf(p.left) ?? null) : (nameOf(p) ?? null),
  );

/**
 * The named functions of a JS/TS file by lines (1-based, both ends in) with their plain parameters; null —
 * not JS or TS, or it does not parse.
 */
export function functionLinesOf(
  path: string,
  text: string,
): Array<{ name: string; from: number; to: number; params: Array<string | null> }> | null {
  const named = JS_FILE.test(path) ? functionsOf(path, text) : null;
  if (!named) return null;
  const lineOf = lineFinder(text);
  return named.map((f) => ({
    name: f.name,
    from: lineOf(f.start),
    to: lineOf(Math.max(f.start, f.end - 1)),
    params: f.params,
  }));
}

/** The line (1-based) an offset of the text is on. */
export function lineFinder(text: string): (offset: number) => number {
  const starts = lineStarts(text);
  return (offset) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((starts[mid] ?? 0) <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

/** Where each line starts (offsets in the text), the first line first. */
export function lineStarts(text: string): number[] {
  const out = [0];
  for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) out.push(i + 1);
  return out;
}

/**
 * A hunk's function in a parsed file: the innermost named one its first line is in; else the first
 * one that starts in its lines (it adds or rewrites that function from above its first line).
 */
function parsedScope(named: Named[], starts: number[], length: number) {
  const lineAt = (n: number) => ({
    from: starts[n - 1] ?? length,
    to: starts[n] ?? length,
  });
  const size = (f: Named) => f.end - f.start;
  return (h: Hunk): string | undefined => {
    const first = lineAt(h.start);
    const inner = named
      .filter((f) => f.start < first.to && f.end > first.from)
      .sort((a, b) => size(a) - size(b))[0];
    if (inner || h.lines === 0) return inner?.name;
    const last = lineAt(h.start + h.lines - 1);
    return named
      .filter((f) => f.start >= first.from && f.start < last.to)
      .sort((a, b) => a.start - b.start)[0]?.name;
  };
}
