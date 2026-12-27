// Routes a framework takes from the files themselves, by its own documented rules: SvelteKit's `src/routes`, Nuxt's `pages`,
// Remix's flat `app/routes`, TanStack Router's `createFileRoute("/posts/$id")`. Each reader names its pages (`FilePage`);
// `routesOf` ties them: which stands in which, and what is around every page of the app. An app without a framework's own
// sign has none of its routes. A page is read; a component written in Svelte or Vue is not: the import graph has no such files.

import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { parseSync } from "oxc-parser";
import { type ImportGraph, isSource, listSources } from "./graph.js";
import { only } from "./markup.js";
import type { RouteDef } from "./routes.js";
import { isNode, type Node, walk } from "./scopes.js";

interface FilePage {
  /** Its name in steps, as the framework nests by: a page stands in the one whose whole id its own begins with. */
  id: string[];
  /** The address, step by step: what may stand at each; «» — nothing does (`[[lang]]` is «» or «:lang»). */
  steps: string[][];
  /** Its own files, the one that draws it first. */
  files: string[];
  /** The layouts around it which are no page: files. */
  around: string[];
  /** A layout with no address of its own: Remix's and TanStack's `_auth`. */
  bare?: boolean;
  /** It answers with data and draws nothing. */
  api?: boolean;
  /** Its address is written in the page and is another than its file says. */
  computed?: boolean;
}

const baseOf = (dir: string): string => (dir === "." ? "" : `${dir.replace(/\/+$/, "")}/`);

/** The versions an app's package.json asks for, by package. */
export function packagesOf(worktree: string, dir: string): Record<string, string> {
  try {
    const pkg = JSON.parse(readFileSync(join(worktree, dir, "package.json"), "utf8"));
    return { ...pkg.devDependencies, ...pkg.dependencies };
  } catch {
    return {};
  }
}

/** The range asks for a major before `major`; one that names none («latest», «workspace:*») is of today. */
const before = (range: string | undefined, major: number): boolean =>
  Number(/^\D*(\d+)/.exec(range ?? "")?.[1] ?? major) < major;

const textOf = (worktree: string, path: string): string => {
  try {
    return readFileSync(join(worktree, path), "utf8");
  } catch {
    return "";
  }
};

/** The calls of a module to functions of these names. */
function callsOf(path: string, source: string, names: ReadonlySet<string>): Node[] {
  if (![...names].some((name) => source.includes(name))) return [];
  try {
    const program = parseSync(path, source).program as unknown as Node;
    return [...walk(program)].filter(
      (n) => n.type === "CallExpression" && names.has(String((n.callee as Node).name)),
    );
  } catch {
    return [];
  }
}

const literalOf = (n: unknown): string | null =>
  isNode(n) && n.type === "Literal" && typeof n.value === "string" ? n.value : null;

/** Every address the steps make. */
const templatesOf = (steps: readonly string[][]): string[] =>
  steps
    .reduce((all, step) => all.flatMap((t) => step.map((s) => (s ? `${t}/${s}` : t))), [""])
    .map((t) => t || "/");

/**
 * The pages as routes. What is around a page is among the files that render it, so a layout is on its own pages and no
 * others, whatever their addresses are; what is around every page is the app's shell.
 */
