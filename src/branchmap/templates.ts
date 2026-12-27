// Route templates and real addresses, without the source readers of routes.ts: what the portal
// (a browser bundle) needs too — whether an address fits a template, and the addresses a template
// has among the pages visited and the links on screen.
import { ownAddress, pathname } from "../text/address.js";
import { escapeRe } from "../text/regex.js";
import type { MapFile } from "./types.js";

/** The address matches the template: `/projects/abc` ~ `/projects/:id`. */
export function matches(template: string, address: string): boolean {
  return paramsOf(template, address) !== null;
}

/** Every address a page answers at: its own, and the others its server gives it out by (`RouteDef.also`). */
export const addressesOf = (page: { template: string; also?: readonly string[] }): string[] => [
  page.template,
  ...(page.also ?? []),
];

/** A parameter as code writes it: `[id]`, `[...rest]`, `{id}`, `<id>` — `:id`, `:rest*`. */
const step = (seg: string) =>
  !/^[[{<]/.test(seg)
    ? seg
    : seg
        .replace(
          /^\[{1,2}(\.\.\.)?([^\]]+)\]{1,2}/,
          (_, rest, name) => `:${name}${rest ? "*" : ""}`,
        )
        .replace(/^(?:\{([^}]+)\}|<([^>]+)>)/, (_, a, b) => `:${a ?? b}`);
const segsOf = (t: string) => t.split("/").filter(Boolean).map(step);
const literal = (seg: string) => !seg.startsWith(":") && !seg.includes("*");
/** How close a template is: a literal step before a param, a param before «the rest» — the smaller, the closer. */
const rankOf = (t: readonly string[]) =>
  t.map((seg) => (literal(seg) ? "0" : seg.includes("*") ? "2" : "1")).join("");

/**
 * The route of `templates` that serves `address`: of those it fits, the one with a
 * literal segment where another has a param (`/notes/new` before `/notes/:id`) — and none where a param would take the
 * literal a sibling route is named by (`/notes/new/edit` is no page of `/notes/:id/edit`: «new» is a route, not a note).
 * Null — none serves it.
 */
export function routeOf(templates: readonly string[], address: string): string | null {
  const a = stepsOf(address);
  const named = (t: string[], i: number) =>
    templates.some((o) => {
      const s = segsOf(o);
      return literal(s[i] ?? ":") && s[i] === a[i] && t.slice(0, i).every((x, k) => x === s[k]);
    });
  const fit = templates
    .filter((t) => matches(t, address))
    .map(segsOf)
    .filter((t) => t.every((seg, i) => literal(seg) || seg.includes("*") || !named(t, i)));
  const best = fit.sort((x, y) => (rankOf(x) < rankOf(y) ? -1 : rankOf(x) > rankOf(y) ? 1 : 0))[0];
  return best ? `/${best.join("/")}` : null;
}

/** An address's steps, as it is: what stands in brackets there is a value. */
const stepsOf = (address: string) => pathname(address).split("/").filter(Boolean);

/** A step's value; one no browser could decode («100%») — as it is. */
function decoded(seg: string): string {
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg;
  }
}

/** Template params taken from an address, or null if it does not match. */
export function paramsOf(template: string, address: string): Record<string, string> | null {
  const t = segsOf(template);
  const a = stepsOf(address);
  const out: Record<string, string> = {};
  let at = 0;
  for (const [i, seg] of t.entries()) {
    if (seg.endsWith("*")) {
      // «The rest» — up to what the template asks for after it.
      const end = a.length - (t.length - i - 1);
      if (end < at) return null;
      if (seg.startsWith(":")) out[seg.slice(1, -1)] = a.slice(at, end).join("/");
      at = end;
      continue;
    }
    const v = a[at++];
    if (v === undefined) return null;
    if (seg.startsWith(":")) out[seg.slice(1)] = decoded(v);
    else if (seg !== v) return null;
  }
  return at === a.length ? out : null;
}

/** «GET /books/:id» as the server may be asked for it: code often drops the mount prefix, `app.use("/api", router)`. */
function mountsOf(path: string): string[] {
  return /^\/api(?:\/|$)/.test(path) ? [path] : [path, `/api${path === "/" ? "" : path}`];
}

/** The path of `endpoint` that `request` fits, as written or with its mount prefix; null — neither, or another method. */
function asked(endpoint: string, request: string): string | null {
  const [method, written = ""] = endpoint.split(" ");
  const [by, path = ""] = request.split(" ");
  return (method === by && mountsOf(written).find((t) => matches(t, path))) || null;
}

/** «GET /api/books/:id» is hit by the request «GET /api/books/42» — the method, and the path with its mount prefix or without. */
export const hits = (endpoint: string, request: string): boolean =>
  asked(endpoint, request) !== null;

