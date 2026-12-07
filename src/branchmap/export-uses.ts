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

/** A variable of the module its functions may write and read: `let`, or a constant that holds something writable. */
const isState = (n: Node, text: string): boolean =>
  n.type === "VariableDeclaration" &&
  (n.kind !== "const" ||
    (n.declarations as Node[]).some((d) => !fixed(d.init as Node | null, text)));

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
  if (!JS_FILE.test(path) || !f.hunks.length) return null;
  let parsed: ReturnType<typeof parseSync>;
  try {
    parsed = parseSync(path, text);
  } catch {
    return null;
  }
  if (parsed.errors.length) return null;
  const starts = lineStarts(text);
  const at = (line: number) => starts[line - 1] ?? text.length;

  /** The module's statements: the names each binds (null — it runs, or binds none we know), types left out. */
  const lists: Array<{ start: number; end: number }> = [];
  const statements = (parsed.program.body as unknown as Node[]).flatMap((s) => {
    if (s.type === "EmptyStatement" || erasedWhole(s)) return [];
    const inner = (s.declaration as Node | null | undefined) ?? s;
    // `export { a, b as c }` runs nothing: what it exports is read from the module's record below.
    if (s.type === "ExportNamedDeclaration" && inner === s && !s.source) {
      lists.push(s);
      return [];
    }
    const { start, end } = s;
    return [
      {
        text: text.slice(start, end),
        start,
        end,
        names: declared(inner),
        state: isState(inner, text),
      },
    ];
  });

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

  const naming = (names: Iterable<string>) => {
    const any = [...names].map(escapeRe).join("|");
    const re = new RegExp(`(?<![\\w$])(?:${any})(?![\\w$])`);
    return statements.filter((s) => re.test(s.text));
  };
  const isTouched = (s: (typeof statements)[number]) => s.names?.every((n) => touched.has(n));
  for (let grew = true; grew; ) {
    grew = false;
    // Whatever names what changed, changed with it.
    const changed = naming(touched).filter((s) => !isTouched(s));
    // What the edit runs may write the module's state: all it names, through the module's own names.
    const reached = new Set(touched);
    for (let more = true; more; ) {
      more = false;
      for (const s of statements) {
        if (!s.names || s.names.every((n) => reached.has(n))) continue;
        const named = naming(s.names).some(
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
      if (!s.names) return null;
      for (const n of s.names) touched.add(n);
      grew = true;
    }
  }
  const out = new Set(removed);
  for (const e of parsed.module.staticExports.flatMap((x) => x.entries)) {
    if (e.isType || !e.localName.name || !touched.has(e.localName.name)) continue;
    out.add(e.exportName.kind === "Default" ? "default" : (e.exportName.name ?? "default"));
  }
  return out.size ? [...out].sort() : null;
}