function routesOf(pages: readonly FilePage[], unread: RouteDef[]): RouteDef[] {
  const byId = new Map(pages.filter((p) => !p.api).map((p) => [p.id.join("/"), p]));
  const parentsOf = (p: FilePage): FilePage[] =>
    p.api ? [] : p.id.flatMap((_, i) => (i && byId.get(p.id.slice(0, i).join("/"))) || []);
  /** The addresses at which a page is around another one: its index. */
  const taken = new Map<FilePage, Set<string>>();
  for (const p of pages)
    if (!p.bare)
      for (const parent of parentsOf(p))
        taken.set(parent, new Set([...(taken.get(parent) ?? []), ...templatesOf(p.steps)]));
  const drawn = pages
    .filter((p) => !p.bare)
    .map((page) => {
      const parents = parentsOf(page);
      return {
        page,
        around: [
          ...new Set([...page.around, ...parents.flatMap((o) => [...o.files, ...o.around])]),
        ],
        computed: [page, ...parents].some((p) => p.computed),
      };
    });
  const own = new Set(drawn.flatMap((d) => d.page.files));
  const shown = drawn.filter((d) => !d.page.api);
  const shell = (shown[0]?.around ?? []).filter(
    (f) => !own.has(f) && shown.every((d) => d.around.includes(f)),
  );
  const out: RouteDef[] = shell.map((f) => ({
    template: "",
    layout: true,
    files: [f],
    definedIn: f,
    lines: [1, 1],
  }));
  for (const { page, around: all, computed } of drawn) {
    const around = all.filter((f) => !shell.includes(f));
    for (const template of templatesOf(page.steps)) {
      if (taken.get(page)?.has(template)) continue;
      (computed ? unread : out).push({
        template: computed ? "" : template,
        layout: false,
        files: [...page.files, ...around],
        definedIn: page.files[0] as string,
        lines: [1, 1],
        ...(around.length ? { around } : {}),
        ...(page.api ? { api: true } : {}),
      });
    }
  }
  return out;
}

/** The routes of the app in `dir` by the rules of the frameworks it is made with. */
export function fileRoutes(
  worktree: string,
  graph: ImportGraph,
  dir: string,
  unread: RouteDef[],
): RouteDef[] {
  const packages = packagesOf(worktree, dir);
  const base = baseOf(dir);
  return [
    ...(packages["@sveltejs/kit"] ? routesOf(svelteKitPages(worktree, base), unread) : []),
    ...(isNuxt(worktree, dir, packages) ? routesOf(nuxtPages(worktree, base), unread) : []),
    ...(isFlatRemix(packages) ? routesOf(remixPages(worktree, graph, base), unread) : []),
  ];
}

// ---------- A folder of HTML files ----------

/**
 * The pages of a folder Twinfork serves itself, by the rules of its server (`fileFor`, static-site/server.ts): a file at its own
 * name, `index.html` for its folder, `about.html` at `/about` too — where nothing else of the folder has that name.
 */
export function siteRoutes(worktree: string, dir: string): RouteDef[] {
  const addressOf = (path: string) => `/${encodeURI(path).replace(/[?#]/g, encodeURIComponent)}`;
  return listSources(worktree, dir, (name) => /\.html?$/i.test(name)).map((file) => {
    const path = posix.relative(dir, file);
    const clean = path.endsWith(".html") ? path.slice(0, -".html".length) : null;
    const names =
      clean !== null && !existsSync(join(worktree, dir, clean)) ? [path, clean] : [path];
    const folder = posix.basename(path) === "index.html" ? posix.dirname(path) : null;
    const [template, ...also] = [
      ...(folder === null ? [] : [folder === "." ? "/" : addressOf(folder)]),
      ...names.map(addressOf),
    ] as [string, ...string[]];
    return {
      template,
      ...(also.length ? { also } : {}),
      layout: false,
      files: [file],
      definedIn: file,
      lines: [1, 1],
    };
  });
}

// ---------- SvelteKit and Nuxt: brackets ----------

/**
 * A folder or a file of the path as a step of the address: `[id]`, `[[lang]]`, `[...rest]`, SvelteKit's `[id=integer]` and
 * `[x+3a]`; null — a `(group)`, no step. A parameter with text beside it (`user-[id]`) is a parameter: a template has whole
 * steps.
 */