/**
 * Of `handlers` those that answer `request`: the closest it hits — `/api/*` beside «/books/:id» takes no book, and one
 * written with the prefix is before one without it.
 */
export function answering<T extends { method: string; path: string }>(
  handlers: readonly T[],
  request: string,
): T[] {
  const hit = handlers.flatMap((handler) => {
    const path = asked(`${handler.method} ${handler.path}`, request);
    if (path === null) return [];
    return [{ handler, rank: `${rankOf(segsOf(path))}${path === handler.path ? "0" : "1"}` }];
  });
  const best = hit.map((h) => h.rank).sort()[0];
  return hit.filter((h) => h.rank === best).map((h) => h.handler);
}

/** A link a page shows: its own-origin address (path + search) and what it says. */
export interface ScreenLink {
  path: string;
  text: string;
}

/**
 * A real address for a template, with params taken from addresses already visited (by any of the
 * app's `templates` that fits one — a template sharing the prefix up to the param); null when a
 * param is unknown.
 */
export function fill(template: string, visited: string[], templates: string[]): string | null {
  const segs = segsOf(template);
  const known: Record<string, string> = {};
  // A page's params come from the route that serves it — `/notes/new` is a page of its own route, «new» is no
  // `:id` (`routeOf`).
  for (const v of visited) {
    const t = routeOf(templates, v);
    const p = t === null ? null : paramsOf(t, v);
    if (p) Object.assign(known, p);
  }
  const out: string[] = [];
  for (const seg of segs) {
    if (seg === "*") return null;
    if (!seg.startsWith(":")) {
      out.push(seg);
      continue;
    }
    const v = known[seg.replace(/^:|\*$/g, "")];
    if (v === undefined) return null;
    out.push(encodeURIComponent(v).replace(/%2F/g, "/"));
  }
  return `/${out.join("/")}`;
}

/** A tab a page shows (`role="tab"`): what it says, and whether it is the one selected (`aria-selected`). */
export interface ScreenTab {
  label: string;
  selected: boolean;
}

/**
 * The way to another state of a page: the page's own link to it (`?tab=summary`),
 * or a tab of the page to press — a `role="tab"` button.
 */
export type StateWay =
  | { kind: "link"; path: string; text: string }
  | { kind: "tab"; label: string };

/** What a page in front shows of itself and what the person saw before it — where its other states are read. */
export interface PageScreen {
  /** Each version's own links now, the branch's first where both count. */
  links: { base: ScreenLink[]; branch: ScreenLink[] };
  /** Each version's tabs now. */
  tabs: { base: ScreenTab[]; branch: ScreenTab[] };
  /** The links seen on the earlier pages of this screen too: the route's other pages are known by them. */
  seen: ScreenLink[];
}

/** Another state of a page: the ways there, and the route's other pages the same way leads to. */
export interface OtherState {
  /**
   * One link (the page's first to another state of it), or each tab not selected — the person picks, Twinfork
   * does not guess on which one the component is.
   */
  ways: StateWay[];
  /**
   * The route's other pages the person saw links to, in that state: at the link's `?…`, or the page itself with
   * the tab to press there. Only for a single way — with several, which one there is not known.
   */
  also: string[];
}

/**
 * Where a component loaded on the
 * page `here` but not drawn there can be — another state of this very page. First the page's own link (the
 * branch's first) to the same path with another `?…`, not one of `skip` (states opened already, where it was not
 * drawn either); else each tab of the page not selected (the branch's first, each label once). The route's
 * (`template`; null — none: no other pages) other pages are those the person saw links to (`seen`, earlier pages
 * included, and the page's own); they are offered in the same state when there is one way. Null — no way. Pure.
 */
export function otherState(
  here: string,
  template: string | null,
  screen: PageScreen,
  skip: readonly string[],
): OtherState | null {
  const at = pathname(here);
  const { links, tabs, seen } = screen;
  const link = [...links.branch, ...links.base].find((l) => {
    const a = ownAddress(l.path);
    return a !== null && a !== here && pathname(a) === at && !skip.includes(a);
  });
  const address = link ? (ownAddress(link.path) ?? link.path) : null;
  const labels = [...tabs.branch, ...tabs.base].flatMap((t) =>
    t.selected || !t.label.trim() ? [] : [t.label.trim()],
  );
  const ways: StateWay[] =
    link && address
      ? [{ kind: "link", path: address, text: link.text.trim() }]
      : [...new Set(labels)].map((label) => ({ kind: "tab", label }));
  if (!ways.length) return null;
  const query = address ? address.slice(at.length) : "";
  // A page's links to its own path are its states («Expenses»), not other pages.
  const own = [...links.branch, ...links.base].filter((l) => pathname(l.path) !== at);
  const also =
    ways.length === 1 && template !== null
      ? routePages(template, [...seen, ...own])
          .filter((p) => p !== at)
          .map((p) => `${p}${query}`)
      : [];
  return { ways, also };
}

