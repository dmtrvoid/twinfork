// Where in the app an edit of the branch shows, as its code alone tells it, before any page is open: the address templates
// its lines lead to. From the changed lines by names — the function they are in, who takes it, up to the component a route
// draws — so two edits of one file have each their own pages. A style goes by who wears its class, a server's answer by who
// asks for it. What the code does not tell is said (`untold`), never guessed. The keeper's side only (it parses).

import { escapeRe, writtenRe } from "../text/regex.js";
import type { BranchEdit, EditedFile } from "./edits.js";
import type { MapEdit } from "./edits-seen.js";
import { type Module, moduleOf, throughOf } from "./export-uses.js";
import type { ImportEdge, ImportGraph } from "./graph.js";
import { isSource } from "./graph.js";
import { MARKUP_FILE } from "./markup.js";
import type { RouteDef } from "./routes.js";
import { type Dialogs, dialogsOf, type Screen, screenAround } from "./screens.js";
import { clientCallPattern } from "./templates.js";

type Parts = BranchEdit["parts"];

/** A version's code, as the walk reads it. */
export interface PlacesVersion {
  graph: ImportGraph;
  routes: readonly RouteDef[];
  /** Routes whose address is computed (`findRoutes`). */
  unread?: readonly RouteDef[];
  read(path: string): string | null;
  /** The server's code: its endpoints as routes (`endpointRoutes`); absent — none of its own. */
  server?: { graph: ImportGraph; routes: readonly RouteDef[] };
  /** The web app a file is code of; null — of none. */
  appOf?(path: string): string | null;
  /** The app has pages in a language the graph does not read: who takes a file is not all known. */
  foreign?: boolean;
}

/** What says an address is the app's: its folders, its router's config, its server's own routes. */
export type PlaceSource = "files" | "router" | "server";

export interface PlaceOfCode {
  /** «/projects/:id». */
  template: string;
  /** Other addresses of the same page (`RouteDef.also`). */
  also?: string[];
  /** The web app it is of; absent — the caller did not say which files are whose. */
  app?: string;
  source: PlaceSource;
  /** It stands in a screen with no address of its own there — a dialog —, however it is reached on that page. */
  screen?: Screen;
}

/**
 * Why a place is not told. `no-routes` — the app names no address this reads; `computed` — a route draws it, its address is
 * made as the app runs; `server` — the server's work, and no page this reads asks for it; `database`; `unworn` — a style no
 * element was found to take; `unused` — code nothing leads to; `unread` — components in a language this does not read (Vue, Svelte);
 * `setup` — no code of the app: its packages, its settings.
 */
export type Untold =
  | "no-routes"
  | "computed"
  | "server"
  | "database"
  | "unworn"
  | "unused"
  | "unread"
  | "setup";

export interface PlacesOfEdit {
  places: PlaceOfCode[];
  /** It stands above every page: any of them shows it. */
  everywhere?: { screen?: Screen };
  untold: Untold[];
}

/** What the caller knows of the edit's lines (diff-code.ts, edit-schema.ts). */
export interface PlacesCode {
  /** The selectors the lines of a style stand under. */
  selectors(parts: Parts): readonly string[];
  isSchema(path: string): boolean;
}

const STYLE_FILE = /\.(?:css|pcss|scss|sass|less)$/;
/** A style a component takes by its import (`styles.card`), not by a class of the whole app. */
const MODULE_STYLE = /\.module\.\w+$/;

/** A test or a story of a component: it runs beside the app, not in it. */
const BESIDE_APP = /\.(?:test|spec|stories|story|cy)\.[cm]?[jt]sx?$|(?:^|\/)__tests__\//;

/** What runs on the way: the names of a file, and the exports they go out by; null — any of them. */
interface Ran {
  locals: readonly string[];
  exports: readonly string[];
}

/** One way of the walk: a file, what of it runs, the screen it passed through. */
interface Step {
  file: string;
  ran: Ran | null;
  screen: Screen | null;
}

/** Steps of one walk at most: a shared helper of a huge app stops being told, not the keeper. */
const STEPS_MAX = 20_000;

class Walk {
  /** By the app and the template: two apps both have a «/». */
  readonly places = new Map<string, PlaceOfCode>();
  above: { screen: Screen | null } | null = null;
  readonly untold = new Set<Untold>();
  /** Addresses of the server what runs answers at. */
  readonly answers = new Set<string>();
  /** The web apps whose code the walk came through. */
  readonly apps = new Set<string>();
  private readonly seen = new Set<string>();
  private steps = 0;

