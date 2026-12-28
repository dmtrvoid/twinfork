// Which page shows a changed file, and which list item it gave. Two kinds of evidence:
// - before a page is open: the import graph up to the route that renders the file;
// - once it is open: the files its document loaded (the agent reports them).
// A list item is credited to the changed files its page could show — the route must fit and the
// file must have been loaded there or lead there by imports — and among those, to the files
// whose changed lines contain the item's texts (button text, class, test id); without such a
// match, to the files specific to this page, else to all candidates. An element's place in the code (the
// changed file of the component that draws it, its card's «Code») has it too. A backend item goes to the
// backend files that define its endpoint — an action's (N+1) to those of the action's requests.

import type { Entry } from "../compare/list.js";
import {
  isActionItem,
  isBackendEntry,
  isElement,
  isOffPage,
  isStateLine,
} from "../compare/list.js";
import type { PartRead } from "../http-shape/answer-read.js";
import { judgedFile, judgedPlaces } from "../review/judges.js";
import { TEST_UID_PREFIX } from "../review/uid.js";
import { hunkOverlaps } from "../round/touched.js";
import { ownerOf, servedFile, under } from "../text/folders.js";
import { escapeRe, wholeWordRe } from "../text/regex.js";
import type { Side } from "../types.js";
import type { DiffFile } from "./diff.js";
import {
  COMPARED_AFTER,
  COMPARED_BEFORE,
  readEdit,
  screenWordsOf,
  type Versions,
} from "./edit-touches.js";
import type { ImportGraph } from "./graph.js";
import type { RouteDef } from "./routes.js";
import { rowChangesOf } from "./row-changes.js";
import { addressesFor, clientCallPattern, hits, matches, routeOf } from "./templates.js";
import type {
  BranchMap,
  EditAt,
  FileGroup,
  HowDrawn,
  Layer,
  MapFile,
  SeenBy,
  ServedBy,
} from "./types.js";

export interface LinkVersion {
  graph: ImportGraph;
  routes: RouteDef[];
  /** Routes whose address is computed (`findRoutes`). */
  unread?: RouteDef[];
}

export interface LinkInput {
  files: DiffFile[];
  /** The branch version; deleted files are placed by the base version when it is given. */
  branch: LinkVersion;
  base?: LinkVersion;
  /** Service name → folder (`pagesFolder`); `web` — the services that serve pages. */
  services: Record<string, string>;
  web: string[];
  /** Visited page (`pageKey`: the address in the app that showed it) → files its documents loaded (both versions). */
  loaded: Map<string, Set<string>>;
  /**
   * Pages (`pageKey`) shown inside the app with nothing new loaded: visited, though no document of
   * their own said what it loaded (not `reported`).
   */
  shown?: Iterable<string>;
  /**
   * Visited page (`pageKey`) → the files of the React components its
   * documents drew there (both versions, all along). A page missing here did not say what it drew.
   */
  drawn?: Map<string, Set<string>>;
  /**
   * Of `drawn`, the files a page's documents drew only in passing
   * snapshots (a hover — a state no route reaches, agent's `HoverStates`) or where nothing was compared. Missing — none.
   */
  passing?: Map<string, Set<string>>;
  /**
   * Of `drawn`, which components of the file (`MapFile.drew`): page → file → component → how. A file missing
   * here — which is not known: told before a page named them.
   */
  components?: NamedOnPages;
  /** The elements of each file the documents drew (`MapFile.elements`), the same way. */
  elements?: NamedOnPages;
  /** The components of a changed file that ran on none of the pages (`pageKey`): `MapFile.absent`. Missing — not known. */
  absentFrom?(path: string, pages: readonly string[]): string[];
  /** Every entry of the review (element, page, diverged, API, schema). */
  entries: Entry[];
  /**
   * Files whose changed lines are other than when a page last showed them (their `digest`): the
   * agent changed them again. Such a file is on no page opened, whatever the pages of the rounds before said of it, until a
   * page that shows it is visited on the commit under review (`fresh`).
   */
  changed?: ReadonlySet<string>;
  /** The pages (`pageKey`) visited on the commit under review. */
  fresh?: Iterable<string>;
  /**
   * Of the visited pages (`pageKey`), those one version reported and the other did not (yet) — not
   * open in both: no page of a server route counts by them.
   */
  oneSided?: Iterable<string>;
  /**
   * Visited page (`pageKey`) → the data requests each version made while it was on
   * screen («GET /api/books/42»), as the observer saw them (service.ts ties them to pages by time).
   */
  requested?: ReadonlyMap<string, Partial<Record<Side, readonly string[]>>>;
  /**
   * Of those, the ones whose answers were not read in full there («GET /api/books» → how much; `none` — no answer at all);
   * absent — none.
   */
  partly?: ReadonlyMap<
    string,
    Partial<Record<Side, ReadonlyMap<string, PartRead & { none?: true }>>>
  >;
  /** The endpoints a backend file defines, each with its handler's lines (routes.ts `endpointsOf`); absent — none known. */
  endpointsOf?(path: string): ReadonlyArray<{ endpoint: string; lines: [number, number] }>;
  /**
   * The endpoints of the backend service whose handlers use a file of it — a module
   * with no endpoint of its own, a data file one reads (routes.ts `endpointsUsing`); absent — none known.
   */
  endpointsUsing?(path: string): ReadonlyArray<{ endpoint: string; lines: [number, number] }>;
  /**
   * The exports of a changed module its edit can be run through (export-uses.ts); null — any of them,
   * absent — not asked: every page that imports the module counts.
   */
  exportsTouched?(path: string): readonly string[] | null;
  /** Text of a branch file (for endpoints defined in backend code); null if none. */
  readFile(path: string): string | null;
  /**
   * Each changed JS or TS file's two versions as they run (`versionsAt`, runs-as.ts), by its
   * path; a file not in it — its lines alone tell what is nothing; `UNREAD` — a version could not
   * be read: code.
   */
  ran?: ReadonlyMap<string, Versions>;
  /**
   * Where a changed file's edit stands (the keeper's `editAt`, edit-at.ts — link.ts is built into the
   * portal and parses nothing); null or absent — not told.
   */
  placeOf?(path: string): EditAt | null;
}

/** Page → file → what of the file a document drew there, by name → how. */
export type NamedOnPages = ReadonlyMap<string, ReadonlyMap<string, ReadonlyMap<string, HowDrawn>>>;

