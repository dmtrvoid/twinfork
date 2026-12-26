// Which exports of a module its edit can be run through — the pages that use
// another export of it have nothing to show of the edit (`api.ts`: `fetchExpenses` changed, `/login` calls `login`). Every
// doubt is «all of them» (null): then each page that imports the module counts. The keeper's module (it parses): link.ts is
// built into the portal and is given the answer.
import { parseSync } from "oxc-parser";
import { escapeRe } from "../text/regex.js";
import { erasedWhole } from "./runs-as.js";
import { lineStarts } from "./scopes.js";
import type { DiffFile } from "./types.js";

type Node = { type: string; start: number; end: number; [k: string]: unknown };

const JS_FILE = /\.[cm]?[jt]sx?$/;
/** A removed `export …` line: the name that was there (whoever imports it has the edit). */
const REMOVED =
  /^export\s+(?:default\s+)?(?:async\s+)?(?:function\s*\*?|class|const|let|var|enum)\s+([A-Za-z_$][\w$]*)/;

/** The names a declaration binds; null — it is no plain declaration (a destructuring, a statement that runs). */
function declared(n: Node): string[] | null {
  if (n.type === "VariableDeclaration") {
    const ids = (n.declarations as Node[]).map((d) => d.id as Node);
    return ids.every((i) => i.type === "Identifier") ? ids.map((i) => String(i.name)) : null;
  }
  const id = n.id as Node | null | undefined;
  return /^(?:FunctionDeclaration|ClassDeclaration|TSEnumDeclaration)$/.test(n.type) && id
    ? [String(id.name)]
    : null;
}

/** The names a destructuring binds: `const { a, b: c, ...d } = …`, `const [e] = …`. */
function boundBy(n: Node): string[] {
  if (n.type !== "VariableDeclaration") return [];
  const of = (id: unknown): string[] => {
    const p = id as Node | null;
    if (!p) return [];
    if (p.type === "Identifier") return [String(p.name)];
    if (p.type === "AssignmentPattern") return of(p.left);
    if (p.type === "RestElement") return of(p.argument);
    if (p.type === "ArrayPattern") return (p.elements as unknown[]).flatMap(of);
    if (p.type !== "ObjectPattern") return [];
    return (p.properties as Node[]).flatMap((x) => of(x.type === "Property" ? x.value : x));
  };
  return (n.declarations as Node[]).flatMap((d) => of(d.id));
}

/** A function anywhere in it. */
function holdsFunction(n: unknown): boolean {
  if (Array.isArray(n)) return n.some(holdsFunction);
  if (!n || typeof n !== "object") return false;
  const { type } = n as Node;
  if (type === "FunctionDeclaration" || type === "FunctionExpression") return true;
  if (type === "ArrowFunctionExpression") return true;
  return Object.entries(n).some(([k, v]) => k !== "parent" && holdsFunction(v));
}

/** Values nothing can write into: a constant of one is no state. */
const FIXED = new Set([
  "Literal",
  "TemplateLiteral",
  "UnaryExpression",
  "BinaryExpression",
  "ArrowFunctionExpression",
  "FunctionExpression",
  "ClassExpression",
]);
/** `import.meta.env.X`, `process.env.X`: read, not written by the module's functions. */
const ENV = /^(?:import\.meta\.env|process\.env)\b[\w$.?]*$/;

