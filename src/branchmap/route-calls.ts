// The routes a server's file defines, for the place of an edit (edit-place.ts): which call is a route, by
// what it is called on and what it is given — `axios.post("/x", data)` of a client is none. Stricter than `endpointsOf`
// (routes.ts), which tells which requests a page made. A pure leaf on the parsed file.
import { type File, isCall, list, node, unwrapped } from "./parsed-edit.js";
import { FUNCTION, type Node, nameOf } from "./scopes.js";

/** «POST», «POST/PUT», «USE»; the path as the file writes it, null — it is none (a pattern, a middleware). */
export interface Route {
  method: string;
  path: string | null;
}

export const METHODS = /^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/;

/** «/api/x» of `app/api/x/route.ts`; null — the address is not the file's. */
export function nextRoute(path: string): string | null {
  const m = /(?:^|\/)app\/(.*?)\/?route\.[cm]?[jt]sx?$/.exec(path);
  if (!m) return null;
  return `/${(m[1] ?? "")
    .split("/")
    .filter((s) => s && !/^[(@]/.test(s))
    .join("/")}`;
}

/** Nest's `@Post("login") login() {}`; a controller's prefix is not read. */
export function decoratedRoute(file: File, f: Node): Route | null {
  const p = file.parents.get(f);
  if (p?.type !== "MethodDefinition") return null;
  for (const d of list(p.decorators)) {
    const call = node(d.expression);
    const word = call?.type === "CallExpression" ? (nameOf(call.callee) ?? "") : "";
    if (!/^(?:Get|Post|Put|Patch|Delete|All|Head|Options)$/.test(word)) continue;
    return { method: word.toUpperCase(), path: text(list(call?.arguments)[0]) };
  }
  return null;
}

/** A string as written: a literal, a template with nothing in it. */
function text(n: Node | undefined): string | null {
  if (n?.type === "Literal" && typeof n.value === "string") return n.value;
  if (n?.type !== "TemplateLiteral" || list(n.expressions).length) return null;
  const value = list(n.quasis)[0]?.value as { cooked?: string } | undefined;
  return value?.cooked ?? null;
}

/** The route whose call a node is an argument of, through objects, lists and wrappers (`wrap(async (req, res) => …)`). */
export function routeAround(file: File, n: Node): Route | null {
  for (let c = n, p = file.parents.get(n); p; c = p, p = file.parents.get(p)) {
    if (isCall(p) && c !== p.callee) {
      const r = routeOf(file, p);
      if (r) return r;
    }
    if (FUNCTION.has(p.type) || /Statement$|Declaration$/.test(p.type)) return null;
  }
  return null;
}

const ROUTES = new WeakMap<Node, Route | null>();

/** The route a call defines. */
export function routeOf(file: File, call: Node): Route | null {
  const known = ROUTES.get(call);
  if (known !== undefined) return known;
  const route = call.type === "CallExpression" ? readRoute(file, call) : null;
  ROUTES.set(call, route);
  return route;
}

/**
 * A route a server's file defines: `app.post("/x", …)`, `router.route("/x").post(…)`, `app.on(["POST"], "/x", …)`,
 * `fastify.route({ method, url, handler })`, `app.use(…)`. `axios.post("/x", data)` is none: what it is called on is made a
 * server here (`new Hono()`, `express.Router()`, typed `FastifyInstance`), or the function given is a handler by its
 * parameter (`(req, res)`, `(c)`, `(ctx)`).
 */