/** Of two drawings of one thing, the one that says more: what was compared, before what one version showed alone. */
export const drawnBetter = (a: HowDrawn | undefined, b: HowDrawn): HowDrawn =>
  a === "kept" || b === "passing" ? (a ?? b) : b;

/**
 * The place of the edit goes with a file no item of its own
 * showed — behind an action, or seen by its route (`by`). A file that gave an item is judged through it.
 */
function placed(at: FileGroup, place: EditAt | null | undefined): FileGroup {
  if (!place) return at;
  if (at.group === "behind-action" || (at.group === "seen" && at.by)) return { ...at, place };
  return at;
}

/**
 * A visited page as the web app that showed it — two apps both answer at «/», and what
 * one showed there says nothing of the other's page. `app` — its config service; null — not said
 * (a report without it, a map saved before apps were told): the page counts for every app.
 */
export const pageKey = (page: string, app: string | null): string =>
  app === null ? page : `${app}␟${page}`;

/** The app and the address of a `pageKey`. */
export function visitOf(key: string): { key: string; app: string | null; page: string } {
  const i = key.indexOf("␟");
  return i < 0
    ? { key, app: null, page: key }
    : { key, app: key.slice(0, i), page: key.slice(i + 1) };
}

/** A page of `seenIn` (null — any app) shows a file of `app` (null — of no web app: shared). */
export const showsApp = (app: string | null, seenIn: string | null) =>
  app === null || seenIn === null || app === seenIn;

/** The web app a file of `service` is code of: the service when it serves pages (`web`); null — none. */
export const webAppOf = (service: string | undefined, web: readonly string[]): string | null =>
  service !== undefined && web.includes(service) ? service : null;

/** A map file while it is placed: its changed lines, and the web app it is code of (null — none). */
type WorkFile = MapFile & { plus: string[]; minus: string[]; app: string | null };

/** The database's schema: migrations, Prisma, SQL — not a front-end `src/schema/*.ts`. */
const SCHEMA = /(^|\/)(migrations?|prisma)\/|\.sql$|(^|\/)schema\.(prisma|rb|sql)$/i;

/**
 * How many importers of one changed front file the map keeps, the nearest first.  * widest on a real project is 149 files (`src/lib/i18n/en.ts`, of 339 in its two apps), the demo's under
 * 10; on an app of `MAX_FILES` (graph.ts) one shared module could reach thousands, each a path in
 * every map the portal is sent. Past it the farthest are dropped: a component that many imports
 * away is left to the old rule (data/locate.ts, frontCode).
 */
export const MAX_REACHED_BY = 500;

/** The files whose imports reach `path`, with the imports on the way: breadth first, nearest first. */
function reachedBy(path: string, graph: ImportGraph): Record<string, number> {
  const out: Record<string, number> = {};
  const depth = new Map<string, number>([[path, 0]]);
  const queue = [path];
  for (let i = 0; i < queue.length; i++) {
    const f = queue[i] as string;
    const d = (depth.get(f) ?? 0) + 1;
    for (const up of graph.importers(f)) {
      if (depth.has(up)) continue;
      if (depth.size > MAX_REACHED_BY) return out;
      depth.set(up, d);
      out[up] = d;
      queue.push(up);
    }
  }
  return out;
}

/** The lines of `file` a route is written in: its own there, and those of the handlers it names. */
const linesIn = (r: RouteDef, file: string): Array<[number, number]> => [
  ...(r.definedIn === file ? [r.lines] : []),
  ...(r.handlers ?? []).filter((h) => h.file === file).map((h) => h.lines),
];

/**
 * Templates are «/a/:id»; a layout is «/prefix/*»; prefix «» or «/» is everywhere. A page's other addresses (`also`) stand after
 * every page's own. `from` — the files it starts at.
 */
function placesOf(
  path: string,
  start: DiffFile,
  v: LinkVersion,
  from: readonly string[] = [path],
): { routes: string[]; everywhere: boolean; linked: boolean; around: boolean } {
  const rendered = new Map<string, RouteDef[]>();
  const defined = new Map<string, RouteDef[]>();
  for (const r of v.routes) {
    if (r.api) continue;
    for (const f of [...r.files, ...(r.views ?? []).map((x) => x.file)])
      rendered.set(f, [...(rendered.get(f) ?? []), r]);
    for (const f of new Set([r.definedIn, ...(r.handlers ?? []).map((h) => h.file)]))
      defined.set(f, [...(defined.get(f) ?? []), r]);
  }
  const routes = new Set<string>();
  const also = new Set<string>();
  let everywhere = false;
  /** A layout on the way: any page it is around shows the file. */
  let around = false;
  const asPlace = (r: RouteDef) => {
    if (r.layout) {
      if (r.template === "" || r.template === "/") everywhere = true;
      else routes.add(`${r.template}/*`);
    } else {
      routes.add(r.template);
      for (const t of r.also ?? []) also.add(t);
    }
  };
  const seen = new Set<string>(from.includes(path) ? [] : [path]);
  const queue = [...from];
  while (queue.length) {
    const f = queue.shift() as string;
    if (seen.has(f)) continue;
    seen.add(f);
    const own = rendered.get(f);
    if (own) {
      for (const r of own) {
        asPlace(r);
        around ||= !!r.around?.includes(f);
      }
      continue;
    }
    const defs = defined.get(f);
    if (defs) {
      if (f === path) {
        // A changed route file: the routes whose definitions the change touched.
        const touched = defs.filter((r) =>
          linesIn(r, f).some(([from, to]) => start.hunks.some((h) => hunkOverlaps(h, from, to))),
        );
        // The innermost ones: the layout around a touched route is not touched itself.
        const inner = touched.filter(
          (r) =>
            !touched.some((o) => o !== r && o.lines[0] >= r.lines[0] && o.lines[1] <= r.lines[1]),
        );
        if (inner.length) for (const r of inner) asPlace(r);
        else everywhere = true;
      } else everywhere = true;
      continue;
    }
    const up = v.graph.importers(f);
    if (!up.length) {
      // An entry module (main.tsx) above the routes, or a file nothing imports.
      if (f !== path) everywhere = true;
      continue;
    }
    queue.push(...up);
  }
  return {
    routes: [...new Set([...[...routes].sort(), ...[...also].sort()])],
    everywhere,
    linked: everywhere || routes.size > 0,
    around,
  };
}

