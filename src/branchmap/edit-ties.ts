// The names the changed lines of a JS or TS file give and take: what ties them to each other and to the lines of other
// files. A part of edit-code.ts.

import { type Atom, JSX, type Version } from "./edit-atoms.js";
import { type Binding, childrenOf } from "./edit-names.js";
import { jsxName } from "./edit-pairs.js";
import { type Around, type Piece, plain, wordsOf } from "./edit-piece.js";
import { FUNCTION, isNode, type Node, nameOf, WRAPPER } from "./scopes.js";

/** One name for a binding wherever it is read: an export by its file, the rest by its function. */
export function idOf(path: string, b: Binding): string {
  return b.exported ? `x:${path}:${b.exported}` : `b:${path}:${b.key}`;
}

/** The name an imported binding has at home; null — its module did not change. */
function importedId({ side, path }: Version, b: Binding, around: Around): string | null {
  if (!b.from) return null;
  const file = around.moduleOf(path, b.from.module);
  if (file) return `x:${around.homeOf(side, file, b.from.name)}:${b.from.name}`;
  return /^[./]/.test(b.from.module) ? null : `n:${b.from.name}`;
}

export const ancestors = function* (v: Version, n: Node): Generator<Node> {
  for (let up = v.parents.get(n); up; up = v.parents.get(up)) yield up;
};

export const functionAround = (v: Version, n: Node): Node | undefined => {
  for (const up of ancestors(v, n)) if (FUNCTION.has(up.type)) return up;
  return undefined;
};

/** The binding of a named function: `function f`, `const f = () => …`, `const f = memo(() => …)`. */
export function bindingOfFunction(
  v: Version,
  fn: Node,
  declarations: ReadonlyMap<Node, Binding>,
): Binding | undefined {
  if (isNode(fn.id)) return declarations.get(fn.id);
  for (const up of ancestors(v, fn)) {
    if (up.type === "VariableDeclarator")
      return isNode(up.id) ? declarations.get(up.id) : undefined;
    if (!WRAPPER.has(up.type) && up.type !== "CallExpression") return undefined;
  }
  return undefined;
}

