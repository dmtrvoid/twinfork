// The changed lines of a JS or TS file as atoms: what each belongs to in its version — a statement, an element with its
// own attributes and words, a value of a table of values. A part of edit-code.ts.
import { childrenOf, type Names, namesOf } from "./edit-names.js";
import { changedLines, type EditedFile, type Side } from "./edit-piece.js";
import { parsed } from "./parsed-edit.js";
import { isMarkupTemplate } from "./runs-as.js";
import { isNode, lineFinder, lineStarts, type Node, WRAPPER } from "./scopes.js";

/** A version of the file, parsed. */
export interface Version {
  side: Side;
  path: string;
  lines: string[];
  text: string;
  lineOf(offset: number): number;
  program: Node;
  parents: Map<Node, Node>;
  names: Names;
  /** What stands for itself, outer before inner. */
  units: Unit[];
  unitOf: ReadonlyMap<Node, Unit>;
  /** The lines of template literals longer than one; in those of a page an empty line is formatting. */
  templates: Array<{ from: number; to: number; markup: boolean }>;
  /** The lines that are comments and nothing else. */
  silent: Set<number>;
  changed: Map<number, number>;
}

interface Unit {
  node: Node;
  from: number;
  to: number;
  /** Nothing but brackets stands beside it on its first and last lines: those lines are its own. */
  alone: boolean;
}

/** The changed lines of one unit in one version. */
export interface Atom {
  v: Version;
  node: Node | null;
  /** Every line of the unit changed: it came or went with all in it. */
  whole: boolean;
  lines: number[];
  hunks: Set<number>;
  /** An attribute only tests read, on a line of its own; a comment on lines of its own. */
  kind?: "mark" | "comment";
}