/** The keeper sees no screen: a template's address comes from the pages visited alone. */
const NO_LINKS = { base: [], branch: [] };

const fits = (f: Pick<MapFile, "routes" | "everywhere">, page: string) =>
  f.everywhere || f.routes.some((t) => matches(t, page));

/** Texts an item can be recognised by in changed lines. */
export function textsOf(e: Entry): string[] {
  const out = new Set<string>();
  const add = (s: string | undefined) => {
    const t = s?.trim();
    if (t && t.length >= 3) out.add(t);
  };
  for (const m of e.label.matchAll(/“([^”]+)”/g)) add(m[1]);
  if (isElement(e)) {
    const items = [e.item, ...(e.item.children ?? [])];
    for (const it of items) {
      for (const c of it.changes) {
        for (const v of [c.before, c.after]) {
          if (c.field === "class") for (const k of (v ?? "").split(/\s+/)) add(k);
          else add(v);
        }
      }
      for (const m of it.key.matchAll(/=([^\]\s]+)\]/g)) add(m[1]);
    }
  }
  return [...out];
}

function hintOf(file: DiffFile): { lines: string | null; hint: string | null } {
  const h = file.hunks.filter((x) => x.lines > 0);
  const first = h[0];
  const last = h[h.length - 1];
  let lines: string | null = null;
  if (first && last) {
    const end = last.start + last.lines - 1;
    lines = first.start === end ? `line ${first.start}` : `lines ${first.start}–${end}`;
  }
  let hint: string | null = null;
  for (const l of file.plus) {
    const m =
      />\s*([^<>{}]*[\p{L}][^<>{}]*?)\s*</u.exec(l)?.[1] ??
      shownString(l) ??
      // JSX text on a line of its own
      /^(\p{L}[^<>{}=();]*)$/u.exec(l)?.[1];
    if (m && !/^[./@]/.test(m)) {
      hint = m.trim();
      break;
    }
  }
  return { lines, hint };
}

/**
 * The first quoted string of a line that may be text on screen: not an operand of a comparison — the
 * word of a condition (`line.status === "paid"`) is the code's, not something the person sees.
 */
function shownString(line: string): string | undefined {
  for (const m of line.matchAll(/["'`]([^"'`]*\p{L}[^"'`]{2,})["'`]/gu)) {
    const at = m.index ?? 0;
    const before = line.slice(0, at);
    const after = line.slice(at + m[0].length);
    if (!COMPARED_BEFORE.test(before) && !COMPARED_AFTER.test(after)) return m[1];
  }
  return undefined;
}

/**
 * The change is in a component: a hunk inside a capitalised function (React's own rule for JSX). Hunks not named —
 * a module's top level (a route table, a constant), even of a `.tsx` — are no component. The agent's other half of «component» — the fibers it reads as drawn — is `compositeAbove`
 * (src/agent/react.ts: function and class components, by their source file).
 */
export function inComponent(f: Pick<DiffFile, "hunks">): boolean {
  return f.hunks.some((h) => h.scope !== undefined && /^\p{Lu}/u.test(h.scope));
}

/** Code that is no JSX file: a module of functions or data (`.ts`, `.js`, `.json`, their `m` / `c` kin). */
const MODULE_FILE = /\.(?:[cm]?[jt]s|json)$/;

/**
 * The file draws no element — a module of functions or data (`money.ts`), its change
 * in no component. It runs inside whatever draws it, on any data of the page: loaded on a page with nothing differing
 * proves nothing of it. A JSX file is not one, even changed only at its top level (a moved import path of a component).
 */
const moduleOfCode = (f: DiffFile): boolean => MODULE_FILE.test(f.path) && !inComponent(f);

/**
 * Of `files`, the one an element's place in the code is in: its component's file as the dev server serves it, by the
 * rule of the line its card names under «Code» (data/locate.ts `Locator.fileAt`, text/folders.ts `servedFile`). None —
 * no place known (`code` absent, or null: a production build), or a file the branch did not change.
 */
function codeFileOf<F extends MapFile>(e: Entry, files: readonly F[]): F | undefined {
  const code = isElement(e) ? e.code : undefined;
  return code ? servedFile(files, code.file) : undefined;
}

