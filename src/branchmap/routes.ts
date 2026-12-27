// Route definitions of a web app, read from its source without running it:
// - React Router: `<Route path element|Component|lazy>` trees in JSX, and route objects
//   (`{ path, element, Component, lazy, children }`) passed to createBrowserRouter / useRoutes;
// - Next: files of `pages/` and `app/`; SvelteKit, Nuxt, Remix, TanStack Router, a folder of HTML — file-routes.ts.
// A route ties a URL template to the component files that render it. A route with no path of
// its own (a layout) covers every route under it.

import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { parseSync } from "oxc-parser";
import { exportsReached } from "./answer-lines.js";
import { fileRoutes, packagesOf, siteRoutes, TanstackRoutes } from "./file-routes.js";
import { type ImportGraph, isSource } from "./graph.js";
import { walk } from "./scopes.js";

export interface RouteDef {
  /** «/projects/:id/stats»; a layout's template is its prefix («» — the whole app). */
  template: string;
  /** Other addresses the very same page answers at (`/about` of `/about.html`): it is opened by `template`, met at any. */
  also?: string[];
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
  /**
   * React Router: the components its element is made of — the page and what it is wrapped in (`<RequireAuth><Page/></…>`) —
   * each by the file it is in and its name there: the export it is taken by («default»), or its own name in the file the
   * route is defined in (`own`); null — not known which. Absent — the whole of each of `files`.
   */
  draws?: Array<{ file: string; name: string | null; own?: true }>;
  /**
   * Where in `definedIn` that element — of a server's route, its handlers — is written (offsets): a name used there is this
   * route's, not the whole app's.
   */
  element?: [number, number];
  /** A server's route: the functions that answer it, named in the route and written elsewhere, each with its lines (as `lines`). */
  handlers?: Array<{ file: string; lines: [number, number] }>;
  /** Of `files`, the layouts around the page (file-routes.ts): any page they are around shows them. */
  around?: string[];
  /**
   * The modules that hand such routes to the router (TanStack's `routeTree.gen.ts`): they import every page and draw none, so
   * a page is on no other for being imported there.
   */
  gatheredBy?: string[];
}

export interface ViewUse {
  file: string;
  /** `res.render`, `reply.view`; `include` — drawn into another template of the route. */
  call: string;
  /** As written: «authors», «admin/users», «partials/head». */
  name: string;
}

const ROUTER_HINT =
  /<\w*Route\b|createBrowserRouter|createHashRouter|createMemoryRouter|useRoutes|RouteObject/;

/**
 * Every route the app's sources define: React Router files of the graph, the pages a framework takes
 * from the files of `webDirs`. `unread` takes the routes whose address is computed (`path={make("team")}`): what they draw is
 * known, where — is not. `sites` — the folders Twinfork serves itself (`static` of the config): their HTML files are pages.
 */
export function findRoutes(
  worktree: string,
  graph: ImportGraph,
  webDirs: string[],
  unread: RouteDef[] = [],
  sites: readonly string[] = [],
): RouteDef[] {
  const out: RouteDef[] = [];
  const router: RouteDef[] = [];
  const texts = new Texts(worktree, graph);
  const server: ServerRoutes[] = [];
  const views: ViewsSetting = { dirs: [], engine: null };
  /** The modules the server puts into the views' shared context. */
  const context: string[] = [];
  const tanstack = new TanstackRoutes(graph, webDirs);
  for (const path of graph.nodes.keys()) {
    if (!isSource(path)) continue;
    let source: string;
    try {
      source = readFileSync(join(worktree, path), "utf8");
    } catch {
      continue;
    }
    if (CONFIG_HINT.test(source)) out.push(...configRoutes(worktree, path, source, texts, unread));
    if (ROUTER_HINT.test(source))
      router.push(...reactRouterRoutes(path, source, graph, texts, unread));
    tanstack.read(path, source);
    if (SERVER_HINT.test(source)) server.push(...serverRoutes(path, source, graph, texts));
    if (VIEWS_HINT.test(source)) viewsSetting(worktree, path, source, webDirs, views);
    if (CONTEXT_HINT.test(source)) context.push(...contextFiles(path, source, graph));
  }
  out.push(...nestedRouters(router));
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
  out.push(...mounted(server, unread));
  out.push(...tanstack.routes(unread));
  for (const dir of webDirs) {
    if (isNext(worktree, dir)) out.push(...nextRoutes(graph, dir));
    out.push(...fileRoutes(worktree, graph, dir, unread));
  }
  for (const dir of sites) out.push(...siteRoutes(worktree, dir));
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

/** What in a handler answers with a page. */
const answersIn = (inside: Node[]): Node[] =>
  inside.filter(
    (c) =>
      (c.type === "CallExpression" && ANSWERS_WITH.has(methodOf(c) ?? "") && !sendsData(c)) ||
      answersBody(c),
  );

/** What an answer is given: `c.html(…)`, `ctx.body = …`. */
const answerArgs = (answer: Node): Node[] =>
  answer.type === "AssignmentExpression"
    ? [answer.right as Node]
    : ((answer.arguments as Node[]) ?? []);

/** `res.send(rows)`, `ctx.body = await list()`: a page or data, its text does not say. */
const sendsUnknown = (answer: Node): boolean =>
  (answer.type === "AssignmentExpression" || methodOf(answer) === "send") &&
  /^(?:Identifier|MemberExpression|AwaitExpression)$/.test(answerArgs(answer)[0]?.type ?? "");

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
  /** Its routes are on a router (`Router()`) this file gives away without mounting it: their address is whoever mounts it's. */
  loose?: true;
}