/** The paths of `template`'s pages among `links` (own ones that say something), in their order, each once. */
function routePages(template: string, links: readonly ScreenLink[]): string[] {
  const pages = new Set<string>();
  for (const l of links) {
    const a = ownAddress(l.path);
    if (a && l.text.trim() && matches(template, a)) pages.add(pathname(a));
  }
  return [...pages];
}

/**
 * The pages of the route of
 * `page` the person saw links to (`seen`) — the same page of another entity, in `page`'s state (its `?…`), `page`
 * among them. The route is the template of `file` (the file of a Root cause's place in the code) that `page` fits,
 * as the card of a file takes it; none — no pages: a file above every route, a layout's «/prefix/*» (a page under it
 * is not the same page), no template that fits. Pure: «Seen on» guesses by them.
 */
export function samePages(
  file: Pick<MapFile, "routes" | "everywhere">,
  page: string,
  seen: readonly ScreenLink[],
): string[] {
  if (file.everywhere) return [];
  const template = file.routes.find((t) => !t.includes("*") && matches(t, page));
  if (!template) return [];
  const query = (ownAddress(page) ?? page).slice(pathname(page).length);
  return routePages(template, seen).map((p) => `${p}${query}`);
}

/**
 * A file loaded on the page in front (`here`) whose component the page did not draw — the ways to the
 * page's other state where it may be, and the route template of `here`; null — not such a file, a file above every
 * route (the layout's dialog is on every page: no state of one page holds it), or no way (the card says what it said
 * before). Pure: the card of the branch map draws it.
 */
export function elsewhereOf(
  file: Pick<MapFile, "at" | "routes" | "everywhere">,
  here: string,
  screen: PageScreen,
): (OtherState & { template: string | null }) | null {
  const at = file.at;
  if (at.group !== "behind-action" || at.drawn !== false || !at.on.includes(here)) return null;
  if (file.everywhere) return null;
  const template = file.routes.find((t) => matches(t, here)) ?? null;
  const there = otherState(here, template, screen, at.on);
  return there && { ...there, template };
}

/** The pages already visited and the app's route templates their params are read by. */
export interface Visited {
  pages: string[];
  templates: string[];
}

/**
 * Where a route template's pages can be opened — the one source of these addresses, for the keeper
 * (the pages visited) and the screen (the links shown now). First the template
 * filled from the pages visited (a layout's «/prefix/*» by its prefix), then the links the template
 * matches (`:param` — any one segment): those both versions link to first, then the branch's, then
 * base's, in the order of the page; each address once, with what a link to it says. Pure.
 */
export function addressesFor(
  template: string,
  links: { base: ScreenLink[]; branch: ScreenLink[] },
  visited?: Visited,
): ScreenLink[] {
  const filled = visited && fill(template.replace(/\/\*$/, ""), visited.pages, visited.templates);
  // With the app's routes known, a link is the template's when that route serves it (`routeOf`) — a link to
  // `/notes/new` is none of `/notes/:id`. A layout («/prefix/*») is around its routes: any of them.
  const known = visited?.templates.includes(template) && !template.includes("*");
  const servedBy = (path: string) => !known || routeOf(visited?.templates ?? [], path) === template;
  const fitting = (ls: ScreenLink[]) =>
    ls.flatMap((l) => {
      const path = l.path.split("#")[0] ?? "";
      const own = path.startsWith("/") && !path.startsWith("//");
      return own && matches(template, path) && servedBy(path)
        ? [{ path, text: l.text.trim() }]
        : [];
    });
  const base = fitting(links.base);
  const branch = fitting(links.branch);
  // What a link says: the branch's words first, base's when the branch's link says nothing.
  const text = new Map<string, string>();
  for (const l of [...branch, ...base]) if (!text.get(l.path)) text.set(l.path, l.text);
  const inBase = new Set(base.map((l) => l.path));
  const order = [
    ...(filled ? [filled] : []),
    ...[...branch.filter((l) => inBase.has(l.path)), ...branch, ...base].map((l) => l.path),
  ];
  return [...new Set(order)].map((path) => ({ path, text: text.get(path) ?? "" }));
}

/**
 * `/api/projects/:id/expenses` as a client calls it: a parameter is a template's `${…}`, a `:name`, or a value of its own
 * (`/api/projects/proj-1/expenses`). Only a whole path: a prefix of it (`/api/projects/:id`) is another endpoint.
 */
export function clientCallPattern(template: string): RegExp {
  const segs = template
    .split("/")
    .filter(Boolean)
    .map((s) => (s.startsWith(":") ? "(?:\\$\\{[^}]*\\}|:\\w+|[\\w.~%-]+)" : escapeRe(s)));
  return new RegExp(`/${segs.join("/")}(?![\\w/-])`);
}