function readRoute(file: File, call: Node): Route | null {
  const callee = call.callee as Node;
  if (callee.type !== "MemberExpression" || callee.computed) return null;
  const word = nameOf(callee.property) ?? "";
  const args = list(call.arguments);
  const [first, ...rest] = args;
  if (word === "route") return first?.type === "ObjectExpression" ? routeObject(first) : null;
  if (word === "on") {
    const methods = methodsOf(first);
    return methods && args.length > 2 ? { method: methods, path: text(args[1]) } : null;
  }
  if (!/^(?:get|post|put|patch|delete|del|all|head|options|use)$/.test(word)) return null;
  const method = word === "del" ? "DELETE" : word.toUpperCase();
  const address = text(first);
  // `router.route("/x").post(…)`: every argument is a handler.
  const path = chainedPath(callee);
  if (path !== null && address === null) return { method, path };
  const sure = isServer(file, callee.object as Node);
  if (word === "use") {
    if (!sure && !args.some((a) => handles(file, a, 2))) return null;
    return { method, path: address };
  }
  if (
    !rest.length ||
    !(address === null ? sure && first?.type !== "ObjectExpression" : /^[/*]/.test(address))
  )
    return null;
  return sure || rest.some((a) => handles(file, a, 1)) ? { method, path: address } : null;
}

function routeObject(o: Node): Route | null {
  const field = (...names: string[]) =>
    list(o.properties).find((p) => names.includes(nameOf(p.key, p.computed) ?? ""));
  const method = methodsOf(node(field("method")?.value) ?? undefined);
  const path = text(node(field("url", "path")?.value) ?? undefined);
  return method && path !== null && field("handler") ? { method, path } : null;
}

/** «POST», «POST/PUT» of `"POST"` and `["POST", "PUT"]`. */
function methodsOf(n: Node | undefined): string | null {
  const said = n?.type === "ArrayExpression" ? list(n.elements).map(text) : [text(n)];
  const words = said.map((s) => s?.toUpperCase() ?? "");
  return words.length && words.every((w) => METHODS.test(w)) ? words.join("/") : null;
}

/** The path of `x.route("/path")` a method is called on, through the methods before it. */
function chainedPath(callee: Node): string | null {
  for (let o = node(callee.object); o?.type === "CallExpression"; ) {
    const c = o.callee as Node;
    if (c.type !== "MemberExpression") return null;
    if (nameOf(c.property) === "route" && list(o.arguments).length === 1)
      return text(list(o.arguments)[0]);
    o = node(c.object);
  }
  return null;
}

/** A function whose first parameter is a request's, with at least `n` parameters; named or inside a wrapper's call. */
function handles(file: File, arg: Node, n: number): boolean {
  const a = unwrapped(arg);
  if (!a) return false;
  if (a.type === "CallExpression") return list(a.arguments).some((x) => handles(file, x, n));
  if (a.type === "ArrayExpression") return list(a.elements).some((x) => handles(file, x, n));
  const f = a.type === "Identifier" ? functionCalled(file, String(a.name)) : a;
  if (!f || !FUNCTION.has(f.type)) return false;
  const params = list(f.params);
  return params.length >= n && /^_?(?:req|request|c|ctx|context)$/.test(nameOf(params[0]) ?? "");
}

/** The function a file declares under a name. */
function functionCalled(file: File, name: string): Node | null {
  for (const id of file.names.get(name) ?? []) {
    const p = file.parents.get(id);
    if (p && FUNCTION.has(p.type) && p.id === id) return p;
    if (p?.type === "VariableDeclarator" && p.id === id) return unwrapped(node(p.init));
  }
  return null;
}

/** At most this many identifiers of one name are read for what it is. */
export const USES_READ = 500;

const MAKES_SERVER =
  /^(?:express|Router|KoaRouter|fastify|Fastify|Hono|OpenAPIHono|Koa|Elysia|polka|restify)$/;
const SERVER_TYPE =
  /^:\s*(?:FastifyInstance|Express|Application|IRouter|Router|Hono|OpenAPIHono|KoaRouter|express\.\w+)\b/;

/** What a method is called on is a server or its router: made here, or typed so. */
function isServer(file: File, object: Node, seen: readonly string[] = []): boolean {
  const o = unwrapped(object);
  if (!o) return false;
  if (o.type === "CallExpression" || o.type === "NewExpression") {
    const callee = o.callee as Node;
    // `express()`, `express.Router()`, `new Hono()`; a chain: what its first call is of (`new Hono().basePath("/api")`).
    if (MAKES_SERVER.test(nameOf(callee) ?? "")) return true;
    return callee.type === "MemberExpression" && isServer(file, callee.object as Node, seen);
  }
  const name = String(o.name);
  // A few names deep: `const api = app.basePath("/api")`; a bundle's one-letter names lead nowhere.
  if (o.type !== "Identifier" || seen.includes(name) || seen.length > 2) return false;
  const ids = file.names.get(name) ?? [];
  if (ids.length > USES_READ) return false;
  return ids.some((id) => {
    const typed = node(id.typeAnnotation);
    if (typed && SERVER_TYPE.test(file.text.slice(typed.start, typed.end))) return true;
    const p = file.parents.get(id);
    if (p?.type !== "VariableDeclarator" || p.id !== id || !p.init || p.init === object)
      return false;
    const init = unwrapped(node(p.init));
    return init !== null && init.type !== "Identifier" && isServer(file, init, [...seen, name]);
  });
}
