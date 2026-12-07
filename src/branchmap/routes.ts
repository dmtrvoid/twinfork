// Route definitions of a web app, read from its source without running it:
// - React Router: `<Route path element|Component|lazy>` trees in JSX, and route objects
//   (`{ path, element, Component, lazy, children }`) passed to createBrowserRouter / useRoutes;
// - Next: files of `pages/` and `app/`.
// A route ties a URL template to the component files that render it. A route with no path of
// its own (a layout) covers every route under it.
import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { parseSync } from "oxc-parser";
import { type ImportGraph, isSource } from "./graph.js";

export interface RouteDef {
  /** «/projects/:id/stats»; a layout's template is its prefix («» — the whole app). */
  template: string;
  /** A layout: renders around every route whose template starts with its own. */
  layout: boolean;
  /** Files that render it: the element's component, a lazy import, the Next page file. */
  files: string[];
  /** The file the definition is written in, and its lines (1-based, inclusive). */
  definedIn: string;
  lines: [number, number];
  /** A Next API route (`pages/api`, `app/**​/route.ts`): backend, not a page. */
  api?: boolean;
  /**
   * A server's route that answers with a page (`app.get("/misc", …)`, the
   * answer made by `files`): the document of its address shows them.
   */
  server?: true;
  /**
   * The view templates a server's route draws its page with —
   * the one its handler renders by name (`res.render("authors")`, `reply.view("stats.hbs")`), through the app's views
   * folder, and those it includes (`call: "include"`). Each with how it is named, for the row «drawn by /authors
   * (res.render “authors”)».
   */
  views?: ViewUse[];
  /**
   * The files the handler itself uses — what the names it refers to were imported from (its page
   * modules, `files`, aside). A module they lead to by imports is used by this route's page.
   */
  uses?: string[];
}

export interface ViewUse {
  file: string;
  /** `res.render`, `reply.view`; `include` — drawn into another template of the route. */
  call: string;
  /** As written: «authors», «admin/users», «partials/head». */
  name: string;
}

const ROUTER_HINT =
  /<Route\b|createBrowserRouter|createHashRouter|createMemoryRouter|useRoutes|RouteObject/;

/** Every route the app's sources define: React Router files of the graph, Next folders of `webDirs`. */
export function findRoutes(worktree: string, graph: ImportGraph, webDirs: string[]): RouteDef[] {
  const out: RouteDef[] = [];
  const server: ServerRoutes[] = [];
  const views: ViewsSetting = { dirs: [], engine: null };
  /** The modules the server puts into the views' shared context. */
  const context: string[] = [];
  for (const path of graph.nodes.keys()) {
    if (!isSource(path)) continue;
    let source: string;
    try {
      source = readFileSync(join(worktree, path), "utf8");
    } catch {
      continue;
    }
    if (ROUTER_HINT.test(source)) out.push(...reactRouterRoutes(path, source, graph));
    if (SERVER_HINT.test(source)) server.push(...serverRoutes(path, source, graph));
    if (VIEWS_HINT.test(source)) viewsSetting(worktree, path, source, webDirs, views);
    if (CONTEXT_HINT.test(source)) context.push(...contextFiles(path, source, graph));
  }
  for (const s of server) {
    for (const r of s.routes) resolveViews(worktree, r, webDirs, views);
    // A route whose only sign of a page was a name: a page if a view of that name is on disk.
    s.routes = s.routes.filter((r) => !r.byViews || r.views?.length);
    for (const r of s.routes) {
      delete r.byViews;
      // A route that renders a view uses what the views share (`app.locals`, a filter): the truth check of the recheck.
      if (r.views?.length && context.length)
        r.uses = [...new Set([...(r.uses ?? []), ...context])].sort();
    }
  }
  out.push(...mounted(server));
  for (const dir of webDirs) if (isNext(worktree, dir)) out.push(...nextRoutes(graph, dir));
  return out;
}

// ---------- A server that answers with pages ----------

