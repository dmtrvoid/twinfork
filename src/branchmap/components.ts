// The components of a JS or TS file and what draws a line of it: the component its code stands in, or — of a helper, a
// constant of the module — the components that use it as they are drawn. A page and its dialog written in one file are two:
// the page drawn says nothing of the dialog. Read from the parsed text, never guessed: what the file alone does not tell is
// told by no component. Nor does a component say all of itself: its code under a condition ran where an element of that code is
// drawn (`Runs.by`). The keeper's side only (it parses).
import type { DrawnBy } from "../compare/one-change.js";
import { allBeside } from "./beside.js";
import {
  draws,
  elementsIn,
  holderOf,
  isDrawn,
  namesIn,
  type Proof,
  shownBy,
  usesAsDrawn,
} from "./edit-place.js";
import type { EditedFile } from "./edits.js";
import { changedRanges, type File, list, node, nodesIn, read } from "./parsed-edit.js";
import { FUNCTION, inside, JS_FILE, lineFinder, type Node, nameOf } from "./scopes.js";

/** A component as a document names the one it drew (`DrawnComponent`, compare/protocol.ts). */
interface Named {
  name: string;
  /** The line of the source it begins at. */
  line?: number;
}

interface Component {
  /** Its name; of one made inside another — with the outer one's: «List/Row». */
  id: string;
  name: string;
  node: Node;
}

/** One way a piece of code comes to run. */
export interface Runs {
  /** The component that runs it; "" — the file names none, an element alone can say it (`by`). */
  id: string;
  /**
   * What says it ran: null — the component is drawn; a piece of the text — an element written there is; «untold» — nothing on a
   * page, though the component is drawn.
   */
  by: Proof | null | "untold";
}

/** A piece of the lines asked of: those it is of, and the ways it comes to run. */
export interface DrawnPiece {
  lines: number[];
  runs: Runs[];
}

export interface Components {
  ids: readonly string[];
  /** The names it takes from other modules. */
  imports: ReadonlyArray<{ module: string; name: string }>;
  /** The lines of a component, or of a piece of the text. */
  linesOf(of: string | Proof): [number, number] | null;
  /** Which of them it is: by the line, else by a name only one of them has; null — not told. */
  find(drawn: Named): string | null;
  /** Where the element a document drew begins in the text (the column from 0); null — no element is written there. */
  element(line: number, column?: number): number | null;
  /**
   * What draws the code of the lines (both ends in), each piece of it apart: any of these runs it; [] — not told.
   * Comments, types, closing brackets, imports and lists of exports run nothing and are no piece. `was` — the lines these
   * replaced: of as many, what differs inside each alone counts.
   */
  drawing(from: number, to: number, was?: readonly string[]): DrawnPiece[];
  /** The lines write a piece of an element: its tag, its text, how it looks — not what a press of it does. */
  writesElement(from: number, to: number, was?: readonly string[]): boolean;
  /**
   * What an edit changes in the file makes nothing of the element the component `drawn` has on the page `by` its markup: proved or
   * not, beside.ts; null — it changes nothing here. `leads` — whether an import, by its module, brings another file of the edit.
   */
  beside(
    drawn: Named,
    by: DrawnBy,
    lines: ReadonlyArray<{ from: number; to: number; was?: readonly string[] }>,
    leads?: (module: string) => boolean,
  ): boolean | null;
}

/** A changed file's components in each version. */
export interface DrawnVersions {
  base: Components | null;
  branch: Components | null;
}
/** The texts of a diff's file are parsed once, however often the map is made. */
const READ = new WeakMap<EditedFile, DrawnVersions>();
export function versionsOf(f: EditedFile): DrawnVersions {
  const had = READ.get(f);
  if (had) return had;
  const of = (path: string, text: string | null) =>
    text === null ? null : componentsOf(path, text);
  const read = { base: of(f.from ?? f.path, f.base), branch: of(f.path, f.branch) };
  READ.set(f, read);
  return read;
}

/** React's own rule for JSX: a capital letter. */
const COMPONENT_NAME = /^\p{Lu}/u;
const CLASS = /^Class(?:Declaration|Expression)$/;