/** A client's call of the server, or a server's handler: the address with its parameters as `*`; null — not an address. */
function addressOf(n: Node): string | null {
  let said = "";
  if (n.type === "Literal" && typeof n.value === "string") said = n.value;
  else if (n.type === "TemplateLiteral")
    said = (n.quasis as Node[]).map((q) => (q.value as { cooked?: string }).cooked ?? "").join("*");
  if (!/^(?:https?:\/\/[^/]+|\*)?\/[\w:[\]*.-]+/.test(said)) return null;
  const path = said.replace(/^(?:https?:\/\/[^/]+|\*(?=\/))/, "").replace(/[?#].*$/, "");
  // `…/expenses${query}` — the end is the query, not a part of the address.
  const parts = path
    .split("/")
    .map((p) => (/^(?::.+|\[.+\]|\*)$/.test(p) ? "*" : p.replace(/\*$/, "")));
  return parts.join("/").replace(/\/$/, "");
}

/** Attributes a person reads or hears. */
const LABELS = new Set(["title", "aria-label", "placeholder", "alt", "label"]);

const HANDLER = /^(?:get|post|put|patch|delete|all|route)$/;

/** A name declared by another statement than in base: the two statements are one edit. */
function redeclared(
  v: Version,
  other: Version,
  b: Binding,
  a: Atom,
  piece: (a: Atom) => Piece,
  otherAt: ReadonlyMap<number, Atom>,
): void {
  const was = other.names.bindings.find((x) => x.key === b.key);
  const o = was && otherAt.get(other.lineOf(was.at.start));
  if (o && piece(o) !== piece(a)) piece(a).with.add(`declares:${v.path}:${b.key}`);
}

export function tie(
  v: Version,
  other: Version,
  at: ReadonlyMap<number, Atom>,
  otherAt: ReadonlyMap<number, Atom>,
  piece: (a: Atom) => Piece,
  around: Around,
  renamed: ReadonlySet<string>,
  unchangedRun: (a: Atom) => boolean,
): void {
  const { side, path, names } = v;
  const declarations = new Map(names.bindings.map((b) => [b.at, b]));
  const known = new Set(other.names.bindings.map((b) => b.key));
  const atomAt = (n: Node): Atom | undefined => at.get(v.lineOf(n.start));
  const take = (n: Node, name: string): void => {
    const a = atomAt(n);
    if (a) piece(a).takes.add(side + name);
  };
  const give = (n: Node, name: string): void => {
    const a = atomAt(n);
    if (a) piece(a).gives.add(side + name);
  };
  const follow = (n: Node, name: string): void => {
    const a = atomAt(n);
    if (!a) return;
    const p = piece(a);
    p.follows = [...(p.follows ?? []), side + name];
  };

  /** Lines put right beside a changed one that read what it declares (or sets): `const key = …; if (!key) throw …`. */
  const beside = (a: Atom, readers: ReadonlyArray<Atom | undefined>): void => {
    for (const r of readers) {
      if (!r || r === a || !r.whole || !only(piece(r)) || ![...r.hunks].some((h) => a.hunks.has(h)))
        continue;
      const name = `beside:${side}${path}:${a.lines[0]}`;
      piece(a).with.add(name);
      piece(r).with.add(name);
    }
  };
  const only = (p: Piece): boolean => !p.now.size || !p.was.size;

  for (const b of names.bindings) {
    const fresh = !known.has(b.key);
    const refs = b.refs.filter((r) => v.changed.has(v.lineOf(r.start)));
    if (b.kind === "import") {
      const home = importedId(v, b, around);
      const local = `i:${path}:${b.name}`;
      if (fresh) follow(b.at, local);
      // A package the branch brings is for the code that reads it.
      const pack = /^(?:@[^/]+\/)?[^./][^/]*/.exec(b.from?.module ?? "")?.[0];
      for (const r of refs) {
        take(r, local);
        if (pack) take(r, `dep:${pack}`);
        // `<Link>…</Link>` reads it once.
        const reader = v.parents.get(r)?.type === "JSXClosingElement" ? undefined : atomAt(r);
        if (reader) {
          const counts = piece(reader).reads;
          counts.set(side + local, (counts.get(side + local) ?? 0) + 1);
        }
        if (b.from?.name === "*") {
          const up = v.parents.get(r);
          const file = around.moduleOf(path, b.from.module);
          const read = up?.type === "MemberExpression" ? nameOf(up.property) : "";
          if (file && read) take(r, `x:${around.homeOf(side, file, read)}:${read}`);
        } else if (home) take(r, home);
      }
      continue;
    }
    for (const r of refs) {
      const up = v.parents.get(r);
      const sets = up?.type === "AssignmentExpression" && up.left === r ? atomAt(r) : undefined;
      if (sets && only(piece(sets)))
        beside(sets, refs.filter((x) => x.start > r.start).map(atomAt));
    }
    if (!fresh) {
      const own = atomAt(b.at);
      if (own && b.kind !== "param") {
        redeclared(v, other, b, own, piece, otherAt);
        beside(own, refs.map(atomAt));
      }
      continue;
    }
    give(b.at, idOf(path, b));
    if (b.exported) give(b.at, `n:${b.exported}`);
    for (const r of refs) {
      const a = atomAt(r);
      // A name only called otherwise ties no real change to the renaming.
      if (a && renamed.has(b.name) && !unchangedRun(a)) continue;
      take(r, idOf(path, b));
    }
  }

  const seen = (n: Node): void => {
    const changed = v.changed.has(v.lineOf((n.type === "JSXText" ? firstInked(n) : n).start));
    if (FUNCTION.has(n.type)) parameters(n);
    if (changed) facts(n);
    for (const [, c] of childrenOf(n)) seen(c);
  };

  /** A parameter that came or went ties the function to the calls that give it. */
  const parameters = (fn: Node): void => {
    const b = bindingOfFunction(v, fn, declarations);
    if (!b) return;
    for (const p of (fn.params ?? []) as Node[]) {
      const type = isNode(p.typeAnnotation) ? p.typeAnnotation : null;
      const typeName = type && findName(type);
      const typeBinding = typeName ? names.of(typeName) : undefined;
      for (const x of names.bindings) {
        if (x.kind !== "param" || x.at.start < p.start || x.at.end > p.end || known.has(x.key))
          continue;
        give(x.at, `p:${idOf(path, b)}:${x.name}`);
        if (typeBinding) take(x.at, `m:${path}:${typeBinding.name}:${x.name}`);
        if (p.type === "Identifier" || p.type === "AssignmentPattern")
          give(x.at, `p:${idOf(path, b)}:#`);
      }
    }
  };
  const findName = (t: Node): Node | null => {
    if (t.type === "Identifier") return t;
    for (const [, c] of childrenOf(t)) {
      const id = findName(c);
      if (id) return id;
    }
    return null;
  };

  const targetOf = (id: Node): string | null => {
    const b = names.of(id);
    if (!b) return null;
    return b.kind === "import" ? importedId(v, b, around) : idOf(path, b);
  };

  /** A text a person reads: between tags, in a label, or picked by a condition between tags. */
  const said = (n: Node): void => {
    const text = String(n.value).replace(/\s+/g, " ").trim();
    const a = /\p{L}/u.test(text) ? atomAt(n.type === "JSXText" ? firstInked(n) : n) : undefined;
    if (!a) return;
    const own = piece(a).says[side];
    const up = v.parents.get(n);
    const heading =
      up?.type === "JSXElement" && /^h[1-3]$/.test(jsxName((up.openingElement as Node).name));
    // A heading names what came better than the link above it.
    if (heading) piece(a).says[side] = new Set([text, ...own]);
    else own.add(text);
  };
  const firstInked = (n: Node): Node => ({
    ...n,
    start:
      n.start + (String(n.raw ?? n.value).length - String(n.raw ?? n.value).trimStart().length),
  });
  const isShown = (n: Node): boolean => {
    let at = n;
    for (const up of ancestors(v, n)) {
      if (up.type === "JSXExpressionContainer") return JSX.test(v.parents.get(up)?.type ?? "");
      if (up.type === "ConditionalExpression" ? up.test === at : up.type !== "LogicalExpression")
        return false;
      at = up;
    }
    return false;
  };

  const facts = (n: Node): void => {
    switch (n.type) {
      case "JSXText":
        said(n);
        return;
      case "CallExpression": {
        if (isNode(n.callee) && n.callee.type === "Identifier") {
          const id = targetOf(n.callee);
          if (id) take(n, `p:${id}:#`);
        }
        const [first] = n.arguments as Node[];
        const address = first && addressOf(first);
        if (!first || !address || !around.fresh(side, lastWord(address))) return;
        const method =
          isNode(n.callee) && n.callee.type === "MemberExpression" ? nameOf(n.callee.property) : "";
        if (method && HANDLER.test(method) && (n.arguments as Node[]).length > 1 && handles(n))
          give(first, `a:${address}`);
        else take(first, `a:${address}`);
        return;
      }
      case "ImportExpression": {
        const file =
          isNode(n.source) && typeof n.source.value === "string"
            ? around.moduleOf(path, n.source.value)
            : undefined;
        if (file) take(n, `x:${file}:default`);
        return;
      }
      case "ImportDeclaration":
      case "ExportAllDeclaration":
      case "ExportNamedDeclaration": {
        if (!isNode(n.source)) return;
        const file = around.moduleOf(path, String(n.source.value));
        if (!file) return;
        // An index of indexes goes with the files behind them.
        if (n.type !== "ExportNamedDeclaration")
          for (const f of around.behind(side, file)) follow(n, `f:${f}`);
        else
          for (const sp of n.specifiers as Node[]) {
            const name = nameOf(sp.local);
            if (name) take(sp, `x:${around.homeOf(side, file, name)}:${name}`);
            give(sp, `x:${path}:${nameOf(sp.exported)}`);
          }
        return;
      }
      case "JSXAttribute": {
        const open = v.parents.get(n);
        const tag = open && isNode(open.name) ? open.name : null;
        const attr = jsxName(n.name);
        if (LABELS.has(attr) && isNode(n.value) && n.value.type === "Literal") said(n.value);
        if (/^class(?:Name)?$/.test(attr)) for (const s of stringsIn(n)) classes(s);
        if (tag?.type !== "JSXIdentifier" || !/^[A-Z]/.test(String(tag.name))) return;
        const id = targetOf(tag);
        if (id) take(n, `p:${id}:${attr}`);
        if (around.fresh(side, attr)) take(n, `k:${attr}`);
        return;
      }
      case "MemberExpression": {
        const said = nameOf(n.property, n.computed);
        if (said && around.fresh(side, said)) {
          take(n.property as Node, `k:${said}`);
          take(n.property as Node, `w:${said}`);
          take(n.property as Node, `t:${plain(said)}`);
        }
        return;
      }
      case "TSPropertySignature":
      case "TSMethodSignature": {
        const said = nameOf(n.key, n.computed);
        if (!said) return;
        if (around.fresh(side, said)) give(n, `k:${said}`);
        for (const up of ancestors(v, n))
          if (/^TS(?:Interface|TypeAlias)Declaration$/.test(up.type)) {
            give(n, `m:${path}:${String((up.id as Node).name)}:${said}`);
            return;
          }
        return;
      }
      case "Property": {
        const said = nameOf(n.key, n.computed);
        if (!said || !around.fresh(side, said)) return;
        take(n, `t:${plain(said)}`);
        const read = v.parents.get(n)?.type === "ObjectPattern";
        // A key of an answer: whoever reads it is the same edit; two who only write it are two.
        take(n, `k:${said}`);
        if (read) take(n, `w:${said}`);
        else give(n, `w:${said}`);
        return;
      }
      case "Literal":
      case "TemplateLiteral": {
        if (n.type === "Literal" && typeof n.value === "string" && isShown(n)) said(n);
        classes(n);
        // `t("cart.empty")` reads a text by its path.
        const key =
          typeof n.value === "string" ? /^[\w.:-]+$/.exec(n.value)?.[0].split(/[.:]/).at(-1) : "";
        if (key) take(n, `j:${key}`);
        const file = /[^/\s"'`]+\.\w+$/.exec(String(n.value ?? ""))?.[0];
        if (file) take(n, `file:${file}`);
        return;
      }
      case "AwaitExpression": {
        const fn = functionAround(v, n);
        if (fn) take(n, `async:${path}:${fn.start}`);
        return;
      }
    }
  };
  /** `app.get("/x", (c) => …)`, `router.post("/x", requireUser, handler)`: the last argument is a function or its name. */
  const handles = (n: Node): boolean => {
    const last = (n.arguments as Node[]).at(-1);
    return !!last && (FUNCTION.has(last.type) || last.type === "Identifier");
  };
  const lastWord = (address: string) =>
    address
      .split("/")
      .filter((p) => p && p !== "*")
      .at(-1) ?? address;
  const classes = (n: Node): void => {
    if (n.type === "Literal") {
      if (typeof n.value === "string") for (const w of wordsOf(n.value)) take(n, `c:${w}`);
      return;
    }
    const quasis = n.quasis as Node[];
    quasis.forEach((q, i) => {
      const said = (q.value as { cooked?: string }).cooked ?? "";
      for (const w of wordsOf(said)) take(q, `c:${w}`);
      // `card--${state}` — every class that starts so.
      const open = /[\p{L}\p{N}_-]+[-_]$/u.exec(said);
      if (open && i < quasis.length - 1) take(q, `c:${open[0]}*`);
    });
  };
  const stringsIn = (n: Node): Node[] =>
    childrenOf(n).flatMap(([, c]) =>
      c.type === "Literal" || c.type === "TemplateLiteral" ? [c] : stringsIn(c),
    );

  for (const u of v.units) if (!v.parents.has(v.parents.get(u.node) ?? u.node)) seen(u.node);

  for (const fn of functionsIn(v)) {
    const now = fn.async === true;
    const twin = isNode(fn.id)
      ? other.names.bindings.find((b) => b.name === String((fn.id as Node).name))
      : undefined;
    const was = twin && functionOf(other, twin);
    if (now && was && was.async !== true) give(fn, `async:${path}:${fn.start}`);
  }
}

function functionsIn(v: Version): Node[] {
  const out: Node[] = [];
  for (const n of v.parents.keys()) if (FUNCTION.has(n.type)) out.push(n);
  return out;
}

/** The function a binding names. */
export function functionOf(v: Version, b: Binding): Node | null {
  const up = v.parents.get(b.at);
  if (up && FUNCTION.has(up.type)) return up;
  if (up?.type !== "VariableDeclarator" || !isNode(up.init)) return null;
  let init: Node = up.init;
  while (WRAPPER.has(init.type) && isNode(init.expression)) init = init.expression;
  return FUNCTION.has(init.type) ? init : null;
}