/** `app.get("/misc", …)`, `router.get('/items/:id', …)`, and a router mounted: `app.route("/noise", noise)`. */
const SERVER_HINT = /\.(?:get|route|use)\(\s*["'`]\//;
/** What sends a page back: Hono's `c.html(…)`, Express's `res.send(…)` and `res.render(…)`, Fastify's `reply.view(…)`. */
const ANSWERS_WITH = new Set(["html", "send", "render", "view"]);
/** What renders a view template by its name: `res.render("authors")`, Koa's `ctx.render`, Fastify's `reply.view`. */
const VIEW_CALLS = new Set(["render", "view"]);

/**
 * A server's route while its views are named, not yet found on disk. `byViews` — nothing else says it answers with a page:
 * it is one only if a view it names is found.
 */
type ServerRoute = RouteDef & { named?: Array<{ call: string; name: string }>; byViews?: true };

/** Koa's `ctx.body = …` (and `ctx.response.body`): HTML is a page; an object or an array is JSON. */
function answersBody(n: Node): boolean {
  if (n.type !== "AssignmentExpression") return false;
  const left = n.left as Node;
  const right = n.right as Node;
  return (
    left.type === "MemberExpression" &&
    !left.computed &&
    (left.property as Node).name === "body" &&
    right.type !== "ObjectExpression" &&
    right.type !== "ArrayExpression"
  );
}

/** A string that may name a view: a path of words, not a sentence or an address. */
const VIEW_NAME = /^\w[\w./-]{0,99}$/;

/**
 * The strings the calls inside a handler are given that may name a view, with the call (`res.render`, `show`): the first
 * argument of a view call (`render`, `view`), any argument of any other call. `resolveViews` keeps those a view is found for.
 */
function viewNames(inside: Node[]): Array<{ call: string; name: string }> {
  const sure: Array<{ call: string; name: string }> = [];
  const maybe: Array<{ call: string; name: string }> = [];
  for (const c of inside) {
    if (c.type !== "CallExpression") continue;
    const args = (c.arguments as Node[]) ?? [];
    const view = VIEW_CALLS.has(methodOf(c) ?? "");
    for (const [i, a] of args.entries()) {
      if (view && i > 0) break;
      const s = stringValue(a);
      if (s === null || !VIEW_NAME.test(s)) continue;
      // A view call's name, or a name with a view's extension, is a view; a bare word may be a table (`db("rentals")`).
      (view || VIEW_EXT.some((e) => s.endsWith(e)) ? sure : maybe).push({
        call: callText(c),
        name: s,
      });
    }
  }
  return sure.length ? sure : maybe;
}

interface ServerRoutes {
  routes: ServerRoute[];
  /** Routers this file mounts: their file → the prefix. */
  mounts: Array<{ file: string; prefix: string }>;
  path: string;
}

/** The `object.method(…)` of a call, by name. */
const methodOf = (call: Node): string | null => {
  const callee = call.callee as Node | undefined;
  if (callee?.type !== "MemberExpression" || callee.computed) return null;
  const name = (callee.property as Node | undefined)?.name;
  return typeof name === "string" ? name : null;
};

/** `res.send({ ok: true })`, `res.send([…])`: Express answers an object as JSON — no page. */
const sendsData = (call: Node): boolean => {
  const first = ((call.arguments as Node[]) ?? [])[0];
  return (
    methodOf(call) === "send" &&
    (first?.type === "ObjectExpression" || first?.type === "ArrayExpression")
  );
};

/** `res.render`: the object and the method of a call, as written. */
const callText = (call: Node): string => {
  const callee = call.callee as Node;
  if (callee.type === "Identifier") return String(callee.name);
  const object = callee.object as Node | undefined;
  const name = object?.type === "Identifier" ? `${String(object.name)}.` : "";
  return `${name}${methodOf(call)}`;
};

/** Functions of a module's top level by name: a handler that calls one uses what that one uses. */
function localFunctions(program: Node): Map<string, Node> {
  const out = new Map<string, Node>();
  for (const st of (program.body as Node[]) ?? []) {
    const decl = st.type === "ExportNamedDeclaration" ? (st.declaration as Node | null) : st;
    if (decl?.type === "FunctionDeclaration") {
      const id = decl.id as Node | null;
      if (id) out.set(String(id.name), decl);
    }
    if (decl?.type !== "VariableDeclaration") continue;
    for (const d of (decl.declarations as Node[]) ?? []) {
      const init = d.init as Node | null;
      const id = d.id as Node;
      if (
        id.type === "Identifier" &&
        (init?.type === "ArrowFunctionExpression" || init?.type === "FunctionExpression")
      )
        out.set(String(id.name), init);
    }
  }
  return out;
}

/**
 * The files the handlers use: what the names they refer to were imported from, also through the module's own functions
 * they call (`load(id)` → `notes.find`).
 */
function usedBy(
  handlers: Node[],
  path: string,
  graph: ImportGraph,
  locals: Map<string, Node>,
): Set<string> {
  const out = new Set<string>();
  const walked = new Set<Node>();
  const queue = [...handlers];
  while (queue.length) {
    const n = queue.pop() as Node;
    if (walked.has(n)) continue;
    walked.add(n);
    for (const c of walk(n)) {
      if (c.type !== "Identifier") continue;
      const name = String(c.name);
      const file = graph.bindingOf(path, name);
      if (file) out.add(file);
      const local = locals.get(name);
      if (local && !walked.has(local)) queue.push(local);
    }
  }
  return out;
}

/** A name that makes part of the answer: `homePage(…)`, `<Page />`. The data it is given (`db.count()`) is not. */
function namedRender(n: Node): string | null {
  if (n.type === "JSXIdentifier") return String(n.name);
  if (n.type !== "CallExpression") return null;
  const callee = n.callee as Node | undefined;
  return callee?.type === "Identifier" ? String(callee.name) : null;
}

/** Every node under `n`, `n` first. */
function* walk(n: Node): Generator<Node> {
  yield n;
  for (const c of children(n)) yield* walk(c);
}

/**
 * The routes `path` defines that answer with a page, each with the files that make the answer: what the names used in
 * `c.html(…)` were imported from. A route that answers with anything else (JSON, a redirect) is no page; a handler
 * named elsewhere is not read: such a file stays where the import graph puts it.
 */
function serverRoutes(path: string, source: string, graph: ImportGraph): ServerRoutes[] {
  let program: Node;
  try {
    program = parseSync(path, source).program as unknown as Node;
  } catch {
    return [];
  }
  const out: ServerRoutes = { routes: [], mounts: [], path };
  const locals = localFunctions(program);
  for (const n of walk(program)) {
    if (n.type !== "CallExpression") continue;
    const method = methodOf(n);
    const [first, ...rest] = (n.arguments as Node[]) ?? [];
    const address = stringValue(first);
    if (!address?.startsWith("/")) continue;
    if (method === "route" || method === "use") {
      const name = rest[0]?.type === "Identifier" ? String(rest[0].name) : null;
      const file = name ? graph.bindingOf(path, name) : undefined;
      if (file) out.mounts.push({ file, prefix: address });
      continue;
    }
    if (method !== "get") continue;
    const inside = rest.flatMap((handler) => [...walk(handler)]);
    const answers = inside.filter(
      (c) =>
        (c.type === "CallExpression" && ANSWERS_WITH.has(methodOf(c) ?? "") && !sendsData(c)) ||
        answersBody(c),
    );
    // A view may be drawn by the project's own helper (`render(ctx, "catalog.njk")`)
    // — a string any call in the handler is given is a view's name if such a view is on disk (`resolveViews`).
    const named = viewNames(inside);
    if (!answers.length && !named.length) continue;
    const files = new Set<string>();
    for (const answer of answers) {
      const args =
        answer.type === "AssignmentExpression"
          ? [answer.right as Node]
          : ((answer.arguments as Node[]) ?? []);
      // A view by its name: the template is the page, what it is given is data (`{ notes: await list() }`).
      if (VIEW_CALLS.has(methodOf(answer) ?? "") && stringValue(args[0]) !== null) continue;
      for (const arg of args) {
        for (const c of walk(arg)) {
          const name = namedRender(c);
          const file = name ? graph.bindingOf(path, name) : undefined;
          if (file) files.add(file);
        }
      }
    }
    const uses = [...usedBy(rest, path, graph, locals)].filter((f) => !files.has(f)).sort();
    out.routes.push({
      template: address === "/" ? "/" : address.replace(/\/+$/, ""),
      layout: false,
      files: [...files],
      definedIn: path,
      lines: [lineOf(source, n.start), lineOf(source, n.end)],
      server: true,
      ...(uses.length ? { uses } : {}),
      ...(named.length ? { named } : {}),
      ...(answers.length ? {} : { byViews: true as const }),
    });
  }
  return out.routes.length || out.mounts.length ? [out] : [];
}

/** The routes with the prefix a router's mount gives them. */
function mounted(servers: readonly ServerRoutes[]): RouteDef[] {
  const prefixes = new Map<string, string>();
  for (const s of servers) for (const m of s.mounts) prefixes.set(m.file, m.prefix);
  return servers.flatMap((s) => {
    const prefix = prefixes.get(s.path);
    return prefix
      ? s.routes.map((r) => ({
          ...r,
          template: `${prefix.replace(/\/+$/, "")}${r.template === "/" ? "" : r.template}` || "/",
        }))
      : s.routes;
  });
}

// ---------- What the views share ----------

/** A file that may put values into the views' shared context. */
const CONTEXT_HINT = /\.locals\b|\.addGlobal\(|\.addFilter\(|\bctx\.state\b/;

/** `app.locals`, `res.locals.x`, `ctx.state.x`: a place every view reads. */
function inContext(n: Node | undefined): boolean {
  let m = n;
  while (m?.type === "MemberExpression") {
    const prop = (m.property as Node).name;
    const object = m.object as Node;
    if (prop === "locals") return true;
    if (prop === "state" && object.type === "Identifier" && object.name === "ctx") return true;
    m = object;
  }
  return false;
}

/** The names an expression hands over: `fmt`, `fmt.formatDate` (its root), `{ money, dates: d }`. */
function namesIn(n: Node | undefined): string[] {
  if (!n) return [];
  if (n.type === "Identifier") return [String(n.name)];
  if (n.type === "MemberExpression") return namesIn(n.object as Node);
  if (n.type === "ObjectExpression")
    return ((n.properties as Node[]) ?? []).flatMap((p) =>
      namesIn((p.type === "Property" ? p.value : p.argument) as Node),
    );
  return [];
}

/**
 * The truth check of the recheck: the modules a file puts into the views' shared context — `app.locals.fmt = fmt`,
 * `app.locals = { … }`, `res.locals.x = x` in a middleware, `Object.assign(app.locals, { … })`, Koa's `ctx.state.x = x`,
 * Nunjucks' `env.addGlobal(name, x)` and `env.addFilter(name, fn)` — by what their names were imported from. Every route
 * that renders a view uses them.
 */
function contextFiles(path: string, source: string, graph: ImportGraph): string[] {
  let program: Node;
  try {
    program = parseSync(path, source).program as unknown as Node;
  } catch {
    return [];
  }
  const names: string[] = [];
  for (const n of walk(program)) {
    if (n.type === "AssignmentExpression" && inContext(n.left as Node))
      names.push(...namesIn(n.right as Node));
    if (n.type !== "CallExpression") continue;
    const args = (n.arguments as Node[]) ?? [];
    const method = methodOf(n);
    if (method === "addGlobal" || method === "addFilter") names.push(...namesIn(args[1]));
    if (method === "assign" && inContext(args[0])) names.push(...args.slice(1).flatMap(namesIn));
  }
  return [...new Set(names.flatMap((name) => graph.bindingOf(path, name) ?? []))];
}

// ---------- The endpoints of a backend service ----------

/** The methods an endpoint is defined by: `fastify.get(…)`, `router.post(…)`, Hono's and Koa's alike. */
const ENDPOINT_METHODS = new Set(["get", "post", "put", "patch", "delete"]);

/** What answers a request: a function, or a handler named. */
const isHandler = (n: Node | undefined): boolean =>
  n?.type === "ArrowFunctionExpression" ||
  n?.type === "FunctionExpression" ||
  n?.type === "Identifier" ||
  // A handler wrapped (`wrap(async (req, res) => …)`, an async error catcher).
  (n?.type === "CallExpression" && ((n.arguments as Node[]) ?? []).some(isHandler));

export interface Endpoint {
  /** «GET /api/books/:id», as the code writes the path. */
  endpoint: string;
  /** The lines of its definition, the handler with it (1-based, inclusive). */
  lines: [number, number];
  /** The files its handler uses (`graph` given): what the names it refers to were imported from. */
  uses?: string[];
}

/**
 * The endpoints a backend file defines — `x.get("/path", handler)` and its kin, a handler
 * after the path (a client's `axios.get("/path", options)` has none) — each with the lines of its handler, so a change is
 * known to be in one; with `graph`, the files the handler uses.
 */
export function endpointsOf(path: string, source: string, graph?: ImportGraph): Endpoint[] {
  if (!isSource(path)) return [];
  let program: Node;
  try {
    program = parseSync(path, source).program as unknown as Node;
  } catch {
    return [];
  }
  const locals = graph ? localFunctions(program) : new Map<string, Node>();
  const out: Endpoint[] = [];
  for (const n of walk(program)) {
    if (n.type !== "CallExpression") continue;
    const method = methodOf(n);
    if (!method || !ENDPOINT_METHODS.has(method)) continue;
    const [first, ...rest] = (n.arguments as Node[]) ?? [];
    const address = stringValue(first);
    if (!address?.startsWith("/") || !rest.some(isHandler)) continue;
    const uses = graph ? [...usedBy(rest, path, graph, locals)].sort() : [];
    out.push({
      endpoint: `${method.toUpperCase()} ${address}`,
      lines: [lineOf(source, n.start), lineOf(source, n.end)],
      ...(uses.length ? { uses } : {}),
    });
  }
  return out;
}

/** How many files that lead to a backend file by imports are read for the endpoints that use it. */
const USERS_READ = 500;

/**
 * The endpoints of a backend service that use `path` — a module of it, or a data file
 * one of its modules reads (graph.ts) — the handlers that refer to it or to a file that leads to it by imports. Read from
 * the files above it in `graph` (the service's own import graph), once each endpoint.
 */
export function endpointsUsing(worktree: string, graph: ImportGraph, path: string): Endpoint[] {
  const reach = new Set([path]);
  const queue = [path];
  for (let i = 0; i < queue.length && reach.size < USERS_READ; i++) {
    for (const up of graph.importers(queue[i] as string)) {
      if (reach.has(up)) continue;
      reach.add(up);
      queue.push(up);
    }
  }
  const out = new Map<string, Endpoint>();
  for (const file of reach) {
    if (file === path || !isSource(file)) continue;
    let source: string;
    try {
      source = readFileSync(join(worktree, file), "utf8");
    } catch {
      continue;
    }
    for (const e of endpointsOf(file, source, graph)) {
      if (e.uses?.some((u) => reach.has(u)) && !out.has(e.endpoint)) out.set(e.endpoint, e);
    }
  }
  return [...out.values()];
}

// ---------- The views a server renders by name ----------

/** Template languages a server renders views in; a view's name is found with any of them present on disk. */
const VIEW_EXT = [".ejs", ".hbs", ".handlebars", ".pug", ".njk", ".html", ".mustache", ".liquid"];

/** `app.set("views", …)` or `app.set("view engine", …)` somewhere in a file. */
const VIEWS_HINT = /\.set\(\s*["'`]view(?:s|\s+engine)["'`]|\.configure\(/;

/** The views folders the app set (repo-relative) and its view engine («ejs»); none set — Express's defaults. */
interface ViewsSetting {
  dirs: string[];
  engine: string | null;
}

const dirOf = (path: string) => posix.dirname(path);

/** A repo-relative path, normalized; null when it leaves the repo. */
function inRepo(p: string): string | null {
  const n = posix.normalize(p).replace(/\/+$/, "");
  if (n.startsWith("..") || n.startsWith("/")) return null;
  return n === "" ? "." : n;
}

/**
 * The folders an expression names, read without running it: a literal (from the service's folder — the process's working
 * directory), `path.join(__dirname, "views")`, `path.resolve(import.meta.dirname, "..", "views")`,
 * `fileURLToPath(new URL("./views", import.meta.url))`, `new URL("../views", import.meta.url).pathname`, an array of them.
 * Anything computed — none.
 */
function foldersOf(n: Node | undefined, path: string, webDirs: string[]): string[] {
  if (!n) return [];
  const literal = stringValue(n);
  if (literal !== null) return webDirs.flatMap((w) => inRepo(posix.join(w, literal)) ?? []);
  if (n.type === "ArrayExpression")
    return ((n.elements as Node[]) ?? []).flatMap((e) => foldersOf(e, path, webDirs));
  // `new URL("../views", import.meta.url)` and its `.pathname`: from the module's own folder.
  const made = n.type === "MemberExpression" ? (n.object as Node) : n;
  if (made.type === "NewExpression") {
    const rel = stringValue((made.arguments as Node[] | undefined)?.[0]);
    const p = rel === null ? null : inRepo(posix.join(dirOf(path), rel));
    return p ? [p] : [];
  }
  if (n.type !== "CallExpression") return [];
  const callee = n.callee as Node;
  const fn = callee.type === "Identifier" ? String(callee.name) : methodOf(n);
  const args = (n.arguments as Node[]) ?? [];
  if (fn === "join" || fn === "resolve") {
    const parts: string[] = [];
    for (const a of args) {
      const p = hereOf(a, path, webDirs) ?? stringValue(a);
      if (p === null) return [];
      parts.push(p);
    }
    const p = parts.length ? inRepo(posix.join(...parts)) : null;
    return p ? [p] : [];
  }
  const url = args[0];
  if (fn === "fileURLToPath" && url?.type === "NewExpression") {
    const rel = stringValue((url.arguments as Node[] | undefined)?.[0]);
    const p = rel === null ? null : inRepo(posix.join(dirOf(path), rel));
    return p ? [p] : [];
  }
  return [];
}

/** `__dirname`, `import.meta.dirname` — the folder of `path`; `process.cwd()` — the service's. */
function hereOf(x: Node, path: string, webDirs: string[]): string | null {
  if (x.type === "Identifier" && x.name === "__dirname") return dirOf(path);
  if (
    x.type === "MemberExpression" &&
    (x.object as Node).type === "MetaProperty" &&
    (x.property as Node).name === "dirname"
  )
    return dirOf(path);
  if (x.type === "CallExpression" && methodOf(x) === "cwd") return webDirs[0] ?? ".";
  return null;
}

/** The views folders and the engine `path` sets, added to `out`. */
function viewsSetting(
  worktree: string,
  path: string,
  source: string,
  webDirs: string[],
  out: ViewsSetting,
) {
  const folders = (n: Node | undefined) =>
    foldersOf(n, path, webDirs).filter((d) => existsSync(join(worktree, d)));
  let program: Node;
  try {
    program = parseSync(path, source).program as unknown as Node;
  } catch {
    return;
  }
  for (const n of walk(program)) {
    if (n.type !== "CallExpression") continue;
    // Nunjucks: `nunjucks.configure(<views folder>, options)`.
    if (methodOf(n) === "configure") {
      out.dirs.push(...folders(((n.arguments as Node[]) ?? [])[0]));
      continue;
    }
    if (methodOf(n) !== "set") continue;
    const [key, value] = (n.arguments as Node[]) ?? [];
    const what = stringValue(key);
    if (what === "views") out.dirs.push(...folders(value));
    else if (what === "view engine") out.engine = stringValue(value);
  }
}

/** The extensions a view's name is looked up with: the engine's first. */
function extensionsFor(engine: string | null): string[] {
  const own = engine ? `.${engine.replace(/^\./, "")}` : null;
  return own ? [own, ...VIEW_EXT.filter((e) => e !== own)] : VIEW_EXT;
}

/** The file `name` is in, in the first of `dirs` that has it: as written with an extension, else with each of `exts`. */
function findView(worktree: string, dirs: string[], name: string, exts: string[]): string | null {
  const candidates = /\.[a-z]+$/i.test(name) ? [name] : exts.map((e) => `${name}${e}`);
  for (const dir of dirs) {
    for (const c of candidates) {
      const rel = inRepo(posix.join(dir, c));
      if (rel && existsSync(join(worktree, rel))) return rel;
    }
  }
  return null;
}

/** What a template draws into itself: EJS `include("x")`, Handlebars and Mustache `{{> x}}`, Pug, Nunjucks, Liquid. */
const INCLUDES = [
  /\binclude\(\s*["'`]([^"'`]+)["'`]/g,
  /<%-?\s*include\s+([\w./-]+)\s*%>/g,
  /\{\{>\s*["']?([\w./-]+)["']?/g,
  /^\s*(?:include|extends)\s+([\w./-]+)\s*$/gm,
  /\{%-?\s*(?:include|extends|import|render|from)\s+["']([^"']+)["']/g,
];

/** How many templates deep an include is followed. */
const INCLUDE_DEPTH = 4;

/**
 * The route's named views found on disk — in the folders the app set, else Express's default (`views` in the service's
 * folder) and a `views` folder beside the route's file — then the templates they include, a few levels down.
 */
function resolveViews(worktree: string, r: ServerRoute, webDirs: string[], set: ViewsSetting) {
  const named = r.named;
  delete r.named;
  if (!named?.length) return;
  const dirs = set.dirs.length
    ? set.dirs
    : [
        ...new Set([
          ...webDirs.flatMap((w) => inRepo(posix.join(w, "views")) ?? []),
          posix.join(dirOf(r.definedIn), "views"),
        ]),
      ];
  const exts = extensionsFor(set.engine);
  const views: ViewUse[] = [];
  const queue: Array<{ file: string; depth: number }> = [];
  const add = (file: string | null, call: string, name: string, depth: number) => {
    if (!file || views.some((v) => v.file === file)) return;
    views.push({ file, call, name });
    queue.push({ file, depth });
  };
  for (const v of named) add(findView(worktree, dirs, v.name, exts), v.call, v.name, 0);
  while (queue.length) {
    const { file, depth } = queue.shift() as { file: string; depth: number };
    if (depth >= INCLUDE_DEPTH) continue;
    let text: string;
    try {
      text = readFileSync(join(worktree, file), "utf8");
    } catch {
      continue;
    }
    const own = extensionsFor(posix.extname(file).slice(1) || set.engine);
    const near = [dirOf(file), ...dirs, ...dirs.map((d) => posix.join(d, "partials"))];
    for (const re of INCLUDES) {
      for (const m of text.matchAll(re)) {
        if (m[1]) add(findView(worktree, near, m[1], own), "include", m[1], depth + 1);
      }
    }
  }
  if (views.length) r.views = views;
}

// ---------- React Router ----------

type Node = { type: string; start: number; end: number; [k: string]: unknown };

const isNode = (v: unknown): v is Node =>
  !!v && typeof v === "object" && typeof (v as Node).type === "string";

function children(n: Node): Node[] {
  const out: Node[] = [];
  for (const [k, v] of Object.entries(n)) {
    if (k === "parent") continue;
    if (Array.isArray(v)) for (const x of v) isNode(x) && out.push(x);
    else if (isNode(v)) out.push(v);
  }
  return out;
}

function lineOf(source: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < source.length; i++) if (source.charCodeAt(i) === 10) line++;
  return line;
}

export function joinPath(parent: string, path: string | null): string {
  if (path === null) return parent;
  if (path.startsWith("/")) return path === "/" ? "/" : path.replace(/\/+$/, "");
  const base = parent === "/" ? "" : parent;
  return `${base}/${path}`.replace(/\/+$/, "") || "/";
}

/** A JSX element's name: `Route`, `Foo.Route` → "Route"; anything else → its text. */
function jsxName(n: Node | undefined): string {
  if (!n) return "";
  if (n.type === "JSXIdentifier") return String(n.name);
  if (n.type === "JSXMemberExpression") return jsxName(n.property as Node);
  return "";
}

/** What renders: a component name in an element, `Component={X}`, or a lazy `import("…")`. */
function renderTarget(value: Node | undefined, source: string): { name?: string; spec?: string } {
  if (!value) return {};
  let v = value;
  if (v.type === "JSXExpressionContainer") v = v.expression as Node;
  if (v.type === "JSXElement") {
    const name = jsxName((v.openingElement as Node).name as Node);
    return name ? { name } : {};
  }
  if (v.type === "Identifier") return { name: String(v.name) };
  // lazy: () => import("./X") or lazy(() => import("./X"))
  const m = /import\(\s*(["'`])([^"'`]+)\1\s*\)/.exec(source.slice(v.start, v.end));
  return m?.[2] ? { spec: m[2] } : {};
}

function stringValue(n: Node | undefined): string | null {
  if (!n) return null;
  if (n.type === "Literal" && typeof n.value === "string") return n.value;
  if (n.type === "JSXExpressionContainer") return stringValue(n.expression as Node);
  if (n.type === "TemplateLiteral" && (n.expressions as unknown[]).length === 0) {
    const q = (n.quasis as Node[])[0];
    return q ? String((q.value as { cooked: string }).cooked) : null;
  }
  return null;
}

function reactRouterRoutes(path: string, source: string, graph: ImportGraph): RouteDef[] {
  let program: Node;
  try {
    program = parseSync(path, source).program as unknown as Node;
  } catch {
    return [];
  }
  const out: RouteDef[] = [];
  const fileOf = (t: { name?: string; spec?: string }): string[] => {
    if (t.name) return [graph.bindingOf(path, t.name) ?? path];
    if (t.spec) {
      const dyn = graph.nodes.get(path)?.imports.filter((e) => e.dynamic) ?? [];
      // the lazy import is one of this file's dynamic imports; match by the last path segment
      const tail =
        t.spec
          .replace(/\.[a-z]+$/, "")
          .split("/")
          .pop() ?? "";
      const hit = dyn.find((e) => e.to.replace(/\.[a-z]+$/, "").endsWith(`/${tail}`));
      return hit ? [hit.to] : [];
    }
    return [];
  };
  const add = (
    prefix: string,
    own: string | null,
    target: { name?: string; spec?: string },
    n: Node,
    layout: boolean,
  ) => {
    const template = joinPath(prefix, own);
    out.push({
      template,
      layout,
      files: fileOf(target),
      definedIn: path,
      lines: [lineOf(source, n.start), lineOf(source, n.end)],
    });
    return template;
  };

  // JSX: <Route path="…" element={<X/>}>…</Route>
  const jsxRoute = (el: Node, prefix: string) => {
    const opening = el.openingElement as Node;
    const attrs = new Map<string, Node | undefined>();
    for (const a of (opening.attributes as Node[]) ?? []) {
      if (a.type === "JSXAttribute")
        attrs.set(jsxName(a.name as Node), a.value as Node | undefined);
    }
    const own = attrs.has("index") ? null : stringValue(attrs.get("path"));
    const target = renderTarget(
      attrs.get("element") ?? attrs.get("Component") ?? attrs.get("lazy"),
      source,
    );
    const nested = ((el.children as Node[]) ?? []).filter(
      (c) =>
        c.type === "JSXElement" && jsxName((c.openingElement as Node).name as Node) === "Route",
    );
    const here = add(prefix, own, target, el, nested.length > 0);
    for (const c of nested) jsxRoute(c, here);
  };

  // Objects: { path, element, Component, lazy, children: [...] }
  const prop = (o: Node, key: string): Node | undefined =>
    ((o.properties as Node[]) ?? []).find(
      (p) =>
        p.type === "Property" && ((p.key as Node).name === key || (p.key as Node).value === key),
    )?.value as Node | undefined;
  const isRouteObject = (o: Node) =>
    o.type === "ObjectExpression" &&
    ["element", "Component", "lazy", "children"].some((k) => prop(o, k)) &&
    (prop(o, "path") !== undefined ||
      prop(o, "index") !== undefined ||
      prop(o, "children") !== undefined);
  const objectRoute = (o: Node, prefix: string) => {
    const own = prop(o, "index") ? null : stringValue(prop(o, "path"));
    const kids = prop(o, "children");
    const list =
      kids?.type === "ArrayExpression"
        ? ((kids.elements as Node[]) ?? []).filter(isRouteObject)
        : [];
    const target = renderTarget(
      prop(o, "element") ?? prop(o, "Component") ?? prop(o, "lazy"),
      source,
    );
    const here = add(prefix, own, target, o, list.length > 0);
    for (const c of list) objectRoute(c, here);
  };

  const visit = (n: Node, inRoute: boolean) => {
    if (
      !inRoute &&
      n.type === "JSXElement" &&
      jsxName((n.openingElement as Node).name as Node) === "Route"
    ) {
      jsxRoute(n, "");
      return;
    }
    if (!inRoute && n.type === "ArrayExpression") {
      const routes = ((n.elements as Node[]) ?? []).filter((e) => e && isRouteObject(e));
      if (routes.length) {
        for (const r of routes) objectRoute(r, "");
        return;
      }
    }
    for (const c of children(n)) visit(c, inRoute);
  };
  visit(program, false);
  return out;
}

// ---------- Next ----------

/** A Next app: `next` among its dependencies or a next.config next to its package.json. */
export function isNext(worktree: string, dir: string): boolean {
  const at = join(worktree, dir);
  if (["js", "mjs", "cjs", "ts", "mts"].some((e) => existsSync(join(at, `next.config.${e}`)))) {
    return true;
  }
  try {
    const pkg = JSON.parse(readFileSync(join(at, "package.json"), "utf8"));
    return !!(pkg.dependencies?.next ?? pkg.devDependencies?.next);
  } catch {
    return false;
  }
}

/** `[id]` → `:id`, `[...slug]` / `[[...slug]]` → `:slug*`. */
function nextSegment(seg: string): string | null {
  if (/^\(.*\)$/.test(seg) || seg.startsWith("@")) return null; // route group, parallel slot
  const m = /^\[\[?(\.\.\.)?([^\]]+)\]\]?$/.exec(seg);
  if (m) return `:${m[2]}${m[1] ? "*" : ""}`;
  return seg;
}

function nextRoutes(graph: ImportGraph, dir: string): RouteDef[] {
  const base = dir === "." ? "" : `${dir.replace(/\/+$/, "")}/`;
  const out: RouteDef[] = [];
  for (const path of graph.nodes.keys()) {
    if (!path.startsWith(base) || !isSource(path)) continue;
    const rel = path.slice(base.length).replace(/^src\//, "");
    const pages = /^pages\/(.+)\.[cm]?[jt]sx?$/.exec(rel);
    if (pages?.[1]) {
      const segs = pages[1].split("/");
      if (segs[0] === "_app" || segs[0] === "_document") {
        out.push({ template: "", layout: true, files: [path], definedIn: path, lines: [1, 1] });
        continue;
      }
      if (segs[segs.length - 1] === "index") segs.pop();
      const parts = segs.map(nextSegment).filter((s): s is string => s !== null);
      out.push({
        template: `/${parts.join("/")}`,
        layout: false,
        files: [path],
        definedIn: path,
        lines: [1, 1],
        api: segs[0] === "api" || undefined,
      });
      continue;
    }
    const app =
      /^app\/(?:(.*)\/)?(page|layout|template|route|loading|error|not-found)\.[cm]?[jt]sx?$/.exec(
        rel,
      );
    if (app?.[2]) {
      const parts = (app[1] ?? "")
        .split("/")
        .filter(Boolean)
        .map(nextSegment)
        .filter((s): s is string => s !== null);
      const template = `/${parts.join("/")}`;
      const kind = app[2];
      out.push({
        template: kind === "page" || kind === "route" ? template : template === "/" ? "" : template,
        layout: kind !== "page" && kind !== "route",
        files: [path],
        definedIn: path,
        lines: [1, 1],
        api: kind === "route" || undefined,
      });
    }
  }
  return out;
}