/** The `object.method(…)` of a call, by name. */
const methodOf = (call: Node): string | null => {
  const callee = call.callee as Node | undefined;
  if (callee?.type !== "MemberExpression" || callee.computed) return null;
  const name = (callee.property as Node | undefined)?.name;
  return typeof name === "string" ? name : null;
};

/** Where a route's own call begins: at its method — in a chain (`new Hono().get(…).post(…)`) what stands before is other routes'. */
const callStart = (call: Node): number => ((call.callee as Node).property as Node).start;

/** What a route is given after its address: its handlers, as offsets. */
const handlersAt = (call: Node, rest: readonly Node[]): [number, number] | null =>
  rest[0] ? [rest[0].start, call.end - 1] : null;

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

/**
 * The routes `path` defines that answer with a page, each with the files that make the answer: what the names used in
 * `c.html(…)` were imported from. A route that answers with anything else (JSON, a redirect) is no page. A handler the route
 * names (`renders.home`, `wrap(home)`) is read where it is written; one that cannot be told without running the code is not:
 * such a file stays where the import graph puts it.
 */
function serverRoutes(
  path: string,
  source: string,
  graph: ImportGraph,
  texts: Texts,
): ServerRoutes[] {
  let program: Node;
  try {
    program = parseSync(path, source).program as unknown as Node;
  } catch {
    return [];
  }
  const out: ServerRoutes = { routes: [], mounts: [], path };
  const locals = localFunctions(program);
  const routers = routersOf(program);
  /** Routers of this very file, mounted here: their prefix. */
  const here = new Map<string, string>();
  const on = new Map<ServerRoute, string | null>();
  for (const n of walk(program)) {
    if (n.type !== "CallExpression") continue;
    const method = methodOf(n);
    const [first, ...rest] = (n.arguments as Node[]) ?? [];
    const address = stringValue(first);
    if (method === "use" && address === null) {
      // `app.use(router)`, `app.use(router.routes())`: at the mounter's own address.
      for (const a of (n.arguments as Node[]) ?? []) {
        const name = rootName(a);
        if (name) routers.delete(name);
        const file = name ? graph.bindingOf(path, name) : undefined;
        if (file) out.mounts.push({ file, prefix: "" });
      }
      continue;
    }
    if (!address?.startsWith("/")) continue;
    if (method === "route" || method === "use") {
      for (const a of rest) {
        const name = rootName(a);
        const file = name ? graph.bindingOf(path, name) : undefined;
        if (file) out.mounts.push({ file, prefix: address });
        else if (name && routers.delete(name)) here.set(name, address);
      }
      continue;
    }
    if (method !== "get") continue;
    const inside = rest.flatMap((handler) => [...walk(handler)]);
    // The last one answers: those before it (`auth.page`) let the request through, or refuse it.
    const last = rest.at(-1);
    const elsewhere = texts
      .functionsOf(last?.type === "ArrayExpression" ? (last.elements as Node[]).at(-1) : last, path)
      .filter((h) => h.path !== path || h.node.start < n.start || h.node.end > n.end)
      .map((h) => ({ ...h, inside: [...walk(h.node)] }));
    const answers = [
      ...answersIn(inside).map((answer) => ({ answer, by: path })),
      ...elsewhere.flatMap((h) =>
        // An endpoint of data written like a page's is not taken for one.
        answersIn(h.inside)
          .filter((a) => !sendsUnknown(a))
          .map((answer) => ({ answer, by: h.path })),
      ),
    ];
    // A view may be drawn by the project's own helper (`render(ctx, "catalog.njk")`)
    // — a string any call in the handler is given is a view's name if such a view is on disk (`resolveViews`).
    const named = [inside, ...elsewhere.map((h) => h.inside)].flatMap(viewNames);
    if (!answers.length && !named.length) continue;
    const files = new Set<string>();
    for (const { answer, by } of answers) {
      const args = answerArgs(answer);
      // A view by its name: the template is the page, what it is given is data (`{ notes: await list() }`).
      if (VIEW_CALLS.has(methodOf(answer) ?? "") && stringValue(args[0]) !== null) continue;
      for (const arg of args) {
        for (const c of walk(arg)) {
          const name = namedRender(c);
          const file = name ? graph.bindingOf(by, name) : undefined;
          if (file) files.add(file);
        }
      }
    }
    const uses = [...usedBy(rest, path, graph, locals)].filter((f) => !files.has(f)).sort();
    const route: ServerRoute = {
      template: address === "/" ? "/" : address.replace(/\/+$/, ""),
      layout: false,
      files: [...files],
      definedIn: path,
      lines: [lineOf(source, callStart(n)), lineOf(source, n.end)],
      ...(handlersAt(n, rest) ? { element: handlersAt(n, rest) as [number, number] } : {}),
      server: true,
      ...(elsewhere.length
        ? { handlers: elsewhere.map((h) => ({ file: h.path, lines: texts.linesOf(h) })) }
        : {}),
      ...(uses.length ? { uses } : {}),
      ...(named.length ? { named } : {}),
      ...(answers.length ? {} : { byViews: true as const }),
    };
    out.routes.push(route);
    on.set(route, rootName((n.callee as Node).object as Node));
  }
  for (const [route, name] of on) {
    const prefix = here.get(name ?? "")?.replace(/\/+$/, "");
    if (prefix) route.template = `${prefix}${route.template === "/" ? "" : route.template}`;
  }
  if (routers.size) out.loose = true;
  return out.routes.length || out.mounts.length ? [out] : [];
}