/** The map of the branch from what is known now; pure. */
export function linkFiles(input: LinkInput): BranchMap {
  const webDirs = input.web.map((s) => input.services[s] ?? ".");
  const backendServices = Object.entries(input.services).filter(([n]) => !input.web.includes(n));
  const shownKeys = [...new Set(input.shown ?? [])].filter((k) => !input.loaded.has(k)).sort();
  const visits = [...new Set([...input.loaded.keys(), ...shownKeys])].map(visitOf);
  /** The apps that showed `page`; null — none said which (any app). */
  const appsAt = (page: string): Set<string> | null => {
    const apps = visits.flatMap((v) => (v.page === page && v.app !== null ? [v.app] : []));
    return apps.length ? new Set(apps) : null;
  };
  /**
   * The apps an item's page is of — the app of the screen that found it; an item that does not say (saved
   * before items had one, a screen that did not say) — the apps that showed its page.
   */
  const appsOf = (e: Entry): Set<string> | null => {
    const app = webAppOf(e.app, input.web);
    return app ? new Set([app]) : appsAt(e.page);
  };
  const itemPages = input.entries.flatMap((e) =>
    isOffPage(e) ? [] : [{ page: e.page, apps: appsOf(e) }],
  );
  /**
   * Of the visited pages, those one version reported and the other did not (`oneSided`): not open in both — a page the
   * branch never drew (white on render: no report of it, `Snapshot.broken`) shows none of its files, base's report alone.
   */
  const oneSided = new Set(input.oneSided ?? []);
  /** The visited pages open in both versions that can show a file of `app`. */
  const openIn = (app: string | null) =>
    visits.filter((v) => showsApp(app, v.app) && !oneSided.has(v.key)).map((v) => v.page);
  /** The pages open in both versions that can show a file of `app`, and its items' pages, in the order they were first known. */
  const visitedBy = (app: string | null): string[] => [
    ...new Set([
      ...openIn(app),
      ...itemPages
        .filter((p) => app === null || p.apps === null || p.apps.has(app))
        .map((p) => p.page),
    ]),
  ];

  const fresh = [...(input.fresh ?? [])].map(visitOf);
  /**
   * A page visited on the commit under review shows the file: it is on that page, or — of a file on no page of its own — it
   * loaded it there. A dev server gives the first page every file of the app: what loaded a page's file shows it no more than
   * that.
   */
  const shownAnew = (f: WorkFile) =>
    fresh.some(
      (v) =>
        showsApp(f.app, v.app) &&
        (fits(f, v.page) || (!f.routes.length && !!input.loaded.get(v.key)?.has(f.path))),
    );

  /**
   * The addresses a file of handlers (`app.get("/x", …)`) was changed for, when every changed line is in one of them; [] — not
   * known: a line beside them serves any, and one at «/» of a router whose mount was not found may be at any address.
   */
  const handlesOnly = (d: DiffFile): string[] => {
    const own = input.endpointsOf?.(d.path) ?? [];
    const beside = (h: DiffFile["hunks"][number]) =>
      own.some((e) => hunkOverlaps(h, e.lines[0], e.lines[1])) &&
      !own.some((e) => h.start >= e.lines[0] && h.start + Math.max(h.lines, 1) - 1 <= e.lines[1]);
    if (!inHandlers(d, own) || d.hunks.some(beside)) return [];
    const at = own
      .filter((e) => d.hunks.some((h) => hunkOverlaps(h, e.lines[0], e.lines[1])))
      .map((e) => e.endpoint.replace(/^\S+ /, ""));
    return at.includes("/") ? [] : uniq(at);
  };

  const files: WorkFile[] = input.files.map((d) => {
    const v = d.status === "deleted" && input.base ? input.base : input.branch;
    const service = ownerOf(d.path, input.services);
    // The web app it is code of; null — none (a shared package, the server).
    const app = webAppOf(service, input.web);
    let layer: Layer;
    if (SCHEMA.test(d.path)) layer = "schema";
    else if (
      v.graph.nodes.has(d.path) ||
      v.graph.importers(d.path).length ||
      webDirs.some((w) => w !== "." && under(d.path, w)) ||
      // A view template a server's route renders is its page's code, and so is a page the graph does not read (`+page.svelte`).
      v.routes.some((r) => r.files.includes(d.path) || r.views?.some((x) => x.file === d.path))
    ) {
      layer = "web";
    } else if (backendServices.some(([, dir]) => under(d.path, dir))) layer = "backend";
    else layer = "other";
    const places =
      layer === "web" ? placesOf(d.path, d, v) : { routes: [], everywhere: false, linked: false };
    // Next API routes live in the web app but are backend.
    const placed = v.routes.filter((r) => r.api && r.files.includes(d.path)).map((r) => r.template);
    if (layer === "web" && placed.length) layer = "backend";
    const answers = placed.length || layer !== "backend" ? placed : handlesOnly(d);
    const loadedOn = [
      ...new Set(
        visits
          .filter((p) => showsApp(app, p.app) && input.loaded.get(p.key)?.has(d.path))
          .map((p) => p.page),
      ),
    ].sort();
    const rows = rowChangesOf(d);
    const reached = layer === "web" && d.status !== "deleted" ? reachedBy(d.path, v.graph) : {};
    return {
      ...d,
      app,
      layer,
      service,
      routes: places.routes,
      everywhere: places.everywhere,
      loadedOn,
      ...(Object.keys(reached).length ? { reachedBy: reached } : {}),
      ...(rows.length ? { rowChanges: rows } : {}),
      ...(answers.length ? { answers } : {}),
      entries: [],
      said: [],
      backend: [],
      roots: [],
      at: { group: "unlinked" },
    };
  });
  const web = files.filter((f) => f.layer === "web");

  // The pages compared in part, and the apps each is of.
  const partPages = input.entries.flatMap((e) =>
    e.kind === "uncompared" ? [{ page: e.page, apps: appsOf(e) }] : [],
  );

  // Items → files.
  for (const e of input.entries) {
    // A line of state, no item: that a page was compared in part (`inPart` below), or that the other version did not repeat what
    // was done on it, says nothing was seen of a file.
    if (isStateLine(e)) continue;
    // A data root names its place in the code — a server file it stands for: only a
    // verdict that names it (`judgedPlaces`); an unknown root's place is a guess, the file waits by its own place.
    if (e.kind === "data") {
      const at = new Set(judgedPlaces(e.root).map((c) => c.file));
      const own = judgedFile(e.root);
      for (const f of files) {
        if ((f.layer === "backend" || f.layer === "schema") && at.has(f.path)) {
          f.backend.push(e.uid);
        }
        // The file of the Root cause itself has this item, on any page or layer.
        if (f.path === own) {
          f.roots?.push(e.uid);
          if (f.layer === "web" || f.layer === "other") f.entries.push(e.uid);
        }
      }
    }
    if (e.kind === "schema") {
      for (const f of files) if (f.layer === "schema") f.backend.push(e.uid);
      continue;
    }
    // The test file the item is about is judged through the item (as a schema file is through its schema item),
    // whatever layer the file is in: nothing on a page shows it.
    if (e.kind === "test") {
      for (const f of files) if (f.path === e.file) f.backend.push(e.uid);
      continue;
    }
    if (isBackendEntry(e)) {
      // A request's item — at its endpoint; an action's (N+1) — at its requests' endpoints.
      const res = (isActionItem(e) ? (e.requests ?? []).map((r) => r.path) : [e.path]).map(
        endpointPattern,
      );
      for (const f of files) {
        if (f.layer !== "backend") continue;
        const text = input.readFile(f.path);
        if (text && res.some((re) => re.test(text))) f.backend.push(e.uid);
      }
      // A client file whose changed lines call the endpoint whose
      // answer changed its shape is the other half of that edit — judged through the item (counting.ts `rootsOf`).
      if (e.kind === "api-shape") {
        const call = clientCallPattern(e.path);
        for (const f of files) {
          if (f.layer !== "web") continue;
          const lines = [...(f.addedLines ?? []), ...(f.removedLines ?? [])];
          if (lines.some((l) => call.test(l.text))) f.adapts = [...(f.adapts ?? []), e.uid];
        }
      }
      continue;
    }
    const page = e.page;
    // Only files of the item's app (or of an app that showed the page): «/» of play is not «/» of web.
    const apps = appsOf(e);
    const ofItsApp = web.filter((f) => apps === null || f.app === null || apps.has(f.app));
    // The changed file the item's card names under
    // «Code» — the component that draws the element — has the item, whatever its lines say.
    const drew = codeFileOf(e, ofItsApp);
    if (drew && !drew.entries.includes(e.uid)) drew.entries.push(e.uid);
    const candidates = ofItsApp.filter(
      (f) =>
        (f.loadedOn.includes(page) || f.routes.length || f.everywhere) &&
        (fits(f, page) || (!f.routes.length && !f.everywhere && f.loadedOn.includes(page))),
    );
    if (!candidates.length) continue;
    const texts = textsOf(e);
    const words = texts.map(wholeWordRe);
    const said = candidates.filter((f) =>
      words.some((w) => [...f.plus, ...f.minus].some((l) => w.test(l))),
    );
    const specific = candidates.filter((f) => !f.everywhere);
    const credited = said.length ? said : specific.length ? specific : candidates;
    for (const f of credited) if (!f.entries.includes(e.uid)) f.entries.push(e.uid);
    for (const f of said) f.said.push(e.uid);
  }

  const words = screenWordsOf(files);
  /**
   * The files a server's route answers a page with, and the route's own
   * (`RouteDef.server`). A document of that route on screen shows them: it is no module that «draws nothing».
   */
  const servesPage = new Set(
    input.branch.routes
      .filter((r) => r.server)
      .flatMap((r) => [...r.files, r.definedIn, ...(r.handlers ?? []).map((h) => h.file)]),
  );
  // Every page template of the site; a catch-all has no page of its own to open.
  const isPage = (t: string) => t !== "*" && t !== "/*";
  const pages = uniq(
    input.branch.routes.filter((r) => !r.layout && !r.api).map((r) => r.template),
  ).filter(isPage);
  // The pages of a server's routes,
  // and those open in both versions.
  const pageRoutes = input.branch.routes.filter((r) => r.server && !r.layout && !r.api);
  const appOfRoute = (r: RouteDef) => webAppOf(ownerOf(r.definedIn, input.services), input.web);
  for (const f of files) {
    const visited = visitedBy(f.app);
    f.at = placed(groupOf(f, visited, input.branch.routes), input.placeOf?.(f.path));
    if (f.layer === "web") Object.assign(f, drewOf(f, visited));
  }
  const out = files.map(({ plus: _p, minus: _m, app: _a, ...f }) => f);
  /** A source of the app by the import graph; a built file of the worktree (`dist/`) is none. */
  const isAppSource = (path: string) =>
    [input.branch, input.base].some(
      (v) => v && (v.graph.nodes.has(path) || v.graph.importers(path).length > 0),
    );
  // A production build without source maps names no source: what its page did not load is not known.
  const isReported = (key: string) => [...(input.loaded.get(key) ?? [])].some(isAppSource);
  const visitedKeys = visits.map((v) => v.key).sort();
  const shown = visitedKeys.filter((k) => !isReported(k));
  return {
    files: out,
    // Each app's page (`pageKey`) — what play's document said of «/» is not web's (the login hint).
    reported: visitedKeys.filter(isReported),
    // Visited too: a page of the config's `routes` opened inside the app, or by a build that names no source, is viewed.
    ...(shown.length ? { shown } : {}),
    apps: Object.fromEntries(input.web.map((n) => [n, input.services[n] ?? "."])),
  };

  /**
   * Whether the documents of `pages` drew the component `f` — true when
   * one of them did; false when those that said what they drew did not; null — none said, or `f` is no
   * component (a module of functions runs inside whatever draws it). «Passing» —
   * every one that drew it did so only in passing snapshots (a hover): on no screen a route reaches.
   */
  function drawnOn(f: WorkFile, pages: string[]): boolean | "passing" | null {
    if (!inComponent(f)) return null;
    const known = visits.flatMap((v) => {
      const s = pages.includes(v.page) && showsApp(f.app, v.app) && input.drawn?.get(v.key);
      return s ? [{ key: v.key, drew: s }] : [];
    });
    if (!known.length) return null;
    const drew = known.filter((k) => k.drew.has(f.path));
    if (!drew.length) return false;
    // Drawn only in passing states on every one of them.
    return drew.every((k) => input.passing?.get(k.key)?.has(f.path)) ? "passing" : true;
  }

  /** The components and the elements of `f` drawn on the pages that show it (`MapFile.drew`, `elements`), and those not there. */
  function drewOf(
    f: WorkFile,
    visitedPages: string[],
  ): Pick<MapFile, "drew" | "elements" | "absent"> {
    const on =
      f.at.group === "behind-action"
        ? f.at.on
        : f.at.group === "seen" && !f.at.by
          ? visitedPages.filter((p) => f.loadedOn.includes(p) || fits(f, p))
          : [];
    const keys = visits.flatMap((v) =>
      on.includes(v.page) && showsApp(f.app, v.app) && input.drawn?.has(v.key) ? [v.key] : [],
    );
    if (!keys.length) return {};
    const drew: NonNullable<MapFile["drew"]> = {};
    const elements: NonNullable<MapFile["elements"]> = {};
    const add = (to: typeof drew, named: Iterable<[string, HowDrawn]>) => {
      for (const [name, how] of named) to[name] = drawnBetter(to[name], how);
    };
    for (const key of keys) {
      if (!input.drawn?.get(key)?.has(f.path)) continue;
      const how = input.passing?.get(key)?.has(f.path) ? "passing" : "kept";
      add(drew, input.components?.get(key)?.get(f.path) ?? [["", how]]);
      add(elements, input.elements?.get(key)?.get(f.path) ?? []);
    }
    const absent = input.absentFrom?.(f.path, keys) ?? [];
    return {
      drew,
      ...(absent.length ? { absent } : {}),
      ...(Object.keys(elements).length ? { elements } : {}),
    };
  }

  function groupOf(
    f: (typeof files)[number],
    visitedPages: string[],
    routes: RouteDef[],
  ): FileGroup {
    // A server or schema file is judged through the API, schema or data items that point to it;
    // with none, nothing on screen or in the answers shows it — it waits for a verdict of its own.
    const edit = readEdit(f, words, () => input.readFile(f.path), input.ran?.get(f.path));
    /**
     * Of the pages the file is on, those compared in part (the file is
     * what ties a page to the merge). Lines that touch nothing hold nothing wherever they are.
     */
    const inPart = (on: string[]): { inPart?: string[] } => {
      const parts =
        edit.touches === "nothing"
          ? []
          : on.filter((p) =>
              partPages.some(
                (e) => e.page === p && (f.app === null || e.apps === null || e.apps.has(f.app)),
              ),
            );
      return parts.length ? { inPart: parts } : {};
    };
    /** Changed again since a page showed it: not shown yet, at a page that showed it before. */
    const unseenAgain = (on: string[]): FileGroup | null =>
      !input.changed?.has(f.path) || shownAnew(f)
        ? null
        : {
            group: "unseen",
            open: on[0] ?? (f.everywhere ? "/" : null),
            template: f.everywhere ? null : (f.routes[0] ?? null),
          };
    const behind = (on: string[]): FileGroup => {
      const again = on.length && edit.touches !== "nothing" ? unseenAgain(on) : null;
      if (again) return again;
      const drawn = drawnOn(f, on);
      return {
        group: "behind-action",
        on,
        ...hintOf(f),
        ...(edit.text ? { hint: edit.text } : {}),
        ...(drawn === null
          ? {}
          : drawn === "passing"
            ? { drawn: true, passing: true as const }
            : { drawn }),
        ...(moduleOfCode(f) && !servesPage.has(f.path) ? { module: true as const } : {}),
        touches: edit.touches,
        ...(edit.change ? { change: edit.change } : {}),
        ...inPart(on),
      };
    };
    // No page and no item leads to it, and its lines say there is nothing to judge.
    const unlinked = (): FileGroup =>
      edit.touches === "nothing" ? behind([]) : { group: "unlinked" };
    if (f.layer === "schema" || f.layer === "backend") {
      if (f.backend.length) return { group: "backend" };
      // An API file — seen by the pages that requested its endpoints.
      const at = unlinked();
      return f.layer === "backend" && at.group === "unlinked" ? apiPlace(f) : at;
    }
    // A test file with an item of «tests of base» is judged through it, in any layer.
    if (f.backend.some((uid) => uid.startsWith(TEST_UID_PREFIX))) return { group: "backend" };
    const shared =
      f.layer !== "web" || f.status === "deleted" || edit.touches === "nothing"
        ? null
        : sharedOnSite(f, visitedPages);
    if (shared) return shared;
    if (f.entries.length) {
      // The truth check of the recheck: a module every page of a server uses gave an item on one page — the pages of it
      // never open say nothing yet; it waits for them (the shared module's count), not «seen» by that one item.
      const shared =
        f.status === "deleted" || edit.touches === "nothing"
          ? null
          : serverPage(f, visitedPages, inPart, true);
      if (shared?.group === "unseen") return shared;
      const on = visitedPages.filter((p) => f.loadedOn.includes(p) || fits(f, p));
      return unseenAgain(on) ?? { group: "seen", ...inPart(on) };
    }
    const server =
      f.status === "deleted" || edit.touches === "nothing"
        ? null
        : serverPage(f, visitedPages, inPart);
    if (server) return server;
    if (f.layer === "other") return f.loadedOn.length ? behind(f.loadedOn) : unlinked();
    if (f.routes.length && !f.everywhere) {
      const on = visitedPages.filter((p) => fits(f, p));
      if (on.length) return behind(on);
      const template = f.routes[0] ?? null;
      const seen = { pages: visitedPages, templates: routes.map((r) => r.template) };
      const open = template ? (addressesFor(template, NO_LINKS, seen)[0]?.path ?? null) : null;
      return { group: "unseen", open, template };
    }
    if (f.everywhere) {
      if (!visitedPages.length) return { group: "unseen", open: "/", template: null };
      return behind(f.loadedOn.length ? f.loadedOn : visitedPages);
    }
    return f.loadedOn.length ? behind(f.loadedOn) : unlinked();
  }

  /**
   * An API file of a backend service no item points to.
   * The endpoints its change is in (every one when the change is in none: then no page can show it) — seen when each was
   * requested, in both versions, on a page open in both (on the commit under review, if the file changed again since it
   * was seen), and answered in full there: of an answer cut at the limits the rest was not compared.
   * Till then «Unlinked», named by the endpoints left, and a page known to have requested one of them.
   */
  function apiPlace(f: WorkFile): FileGroup {
    const own = input.endpointsOf?.(f.path) ?? [];
    // After the recheck: a module of the service with no endpoint of its own (or a data file one reads) — the endpoints
    // whose handlers use it; its change runs in each of them.
    const using = own.length ? [] : (input.endpointsUsing?.(f.path) ?? []);
    const defined = own.length ? own : using;
    if (!defined.length) return { group: "unlinked" };
    const touched = own.length
      ? own.filter((e) => f.hunks.some((h) => hunkOverlaps(h, e.lines[0], e.lines[1])))
      : using;
    const named = uniq((touched.length ? touched : defined).map((e) => e.endpoint));
    const anew = new Set(fresh.map((v) => v.key));
    const heard = [...(input.requested ?? [])].map(([key, by]) => ({ visit: visitOf(key), by }));
    const asked = (by: Partial<Record<Side, readonly string[]>>, side: Side, e: string) =>
      (by[side] ?? []).some((r) => hits(e, r));
    const partly = (key: string, side: Side) => input.partly?.get(key)?.[side];
    /** A version asked `e` on the page `key`, and an answer came. */
    const answered = (key: string, side: Side, by: (typeof heard)[number]["by"], e: string) =>
      (by[side] ?? []).some((r) => hits(e, r) && !partly(key, side)?.get(r)?.none);
    /** The answer to `e` a version did not have in full on the page `key`; undefined — it had. */
    const partOf = (key: string, side: Side, e: string) =>
      [...(partly(key, side) ?? [])].find(([r, p]) => !p.none && hits(e, r))?.[1];
    /** The pages open in both versions on which both requested `e`, and what of its answer was not read there. */
    const requestedOn = (e: string) =>
      heard
        .filter(
          ({ visit, by }) =>
            !oneSided.has(visit.key) &&
            (!input.changed?.has(f.path) || anew.has(visit.key)) &&
            SIDES.every((side) => answered(visit.key, side, by, e)),
        )
        .map(({ visit }) => ({
          page: visit.page,
          part: partOf(visit.key, "base", e) ?? partOf(visit.key, "branch", e),
        }));
    const pages = new Map(named.map((e) => [e, touched.length ? requestedOn(e) : []]));
    const inFull = (e: string) => (pages.get(e) ?? []).filter((p) => !p.part);
    if (named.every((e) => inFull(e).length)) {
      const on = uniq(named.flatMap((e) => inFull(e).map((p) => p.page)));
      return { group: "seen", by: { kind: "endpoint", endpoints: named, pages: on } };
    }
    const waiting = named.filter((e) => !pages.get(e)?.length);
    const cutAnswers = named.flatMap((endpoint) => {
      const [first] = inFull(endpoint).length ? [] : (pages.get(endpoint) ?? []);
      const rows = first?.part?.rows;
      return first ? [{ endpoint, page: first.page, ...(rows ? { rows } : {}) }] : [];
    });
    const known = touched.length
      ? heard.find(({ by }) => waiting.some((e) => SIDES.some((side) => asked(by, side, e))))
      : undefined;
    return {
      group: "unlinked",
      ...(waiting.length ? { endpoints: waiting.slice(0, ENDPOINTS_SHOWN) } : {}),
      ...(known ? { open: known.visit.page } : {}),
      ...(cutAnswers.length ? { cutAnswers: cutAnswers.slice(0, ENDPOINTS_SHOWN) } : {}),
    };
  }

  /** Of the templates `left`, the next page to open: one with an address first (a param no page gave yet has none). */
  function nextPage(left: string[], visitedPages: string[]) {
    const seen = { pages: visitedPages, templates: input.branch.routes.map((r) => r.template) };
    const addressOf = (t: string) => addressesFor(t, NO_LINKS, seen)[0]?.path ?? null;
    const template = left.find((t) => addressOf(t) !== null) ?? left[0] ?? null;
    return { open: template === null ? null : addressOf(template), template };
  }

  /**
   * A file of the site that several page templates lead to is no more seen by
   * the items of one of them — an item on one page says nothing of the pages not opened (`lib/format.ts` seen after
   * `/items`, its change on `/items/:id` and `/admin` too). It waits for each of them, open in both versions, as a
   * shared module of a server does. The app's shell (`everywhere`) is not here: no page imports it, any page shows it.
   * Null — not such a file, or all of them are open.
   */
  function sharedOnSite(f: WorkFile, visitedPages: string[]): FileGroup | null {
    // A server's pages have a rule of their own (`serverPage`).
    if (pageRoutes.some((r) => showsApp(f.app, appOfRoute(r)))) return null;
    // The file that names the routes is no module its pages use: its edit is in the routes it touches.
    if (input.branch.routes.some((r) => r.definedIn === f.path && !r.files.includes(f.path)))
      return null;
    // Another address of the page the file is (`RouteDef.also`) is no page more.
    const again = new Set(
      input.branch.routes.flatMap((r) => (r.files.includes(f.path) ? (r.also ?? []) : [])),
    );
    const all = f.everywhere ? [] : f.routes.filter((t) => isPage(t) && !again.has(t));
    if (all.length < 2 || placesOf(f.path, f, input.branch).around) return null;
    // The pages that use what changed: those another export of the module is for have nothing of it to show. A file that is
    // a page itself shows it there, whoever else takes it.
    const isOwnPage = input.branch.routes.some((r) => r.files.includes(f.path));
    const touched = isOwnPage ? null : (input.exportsTouched?.(f.path) ?? null);
    const { graph } = input.branch;
    const users = touched
      ? graph
          .importers(f.path)
          .filter((up) =>
            graph.nodes
              .get(up)
              ?.imports.some(
                (e) => e.to === f.path && (!e.takes || e.takes.some((t) => touched.includes(t))),
              ),
          )
      : [];
    const routes = users.length
      ? placesOf(f.path, f, input.branch, users).routes.filter(isPage)
      : all;
    if (routes.length < 2) return null;
    const at = openIn(f.app);
    const isOpen = (t: string) =>
      at.some((p) => (t.endsWith("/*") ? matches(t, p) : routeOf([t, ...pages], p) === t));
    const open = routes.filter(isOpen);
    if (open.length === routes.length) return null;
    const left = routes.filter((t) => !isOpen(t));
    const every = pages.every((t) => routes.includes(t));
    return {
      group: "unseen",
      ...nextPage(left, visitedPages),
      served: { routes, open, every, pages },
    };
  }

  /**
   * README: «The file of a server's page counts as shown once a
   * page of its route is open»). A file that draws a server route's page — a view template its handler renders by name
   * (or one included into it), the route's own file with the change in its handler — is seen once a page of that route is
   * open in both versions. A module the handlers use is seen only when every route that uses it was open; till then it
   * says how many are («N of M pages open … open the rest», the next one its address). A page module named in the answer
   * (`c.html(Page())`) is not here: it waits by its lines, as the twin on a SPA. Null — not a file of a server's page.
   */
  function serverPage(
    f: WorkFile,
    visitedPages: string[],
    inPart: (on: string[]) => { inPart?: string[] },
    sharedOnly = false,
  ): FileGroup | null {
    const routes = pageRoutes.filter((r) => showsApp(f.app, appOfRoute(r)));
    if (!routes.length) return null;
    const open = openIn(f.app);
    // An address is a page of the route that serves it (`/notes/new` — not of `/notes/:id`).
    const serves = (t: string, p: string) =>
      routeOf([t, ...routes.map((r) => r.template)], p) === t;
    const isOpen = (t: string) => open.some((p) => serves(t, p));
    /** Seen by `by` once a page of one of `templates` is open (every one of them: `all`). */
    const place = (templates: string[], all: boolean, by: SeenBy): FileGroup => {
      const opened = templates.filter(isOpen);
      const ready = all ? opened.length === templates.length : opened.length > 0;
      // Changed again since it was seen: a page of it visited on the commit under review shows it anew.
      const anew =
        !input.changed?.has(f.path) ||
        fresh.some((v) => showsApp(f.app, v.app) && templates.some((t) => serves(t, v.page)));
      if (ready && anew) {
        const on = visitedPages.filter((p) => templates.some((t) => serves(t, p)));
        return { group: "seen", ...inPart(on), by };
      }
      const left = ready ? [] : templates.filter((t) => !isOpen(t));
      const served: ServedBy | undefined =
        by.kind === "shared" ? { routes: templates, open: opened, every: by.every } : undefined;
      return {
        group: "unseen",
        ...nextPage(left.length ? left : templates.slice(0, 1), visitedPages),
        ...(served ? { served } : {}),
      };
    };
    const views = routes.flatMap((r) =>
      (r.views ?? []).filter((v) => v.file === f.path).map((v) => ({ r, v })),
    );
    const first = views.find(({ r }) => isOpen(r.template)) ?? views[0];
    if (first && sharedOnly) return null;
    if (first) {
      const { r, v } = first;
      const by: SeenBy = { kind: "view", route: r.template, call: v.call, name: v.name };
      return place(uniq(views.map((x) => x.r.template)), false, by);
    }
    const written = routes.filter((r) => linesIn(r, f.path).length);
    const spans = written.flatMap((r) => linesIn(r, f.path).map((lines) => ({ lines })));
    const overlaps = (lines: [number, number]) =>
      f.hunks.some((h) => hunkOverlaps(h, lines[0], lines[1]));
    // A file of handlers alone, changed beside them: a module those routes use, as any other.
    const own = written.some((r) => r.definedIn === f.path);
    const inThem = spans.some((s) => overlaps(s.lines)) && inHandlers(f, spans);
    const defs = own || inThem ? written : [];
    // After the recheck: the file's other endpoints — a POST, a GET of JSON — no page opens by address.
    const others = defs.length
      ? (input.endpointsOf?.(f.path) ?? []).filter(
          (e) => !defs.some((r) => r.lines[0] === e.lines[0] && r.lines[1] === e.lines[1]),
        )
      : [];
    if (defs.length && sharedOnly) return null;
    if (defs.length) {
      const touched = defs.filter((r) => linesIn(r, f.path).some(overlaps));
      const asked = uniq(others.filter((e) => overlaps(e.lines)).map((e) => e.endpoint));
      // Each such route heard in both versions, on whatever page (on the commit under review, if changed again).
      const anew = new Set(fresh.map((v) => v.key));
      const heard = [...(input.requested ?? [])].filter(
        ([key]) => !input.changed?.has(f.path) || anew.has(key),
      );
      const heardIn = (e: string) =>
        SIDES.every((side) => heard.some(([, by]) => (by[side] ?? []).some((r) => hits(e, r))));
      if (!inHandlers(f, [...spans, ...others])) {
        // After the recheck, live: code outside the handlers changed too — any route of the file may run it.         // routes whose handlers changed are named; seen only when every route of the file was exercised in both versions.
        const pagesAll = uniq(defs.map((r) => r.template));
        const othersAll = uniq(others.map((e) => e.endpoint));
        const all = [...pagesAll.map((t) => `GET ${t}`), ...othersAll];
        const done = [
          ...pagesAll.filter(isOpen).map((t) => `GET ${t}`),
          ...othersAll.filter(heardIn),
        ];
        const changed = [...uniq(touched.map((r) => `GET ${r.template}`)), ...asked];
        if (done.length === all.length) {
          const by: SeenBy = {
            kind: "handler",
            routes: pagesAll,
            requests: othersAll,
            outside: true,
          };
          return { group: "seen", by };
        }
        const left = pagesAll.filter((t) => !isOpen(t));
        return {
          group: "unseen",
          ...nextPage(left, visitedPages),
          requests: { endpoints: all, done, changed, outside: true },
        };
      }
      if (!touched.length && !asked.length) return null;
      const templates = uniq(touched.map((r) => r.template));
      const by: SeenBy = {
        kind: "handler",
        routes: templates,
        ...(asked.length ? { requests: asked } : {}),
      };
      const pages = templates.length ? place(templates, true, by) : null;
      if (pages && pages.group !== "seen") return pages;
      if (!asked.length) return pages;
      const done = asked.filter(heardIn);
      if (done.length === asked.length) return pages ?? { group: "seen", by };
      return { group: "unseen", open: null, template: null, requests: { endpoints: asked, done } };
    }
    if (routes.some((r) => r.files.includes(f.path))) return null;
    const reach = new Set([f.path, ...Object.keys(f.reachedBy ?? {})]);
    const users = uniq(
      routes.filter((r) => r.uses?.some((u) => reach.has(u))).map((r) => r.template),
    );
    if (!users.length) return null;
    const every = uniq(routes.map((r) => r.template)).length === users.length;
    return place(users, true, { kind: "shared", routes: users, every });
  }
}