/** Null — no JS or TS, or it does not parse. */
export function componentsOf(path: string, text: string): Components | null {
  const file = JS_FILE.test(path) ? read(path, text) : null;
  if (!file) return null;
  const all = componentsIn(file);
  const lineAt = lineFinder(text);
  const around = (n: Node) => all.filter((c) => inside(n, c.node)).at(-1);
  const usedBy = new Map<Node, Runs[]>();
  /** The lines asked so far: the map is made anew at every page's report. */
  const asked = new Map<string, DrawnPiece[]>();
  /** What runs a node of the file; `way` — the declarations passed, a pair that use each other ends there. */
  const drawing = (n: Node, way: ReadonlySet<Node>): Runs[] => {
    const own = around(n);
    if (own) return shownBy(file, n, own.node).map((by) => ({ id: own.id, by }));
    const d = declarationAt(file, n);
    if (!d || way.has(d.node)) return [];
    const uses = usedBy.get(d.node) ?? usesOf(d, way);
    if (!way.size) usedBy.set(d.node, uses);
    // A function that draws something itself ran where that is drawn, whoever calls it.
    return shownBy(file, n, d.node).flatMap((own): Runs[] => {
      const proof = own ?? (draws(file, d.node) ? pieceOf(d.node, true) : null);
      if (proof === null) return uses;
      if (proof === "untold") return uses.map((u) => ({ ...u, by: proof }));
      const asUsed = (by: Runs["by"]) => by === null || (by !== "untold" && by.free);
      return uses.length
        ? uses.map((u) => ({ ...u, by: pieceOf(proof, proof.free && asUsed(u.by)) }))
        : [{ id: "", by: pieceOf(proof) }];
    });
  };
  const usesOf = (d: { node: Node; names: string[] }, way: ReadonlySet<Node>): Runs[] => {
    const on = new Set([...way, d.node]);
    return d.names.flatMap((name) => {
      const itself = all.find((c) => c.id === name);
      return itself
        ? [{ id: itself.id, by: null }]
        : usesAsDrawn(file, d.node, name).flatMap((use) => drawing(use, on));
    });
  };
  const rangesOf = (from: number, to: number, was: readonly string[] | undefined) => {
    const removedLines = was?.flatMap((l) => (l.trim() ? [{ line: from, text: l.trim() }] : []));
    return changedRanges(file, {
      path,
      hunks: [{ start: from, lines: to - from + 1 }],
      ...(removedLines ? { removedLines } : {}),
    });
  };
  const find = ({ name, line }: Named): Component | null => {
    const at =
      line === undefined
        ? []
        : all.filter((c) => lineAt(c.node.start) <= line && line <= lineAt(c.node.end - 1));
    // Several begin on one line: the one it is called by, else the innermost.
    const here = at.filter((c) => c.name === name).at(-1) ?? at.at(-1);
    if (here) return here;
    const named = all.filter((c) => c.name === name);
    return named.length === 1 ? (named[0] ?? null) : null;
  };
  const elementAt = (line: number, column?: number): number | null => {
    const here = elementsIn(file).filter((e) => lineAt(e.start) === line);
    const at = here.find((e) => e.start - (file.starts[line - 1] ?? 0) === column);
    // A build that tells the column otherwise: the line's only element is the one.
    return (at ?? (here.length === 1 ? here[0] : undefined))?.start ?? null;
  };
  return {
    ids: all.map((c) => c.id),
    imports: namesIn(file).bindings.flatMap((b) =>
      b.from ? [{ module: b.from.module, name: b.name }] : [],
    ),
    linesOf(of) {
      const at = typeof of === "string" ? all.find((c) => c.id === of)?.node : of;
      return at ? [lineAt(at.start), lineAt(at.end - 1)] : null;
    },
    find: (drawn) => find(drawn)?.id ?? null,
    element: elementAt,
    drawing(from, to, was) {
      const key = JSON.stringify([from, to, was]);
      const known = asked.get(key);
      if (known) return known;
      const pieces = new Map<string, DrawnPiece>();
      for (const r of rangesOf(from, to, was))
        for (const n of nodesIn(file, r)) {
          if (runsNothing(file, n)) continue;
          const runs = new Map(
            drawing(n, new Set()).map(({ id, by }) => {
              const plain = { id, by: by && by !== "untold" ? pieceOf(by, by.free) : by };
              return [JSON.stringify(plain), plain];
            }),
          );
          const key = [...runs.keys()].join();
          const known = pieces.get(key);
          if (!known) pieces.set(key, { lines: [r.line], runs: [...runs.values()] });
          else if (!known.lines.includes(r.line)) known.lines.push(r.line);
        }
      const out = [...pieces.values()];
      asked.set(key, out);
      return out;
    },
    writesElement: (from, to, was) =>
      rangesOf(from, to, was).some((r) => nodesIn(file, r).some((n) => isDrawn(file, n))),
    beside(drawn, by, lines, leads = () => false) {
      const changed = lines.flatMap(({ from, to, was }) =>
        rangesOf(from, to, was).flatMap((r) => nodesIn(file, r)),
      );
      const imported = namesIn(file).bindings.filter((b) => !!b.from && leads(b.from.module));
      if (!changed.length && !imported.length) return null;
      const body = find(drawn)?.node;
      return !!body && allBeside(file, body, { by, elementAt }, changed, imported);
    },
  };
}

