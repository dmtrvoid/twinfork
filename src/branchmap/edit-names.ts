// The names of a parsed JS or TS file: what each declares, where it is read, and in which function it lives. A leaf for
// the edits of a diff (edit-code.ts): a name the branch brings ties the lines that declare it to the lines that read it.
import { FUNCTION, isNode, type Node } from "./scopes.js";

export interface Binding {
  name: string;
  /** The identifier that declares it. */
  at: Node;
  /** The names of the functions around it and its own: one name in two functions is two names. */
  key: string;
  kind: "import" | "param" | "type" | "value";
  /** The identifiers that read or write it. */
  refs: Node[];
  /** Of an import: the module and the name it has there (`default`, `*`). */
  from?: { module: string; name: string };
  /** The name the file gives it out under. */
  exported?: string;
}

export interface Names {
  bindings: Binding[];
  /** The binding an identifier reads; none — a global or a property. */
  of(id: Node): Binding | undefined;
}

type Scope = { names: Map<string, Binding>; up: Scope | null; path: string; fn: boolean };

const TYPE_HEAD = /^TS(?:Interface|TypeAlias|Enum|Module)Declaration$/;

/** Children of a node in the order of the text. */
export const childrenOf = (n: Node): Array<[key: string, child: Node]> =>
  Object.entries(n).flatMap(
    ([k, v]): Array<[string, Node]> =>
      k === "parent" ? [] : (Array.isArray(v) ? v : [v]).filter(isNode).map((c) => [k, c]),
  );

/** The identifiers a pattern declares: `a`, `{ a, b: c }`, `[a = 1, ...rest]`. */
export function declared(p: unknown): Node[] {
  if (!isNode(p)) return [];
  if (p.type === "Identifier") return [p];
  if (p.type === "AssignmentPattern") return declared(p.left);
  if (p.type === "RestElement") return declared(p.argument);
  if (p.type === "ArrayPattern") return (p.elements as unknown[]).flatMap(declared);
  if (p.type === "ObjectPattern")
    return (p.properties as Node[]).flatMap((x) => declared(x.type === "Property" ? x.value : x));
  if (p.type === "TSParameterProperty") return declared(p.parameter);
  return [];
}

export function namesOf(program: Node): Names {
  const bindings: Binding[] = [];
  const read = new Map<Node, Binding>();
  const scopes = new Map<Node, Scope>();
  const root: Scope = { names: new Map(), up: null, path: "", fn: true };
  const own = new Set<Node>();

  const declare = (
    scope: Scope,
    id: Node,
    kind: Binding["kind"],
    more: Pick<Binding, "from"> = {},
  ): void => {
    const name = String(id.name);
    own.add(id);
    const known = scope.names.get(name);
    // An overload, a `var` said twice, a type and a value of one name: one name for a reader.
    if (known) {
      known.refs.push(id);
      return;
    }
    const b: Binding = { name, at: id, key: `${scope.path}/${name}`, kind, refs: [], ...more };
    scope.names.set(name, b);
    bindings.push(b);
  };

  const inner = (n: Node, up: Scope, name: string, fn: boolean): Scope => {
    const s: Scope = { names: new Map(), up, path: fn ? `${up.path}/${name || "~"}` : up.path, fn };
    scopes.set(n, s);
    return s;
  };

  // First every declaration, so a name read above its line is known.
  const collect = (n: Node, scope: Scope, called = ""): void => {
    let s = scope;
    if (FUNCTION.has(n.type) || n.type === "TSDeclareFunction") {
      if (isNode(n.id) && n.type !== "FunctionExpression") declare(scope, n.id, "value");
      s = inner(n, scope, isNode(n.id) ? String(n.id.name) : called, true);
      for (const p of Array.isArray(n.params) ? n.params : [])
        for (const id of declared(p)) declare(s, id, "param");
    } else if (n.type === "ClassDeclaration" || n.type === "ClassExpression") {
      if (isNode(n.id)) declare(scope, n.id, "value");
      s = inner(n, scope, isNode(n.id) ? String(n.id.name) : called, false);
    } else if (TYPE_HEAD.test(n.type)) {
      if (isNode(n.id) && n.id.type === "Identifier") declare(scope, n.id, "type");
    } else if (n.type === "ImportDeclaration") {
      const module = String((n.source as Node).value);
      for (const sp of (n.specifiers ?? []) as Node[]) {
        const what = isNode(sp.imported)
          ? String(sp.imported.name ?? sp.imported.value)
          : sp.type === "ImportNamespaceSpecifier"
            ? "*"
            : "default";
        declare(root, sp.local as Node, "import", { from: { module, name: what } });
      }
      return;
    } else if (n.type === "VariableDeclaration") {
      let at = scope;
      if (n.kind === "var") while (!at.fn && at.up) at = at.up;
      for (const d of n.declarations as Node[])
        for (const id of declared(d.id)) declare(at, id, "value");
    } else if (n.type === "CatchClause") {
      s = inner(n, scope, "", false);
      for (const id of declared(n.param)) declare(s, id, "value");
    } else if (/^(?:BlockStatement|For\w*Statement|SwitchStatement)$/.test(n.type)) {
      s = inner(n, scope, "", false);
    }
    for (const [k, c] of childrenOf(n))
      collect(c, s, nameFor(n, k) ?? (k === "body" ? "" : called));
  };
  collect(program, root);

  const look = (scope: Scope, id: Node): void => {
    for (let s: Scope | null = scope; s; s = s.up) {
      const b = s.names.get(String(id.name));
      if (!b) continue;
      if (b.at !== id) b.refs.push(id);
      read.set(id, b);
      return;
    }
  };
  const resolve = (n: Node, scope: Scope): void => {
    const s = scopes.get(n) ?? scope;
    if (n.type === "Identifier") {
      look(s, n);
      // A parameter holds its own type: `event: FormEvent`.
      for (const [, c] of childrenOf(n)) resolve(c, s);
      return;
    }
    if (n.type === "JSXIdentifier") {
      // `<div>` is the page's element, `<Card>` a name of the file.
      if (/^[A-Z_$]/.test(String(n.name))) look(s, n);
      return;
    }
    for (const [k, c] of childrenOf(n)) {
      if (isKey(n, k)) continue;
      // `{ a }` — one identifier, the key and the value.
      resolve(c, s);
    }
  };
  resolve(program, root);

  for (const st of program.body as Node[]) exportedBy(st, root, read);
  return { bindings, of: (id) => read.get(id) };
}