/** `as` — the name the text is parsed by: its language. */
export function versionOf(f: EditedFile, side: Side, as = f.path): Version | null {
  const text = (side === "+" ? f.branch : f.base) ?? "";
  const file = parsed(as, text) ?? (/\.js$/.test(as) ? parsed(`${as}x`, text) : null);
  if (!file) return null;
  const starts = lineStarts(text);
  const lineOf = lineFinder(text);
  const parents = new Map<Node, Node>();
  const units: Unit[] = [];
  const templates: Version["templates"] = [];
  const comments = [...file.comments];
  const unitOf = (n: Node): Unit => {
    const [from, to] = [lineOf(n.start), lineOf(Math.max(n.start, n.end - 1))];
    const left = text.slice(starts[from - 1] ?? 0, n.start);
    const right = text.slice(n.end, (starts[to] ?? text.length + 1) - 1);
    return {
      node: n,
      from,
      to,
      alone: /^[\s([{]*$/.test(left) && /^[\s)\]},;]*(?:\/[/*].*)?$/.test(right),
    };
  };
  const walk = (n: Node): void => {
    for (const [k, c] of childrenOf(n)) {
      parents.set(c, n);
      if (c.type === "JSXExpressionContainer" && isNode(c.expression)) {
        if (c.expression.type === "JSXEmptyExpression") comments.push(c);
      }
      if (c.type === "TemplateLiteral" && lineOf(c.end - 1) > lineOf(c.start))
        templates.push({
          from: lineOf(c.start),
          to: lineOf(c.end - 1),
          markup: isMarkupTemplate(c),
        });
      if (standsAlone(c, k, n, parents)) units.push(unitOf(c));
      walk(c);
    }
  };
  walk(file.program);
  const lines = text.split("\n");
  const silent = new Set<number>();
  for (const c of comments)
    for (let n = lineOf(c.start); n <= lineOf(Math.max(c.start, c.end - 1)); n++) {
      const from = starts[n - 1] ?? 0;
      const line = lines[n - 1] ?? "";
      const left = line.slice(0, Math.max(0, c.start - from));
      const right = line.slice(Math.max(0, c.end - from));
      if (line.trim() && !left.trim() && !right.trim()) silent.add(n);
    }
  return {
    side,
    path: f.path,
    lines,
    text,
    program: file.program,
    lineOf,
    parents,
    names: namesOf(file.program),
    units,
    unitOf: new Map(units.map((u) => [u.node, u])),
    templates,
    silent,
    changed: changedLines(f, side),
  };
}

export const JSX = /^JSX(?:Element|Fragment)$/;
const LISTS = new Set([
  "Program",
  "BlockStatement",
  "StaticBlock",
  "TSModuleBlock",
  "ClassBody",
  "TSInterfaceBody",
]);

/** A statement, a member, a name of an import, an element, a value of a table of values. */
function standsAlone(n: Node, key: string, up: Node, parents: ReadonlyMap<Node, Node>): boolean {
  if (key === "body" && LISTS.has(up.type)) return true;
  if (up.type === "SwitchCase") return key === "consequent";
  if (up.type === "TSTypeLiteral") return key === "members";
  if (/^(?:Import|Export)Specifier$|^SwitchCase$/.test(n.type)) return true;
  if (JSX.test(n.type) || n.type === "JSXAttribute") return true;
  if (n.type === "JSXExpressionContainer") return JSX.test(up.type) && holdsElement(n);
  if (up.type === "ObjectExpression") return true;
  if (up.type === "ArrayExpression") return isTable(up, parents);
  return false;
}

const holdsElement = (n: Node): boolean =>
  childrenOf(n).some(([, c]) => JSX.test(c.type) || holdsElement(c));

/** An object or a list whose values stand for themselves: what a function answers, a table of the file's own. */
function isTable(n: Node, parents: ReadonlyMap<Node, Node>): boolean {
  let up = parents.get(n);
  let at = n;
  while (up && WRAPPER.has(up.type)) {
    at = up;
    up = parents.get(up);
  }
  if (!up) return false;
  if (up.type === "ReturnStatement" || up.type === "ExportDefaultDeclaration") return true;
  if (up.type === "ArrowFunctionExpression") return up.body === at;
  if (up.type === "Property" || up.type === "ArrayExpression") {
    const outer = up.type === "Property" ? parents.get(up) : up;
    return !!outer && isTable(outer, parents);
  }
  if (up.type !== "VariableDeclarator") return false;
  const list = parents.get(up);
  const around = list && parents.get(list);
  return around?.type === "Program" || around?.type === "ExportNamedDeclaration";
}

// ---------- Changed lines → atoms ----------

/** Attributes only tests read. */
const MARK_NAME = "data-(?:test-?id|test|cy|qa)";
/** The attribute in a markup; `[data-testid="x"]`, by which the code finds an element, is the code's. */
export const MARK = new RegExp(
  `(?:^|\\s+)${MARK_NAME}=(?:"[^"]*"|'[^']*'|\\{(?:[^{}]|\\{[^{}]*\\})*\\})`,
  "g",
);
const IS_MARK = new RegExp(`^${MARK_NAME}$`);
export const isMarkAttribute = (n: Node): boolean =>
  n.type === "JSXAttribute" && IS_MARK.test(String((n.name as Node).name));

const ENDING = /^(?:\s|[)\]};,]|<\/[\w.]*>)*$/;
const CLOSING = /^[\s)\]};,]*$/;