const pieceOf = ({ start, end, shared }: Proof, free?: boolean): Proof => ({
  start,
  end,
  ...(shared ? { shared } : {}),
  ...(free ? { free } : {}),
});

/** Outer before inner. */
function componentsIn(file: File): Component[] {
  const out: Component[] = [];
  for (const n of file.nodes) {
    // A class is one by what it extends: `class Boundary extends Component`.
    const name = FUNCTION.has(n.type)
      ? nameOfFunction(file, n)
      : CLASS.test(n.type) && n.superClass
        ? nameOf(n.id)
        : undefined;
    if (!name || !(COMPONENT_NAME.test(name) || name === DEFAULT)) continue;
    const outer = out.filter((c) => inside(n, c.node)).at(-1);
    out.push({ id: outer ? `${outer.id}/${name}` : name, name, node: n });
  }
  return out;
}

/** What the language calls a function exported as the default with no name of its own. */
const DEFAULT = "default";

/** Its own name, or of what it is assigned to, through `memo(…)` and any wrapper of a plain name. */
function nameOfFunction(file: File, f: Node): string | undefined {
  const own = nameOf(f.id);
  if (own) return own;
  const { parent } = holderOf(file, f, (call) => node(call.callee)?.type === "Identifier");
  if (parent?.type === "VariableDeclarator") return nameOf(parent.id);
  return parent?.type === "ExportDefaultDeclaration" ? DEFAULT : undefined;
}

/** The declaration of the module a node stands in, and the names it binds; null — a statement that binds none. */
function declarationAt(file: File, n: Node): { node: Node; names: string[] } | null {
  let child = n;
  for (let p = file.parents.get(n); p; p = file.parents.get(p)) {
    if (p.type === "VariableDeclarator" && isOfModule(file, p))
      return { node: p, names: bound(node(p.id)) };
    if (p.type === "Program") break;
    child = p;
  }
  const d = /^Export(?:Named|Default)Declaration$/.test(child.type)
    ? node(child.declaration)
    : child;
  const name = d && (d.type === "FunctionDeclaration" || CLASS.test(d.type)) ? nameOf(d.id) : null;
  return d && name ? { node: d, names: [name] } : null;
}

/** `const a = …` of the module itself, not of a function in it. */
function isOfModule(file: File, declarator: Node): boolean {
  let p = file.parents.get(declarator);
  while (p && (p.type === "VariableDeclaration" || p.type === "ExportNamedDeclaration"))
    p = file.parents.get(p);
  return p?.type === "Program";
}

/** The names a pattern binds: `a`, `{ a, b: c }`, `[a]`. */
function bound(pattern: Node | null): string[] {
  if (!pattern) return [];
  const name = nameOf(pattern);
  if (pattern.type === "Identifier") return name ? [name] : [];
  if (pattern.type === "ObjectPattern")
    return list(pattern.properties).flatMap((p) => bound(node(p.value ?? p.argument)));
  if (pattern.type === "ArrayPattern") return list(pattern.elements).flatMap(bound);
  return pattern.type === "AssignmentPattern" ? bound(node(pattern.left)) : [];
}

/** What a module takes and gives by names alone: `import …`, `export { a }`, `export * from …`. */
const tiesModules = (n: Node): boolean =>
  n.type === "ImportDeclaration" ||
  n.type === "ExportAllDeclaration" ||
  (n.type === "ExportNamedDeclaration" && !n.declaration);

function runsNothing(file: File, n: Node): boolean {
  for (let p: Node | undefined = n; p; p = file.parents.get(p)) if (tiesModules(p)) return true;
  return false;
}
