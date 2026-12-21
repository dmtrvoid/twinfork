// The same code under other names: a piece of base and a piece of the branch written as what they do — a local name is its
// place, a name the branch renamed is the old one, a one-line function the branch brought is put back where it is called.
// Two pieces equal here run the same: a rule of what makes no difference (`runsAs` in runs-as.ts judges whole files by such
// rules too) is written here only when it is proved. A part of edit-code.ts.
import { isMarkAttribute, MARK } from "./edit-atoms.js";
import { type Binding, childrenOf, isKey, type Names } from "./edit-names.js";
import { jsxName } from "./edit-pairs.js";
import { jsxRun, MARKUP, TYPE_KEYS, templateTexts } from "./runs-as.js";
import { FUNCTION, isNode, type Node, WRAPPER } from "./scopes.js";

export interface Reading {
  names: Names;
  /** Names as they are written, local ones too: equal — only the formatting or the types differ. */
  written?: boolean;
  /** A name of this version as the other version calls it. */
  renamed?: ReadonlyMap<string, string>;
  /** Functions only this version has, declared at the top of the file. */
  brought?: ReadonlyMap<string, Node>;
  /** Nodes read apart (a statement, an element of its own): only that one is here. */
  apart?: (n: Node) => boolean;
}

/** Names put in place of a parameter: what the call gives it. */
type Put = ReadonlyMap<Binding, string>;

const DEPTH = 500;
/** Where a node stands, how it was written. */
const SKIP = new Set(["type", "start", "end", "raw", "shorthand", "selfClosing"]);
/** `a?.b` runs otherwise than `a.b`; of a parameter or a member `?` is its type. */
const CHAINED = new Set(["MemberExpression", "CallExpression"]);

/** A function of one expression: its parameters and that expression; null — it does more. */
export function oneLiner(fn: Node): { params: Node[]; body: Node } | null {
  const params = (Array.isArray(fn.params) ? fn.params : []) as Node[];
  if (fn.async || fn.generator || params.some((p) => p.type !== "Identifier")) return null;
  const body = fn.body;
  if (!isNode(body)) return null;
  if (body.type !== "BlockStatement") return { params, body };
  const [only, ...rest] = body.body as Node[];
  if (rest.length || only?.type !== "ReturnStatement" || !isNode(only.argument)) return null;
  return { params, body: only.argument };
}

/** A name of the file itself, not of a function in it. */
export const isTop = (b: Binding): boolean => !b.key.slice(1).includes("/");

/**
 * What the node runs as, to be equal with another's. All that may make a difference is in the text: two pieces equal here
 * are said to change nothing. null — nested deeper than it is read: equal with nothing.
 */