const uniq = (xs: string[]): string[] => [...new Set(xs)];

/** A line that only imports: an edit of it changes no handler. */
const IMPORT_LINE = /^(?:import\b|export\b.*\bfrom\b|(?:const|let|var)\b.*=\s*require\()/;

/**
 * Every change of the file is in the handlers of its routes (`defs`), or in its imports: the file of a route whose
 * handler changed. A change elsewhere (a helper, the app's setup) may be any page's: the file is not one page's.
 */
function inHandlers(f: DiffFile, defs: ReadonlyArray<{ lines: [number, number] }>): boolean {
  const lines = [...(f.addedLines ?? []), ...(f.removedLines ?? [])];
  return f.hunks.every((h) => {
    if (defs.some((r) => hunkOverlaps(h, r.lines[0], r.lines[1]))) return true;
    const end = h.start + Math.max(h.lines, 1) - 1;
    const own = lines.filter((l) => l.line >= h.start && l.line <= end);
    return own.length > 0 && own.every((l) => !l.text || IMPORT_LINE.test(l.text));
  });
}

/** At most this many endpoints name a file. */
const ENDPOINTS_SHOWN = 6;

const SIDES = ["base", "branch"] as const;

/** `/api/projects/:id/tasks` as it can be written in backend code (`:id`, `{id}`, `[id]`, `<id>`). */
function endpointPattern(template: string): RegExp {
  const segs = template
    .split("/")
    .filter(Boolean)
    .map((s) => (s.startsWith(":") ? "(?::\\w+|\\{\\w+\\}|\\[\\w+\\]|<\\w+>)" : escapeRe(s)));
  // Code often drops a mount prefix: «/api» in front is optional.
  const body = segs.join("/");
  const withoutApi = body.replace(/^api\//, "");
  return new RegExp(`["'\`](?:/api)?/(?:${body}|${withoutApi})["'\`]`);
}

/** Where to look for an item: the changed files it was credited to. */
export function filesOfEntries(map: BranchMap): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const f of map.files) {
    for (const uid of [...f.entries, ...f.backend]) out.set(uid, [...(out.get(uid) ?? []), f.path]);
  }
  return out;
}