  private readonly v: PlacesVersion;
  private readonly index: Index;

  constructor(v: PlacesVersion, index: Index) {
    this.v = v;
    this.index = index;
  }

  from(step: Step, first = true): void {
    const { file, ran, screen } = step;
    const key = `${file}␟${ran ? `${ran.locals.join()}␟${ran.exports.join()}` : "*"}␟${screen?.name ?? (screen ? "?" : "")}`;
    if (this.seen.has(key) || ++this.steps > STEPS_MAX) return;
    this.seen.add(key);
    const app = this.index.appOf(file);
    if (app !== null) this.apps.add(app);
    const drawn = this.drawn(step);
    if (ran && !ran.exports.length) return;
    const users = this.index.users(file);
    if (!users.length) {
      // A script or a sheet no module takes: the server's pages whose templates name it.
      const linked = first || !ran ? this.index.linking(file) : [];
      for (const r of linked) this.at(r, screen);
      if (linked.length) return;
      if (drawn) return;
      // A server's entry stands above no page: which of its routes run this is not known.
      if (this.index.serves(file)) this.untold.add("server");
      // The app's entry stands above its pages. What leads to none of them — a story, a test, code nobody takes — is run by none.
      else if (this.index.leadsToRoutes(file)) this.top(screen);
      // It takes our file in an app that names no address: whatever it stands above is not told.
      else if (!first && !this.index.hasRoutes(app)) this.untold.add("no-routes");
      // It starts something of its own, with other modules in it, and no page of its app is read: the app's start, its routes
      // written in a way this does not read. In an app that is read it is a script (a seed, a sign-in of the tests).
      else if (!this.index.readsPages(app) && this.index.starts(file)) this.untold.add("no-routes");
      else if (first) this.untold.add("unused");
      return;
    }
    for (const { by, edge } of users) this.up(step, by, edge);
  }

  /** The routes that draw what runs of the file; true — one does. */
  private drawn({ file, ran, screen }: Step): boolean {
    let found = false;
    for (const r of this.index.drawing(file)) {
      const its =
        !r.draws ||
        !ran ||
        r.draws.some(
          (d) =>
            d.file === file &&
            (d.name === null || (d.own ? ran.locals : ran.exports).includes(d.name)),
        );
      if (!its) continue;
      found = true;
      this.at(r, screen);
    }
    return found;
  }

  /** What `by` runs of a step, by the names it takes it under. */
  private up({ ran, screen }: Step, by: string, edge: ImportEdge): void {
    const taken = (name: string | undefined) => !ran || !name || ran.exports.includes(name);
    if (edge.as !== undefined) {
      if (edge.as === "*") this.from({ file: by, ran, screen }, false);
      else if (taken(edge.takes?.[0]))
        this.from({ file: by, ran: { locals: [], exports: [edge.as] }, screen }, false);
      return;
    }
    const names = edge.names.filter((_, i) => taken(edge.takes?.[i]));
    // Loaded inside a route's own element: that route draws it (`drawn`).
    if (edge.at !== undefined && this.index.inElement(by, edge.at)) return;
    // Imported to be run, or loaded inside a function: what of it is used there is not said.
    if (!edge.names.length) {
      this.from({ file: by, ran: null, screen }, false);
      return;
    }
    if (!names.length) return;
    // A namespace (`import * as ui`): only what is taken of it.
    const of = !edge.takes && ran ? `\\s*\\.\\s*(?:${ran.exports.map(escapeRe).join("|")})` : "";
    this.through(by, wordsRe(names, of), screen);
  }

  /** The statements of `file` that say `re` run: its routes' own elements aside, they are those routes'. */
  through(file: string, re: RegExp, screen: Screen | null): void {
    if (this.index.text(file) === null) return;
    const ran = throughOf(this.index.module(file), { says: re });
    const own = ran?.locals.length ? wordsRe(ran.locals) : null;
    this.served(file, (lines) => re.test(lines) || !!own?.test(lines));
    for (const said of own ? [re, own] : [re])
      for (const r of this.index.naming(file, said)) this.at(r, screen);
    this.from(
      { file, ran, screen: screen ?? screenAround(this.index.dialogs(file), { says: re }) },
      false,
    );
  }