/** The name a child function takes: `const f = () => …`, `{ f() {} }`. */
function nameFor(n: Node, key: string): string | undefined {
  // `app.get("/rates", (c) => …)`: one handler of many.
  if (n.type === "CallExpression" && key === "arguments") {
    const [first] = n.arguments as Node[];
    const said = first?.type === "Literal" ? String(first.value) : "";
    const callee = n.callee as Node;
    const name = callee.type === "MemberExpression" ? (callee.property as Node) : callee;
    return `${String(name.name ?? "")}(${said})`;
  }
  if (
    n.type === "VariableDeclarator" &&
    key === "init" &&
    isNode(n.id) &&
    n.id.type === "Identifier"
  )
    return String(n.id.name);
  if (
    /^(?:Property|MethodDefinition|PropertyDefinition)$/.test(n.type) &&
    key === "value" &&
    isNode(n.key)
  )
    return String(n.key.name ?? n.key.value ?? "");
  return undefined;
}

/** A child that names a property, not a variable. */
export function isKey(n: Node, key: string): boolean {
  if (n.computed === true) return false;
  if (n.type === "MemberExpression") return key === "property";
  if (n.type === "JSXMemberExpression") return key === "property";
  if (n.type === "JSXAttribute") return key === "name";
  if (n.type === "Property") return key === "key";
  if (/^(?:MethodDefinition|PropertyDefinition|AccessorProperty)$/.test(n.type))
    return key === "key";
  if (/^TS(?:PropertySignature|MethodSignature|EnumMember)$/.test(n.type))
    return key === "key" || key === "id";
  if (/^(?:LabeledStatement|BreakStatement|ContinueStatement)$/.test(n.type))
    return key === "label";
  if (n.type === "ImportSpecifier") return key === "imported";
  if (n.type === "ExportSpecifier") return key === "exported";
  return false;
}

function exportedBy(st: Node, root: Scope, read: Map<Node, Binding>): void {
  if (st.type === "ExportDefaultDeclaration") {
    const d = st.declaration as Node;
    const id = d.type === "Identifier" ? d : isNode(d.id) ? d.id : null;
    const b = id ? (read.get(id) ?? root.names.get(String(id.name))) : undefined;
    if (b) b.exported = "default";
    return;
  }
  if (st.type !== "ExportNamedDeclaration") return;
  if (isNode(st.declaration)) {
    const d = st.declaration;
    const ids =
      d.type === "VariableDeclaration"
        ? (d.declarations as Node[]).flatMap((x) => declared(x.id))
        : isNode(d.id)
          ? [d.id]
          : [];
    for (const id of ids) {
      const b = root.names.get(String(id.name));
      if (b) b.exported = b.name;
    }
    return;
  }
  if (isNode(st.source)) return;
  for (const sp of (st.specifiers ?? []) as Node[]) {
    const b = root.names.get(String((sp.local as Node).name));
    if (b) b.exported = String((sp.exported as Node).name ?? (sp.exported as Node).value);
  }
}