function bracketStep(seg: string): string[] | null {
  if (/^\([^)]+\)$/.test(seg)) return null;
  const plain = seg.replace(/\[[xu]\+([\da-f-]+)\]/gi, (_, codes: string) =>
    String.fromCharCode(...codes.split("-").map((c) => Number.parseInt(c, 16))),
  );
  const whole = /^\[(\[)?(\.\.\.)?([^\]=]+)(?:=\w+)?\]{1,2}$/.exec(plain);
  if (whole) {
    const [, optional, rest, name] = whole;
    if (rest) return [`:${name}*`];
    return optional ? ["", `:${name}`] : [`:${name}`];
  }
  const names = [...plain.matchAll(/\[+(?:\.\.\.)?([^\]=]+)[^\]]*\]+/g)].map((m) => m[1]);
  return [names.length ? `:${names.join("-")}` : plain];
}

const bracketSteps = (segs: readonly string[]): string[][] =>
  segs.map(bracketStep).filter((s) => s !== null);

/** `+page.svelte`, `+layout.server.ts`, and `+page@(app).svelte`: out of the layouts below that folder. */
const KIT_FILE = /^\+(page|layout)(?:@([^.]*))?(?:\.server)?\.(svelte|[jt]s)$/;

function svelteKitPages(worktree: string, base: string): FilePage[] {
  type Part = { files: string[]; upTo?: string };
  const folders = new Map<string, Partial<Record<"page" | "layout", Part>>>();
  const root = `${base}src/routes`;
  for (const path of listSources(worktree, root, (name) => KIT_FILE.test(name))) {
    const segs = path.slice(root.length + 1).split("/");
    const [, kind, upTo, ext] = KIT_FILE.exec(segs.pop() as string) as RegExpExecArray;
    const folder = folders.get(segs.join("/")) ?? {};
    folders.set(segs.join("/"), folder);
    const part: Part = folder[kind as "page" | "layout"] ?? { files: [] };
    folder[kind as "page" | "layout"] = part;
    if (ext === "svelte") part.files.unshift(path);
    else part.files.push(path);
    if (upTo !== undefined) part.upTo = upTo;
  }
  return [...folders].flatMap(([folder, { page }]) => {
    if (!page?.files[0]?.endsWith(".svelte")) return [];
    const segs = folder.split("/").filter(Boolean);
    const around: string[] = [];
    let upTo = page.upTo;
    for (let depth = segs.length; depth >= 0; depth--) {
      if (upTo !== undefined && upTo !== (segs[depth - 1] ?? "")) continue;
      const layout = folders.get(segs.slice(0, depth).join("/"))?.layout;
      around.push(...(layout?.files ?? []));
      upTo = layout?.upTo;
    }
    return [{ id: [...segs, "+page"], steps: bracketSteps(segs), files: page.files, around }];
  });
}

/** Nuxt 3 and on: Nuxt 2 names its parameters another way (`_id.vue`). */
function isNuxt(worktree: string, dir: string, packages: Record<string, string>): boolean {
  if (packages.nuxt) return !before(packages.nuxt, 3);
  return ["ts", "js", "mjs"].some((e) => existsSync(join(worktree, dir, `nuxt.config.${e}`)));
}

const PAGE_META = new Set(["definePageMeta"]);

/** What a page says of itself in `definePageMeta({…})`: its layout (null — one not known, or none), an address of its own. */
function pageMeta(path: string, text: string): { layout: string | null; computed: boolean } {
  const [call] = callsOf(`${path}.ts`, only(text, "script"), PAGE_META);
  const given = (call?.arguments as Node[] | undefined)?.[0];
  const said = new Map(
    ((given?.properties as Node[] | undefined) ?? []).map((p) => {
      const key = p.key as Node | undefined;
      return [key?.name ?? key?.value, p.value];
    }),
  );
  return {
    layout: said.has("layout") ? literalOf(said.get("layout")) : "default",
    computed: said.has("path"),
  };
}