  /** The routes of a server's file whose own lines `of` picks. */
  served(file: string, of: (lines: string, r: RouteDef) => boolean): boolean {
    const own = this.index.serving(file);
    if (!own.length) return false;
    const lines = (this.v.read(file) ?? "").split("\n");
    let found = false;
    for (const r of own) {
      if (!of(lines.slice(r.lines[0] - 1, r.lines[1]).join("\n"), r)) continue;
      found = true;
      this.at(r, null);
    }
    return found;
  }

  at(r: RouteDef, screen: Screen | null): void {
    if (r.api) {
      this.answers.add(r.template);
      return;
    }
    if (this.index.unread.has(r)) {
      this.untold.add("computed");
      return;
    }
    if (!r.layout) {
      this.put(r, screen);
      return;
    }
    if (r.template === "" || r.template === "/") {
      this.top(screen);
      return;
    }
    // A layout is around its pages: each of them is a place.
    const under = this.v.routes.filter(
      (o) => !o.layout && !o.api && `${o.template}/`.startsWith(`${r.template}/`),
    );
    for (const o of under) this.put(o, screen);
  }

  private put(r: RouteDef, screen: Screen | null): void {
    // «*» is no page: it is what the app says where it has none.
    if (/^\/?\*$/.test(r.template) || this.index.redirects(r)) return;
    const app = this.v.appOf?.(r.definedIn) ?? undefined;
    const key = `${app ?? ""}␟${r.template}`;
    const had = this.places.get(key);
    const source: PlaceSource = r.server ? "server" : r.draws ? "router" : "files";
    // Two ways there, one of them past the dialog: it stands on the page itself.
    const inside = had && !had.screen ? null : screen;
    this.places.set(key, {
      template: r.template,
      ...(r.also ? { also: r.also } : {}),
      ...(app ? { app } : {}),
      source,
      ...(inside ? { screen: inside } : {}),
    });
  }

  top(screen: Screen | null): void {
    this.above = { screen: this.above && !this.above.screen ? null : screen };
  }
}

/** An element, a component given to the route (`component: Posts`), another file's page given out as its own. */
const DRAWS = /<[A-Za-z>]|\bcomponent\s*[:,}]|\bexport\s*\{[^}]*\bdefault\b/;

/** What the walk asks of a version over and over, read once. */
class Index {
  private readonly texts = new Map<string, string | null>();
  private readonly modules = new Map<string, Module | null>();
  private readonly drawn = new Map<string, Dialogs | null>();
  private readonly byFile = new Map<string, RouteDef[]>();
  private readonly elements = new Map<string, Array<[number, number]>>();
  /** The routes of the app's router whose element is written in the file. */
  private readonly routed = new Map<string, RouteDef[]>();
  private readonly servers = new Map<string, RouteDef[]>();
  private readonly uses = new Map<string, Array<{ by: string; edge: ImportEdge }>>();
  private readonly read = new Map<string, string>();
  private readonly asked = new Map<string, ReadonlyArray<readonly [string, RegExp]>>();
  private readonly sources: readonly string[];
  readonly unread: ReadonlySet<RouteDef>;
  private readonly defining: Set<string>;
  /** The apps with a page read; of them, the ones with a page that is not their server's own. null — a route of no app. */
  private readonly routedApps = new Set<string | null>();
  private readonly readApps = new Set<string | null>();

  private readonly v: PlacesVersion;

  constructor(v: PlacesVersion) {
    this.v = v;
    this.unread = new Set(v.unread);
    for (const r of [...v.routes, ...this.unread]) {
      for (const f of new Set([...r.files, ...(r.views ?? []).map((x) => x.file)]))
        push(this.byFile, f, r);
      if (r.element) push(this.elements, r.definedIn, r.element);
      if (r.server || r.api) push(this.servers, r.definedIn, r);
      else if (r.element) push(this.routed, r.definedIn, r);
    }
    const gathering = new Set(v.routes.flatMap((r) => r.gatheredBy ?? []));
    for (const n of v.graph.nodes.values())
      for (const edge of n.imports)
        if (!gathering.has(n.path) || !this.byFile.has(edge.to))
          push(this.uses, edge.to, { by: n.path, edge });
    this.defining = new Set(v.routes.map((r) => r.definedIn));
    for (const r of v.routes) {
      if (r.api || r.layout) continue;
      const app = this.appOf(r.definedIn);
      this.routedApps.add(app);
      if (!r.server) this.readApps.add(app);
    }
    this.sources = [...v.graph.nodes.keys()].filter((f) => isSource(f) && !this.servers.has(f));
  }