/**
 * What a server of pages answers beside them — a form's POST, an answer in JSON: no page, and no other route's work either.
 * `routes` — the app's, as `findRoutes` reads them.
 */
export function besidePages(
  worktree: string,
  graph: ImportGraph,
  routes: readonly RouteDef[],
): RouteDef[] {
  const own = routes.filter((r) => r.server);
  if (!own.length) return [];
  const idOf = (r: RouteDef) => `${r.definedIn}:${r.element?.[0]}`;
  const pages = new Set(own.map(idOf));
  const files = new Set(own.map((r) => r.definedIn));
  return endpointRoutes(worktree, graph).filter(
    (r) => files.has(r.definedIn) && !pages.has(idOf(r)),
  );
}

/** The name an expression starts at: `router`, `router.routes()`, `routes.render`. */
function rootName(n: Node | undefined): string | null {
  let x = n;
  while (x && x.type !== "Identifier") {
    if (x.type === "MemberExpression") x = x.object as Node;
    else if (x.type === "CallExpression") x = x.callee as Node;
    else return null;
  }
  return x ? String(x.name) : null;
}

/** The constants of a module that are routers to be mounted: `Router()`, `express.Router()`, `new Router()`. */
function routersOf(program: Node): Set<string> {
  const out = new Set<string>();
  for (const n of walk(program)) {
    if (n.type !== "VariableDeclarator") continue;
    const init = n.init as Node | null;
    if (init?.type !== "CallExpression" && init?.type !== "NewExpression") continue;
    const callee = init.callee as Node;
    const name = callee.type === "MemberExpression" ? (callee.property as Node).name : callee.name;
    const id = n.id as Node;
    if (name === "Router" && id.type === "Identifier") out.add(String(id.name));
  }
  return out;
}

/**
 * The address a file's router is mounted at, through the files that mount one another. Null — it is not read: a router the file
 * gives away (`loose`), mounted where nothing here sees it.
 */
function prefixes(
  servers: ReadonlyArray<Pick<ServerRoutes, "path" | "mounts" | "loose">>,
): (path: string) => string | null {
  const by = new Map(servers.map((s) => [s.path, s]));
  const mount = new Map<string, { prefix: string; in: string }>();
  for (const s of servers)
    for (const m of s.mounts)
      if (!mount.has(m.file)) mount.set(m.file, { prefix: m.prefix, in: s.path });
  const prefixOf = (path: string, seen: ReadonlySet<string> = new Set()): string | null => {
    const m = mount.get(path);
    if (!m || seen.has(path)) return by.get(path)?.loose ? null : "";
    const above = prefixOf(m.in, new Set([...seen, path]));
    return above === null ? null : `${above}${m.prefix.replace(/\/+$/, "")}`;
  };
  return prefixOf;
}

/** An address under what its router is mounted at: «/feed» at «/api/articles», «/» there. */
const under = (prefix: string, address: string): string =>
  `${prefix}${address === "/" ? "" : address}` || "/";

/** The routes with the prefix a router's mount gives them; one nobody here mounts goes to `unread`. */
function mounted(servers: readonly ServerRoutes[], unread: RouteDef[]): RouteDef[] {
  const prefixOf = prefixes(servers);
  return servers.flatMap((s) => {
    const prefix = prefixOf(s.path);
    if (prefix === null) {
      unread.push(...s.routes);
      return [];
    }
    return prefix ? s.routes.map((r) => ({ ...r, template: under(prefix, r.template) })) : s.routes;
  });
}