function nuxtPages(worktree: string, base: string): FilePage[] {
  // Nuxt 4 keeps the app in `app/`, Nuxt 3 beside its package.json.
  const src = existsSync(join(worktree, base, "app/pages")) ? `${base}app/` : base;
  const vue = (folder: string) =>
    listSources(worktree, `${src}${folder}`, (name) => name.endsWith(".vue"));
  const under = (path: string, folder: string) =>
    path.slice(src.length + folder.length + 1).replace(/(?:\.(?:client|server))?\.vue$/, "");
  const app = `${src}app.vue`;
  const hasApp = existsSync(join(worktree, app));
  // An app with a frame of its own has layouts only where it draws them.
  const framed = !hasApp || /<(?:NuxtLayout|nuxt-layout)\b/.test(textOf(worktree, app));
  const layouts = new Map(
    (framed ? vue("layouts") : []).map((f) => [
      under(f, "layouts")
        .replace(/\/index$/, "")
        .replaceAll("/", "-")
        .replace(/([a-z\d])([A-Z])/g, "$1-$2")
        .toLowerCase(),
      f,
    ]),
  );
  return vue("pages").map((path) => {
    const segs = under(path, "pages").split("/");
    const { layout, computed } = pageMeta(path, textOf(worktree, path));
    const frame = layout === null ? undefined : layouts.get(layout);
    return {
      // A group is no step of the nesting either.
      id: segs.filter((s) => bracketStep(s) !== null),
      steps: bracketSteps(segs.at(-1) === "index" ? segs.slice(0, -1) : segs),
      files: [path],
      around: [...(frame ? [frame] : []), ...(hasApp ? [app] : [])],
      computed,
    };
  });
}

// ---------- Remix ----------

/** Remix 2 with its own flat files: Remix 1 nests by folders, and a package may bring that, or another way, back. */
function isFlatRemix(packages: Record<string, string>): boolean {
  const remix = packages["@remix-run/react"] ?? packages["@remix-run/dev"];
  return (
    remix !== undefined &&
    !before(remix, 2) &&
    !packages["@remix-run/v1-route-convention"] &&
    !packages["remix-flat-routes"]
  );
}

/** A route's name between its dots: `$id`, `$` (the rest), `(lang)`, `_auth`, `concerts_`, `sitemap[.]xml`. */
function remixStep(raw: string): string[] | null {
  const optional = /^\((.+)\)$/.exec(raw)?.[1];
  const seg = optional ?? raw;
  if (seg.startsWith("_")) return null;
  const said = (seg.endsWith("_") ? seg.slice(0, -1) : seg).replace(/\[([^\]]*)\]/g, "$1");
  const step = seg === "$" ? "*" : seg.startsWith("$") ? `:${said.slice(1)}` : said;
  return optional === undefined ? [step] : ["", step];
}

const HAS_DEFAULT = /\bexport\s+default\b|\bexport\s*\{[^}]*\bdefault\b/;

function remixPages(worktree: string, graph: ImportGraph, base: string): FilePage[] {
  const files = new Map<string, string>();
  const around: string[] = [];
  for (const path of [...graph.nodes.keys()].sort()) {
    if (!path.startsWith(`${base}app/`) || !isSource(path)) continue;
    const rel = path.slice(base.length + "app/".length).replace(/\.\w+$/, "");
    // What starts the app, in the browser and on the server, and the root: above every page.
    if (/^(?:root|entry\.(?:client|server))$/.test(rel)) around.push(path);
    // A route is a file of the folder, or a folder with `route` in it; what else lies in that folder is the route's own.
    const [, name, inside] = /^routes\/([^/]+)(?:\/(route|index))?$/.exec(rel) ?? [];
    if (!name || /\.(?:test|spec)$/.test(name)) continue;
    if (inside !== "index" || !files.has(name)) files.set(name, path);
  }
  return [...files].map(([name, path]) => {
    // A dot in brackets is a dot of the address.
    const id = name.match(/(?:\[[^\]]*\]|[^.])+/g) ?? [];
    const last = id.at(-1) ?? "";
    return {
      id,
      steps: id.map(remixStep).filter((s) => s !== null),
      files: [path],
      around,
      bare: last.startsWith("_") && last !== "_index",
      // A module with no component is a resource: its loader's answer.
      api: !HAS_DEFAULT.test(textOf(worktree, path)),
    };
  });
}

// ---------- TanStack Router ----------