  appOf = (file: string): string | null => this.v.appOf?.(file) ?? null;

  /** A page of this app is read. */
  hasRoutes(app: string | null): boolean {
    return among(this.routedApps, app);
  }

  /** The same, a server's own pages aside: they say nothing of how the app beside them writes its routes. */
  readsPages(app: string | null): boolean {
    return among(this.readApps, app);
  }

  drawing = (file: string): readonly RouteDef[] => this.byFile.get(file) ?? [];
  serving = (file: string): readonly RouteDef[] => this.servers.get(file) ?? [];
  users = (file: string): ReadonlyArray<{ by: string; edge: ImportEdge }> =>
    this.uses.get(file) ?? [];

  inElement = (file: string, at: number): boolean =>
    (this.elements.get(file) ?? []).some(([from, to]) => from <= at && at < to);

  /** The file is a server's, or leads to one that defines its routes. */
  serves(file: string): boolean {
    return this.servers.size > 0 && this.leads(file, (f) => this.servers.has(f));
  }

  /**
   * The routes of a router's file whose own element says it: `<Route path="/about" element={<About title={title}/>}/>`. The rest of
   * the file is read without those elements (`text`), so a name that stands in one alone leads nowhere but here.
   */
  naming(file: string, re: RegExp): RouteDef[] {
    const own = this.routed.get(file) ?? [];
    if (!own.length) return [];
    const text = this.source(file);
    return own.filter((r) => r.element && re.test(text.slice(...r.element)));
  }