/** `out` — the hunks of comments that took code in or let it out (`commentedOut`). */
export function atomsOf(
  v: Version,
  other: Version,
  out: ReadonlyMap<number, string>,
): Map<number, Atom> {
  const at = new Map<number, Atom>();
  const byKey = new Map<string, Atom>();
  const ids = new Map<Node, number>();
  const put = (
    line: number,
    node: Node | null,
    whole: boolean,
    kind?: Atom["kind"],
    part = "",
  ): void => {
    if (node && !ids.has(node)) ids.set(node, ids.size);
    const key = `${node ? ids.get(node) : "-"} ${kind ?? ""} ${part}`;
    const a = byKey.get(key) ?? {
      v,
      node,
      whole,
      lines: [],
      hunks: new Set(),
      ...(kind ? { kind } : {}),
    };
    byKey.set(key, a);
    a.lines.push(line);
    a.hunks.add(v.changed.get(line) as number);
    at.set(line, a);
  };
  const blank = (n: number) =>
    !(v.lines[n - 1] ?? "").trim() &&
    !v.templates.some((t) => !t.markup && t.from < n && t.to >= n);
  const allChanged = new Map<Unit, boolean>();
  const whole = (u: Unit): boolean => {
    let known = allChanged.get(u);
    if (known === undefined) {
      const hunk = v.changed.get(u.from);
      known = hunk !== undefined;
      // git leaves a closing bracket as it was: `)}` of one block is as good as another's.
      for (let n = u.from; known && n <= u.to; n++)
        if (v.changed.get(n) !== hunk && (v.changed.has(n) || !CLOSING.test(v.lines[n - 1] ?? "")))
          known = false;
      allChanged.set(u, known);
    }
    return known;
  };
  for (const [line, hunk] of v.changed) {
    if (blank(line) || v.silent.has(line)) continue;
    let inner: Unit | undefined;
    let outer: Unit | undefined;
    for (const u of v.units) {
      if (!u.alone || u.from > line || u.to < line) continue;
      if (!outer && whole(u)) outer = u;
      if (!inner || u.to - u.from <= inner.to - inner.from) inner = u;
    }
    // An element's attributes are the element's own: one edit of it.
    if (outer?.node.type === "JSXAttribute" && !isMark(v, line, hunk, other))
      put(line, elementOf(v, outer.node), false);
    else if (outer && outer.node.type !== "JSXAttribute") put(line, outer.node, true);
    else if (isMark(v, line, hunk, other)) put(line, null, false, "mark", String(hunk));
    else {
      const own = inner?.node.type === "JSXAttribute" ? elementOf(v, inner.node) : inner?.node;
      // A long text in a template — a page, a query — is not one thing: its lines are cut as git cut them.
      const inText = own && inTemplate(v, line);
      put(line, own ?? null, false, undefined, own && !inText ? "" : String(hunk));
    }
  }
  // A closing tag or bracket alone says nothing: it goes with the line beside it.
  for (const a of new Set(at.values())) {
    if (a.whole || a.kind || !a.lines.every((n) => ENDING.test(v.lines[n - 1] ?? ""))) continue;
    if (![...at.values()].some((b) => b !== a && [...a.hunks].every((h) => b.hunks.has(h))))
      continue;
    for (const n of a.lines) at.delete(n);
  }
  // A comment belongs to the code right under it when that changed too.
  for (const line of [...v.changed.keys()].sort((a, b) => b - a)) {
    if (!v.silent.has(line)) continue;
    const under = at.get(line + 1);
    const inUnit = v.units.find((u) => u.alone && u.from <= line && u.to >= line && whole(u));
    if (inUnit) put(line, inUnit.node, true);
    else if (under && under.kind !== "mark" && startsAt(under, line + 1)) {
      under.lines.push(line);
      under.hunks.add(v.changed.get(line) as number);
      at.set(line, under);
    } else {
      const hunk = v.changed.get(line) as number;
      const name = out.get(hunk);
      put(line, null, false, name ? undefined : "comment", name ?? String(hunk));
    }
  }
  return at;
}

/** The atom starts at this line (or the comment above it does already). */
const startsAt = (a: Atom, line: number): boolean => a.kind === "comment" || a.lines.includes(line);

/** None of the atom's lines touches the unit: whatever changed in it is another atom's. */
export const isApart = (a: Atom, u: Unit): boolean =>
  !a.lines.some((n) => n >= u.from && n <= u.to);

/** The line starts inside the text of a template literal. */
export function inTemplate(v: Version, line: number): boolean {
  return v.templates.some((t) => t.from < line && t.to >= line);
}

/** The element of an attribute: its opening tag's parent. */
const elementOf = (v: Version, attribute: Node): Node | null => {
  const tag = v.parents.get(attribute);
  return (tag && v.parents.get(tag)) ?? null;
};

/** A line where only an attribute for tests changed: alone on it, or the rest is a line of the other version as it was. */
function isMark(v: Version, line: number, hunk: number, other: Version): boolean {
  const said = (v.lines[line - 1] ?? "").trim();
  if (!said) return false;
  const bare = said.replace(MARK, "").trim();
  const others: string[] = [];
  for (const [n, h] of other.changed)
    if (h === hunk) others.push((other.lines[n - 1] ?? "").trim());
  if (!bare) return !others.some((l) => l.includes(said));
  return (
    !others.includes(said) && others.some((l) => l !== said && l.replace(MARK, "").trim() === bare)
  );
}