function fixed(init: Node | null | undefined, text: string): boolean {
  if (!init) return false;
  if (FIXED.has(init.type)) return true;
  if (init.type === "LogicalExpression")
    return fixed(init.left as Node, text) && fixed(init.right as Node, text);
  const said = text.slice(init.start, init.end);
  return ENV.test(said) || /^(?:new\s+Intl\.|Object\.freeze\()/.test(said);
}

/** A statement that calls something as the module loads: `bootstrapApplication(App)`, `await start()`, `createRoot(el).render(…)`. */
function callsAtLoad(s: Node): boolean {
  if (s.type !== "ExpressionStatement") return false;
  let e = s.expression as Node;
  while (
    e.type === "AwaitExpression" ||
    e.type === "UnaryExpression" ||
    e.type === "ChainExpression"
  )
    e = (e.type === "ChainExpression" ? e.expression : e.argument) as Node;
  return e.type === "CallExpression" || e.type === "NewExpression";
}

/** A variable of the module its functions may write and read: `let`, or a constant that holds something writable. */
const isState = (n: Node, text: string): boolean =>
  n.type === "VariableDeclaration" &&
  (n.kind !== "const" ||
    (n.declarations as Node[]).some((d) => !fixed(d.init as Node | null, text)));

/** A statement of a module: the names it binds; null — it runs, or binds none we know. */
interface Statement {
  text: string;
  start: number;
  end: number;
  names: string[] | null;
  /** The same with what a destructuring binds and an import brings; [] — it binds nothing. */
  binds: string[];
  /** A function stands in it, or it is one. */
  runs?: true;
  state: boolean;
  /** An import: what it brings is used elsewhere, itself it runs nothing. */
  brings?: true;
  /** It calls something as the module loads. */
  starts?: true;
}

export interface Module {
  statements: Statement[];
  /** `export { a, b as c }`: what goes out, and what it is called there. */
  lists: Array<{ start: number; end: number }>;
  exports: Array<{ local: string; as: string }>;
  /** Where a line starts (1-based); past the last one — the end. */
  at(line: number): number;
}

/** The module's statements, types left out; null — no JS, or it does not parse. */
export function moduleOf(path: string, text: string): Module | null {
  if (!JS_FILE.test(path)) return null;
  let parsed: ReturnType<typeof parseSync>;
  try {
    parsed = parseSync(path, text);
  } catch {
    return null;
  }
  if (parsed.errors.length) return null;
  const starts = lineStarts(text);
  const lists: Module["lists"] = [];
  const common: Module["exports"] = [];
  const statements = (parsed.program.body as unknown as Node[]).flatMap((s): Statement[] => {
    if (s.type === "EmptyStatement" || erasedWhole(s)) return [];
    const out = commonExport(s);
    if (out?.list) {
      // `module.exports = { a, b: c }` runs nothing either.
      common.push(...out.list);
      lists.push(s);
      return [];
    }
    if (out?.name) common.push({ local: `exports.${out.name}`, as: out.name });
    // `export default Page`, `export default memo(Page)`, a function with no name: it binds the default export.
    const nameless =
      s.type === "ExportDefaultDeclaration" && declared(s.declaration as Node) === null;
    if (nameless) common.push({ local: "exports.default", as: "default" });
    const inner = (s.declaration as Node | null | undefined) ?? s;
    // `export { a, b as c }` runs nothing: what it exports is read from the module's record below.
    if (s.type === "ExportNamedDeclaration" && inner === s && !s.source) {
      lists.push(s);
      return [];
    }
    // `@Component({ imports: [Title] }) export class App`: what decorates the class is written before the statement starts.
    const decorated = (inner.decorators as Node[] | undefined) ?? [];
    const start = Math.min(s.start, ...decorated.map((d) => d.start));
    const { end } = s;
    const said = text.slice(start, end);
    const names = out?.name
      ? [`exports.${out.name}`]
      : nameless
        ? ["exports.default"]
        : declared(inner);
    const binds = names ?? (s.type === "ImportDeclaration" ? broughtBy(said) : boundBy(inner));
    return [
      {
        text: said,
        start,
        end,
        names,
        binds: binds ?? [],
        ...(holdsFunction(inner) ? { runs: true as const } : {}),
        state: isState(inner, text),
        ...(s.type === "ImportDeclaration" ? { brings: true as const } : {}),
        ...(callsAtLoad(s) ? { starts: true as const } : {}),
      },
    ];
  });
  const exports = parsed.module.staticExports
    .flatMap((x) => x.entries)
    .flatMap((e) =>
      e.isType || !e.localName.name
        ? []
        : [
            {
              local: e.localName.name,
              as: e.exportName.kind === "Default" ? "default" : (e.exportName.name ?? "default"),
            },
          ],
    );
  exports.push(...common);
  return { statements, lists, exports, at: (line) => starts[line - 1] ?? text.length };
}

/**
 * A CommonJS export: `module.exports = { a, b: c }` — what goes out under which name —, `exports.a = …` and
 * `module.exports.a = …` — one of its own. Null — none, or one nothing here can name (a call, a spread).
 */
function commonExport(s: Node): { list?: Module["exports"]; name?: string } | null {
  const e = s.type === "ExpressionStatement" ? (s.expression as Node) : null;
  if (e?.type !== "AssignmentExpression" || e.operator !== "=") return null;
  const said = (n: Node): string =>
    n.type === "Identifier"
      ? String(n.name)
      : n.type === "MemberExpression" && !n.computed
        ? `${said(n.object as Node)}.${said(n.property as Node)}`
        : "?";
  const to = said(e.left as Node);
  const name = /^(?:module\.)?exports\.([\w$]+)$/.exec(to)?.[1];
  if (name) return { name };
  const value = e.right as Node;
  if (to !== "module.exports" || value.type !== "ObjectExpression") return null;
  const list = (value.properties as Node[]).map((p) => {
    const [key, held] = [p.key as Node | undefined, p.value as Node | undefined];
    return p.type === "Property" && key?.type === "Identifier" && held?.type === "Identifier"
      ? { local: String(held.name), as: String(key.name) }
      : null;
  });
  return list.every((l) => l !== null) ? { list } : null;
}

/** The statements that name one of `names`. */
function naming(statements: readonly Statement[], names: Iterable<string>): Statement[] {
  const any = [...names].map(escapeRe).join("|");
  const re = new RegExp(`(?<![\\w$])(?:${any})(?![\\w$])`);
  return statements.filter((s) => re.test(s.text));
}

/**
 * `touched` with whatever names it or reads the state it may write, through the module's own names, however far; false — a
 * statement that binds no name is among them: the module runs it, and who uses what it did is not known.
 */
function grow(statements: readonly Statement[], touched: Set<string>): boolean {
  const isTouched = (s: Statement) => s.names?.every((n) => touched.has(n));
  for (let grew = true; grew; ) {
    grew = false;
    // Whatever names what changed, changed with it.
    const changed = naming(statements, touched).filter((s) => !isTouched(s));
    // What the edit runs may write the module's state: all it names, through the module's own names.
    const reached = new Set(touched);
    for (let more = true; more; ) {
      more = false;
      for (const s of statements) {
        if (!s.names || s.names.every((n) => reached.has(n))) continue;
        const named = naming(statements, s.names).some(
          (by) => by !== s && by.names?.some((n) => reached.has(n)),
        );
        if (!named) continue;
        for (const n of s.names) reached.add(n);
        more = true;
      }
    }
    const written = statements.filter(
      (s) => s.state && !isTouched(s) && s.names?.some((n) => reached.has(n)),
    );
    for (const s of [...changed, ...written]) {
      if (!s.names) return false;
      for (const n of s.names) touched.add(n);
      grew = true;
    }
  }
  return true;
}

/**
 * The exports of the module at `path` (its text in the branch) whose code the edit is in, or that use what it is in —
 * through the module's own names, however far. Null — any of them may: an edit outside the declarations or in an import, a
 * declaration nothing here can name, a statement of the module that runs what changed, no ES exports, no JS, no parse.
 */
export function exportsTouched(
  path: string,
  text: string,
  f: Pick<DiffFile, "hunks" | "minus">,
): string[] | null {
  if (!f.hunks.length) return null;
  const module = moduleOf(path, text);
  if (!module) return null;
  const { statements, lists, at } = module;

  const touched = new Set<string>();
  for (const h of f.hunks) {
    // A pure deletion stands after line `start`: inside a declaration, or nobody's — between two.
    const from = h.lines ? at(h.start) : at(h.start + 1);
    const to = h.lines ? at(h.start + h.lines) : from;
    const over = statements.filter((s) =>
      h.lines ? s.start < to && s.end > from : s.start < from && s.end > from,
    );
    if (!over.length && !h.lines) return null;
    // The list itself: what a name goes out as may be another binding now.
    if (lists.some((s) => s.start < to && s.end > from)) return null;
    for (const s of over) {
      if (!s.names) return null;
      for (const n of s.names) touched.add(n);
    }
  }
  const removed = f.minus.flatMap((l) => REMOVED.exec(l.trim())?.[1] ?? []);
  for (const n of removed) touched.add(n);
  // Only comments, blank lines or types: what reads the file by its lines says the rest.
  if (!touched.size) return null;
  if (!grow(statements, touched)) return null;
  const out = new Set(removed);
  for (const e of module.exports) if (touched.has(e.local)) out.add(e.as);
  return out.size ? [...out].sort() : null;
}

/** What of a module something runs through: its own names, and the exports they go out by. */
export interface Through {
  locals: string[];
  exports: string[];
}

/** Where to start in a module: lines of it (both ends in), or what its statements say. */
export type Seed = { lines: ReadonlyArray<readonly [number, number]> } | { says: RegExp };

/**
 * What of the module (`moduleOf`) the lines or the words of `seed` run through. Null — all of it may: no JS, no parse, a statement that
 * binds no name (an app's `render(<App/>)`). Nothing in both — nothing that runs holds them: a comment, a type, words nowhere.
 * A changed import speaks by what it brings.
 */
export function throughOf(module: Module | null, seed: Seed): Through | null {
  if (!module) return null;
  const { statements, lists, at } = module;
  const own = statements.filter((s) => !s.brings);
  const over = (from: number, to: number) => (s: { start: number; end: number }) =>
    s.start < to && s.end > from;
  const touched = new Set<string>();
  const held =
    "says" in seed
      ? own.filter((s) => seed.says.test(s.text))
      : seed.lines.flatMap(([a, b]) => statements.filter(over(at(a), at(b + 1))));
  for (const s of held) {
    const names = s.brings ? broughtBy(s.text) : s.names;
    if (!names) return null;
    for (const n of names) touched.add(n);
  }
  if ("lines" in seed && seed.lines.some(([a, b]) => lists.some(over(at(a), at(b + 1)))))
    return null;
  if (!touched.size) return { locals: [], exports: [] };
  if (!grow(own, touched)) return null;
  // CommonJS: what goes out is no export this reads.
  if (!module.exports.length && own.some((s) => /\bmodule\.exports\b|\bexports\.\w/.test(s.text)))
    return null;
  return {
    locals: [...touched].sort(),
    exports: [
      ...new Set(module.exports.flatMap((e) => (touched.has(e.local) ? [e.as] : []))),
    ].sort(),
  };
}

/** The names an import brings: `A, { B as C }`, `* as D`; null — it brings none (`import "./x"`): it runs a module. */
function broughtBy(text: string): string[] | null {
  const clause = /^import\s+(?!["'])([\s\S]*?)\s*from\b/.exec(text)?.[1];
  if (!clause) return null;
  const names = clause
    .replace(/[{}]/g, ",")
    .split(",")
    .flatMap((p) => /([\w$]+)\s*$/.exec(p)?.[1] ?? []);
  return names.length ? names : null;
}