const MOUNT_HINT = /\.(?:use|route|register)\(/;

/**
 * Where the routers of a backend are mounted: `app.use("/api/articles", articles)`, Hono's `app.route(…)`, Fastify's
 * `app.register(articles, { prefix: "/api/articles" })`. By the file an endpoint is written in, the address before its own; ""
 * — it is mounted at none, or where is not read.
 */
export function mountsIn(worktree: string, graph: ImportGraph): (path: string) => string {
  const servers = [...graph.nodes.keys()].flatMap((path) => {
    if (!isSource(path)) return [];
    let program: Node;
    try {
      const source = readFileSync(join(worktree, path), "utf8");
      if (!MOUNT_HINT.test(source)) return [];
      program = parseSync(path, source).program as unknown as Node;
    } catch {
      return [];
    }
    const mounts = [...walk(program)].flatMap((n) => {
      const method = n.type === "CallExpression" ? methodOf(n) : null;
      if (method !== "use" && method !== "route" && method !== "register") return [];
      const args = (n.arguments as Node[]) ?? [];
      const address = method === "register" ? prefixOption(args[1]) : stringValue(args[0]);
      const given = method === "register" ? args.slice(0, 1) : args;
      return given.flatMap((a) => {
        const name = stringValue(a) === null ? rootName(a) : null;
        const file = name ? graph.bindingOf(path, name) : undefined;
        return file ? [{ file, prefix: address?.startsWith("/") ? address : "" }] : [];
      });
    });
    return mounts.length ? [{ path, mounts }] : [];
  });
  const prefixOf = prefixes(servers);
  return (path) => prefixOf(path) ?? "";
}

/** `{ prefix: "/api/articles" }`: what Fastify mounts a plugin at. */
function prefixOption(n: Node | undefined): string | null {
  if (n?.type !== "ObjectExpression") return null;
  const own = (n.properties as Node[]).find(
    (p) => p.type === "Property" && (p.key as Node).name === "prefix",
  );
  return own ? stringValue(own.value as Node) : null;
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
  // One of a controller's: `articles.feed`.
  (n?.type === "MemberExpression" && !n.computed) ||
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

/** An endpoint that uses a file, with what of it: its exports by name; absent — a data file, or not known (`unread`). */
export interface EndpointUsing extends Endpoint {
  takes?: string[];
  /** The file is code, and which lines of it the answer is made by cannot be told. */
  unread?: true;
}

/**
 * The endpoints a backend file defines — `x.get("/path", handler)` and its kin, a handler
 * after the path (a client's `axios.get("/path", options)` has none) — each with the lines of its handler, so a change is
 * known to be in one; with `graph`, the files the handler uses.
 */
export function endpointsOf(
  path: string,
  source: string,
  graph?: ImportGraph,
  /** What its router is mounted at (`mountsIn`). */
  prefix = "",
): Endpoint[] {
  if (!isSource(path)) return [];
  const handled = handledIn(path, source);
  const locals =
    graph && handled.length
      ? localFunctions(parseSync(path, source).program as unknown as Node)
      : new Map<string, Node>();
  return handled.map(({ call, method, address, rest }) => {
    const uses = graph ? [...usedBy(rest, path, graph, locals)].sort() : [];
    return {
      endpoint: `${method.toUpperCase()} ${under(prefix, address)}`,
      lines: [lineOf(source, callStart(call)), lineOf(source, call.end)] as [number, number],
      ...(uses.length ? { uses } : {}),
    };
  });
}

/**
 * The endpoints of a backend as routes of it: the address, the lines that answer. No page — what asks for them is the web
 * code's to say.
 */
export function endpointRoutes(worktree: string, graph: ImportGraph): RouteDef[] {
  const mountOf = mountsIn(worktree, graph);
  return [...graph.nodes.keys()].flatMap((path) => {
    if (!isSource(path)) return [];
    let source: string;
    try {
      source = readFileSync(join(worktree, path), "utf8");
    } catch {
      return [];
    }
    if (!ENDPOINT_HINT.test(source)) return [];
    return handledIn(path, source).map(({ call, address, rest }): RouteDef => {
      const element = handlersAt(call, rest);
      return {
        template: under(mountOf(path), address),
        layout: false,
        files: [],
        definedIn: path,
        lines: [lineOf(source, callStart(call)), lineOf(source, call.end)],
        ...(element ? { element } : {}),
        api: true,
      };
    });
  });
}

const ENDPOINT_HINT = /\.(?:get|post|put|patch|delete)\(\s*["'`]\//;

/** The calls of a file that give an address of the server a handler. */
function handledIn(
  path: string,
  source: string,
): Array<{ call: Node; method: string; address: string; rest: Node[] }> {
  let program: Node;
  try {
    program = parseSync(path, source).program as unknown as Node;
  } catch {
    return [];
  }
  return [...walk(program)].flatMap((call) => {
    if (call.type !== "CallExpression") return [];
    const method = methodOf(call);
    if (!method || !ENDPOINT_METHODS.has(method)) return [];
    const [first, ...rest] = (call.arguments as Node[]) ?? [];
    const address = stringValue(first);
    return address?.startsWith("/") && rest.some(isHandler)
      ? [{ call, method, address, rest }]
      : [];
  });
}

/** How many files that lead to a backend file by imports are read for the endpoints that use it. */
const USERS_READ = 500;

/**
 * The endpoints of a backend service that use `path` — a module of it, or a data file
 * one of its modules reads (graph.ts) — the handlers that refer to it or to a file that leads to it by imports. Read from
 * the files above it in `graph` (the service's own import graph), once each endpoint.
 */
export function endpointsUsing(
  worktree: string,
  graph: ImportGraph,
  path: string,
  mountOf: (path: string) => string = mountsIn(worktree, graph),
): EndpointUsing[] {
  const reach = new Set([path]);
  const queue = [path];
  for (let i = 0; i < queue.length && reach.size < USERS_READ; i++) {
    for (const up of graph.importers(queue[i] as string)) {
      if (reach.has(up)) continue;
      reach.add(up);
      queue.push(up);
    }
  }
  const out = new Map<string, EndpointUsing>();
  const texts = new Map<string, string | null>();
  const read = (file: string): string | null => {
    let text = texts.get(file);
    if (text !== undefined) return text;
    try {
      text = readFileSync(join(worktree, file), "utf8");
    } catch {
      text = null;
    }
    texts.set(file, text);
    return text;
  };
  for (const file of reach) {
    if (file === path || !isSource(file)) continue;
    const source = read(file);
    if (source === null) continue;
    for (const e of endpointsOf(file, source, graph, mountOf(file))) {
      if (!e.uses?.some((u) => reach.has(u)) || out.has(e.endpoint)) continue;
      const [from, to] = e.lines;
      const body = source
        .split("\n")
        .slice(from - 1, to)
        .join("\n");
      const takes = isSource(path) ? exportsReached(graph, read, file, body, path) : null;
      out.set(e.endpoint, {
        ...e,
        ...(takes ? { takes } : isSource(path) ? { unread: true as const } : {}),
      });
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

/** A component an element names: `X`, `ns.X` (its namespace's name with it), or a lazy `import("…")`. */
interface Drawn {
  name?: string;
  /** Of `ns.X`: the name bound in this file. */
  of?: string;
  spec?: string;
}

/**
 * What renders: every component the element is made of — the page and its wrappers, those given as props too
 * (`<Guard page={<Page/>}>`) —, `Component={X}`, or a lazy `import("…")`.
 */
function renderTargets(value: Node | undefined, source: string): Drawn[] {
  if (!value) return [];
  let v = value;
  if (v.type === "JSXExpressionContainer") v = v.expression as Node;
  if (v.type === "Identifier") return [{ name: String(v.name) }];
  const out = new Map<string, Drawn>();
  for (const n of walk(v)) {
    if (n.type !== "JSXOpeningElement") continue;
    const tag = n.name as Node;
    const name = jsxName(tag);
    if (!/^\p{Lu}/u.test(name)) continue;
    let root = tag;
    while (root.type === "JSXMemberExpression") root = root.object as Node;
    const of = root === tag ? undefined : jsxName(root);
    out.set(`${of ?? ""}.${name}`, { name, ...(of ? { of } : {}) });
  }
  if (out.size) return [...out.values()];
  // lazy: () => import("./X") or lazy(() => import("./X"))
  const m = /import\(\s*(["'`])([^"'`]+)\1\s*\)/.exec(source.slice(v.start, v.end));
  return m?.[2] ? [{ spec: m[2] }] : [];
}

/** How many names one address is read through: `paths.team` → its file → another constant. */
const TEXT_DEPTH = 6;

/** What a name stands for, with the file it is written in: a text, an object to take a key of, a function, a call. */
interface Stands {
  text?: string;
  object?: Node;
  fn?: Node;
  call?: Node;
  path: string;
}

/**
 * The text an expression is, read without running it: a literal, a template or a sum of such, a constant of the module, a key
 * of its object (`paths.app.team`), a member of an enum — of this file or of the one it is imported from. The function a
 * route's handler is, by the same names.
 */
class Texts {
  private files = new Map<string, { program: Node; source: string } | null>();
  private readonly worktree: string;
  private readonly graph: ImportGraph;

  constructor(worktree: string, graph: ImportGraph) {
    this.worktree = worktree;
    this.graph = graph;
  }

  /** Null — it is computed, or of no file of the project. */
  of(n: Node | undefined, path: string): string | null {
    const v = this.value(n, path, TEXT_DEPTH);
    return v && typeof v.text === "string" ? v.text : null;
  }

  /** The functions `n` names: itself, or those a wrapper is given (`asyncHandler(renders.home)`); none — it is made as the app runs. */
  functionsOf(
    n: Node | undefined,
    path: string,
    left = TEXT_DEPTH,
  ): Array<{ node: Node; path: string }> {
    const v = this.value(n, path, left);
    if (v?.fn) return [{ node: v.fn, path: v.path }];
    return ((v?.call?.arguments as Node[]) ?? []).flatMap((a) =>
      this.functionsOf(a, v?.path ?? path, left - 1),
    );
  }

  linesOf({ node, path }: { node: Node; path: string }): [number, number] {
    const source = this.file(path)?.source ?? "";
    return [lineOf(source, node.start), lineOf(source, node.end)];
  }

  private file(path: string): { program: Node; source: string } | null {
    let f = this.files.get(path);
    if (f === undefined) {
      try {
        const source = readFileSync(join(this.worktree, path), "utf8");
        f = { program: parseSync(path, source).program as unknown as Node, source };
      } catch {
        f = null;
      }
      this.files.set(path, f);
    }
    return f;
  }

  private value(n: Node | undefined, path: string, left: number): Stands | null {
    if (!n || left < 0) return null;
    const text = stringValue(n);
    if (text !== null) return { text, path };
    const join2 = (parts: Array<Node | string>): { text: string; path: string } | null => {
      const all = parts.map((p) =>
        typeof p === "string" ? p : this.value(p, path, left - 1)?.text,
      );
      return all.every((t) => typeof t === "string") ? { text: all.join(""), path } : null;
    };
    switch (n.type) {
      case "JSXExpressionContainer":
      case "TSAsExpression":
      case "TSSatisfiesExpression":
      case "TSNonNullExpression":
      case "ParenthesizedExpression":
        return this.value(n.expression as Node, path, left);
      case "TemplateLiteral": {
        const quasis = n.quasis as Node[];
        const expressions = n.expressions as Node[];
        return join2(
          quasis.flatMap((q, i) => {
            const said = String((q.value as { cooked: string }).cooked);
            const next = expressions[i];
            return next ? [said, next] : [said];
          }),
        );
      }
      case "BinaryExpression":
        return n.operator === "+" ? join2([n.left as Node, n.right as Node]) : null;
      case "CallExpression":
        return /^Object\.freeze$/.test(callTextOf(n))
          ? this.value((n.arguments as Node[])[0], path, left - 1)
          : { call: n, path };
      case "ArrowFunctionExpression":
      case "FunctionExpression":
      case "FunctionDeclaration":
        return { fn: n, path };
      case "ObjectExpression":
      case "TSEnumDeclaration":
        return { object: n, path };
      case "Identifier":
        return this.named(String(n.name), path, left - 1);
      case "MemberExpression": {
        const key = n.computed
          ? stringValue(n.property as Node)
          : String((n.property as Node).name);
        const object = n.object as Node;
        // `import * as paths from "./paths"`: the key is a constant of that file.
        if (object.type === "Identifier" && key) {
          const from = this.graph.importOf(path, String(object.name));
          if (from && from.take === null) return this.exported(key, from.to, left - 1);
        }
        const held = this.value(object, path, left - 1);
        return held?.object && key
          ? this.value(keyOf(held.object, key), held.path, left - 1)
          : null;
      }
      default:
        return null;
    }
  }

  private named(name: string, path: string, left: number): Stands | null {
    // An import first: `const home = require("./home")` is a constant as well.
    const from = this.graph.importOf(path, name);
    if (from) return this.exported(from.take ?? "default", from.to, left);
    return this.value(declaredAs(this.file(path)?.program, name), path, left);
  }

  /** What a file gives out under `name`, followed through its re-exports. */
  private exported(name: string, path: string, left: number): Stands | null {
    if (left < 0) return null;
    const program = this.file(path)?.program;
    const own =
      givenOut(program, name) ??
      (name === "default" ? defaultOf(program) : declaredAs(program, name));
    if (own) return this.value(own, path, left - 1);
    for (const e of this.graph.nodes.get(path)?.imports ?? []) {
      if (e.as !== name && e.as !== "*") continue;
      const found = this.exported(e.as === "*" ? name : (e.takes?.[0] ?? name), e.to, left - 1);
      if (found) return found;
    }
    return null;
  }
}

const callTextOf = (n: Node): string =>
  (n.callee as Node).type === "MemberExpression" || (n.callee as Node).type === "Identifier"
    ? callText(n)
    : "";

/** The value of a key of an object, or of a member of an enum. */
function keyOf(object: Node, key: string): Node | undefined {
  const list =
    object.type === "ObjectExpression"
      ? (object.properties as Node[])
      : (((object.body as Node | undefined)?.members ?? object.members) as Node[] | undefined);
  const found = list?.find((p) => {
    const k = (p.key ?? p.id) as Node | undefined;
    return k?.name === key || k?.value === key;
  });
  return (found?.value ?? found?.initializer) as Node | undefined;
}

/**
 * What a module gives out under `name` beside its declarations: `export { a as name }`, `exports.name = …`,
 * `module.exports = { name }`; the whole of `module.exports` is the default one.
 */
function givenOut(program: Node | undefined, name: string): Node | undefined {
  for (const st of (program?.body as Node[]) ?? []) {
    if (st.type === "ExportNamedDeclaration" && !st.source) {
      const own = (st.specifiers as Node[]).find((x) => (x.exported as Node).name === name);
      if (own) return own.local as Node;
    }
    const set = st.type === "ExpressionStatement" ? (st.expression as Node) : null;
    if (set?.type !== "AssignmentExpression" || set.operator !== "=") continue;
    const to = commonName(set.left as Node);
    const value = set.right as Node;
    if (to === `exports.${name}` || to === `module.exports.${name}`) return value;
    if (to !== "module.exports") continue;
    const own =
      name === "default" ? value : value.type === "ObjectExpression" && keyOf(value, name);
    if (own) return own;
  }
  return undefined;
}

/** `module.exports`, `exports.home`: a name and its members, as written. */
const commonName = (n: Node): string =>
  n.type === "MemberExpression" && !n.computed
    ? `${commonName(n.object as Node)}.${(n.property as Node).name}`
    : String(n.name ?? "?");

/** What a module's own constant or function is, or its enum. */
function declaredAs(program: Node | undefined, name: string): Node | undefined {
  for (const st of (program?.body as Node[]) ?? []) {
    const decl = st.type === "ExportNamedDeclaration" ? (st.declaration as Node | null) : st;
    const named = decl?.type === "TSEnumDeclaration" || decl?.type === "FunctionDeclaration";
    if (named && (decl.id as Node).name === name) return decl;
    if (decl?.type !== "VariableDeclaration") continue;
    for (const d of (decl.declarations as Node[]) ?? [])
      if ((d.id as Node).name === name) return (d.init as Node | null) ?? undefined;
  }
  return undefined;
}

const defaultOf = (program: Node | undefined): Node | undefined =>
  ((program?.body as Node[]) ?? []).find((st) => st.type === "ExportDefaultDeclaration")
    ?.declaration as Node | undefined;

/** The names a module declares at its top: functions, classes, constants. */
function declaredNames(program: Node): Set<string> {
  const out = new Set(localFunctions(program).keys());
  for (const st of (program.body as Node[]) ?? []) {
    const decl = /^Export(?:Named|Default)Declaration$/.test(st.type)
      ? (st.declaration as Node | null)
      : st;
    const id = decl?.id as Node | null | undefined;
    if (id?.type === "Identifier") out.add(String(id.name));
    if (decl?.type === "VariableDeclaration")
      for (const d of decl.declarations as Node[])
        if ((d.id as Node).type === "Identifier") out.add(String((d.id as Node).name));
  }
  return out;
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

function reactRouterRoutes(
  path: string,
  source: string,
  graph: ImportGraph,
  texts: Texts,
  unread: RouteDef[],
): RouteDef[] {
  let program: Node;
  try {
    program = parseSync(path, source).program as unknown as Node;
  } catch {
    return [];
  }
  const out: RouteDef[] = [];
  const declared = declaredNames(program);
  const drawnBy = (targets: Drawn[]): NonNullable<RouteDef["draws"]> =>
    targets.flatMap((t) => {
      if (t.name) {
        const from = graph.importOf(path, t.of ?? t.name);
        if (from) return [{ file: from.to, name: t.of ? t.name : from.take }];
        // A component of a package (`<Suspense>`, `<Navigate>`) is no file of the project.
        return declared.has(t.of ?? t.name)
          ? [{ file: path, name: t.name, own: true as const }]
          : [];
      }
      const dyn = graph.nodes.get(path)?.imports.filter((e) => e.dynamic) ?? [];
      // the lazy import is one of this file's dynamic imports; match by the last path segment
      const tail =
        t.spec
          ?.replace(/\.[a-z]+$/, "")
          .split("/")
          .pop() ?? "";
      const hit = dyn.find((e) => e.to.replace(/\.[a-z]+$/, "").endsWith(`/${tail}`));
      return hit ? [{ file: hit.to, name: null }] : [];
    });
  /** `own` — the route's path: undefined — none written, null — written, and not read. Null — neither is its template. */
  const add = (
    prefix: string | null,
    own: string | null | undefined,
    value: Node | undefined,
    targets: Drawn[],
    n: Node,
    layout: boolean,
  ): string | null => {
    const known = own !== null && (prefix !== null || own?.startsWith("/"));
    const template = known ? joinPath(prefix ?? "", own ?? null) : null;
    const draws = drawnBy(targets);
    (template === null ? unread : out).push({
      template: template ?? "",
      layout,
      files: [...new Set(draws.map((d) => d.file))],
      definedIn: path,
      lines: [lineOf(source, n.start), lineOf(source, n.end)],
      ...(draws.length ? { draws } : {}),
      ...(value ? { element: [value.start, value.end] as [number, number] } : {}),
    });
    return template;
  };

  // JSX: <Route path="…" element={<X/>}>…</Route>, and the older `component={X}`, `render={…}`, <Route path="…"><X/></Route>.
  // A route of the project's own (`<PrivateRoute path="…">`) is a route too: it draws itself around its page.
  const routeTag = (el: Node): string | null => {
    const opening = el.openingElement as Node;
    const name = jsxName(opening.name as Node);
    if (name === "Route") return name;
    const addressed = ((opening.attributes as Node[]) ?? []).some(
      (a) => a.type === "JSXAttribute" && jsxName(a.name as Node) === "path",
    );
    return name.endsWith("Route") && addressed ? name : null;
  };
  const jsxRoute = (el: Node, prefix: string | null) => {
    const opening = el.openingElement as Node;
    const attrs = new Map<string, Node | undefined>();
    for (const a of (opening.attributes as Node[]) ?? []) {
      if (a.type === "JSXAttribute")
        attrs.set(jsxName(a.name as Node), a.value as Node | undefined);
    }
    const written = attrs.has("path") && !attrs.has("index");
    const own = written ? texts.of(attrs.get("path"), path) : undefined;
    const inside = ((el.children as Node[]) ?? []).filter((c) => c.type === "JSXElement");
    const nested = inside.filter((c) => routeTag(c) !== null);
    const value =
      attrs.get("element") ??
      attrs.get("Component") ??
      attrs.get("component") ??
      attrs.get("render") ??
      attrs.get("lazy") ??
      inside.find((c) => !nested.includes(c));
    const tag = routeTag(el);
    const targets = renderTargets(value, source);
    if (tag && tag !== "Route") targets.push({ name: tag });
    const here = add(prefix, own, value, targets, el, nested.length > 0);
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
  const objectRoute = (o: Node, prefix: string | null) => {
    const at = prop(o, "index") ? undefined : prop(o, "path");
    const own = at && texts.of(at, path);
    const kids = prop(o, "children");
    const list =
      kids?.type === "ArrayExpression"
        ? ((kids.elements as Node[]) ?? []).filter(isRouteObject)
        : [];
    const value = prop(o, "element") ?? prop(o, "Component") ?? prop(o, "lazy");
    const here = add(prefix, own, value, renderTargets(value, source), o, list.length > 0);
    for (const c of list) objectRoute(c, here);
  };

  const visit = (n: Node, inRoute: boolean) => {
    if (!inRoute && n.type === "JSXElement" && routeTag(n) !== null) {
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

/** React Router's own list of files (`app/routes.ts`): `route("tickets/:id", "routes/ticket.tsx")`. */
const CONFIG_HINT = /["']@react-router\/dev\/routes["']/;

/** `index(file)`, `route(path, file, children?)`, `layout(file, children)`, `prefix(path, children)`; files are beside the list. */
function configRoutes(
  worktree: string,
  path: string,
  source: string,
  texts: Texts,
  unread: RouteDef[],
): RouteDef[] {
  let program: Node;
  try {
    program = parseSync(path, source).program as unknown as Node;
  } catch {
    return [];
  }
  const out: RouteDef[] = [];
  const fileOf = (n: Node | undefined): string[] => {
    const name = texts.of(n, path);
    const at = name === null ? null : inRepo(posix.join(dirOf(path), name));
    return at && existsSync(join(worktree, at)) ? [at] : [];
  };
  const read = (n: Node | undefined, prefix: string | null) => {
    if (!n) return;
    if (n.type === "SpreadElement") return read(n.argument as Node, prefix);
    if (n.type === "ArrayExpression") {
      for (const e of (n.elements as Node[]) ?? []) read(e, prefix);
      return;
    }
    if (n.type !== "CallExpression") return;
    const [first, second, ...rest] = (n.arguments as Node[]) ?? [];
    const kids = [second, ...rest].find((a) => a?.type === "ArrayExpression");
    const under = (own: string | null) =>
      own === null || prefix === null ? null : joinPath(prefix, own.replace(/^\//, ""));
    const add = (template: string | null, file: Node | undefined, layout: boolean) =>
      (template === null ? unread : out).push({
        template: template ?? "",
        layout,
        files: fileOf(file),
        definedIn: path,
        lines: [lineOf(source, n.start), lineOf(source, n.end)],
      });
    switch (callTextOf(n)) {
      case "index":
        return void add(prefix === null ? null : prefix || "/", first, false);
      case "route": {
        const here = under(texts.of(first, path));
        add(here, second, !!kids);
        return read(kids, here);
      }
      case "layout":
        add(prefix, first, true);
        return read(kids, prefix);
      case "prefix":
        return read(kids, under(texts.of(first, path)));
    }
  };
  for (const st of (program.body as Node[]) ?? []) {
    if (st.type !== "ExportDefaultDeclaration") continue;
    let list = st.declaration as Node;
    while (/^TS\w+Expression$/.test(list.type)) list = list.expression as Node;
    read(list, "");
  }
  // The root of such an app is around every page of it.
  const root = ["root.tsx", "root.jsx"].map((f) => posix.join(dirOf(path), f));
  for (const f of root.filter((r) => existsSync(join(worktree, r))))
    out.push({ template: "", layout: true, files: [f], definedIn: f, lines: [1, 1] });
  return out;
}

/**
 * Routers inside routers: a route «/app/*» drawn by a component whose file defines routes of its own (`<Routes>` in it) — those
 * are under its address, and it is their layout.
 */
function nestedRouters(routes: RouteDef[]): RouteDef[] {
  const byFile = new Map<string, RouteDef[]>();
  for (const r of routes) byFile.set(r.definedIn, [...(byFile.get(r.definedIn) ?? []), r]);
  const prefixes = new Map<string, string>();
  const around = new Set<RouteDef>();
  for (const r of routes) {
    if (!r.template.endsWith("/*") || r.template === "/*") continue;
    for (const f of r.files) {
      if (f === r.definedIn || !byFile.has(f) || prefixes.has(f)) continue;
      prefixes.set(f, r.template.slice(0, -2));
      around.add(r);
    }
  }
  if (!prefixes.size) return routes;
  const defined = new Map(routes.flatMap((r) => r.files.map((f) => [f, r.definedIn] as const)));
  const prefixOf = (file: string): string => {
    let out = "";
    const seen = new Set<string>();
    for (let f: string | undefined = file; f && !seen.has(f); f = defined.get(f)) {
      seen.add(f);
      out = `${prefixes.get(f) ?? ""}${out}`;
    }
    return out;
  };
  return routes.map((r) => {
    const prefix = prefixOf(r.definedIn);
    const own = around.has(r) ? r.template.slice(0, -2) : r.template;
    return {
      ...r,
      template: prefix ? `${prefix}${own === "/" ? "" : own}` : own,
      layout: r.layout || around.has(r),
    };
  });
}

// ---------- Next ----------

/** A Next app: `next` among its dependencies or a next.config next to its package.json. */
export function isNext(worktree: string, dir: string): boolean {
  const at = join(worktree, dir);
  if (["js", "mjs", "cjs", "ts", "mts"].some((e) => existsSync(join(at, `next.config.${e}`)))) {
    return true;
  }
  return !!packagesOf(worktree, dir).next;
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