const TANSTACK = /["']@tanstack\/\w+-(?:router|start)["'/]/;
const FILE_ROUTE = new Set(["createFileRoute", "createLazyFileRoute"]);
const ROOT_ROUTE = new Set(["createRootRoute", "createRootRouteWithContext"]);
/** What TanStack Start begins with: no module of the app imports it. */
const STARTS = /\b(?:StartClient|createStartHandler|createStart)\b/;
/** What the router's own plugin passes by (`-components/`), and tests with routes of their own. */
const NO_ROUTE = /(?:^|\/)-|\.(?:test|spec|stories)\.\w+$/;
const GATHERS = /\b(?:_addFileChildren|addChildren)\(/;

/** `$id`, `{-$lang}` (may be absent), `$` (the rest), `posts_`; null — `_auth`, `(group)`, an index: no step. */
function tanstackStep(seg: string): string[] | null {
  if (!seg || seg.startsWith("_") || /^\(.+\)$/.test(seg)) return null;
  const said = seg.replace(/_$/, "");
  if (said === "$" || said === "{$}") return ["*"];
  const whole = /^(?:\$([^{}]+)|\{(-)?\$([^{}]+)\})$/.exec(said);
  if (whole) return whole[2] ? ["", `:${whole[3]}`] : [`:${whole[1] ?? whole[3]}`];
  const name = /\{-?\$([^{}]*)\}/.exec(said)?.[1];
  return [name === undefined ? said : name ? `:${name}` : "*"];
}

/** TanStack's routes, gathered as the sources are read: the address is written in the route's own file. */
export class TanstackRoutes {
  private readonly apps = new Map<string, { pages: Map<string, FilePage>; roots: string[] }>();
  private readonly gathering: string[] = [];

  private readonly graph: ImportGraph;
  private readonly bases: readonly string[];

  constructor(graph: ImportGraph, webDirs: readonly string[]) {
    this.graph = graph;
    // The nearest first: an app in an app's folder is its own.
    this.bases = webDirs.map(baseOf).sort((a, b) => b.length - a.length);
  }

  read(path: string, source: string): void {
    if (GATHERS.test(source)) this.gathering.push(path);
    if (!TANSTACK.test(source) || NO_ROUTE.test(path)) return;
    const base = this.bases.find((b) => path.startsWith(b)) ?? "";
    const app = this.apps.get(base) ?? { pages: new Map<string, FilePage>(), roots: [] };
    this.apps.set(base, app);
    if (STARTS.test(source) || callsOf(path, source, ROOT_ROUTE).length) app.roots.push(path);
    for (const call of callsOf(path, source, FILE_ROUTE)) {
      const written = literalOf((call.arguments as Node[])[0]);
      if (!written?.startsWith("/")) continue;
      const id = written.slice(1).split("/");
      const last = id.at(-1) ?? "";
      const api = /\bserver\s*:/.test(source) && !/\bcomponent\b/.test(source);
      const had = app.pages.get(written);
      if (had) {
        // `posts.tsx` and `posts.lazy.tsx` are one page: what draws it is in the lazy one.
        if ((call.callee as Node).name === "createLazyFileRoute") had.files.unshift(path);
        else had.files.push(path);
        had.api &&= api;
        continue;
      }
      app.pages.set(written, {
        id,
        steps: id.map(tanstackStep).filter((s) => s !== null),
        files: [path],
        around: app.roots,
        bare: last !== "" && tanstackStep(last) === null,
        api,
      });
    }
  }

  routes(unread: RouteDef[]): RouteDef[] {
    const routes = [...this.apps.values()].flatMap((a) => routesOf([...a.pages.values()], unread));
    const files = new Set(routes.flatMap((r) => r.files));
    const gatheredBy = this.gathering.filter((g) =>
      this.graph.nodes.get(g)?.imports.some((e) => files.has(e.to)),
    );
    return gatheredBy.length ? routes.map((r) => ({ ...r, gatheredBy })) : routes;
  }
}