export function runText(root: Node, r: Reading): string | null {
  const declarations = new Map(r.names.bindings.map((b) => [b.at, b]));
  const bound = (id: Node): Binding | undefined => r.names.of(id) ?? declarations.get(id);
  const locals = new Map<Binding, string>();
  let marks = 0;
  let tooDeep = false;

  const write = (n: Node, put: Put, depth: number): string => {
    if (depth > DEPTH) {
      tooDeep = true;
      return "";
    }
    if (n !== root && r.apart?.(n)) return "□";
    if (WRAPPER.has(n.type) && isNode(n.expression)) return write(n.expression, put, depth + 1);
    switch (n.type) {
      case "Identifier":
      case "JSXIdentifier":
        return nameText(n, put, depth);
      case "JSXAttribute":
        return isMarkAttribute(n) ? "" : plainText(n, put, depth);
      case "Literal":
        // `null`, `1n`, `/a/` are not the strings of the same letters.
        return typeof n.value === "string" ? JSON.stringify(unmarked(n.value)) : literal(n);
      case "CallExpression":
        return calledBack(n, put, depth) ?? plainText(n, put, depth);
      default:
        return FUNCTION.has(n.type) ? functionText(n, put, depth) : plainText(n, put, depth);
    }
  };

  /** `label(x)` of a function the branch brought — its body with `x` in it. */
  const calledBack = (n: Node, put: Put, depth: number): string | null => {
    const fn = isNode(n.callee) && n.callee.type === "Identifier" ? broughtBy(n.callee) : undefined;
    const one = fn && oneLiner(fn);
    const args = n.arguments as Node[];
    if (!one || args.length !== one.params.length) return null;
    if (args.some((a) => a.type === "SpreadElement")) return null;
    const texts = args.map((a) => write(a, put, depth + 1));
    return write(one.body, withParams(one.params, texts, put), depth + 1);
  };

  const broughtBy = (id: Node): Node | undefined => {
    const b = bound(id);
    return b && isTop(b) ? r.brought?.get(b.name) : undefined;
  };

  const withParams = (params: readonly Node[], texts: readonly string[], put: Put): Put => {
    const out = new Map(put);
    params.forEach((p, i) => {
      const b = bound(p);
      if (b) out.set(b, texts[i] ?? "");
    });
    return out;
  };

  const nameText = (id: Node, put: Put, depth: number): string => {
    const said = String(id.name);
    const b = bound(id);
    if (!b) return said;
    const given = put.get(b);
    if (given !== undefined) return given;
    const inside = b.at.start >= root.start && b.at.end <= root.end;
    if (!r.written && inside && b.kind !== "import" && !isTop(b)) {
      const mark = locals.get(b) ?? `$${locals.size}`;
      locals.set(b, mark);
      return mark;
    }
    const fn = b.at === id ? undefined : broughtBy(id);
    if (fn && oneLiner(fn)) return functionText(fn, put, depth + 1);
    return r.renamed?.get(b.name) ?? said;
  };

  const functionText = (fn: Node, put: Put, depth: number): string => {
    const one = r.written ? null : oneLiner(fn);
    if (!one) return plainText(fn, put, depth);
    const params = one.params.map(() => `#${marks++}`);
    const text = `(${params.length})=>${write(one.body, withParams(one.params, params, put), depth + 1)}`;
    marks -= params.length;
    return text;
  };

  const plainText = (n: Node, put: Put, depth: number): string => {
    const own = Object.entries(n).flatMap(([k, v]) => {
      if (SKIP.has(k) || (k === "optional" && !CHAINED.has(n.type))) return [];
      // `[, b]` is not `[b]`: an empty place is no child.
      if (Array.isArray(v)) return v.includes(null) ? [`${k}=${v.map((x) => +!!x).join("")}`] : [];
      return typeof v === "object" ? [] : [`${k}=${String(v)}`];
    });
    const parts = partsOf(n).flatMap(([k, c]) => {
      if (typeof c === "string") return [`${k}:${JSON.stringify(c)}`];
      if (TYPE_KEYS.has(k)) return [];
      const text = isKey(n, k) ? keyText(c) : write(c, put, depth + 1);
      return text === "" ? [] : [`${k}:${text}`];
    });
    return `${n.type}(${own.join(" ")}|${parts.join(";")})`;
  };

  const text = write(root, new Map(), 0);
  return tooDeep ? null : text;
}

/** The children of a node; texts of a page and of a template — as they are read, not as they are laid out. */
function partsOf(n: Node): Array<[key: string, part: Node | string]> {
  if (n.type === "TemplateLiteral") {
    // `<td data-testid="row-${i}">`: what the mark holds goes with it.
    const text = unmarked(templateTexts(n).reduce((all, t, i) => `${all}\0${i - 1}\0${t}`));
    return text.split("\0").map((t, i) => {
      const expression = i % 2 ? (n.expressions as Node[])[Number(t)] : undefined;
      return expression ? ["expressions", expression] : ["quasis", t];
    });
  }
  if (n.type === "JSXOpeningElement")
    return [
      ...childrenOf(n).filter(([k]) => k !== "attributes"),
      ...byName(n.attributes as Node[]).map((a): [string, Node] => ["attributes", a]),
    ];
  if (!/^JSX(?:Element|Fragment)$/.test(n.type)) return childrenOf(n);
  return [
    ...childrenOf(n).filter(([k]) => k !== "children"),
    ...jsxRun(n.children as unknown[]).map((p): [string, Node | string] =>
      "text" in p ? ["#text", p.text] : ["children", p.node],
    ),
  ];
}

/**
 * The attributes of an element in one order, however they are written: it says the same. Not over a `{...rest}`, which
 * gives way to what stands after it and wins over what stands before, and not of one name said twice.
 */
function byName(attributes: readonly Node[]): Node[] {
  const name = (a: Node): string => jsxName(a.name);
  const spread = attributes.findIndex((a) => a.type !== "JSXAttribute");
  if (spread >= 0)
    return [
      ...byName(attributes.slice(0, spread)),
      attributes[spread] as Node,
      ...byName(attributes.slice(spread + 1)),
    ];
  if (new Set(attributes.map(name)).size < attributes.length) return [...attributes];
  return [...attributes].sort((a, b) => (name(a) < name(b) ? -1 : 1));
}

/** A text without the marks for tests in its markup. */
const unmarked = (text: string): string => (MARKUP.test(text) ? text.replace(MARK, "") : text);

const keyText = (c: Node): string =>
  c.type === "PrivateIdentifier" ? `#${String(c.name)}` : String(c.name ?? c.value ?? c.type);

/** A number by its value (`1.0` is `1`); the rest as written. */
const literal = (n: Node): string => String(typeof n.value === "number" ? n.value : n.raw);