  /**
   * A page of files that only sends elsewhere (Next's `redirect(…)`, nothing drawn): nobody stands on it. One that lets in or
   * sends away, its component written in another file, is a page.
   */
  redirects(r: RouteDef): boolean {
    if (r.draws || r.server) return false;
    const text = this.v.read(r.definedIn) ?? "";
    return /\b(?:permanentR|r)edirect\(/.test(text) && !DRAWS.test(text);
  }

  /** A file's text with the elements of its routes blanked, offsets and lines kept: a name there is that route's alone. */
  text(file: string): string | null {
    const had = this.texts.get(file);
    if (had !== undefined) return had;
    let text = this.v.read(file);
    for (const [from, to] of this.elements.get(file) ?? []) {
      if (text === null || to - from < 3) continue;
      const jsx = /[{<]/.test(text[from] ?? "");
      const blank = text.slice(from, to).replace(/[^\n]/g, " ");
      text =
        text.slice(0, from) +
        (jsx ? `{0${blank.slice(2, -1)}}` : `0${blank.slice(1)}`) +
        text.slice(to);
    }
    this.texts.set(file, text);
    return text;
  }

  module = (file: string): Module | null =>
    once(this.modules, file, () => moduleOf(file, this.text(file) ?? ""));

  dialogs = (file: string): Dialogs | null =>
    once(this.drawn, file, () => dialogsOf(file, this.text(file) ?? ""));

  /** By imports the file leads to one that defines routes: it is the app's entry, or stands between. */
  leadsToRoutes(file: string): boolean {
    return this.leads(file, (f) => this.defining.has(f));
  }

  /** As it loads it calls something, and takes modules for it: an entry. A test and a story do so too, and are none. */
  starts(file: string): boolean {
    return (
      !!this.v.graph.nodes.get(file)?.imports.length &&
      !BESIDE_APP.test(file) &&
      !!this.module(file)?.statements.some((s) => s.starts)
    );
  }

  private leads(file: string, to: (f: string) => boolean): boolean {
    const seen = new Set([file]);
    for (const f of seen) {
      if (to(f)) return true;
      for (const e of this.v.graph.nodes.get(f)?.imports ?? []) seen.add(e.to);
    }
    return false;
  }

  /** The files of the web code that ask for an address of the server, with how it is written there. */
  asking(template: string): ReadonlyArray<readonly [string, RegExp]> {
    const had = this.asked.get(template);
    if (had) return had;
    const re = clientCallPattern(template);
    // A shared module of the server answers at a hundred addresses: a file without the address's longest word is not read for it.
    const word = template
      .split("/")
      .filter((s) => !s.startsWith(":"))
      .reduce((a, b) => (b.length > a.length ? b : a), "");
    const found = this.saying(re, word).map((f) => [f, re] as const);
    this.asked.set(template, found);
    return found;
  }

  /** The files of the web code that say it; `word` — what each of them has to have written. */
  saying(re: RegExp, word = ""): string[] {
    return this.sources.filter((f) => {
      const text = this.source(f);
      return text.includes(word) && re.test(text);
    });
  }

  private source(file: string): string {
    const text = this.read.get(file) ?? this.v.read(file) ?? "";
    this.read.set(file, text);
    return text;
  }

  /** The server's pages whose templates link the file: `<script src="/app.js">`. */
  linking(file: string): RouteDef[] {
    const name = file.split("/").at(-1) ?? file;
    return this.viewsSaying(new RegExp(`["'/]${escapeRe(name)}(?:[?#][^"']*)?["']`));
  }

  /** The server's pages whose templates say it. */
  viewsSaying(re: RegExp): RouteDef[] {
    return this.v.routes.filter((r) => r.views?.some((x) => re.test(this.v.read(x.file) ?? "")));
  }
}

/**
 * Whether the app is one of these. A route of no app (a router in a shared package) may be any app's, and code of no app may be
 * run by any.
 */
const among = (apps: ReadonlySet<string | null>, app: string | null): boolean =>
  app === null ? apps.size > 0 : apps.has(app) || apps.has(null);

const indexes = new WeakMap<PlacesVersion, Index>();
const indexOf = (v: PlacesVersion): Index => {
  const had = indexes.get(v) ?? new Index(v);
  indexes.set(v, had);
  return had;
};

function once<T>(kept: Map<string, T>, key: string, make: () => T): T {
  let had = kept.get(key);
  if (had === undefined) {
    had = make();
    kept.set(key, had);
  }
  return had;
}

function push<T>(map: Map<string, T[]>, key: string, value: T): void {
  const had = map.get(key);
  if (had) had.push(value);
  else map.set(key, [value]);
}

const wordsRe = (names: readonly string[], after = ""): RegExp =>
  new RegExp(`(?<![\\w$.])(?:${names.map(escapeRe).join("|")})${after}(?![\\w$])`);

/** A file only moved has no line of its own in the diff: what the branch changed is where the whole of it is taken from. */
const isMoved = (p: Parts[number], files: readonly EditedFile[]): boolean =>
  p.start > p.end &&
  p.oldStart > p.oldEnd &&
  files.some((f) => f.path === p.file && f.from !== undefined && !f.hunks.length);

/** Where an edit shows: in the branch, and — of what it took out — in base. */
export function placesOfEdit(
  edit: Pick<BranchEdit, "parts">,
  files: readonly EditedFile[],
  versions: { base?: PlacesVersion; branch: PlacesVersion },
  code: PlacesCode,
): PlacesOfEdit {
  const walks = (["branch", "base"] as const).flatMap((side) => {
    const v = versions[side];
    if (!v) return [];
    // What stands in the branch is read there; base is asked only of what is in it alone.
    const parts = edit.parts.filter((p) =>
      side === "branch"
        ? p.start <= p.end || isMoved(p, files)
        : p.start > p.end && p.oldStart <= p.oldEnd,
    );
    return parts.length ? [walkOf(parts, side, files, v, code)] : [];
  });
  const places = new Map<string, PlaceOfCode>();
  let above: PlacesOfEdit["everywhere"];
  const untold = new Set<Untold>();
  for (const w of walks) {
    for (const [key, place] of w.places) {
      const had = places.get(key);
      if (!had || had.screen) places.set(key, place);
    }
    if (w.above && (!above || above.screen))
      above = w.above.screen ? { screen: w.above.screen } : {};
    for (const u of w.untold) untold.add(u);
  }
  // Why something is not told matters only while nothing else tells it — but a route with a computed address is one more place.
  if (places.size || above) for (const u of untold) if (u !== "computed") untold.delete(u);
  return {
    places: [...places.values()].sort((a, b) => (a.template < b.template ? -1 : 1)),
    ...(above ? { everywhere: above } : {}),
    untold: [...untold].sort(),
  };
}

/**
 * How an edit runs nowhere, as the walk found it — the one rule of «changes nothing» besides a new function nobody takes
 * (`tierOf`, edits.ts): no place, nothing above the pages, and the only reasons are «nothing leads to this code» and «no element
 * takes this style». `code` — nothing calls it; `style` — no element is given it. Null — it may run somewhere, or the walk does
 * not know (a server's route, a computed address, pages it does not read).
 */
export function nowhereOf(where: PlacesOfEdit | null): "code" | "style" | null {
  if (!where || where.places.length || where.everywhere || !where.untold.length) return null;
  if (where.untold.some((u) => u !== "unused" && u !== "unworn")) return null;
  return where.untold.includes("unused") ? "code" : "style";
}

/**
 * The edits, with the ones the walk found no use of made «changes nothing» — and every «changes nothing» told where Twinfork
 * looked. A new function nobody takes (`tierOf`) is `code`, whatever the walk says of the file it stands in; an edit a difference on
 * screen comes from (or may) runs, whatever the walk did not find. `where` is in the order of `edits`.
 */
export function withNowhere<
  E extends Pick<MapEdit, "tier"> &
    Partial<Pick<MapEdit, "nowhere" | "shown" | "maybe" | "answered">>,
>(edits: readonly E[], where: { of: ReadonlyArray<PlacesOfEdit | null>; files: number }): E[] {
  return edits.map((e, i) => {
    if (e.tier === "basket") return e;
    // A difference comes from it, or may: whatever the walk did not find, it runs.
    const runs = !!e.shown?.length || !!e.maybe?.length || !!e.answered?.length;
    const how = e.tier === "nothing" ? "code" : runs ? null : nowhereOf(where.of[i] ?? null);
    return how ? { ...e, tier: "nothing", nowhere: { how, files: where.files } } : e;
  });
}

/** The files of the app the walk reads its answer in: «Twinfork looked through N files». */
export const filesRead = (v: PlacesVersion): number =>
  v.graph.nodes.size + (v.server?.graph.nodes.size ?? 0);

function walkOf(
  parts: Parts,
  side: "base" | "branch",
  files: readonly EditedFile[],
  v: PlacesVersion,
  code: PlacesCode,
): Walk {
  const index = indexOf(v);
  const walk = new Walk(v, index);
  const linesOf = (p: Parts[number]): [number, number] =>
    side === "branch" ? [p.start, p.end] : [p.oldStart, p.oldEnd];
  for (const path of new Set(parts.map((p) => p.file))) {
    const own = parts.filter((p) => p.file === path);
    const at = side === "base" ? (files.find((f) => f.path === path)?.from ?? path) : path;
    const lines = own.some((p) => isMoved(p, files))
      ? [[1, (v.read(at) ?? "").split("\n").length] as [number, number]]
      : own.map(linesOf);
    if (code.isSchema(path)) walk.untold.add("database");
    else if (STYLE_FILE.test(path)) styled(walk, index, at, code.selectors(own));
    else if (v.graph.nodes.has(at)) written(walk, index, v, at, lines);
    // A page's own file the graph does not read: a server's template, a `+page.svelte`.
    else if (index.drawing(at).length) for (const r of index.drawing(at)) walk.at(r, null);
    else if (v.server?.graph.nodes.has(at)) onServer(walk, v, v.server, at, lines);
    else if (index.users(at).length) walk.from({ file: at, ran: null, screen: null }, false);
    else walk.untold.add(MARKUP_FILE.test(path) ? "unread" : "setup");
  }
  // What the server answers shows where the web code asks for it.
  for (const address of walk.answers) {
    const asking = index.asking(address);
    for (const [file, re] of asking) walk.through(file, re, null);
    if (!asking.length) walk.untold.add("server");
  }
  if (!walk.places.size && !walk.above && !walk.untold.size) walk.untold.add("unused");
  // Nobody found to take it, in an app whose pages are not all read: that is no proof.
  if (v.foreign)
    for (const u of ["unused", "unworn"] as const)
      if (walk.untold.delete(u)) walk.untold.add("unread");
  // An app that names no address of its own: whatever stands above its pages is all that is known. «Nothing calls it» needs the
  // pages of every app the walk came through; what stands above the pages of one app that is read stays so.
  const apps = walk.apps.size ? [...walk.apps] : [null];
  const blind = (app: string | null) => !index.hasRoutes(app);
  if (walk.above ? apps.every(blind) : walk.untold.has("unused") && apps.some(blind)) {
    walk.above = null;
    walk.untold.delete("unused");
    walk.untold.add("no-routes");
  }
  return walk;
}

/** Lines of the web code. */
function written(
  walk: Walk,
  index: Index,
  v: PlacesVersion,
  file: string,
  lines: Array<[number, number]>,
): void {
  const inside = ([a, b]: [number, number], r: Pick<RouteDef, "lines">) =>
    a >= r.lines[0] && b <= r.lines[1];
  const defined = v.routes.filter((r) => r.definedIn === file && (r.draws || r.server || r.api));
  const left = lines.filter((l) => {
    // A changed route: the innermost one, the layout around it is not touched.
    const over = defined.filter((r) => inside(l, r));
    const inner = over.filter(
      (r) =>
        !over.some(
          (o) =>
            o !== r &&
            o.lines[0] >= r.lines[0] &&
            o.lines[1] <= r.lines[1] &&
            o.lines[1] - o.lines[0] < r.lines[1] - r.lines[0],
        ),
    );
    for (const r of inner) walk.at(r, null);
    return !inner.length;
  });
  if (!left.length) return;
  const text = index.text(file);
  if (text === null) {
    walk.untold.add("unused");
    return;
  }
  const ran = throughOf(index.module(file), { lines: left });
  // `module.exports = { home(req, res) {…} }`: the module's names tell no part of the object, the routes that name the method do.
  if (!ran) {
    const answering = left.map((l) =>
      v.routes.filter((r) => r.handlers?.some((h) => h.file === file && inside(l, h))),
    );
    if (answering.every((routes) => routes.length)) {
      for (const r of answering.flat()) walk.at(r, null);
      return;
    }
  }
  // The server's own file: the routes that use what changed beside them.
  if (index.serving(file).length) {
    const names = ran?.locals.length ? wordsRe(ran.locals) : null;
    walk.served(file, (said) => !names || names.test(said));
    if (!ran) return;
  }
  const screen = screenAround(index.dialogs(file), { lines: left });
  // What the lines name — a page an import brings, a title — may stand in a route's element alone: it is on that route's page.
  if (ran?.locals.length)
    for (const r of index.naming(file, wordsRe(ran.locals))) walk.at(r, screen);
  walk.from({ file, ran, screen });
}

/** Lines of a stylesheet: the components that wear what they say the look of. */
function styled(walk: Walk, index: Index, file: string, selectors: readonly string[]): void {
  const asked = selectors.flatMap((s) => s.split(",")).map((s) => [...classesOf(s)]);
  const worn = asked.filter((c) => c.length);
  // The look of a tag, of the page, a variable: of all that take the sheet.
  if (!worn.length || worn.length < asked.length) {
    walk.from({ file, ran: null, screen: null }, false);
    return;
  }
  let found = false;
  for (const classes of worn) {
    if (MODULE_STYLE.test(file)) {
      for (const { by, edge } of index.users(file)) {
        const of = `(?:\\.(?:${classes.map(escapeRe).join("|")})|\\[["'\`](?:${classes.map(escapeRe).join("|")})["'\`]\\])`;
        if (!edge.names.length) continue;
        found = true;
        walk.through(by, wordsRe(edge.names, of), null);
      }
      continue;
    }
    // «.card .title» is the look of the title: the last class is the element's own.
    const re = writtenRe(classes.at(-1) as string);
    const wearing = index.saying(re);
    for (const f of wearing) walk.through(f, re, null);
    const views = index.viewsSaying(re);
    for (const r of views) walk.at(r, null);
    found ||= wearing.length > 0 || views.length > 0;
  }
  if (!found) walk.untold.add("unworn");
}

const classesOf = (selector: string): Set<string> =>
  new Set([...selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1] as string));

/** Lines of the server: the addresses it answers by them. */
function onServer(
  walk: Walk,
  v: PlacesVersion,
  server: NonNullable<PlacesVersion["server"]>,
  file: string,
  lines: Array<[number, number]>,
): void {
  const own: PlacesVersion = serverOf.get(server) ?? { ...server, read: v.read };
  serverOf.set(server, own);
  const index = indexOf(own);
  const ways = new Walk(own, index);
  written(ways, index, own, file, lines);
  for (const a of ways.answers) walk.answers.add(a);
  if (!ways.answers.size) walk.untold.add("server");
}

/** A server's code as a version of its own: one object a server, so that what is read of it is read once. */
const serverOf = new WeakMap<object, PlacesVersion>();
