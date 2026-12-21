// Which addresses are records of a template, and where their links are found. Pure.
import { matches, routeOf } from "../branchmap/templates.js";
import { ownAddress, pathname } from "../text/address.js";
import type { Instance } from "./types.js";

const segsOf = (t: string): string[] => t.split("/").filter(Boolean);
const isParam = (seg: string): boolean => seg.startsWith(":") || seg.includes("*");
/** Where the last parameter of an address stands; -1 — it has none. */
const lastParam = (segs: readonly string[]): number =>
  segs.reduce((at, s, i) => (isParam(s) ? i : at), -1);

export const hasParam = (template: string): boolean => segsOf(template).some(isParam);

/** What the records of a template are called in its address: «projects» of `/projects/:id/report`. */
export function nounOf(template: string): string | undefined {
  const segs = segsOf(template);
  const at = lastParam(segs);
  const before = at > 0 ? segs[at - 1] : undefined;
  return before && !isParam(before) ? before : undefined;
}

/**
 * Words of an address that does something as it is opened — signs out, deletes, confirms. The versions share the person's
 * cookies and their data: Twinfork opens no such page by itself.
 */
const ACTS =
  /^(?:(?:log|sign)[-_]?(?:out|off)|delete|remove|destroy|unsubscribe|cancel|confirm|verify|accept|decline|reject|approve|reset|revoke|disable|ban)(?:[-_].*)?$/i;

export function acts(address: string): boolean {
  const query = new URLSearchParams(address.slice(pathname(address).length).replace(/#.*$/s, ""));
  return [...segsOf(pathname(address)), ...[...query].flat()].some((w) => ACTS.test(w));
}

/** An address without what no page is told by: the fragment. Null — it is of another origin. */
export const addressOf = (path: string): string | null =>
  ownAddress(path)?.replace(/#.*$/s, "") ?? null;

/**
 * The record of `template` an address is, or leads to: its own page, or — where the template goes on past its last parameter
 * in plain words (`/projects/:id/report`) — the same record's (`/projects/p-1` → `/projects/p-1/report`). Null — none.
 */
export function recordAt(
  template: string,
  address: string,
  templates: readonly string[],
): string | null {
  const own = routeOf(templates, address);
  const path = pathname(address);
  if (own === template) return path;
  const t = segsOf(template);
  const last = lastParam(t);
  if (last < 0 || last === t.length - 1 || t.some((s) => s.includes("*"))) return null;
  const a = segsOf(path);
  if (a.length <= last) return null;
  // The address has to be a record's itself: «new» of `/projects/new` is a page, not a project.
  if (!own || !isParam(segsOf(own)[last] ?? "")) return null;
  const head = `/${a.slice(0, last + 1).join("/")}`;
  return matches(`/${t.slice(0, last + 1).join("/")}`, head)
    ? `${head}/${t.slice(last + 1).join("/")}`
    : null;
}

/**
 * Pages that may link to records of `template`, the nearest first: the addresses above it (`/projects`, then `/`), those of
 * the app without a parameter that are known (linked or opened), a record of the template above (`/projects/p-1` for its
 * tasks), and more pages of a list already read (the same path, another query). None that acts as it opens.
 */
export function listPages(
  template: string,
  known: readonly Instance[],
  templates: readonly string[],
  read: ReadonlySet<string>,
): string[] {
  const t = segsOf(template);
  const first = t.findIndex(isParam);
  const last = lastParam(t);
  const plain = templates.filter((x) => !hasParam(x));
  const above = Array.from({ length: first + 1 }, (_, i) => `/${t.slice(0, first - i).join("/")}`);
  const addresses = known.map((k) => k.path);
  const readPaths = new Set([...read].map(pathname));
  const inside = (a: string): boolean => {
    const own = routeOf(templates, a);
    return (
      !!own &&
      own !== template &&
      segsOf(own).length <= last &&
      hasParam(own) &&
      matches(`/${t.slice(0, segsOf(own).length).join("/")}`, a)
    );
  };
  const out = [
    // An address of the app the code names, or the app's start.
    ...above.filter((a) => a === "/" || plain.includes(a)),
    ...addresses.filter((a) => readPaths.has(pathname(a)) && /\?/.test(a)),
    ...addresses.filter(inside).map(pathname),
    ...addresses.filter((a) => plain.includes(routeOf(templates, a) ?? "")).map(pathname),
  ];
  return [...new Set(out)].filter((a) => !read.has(a) && !acts(a));
}

/**
 * Of `all`, the one not `seen` that stands farthest from every one seen: the first, the last, the middle… Neighbours in a list
 * are alike (the newest, the drafts), so twenty of two hundred are taken from the whole of it.
 */
export function farthest<T>(all: readonly T[], seen: (item: T) => boolean): T | undefined {
  const at = all.flatMap((x, i) => (seen(x) ? [i] : []));
  let best: { item: T; gap: number } | undefined;
  all.forEach((item, i) => {
    const gap = Math.min(Number.POSITIVE_INFINITY, ...at.map((j) => Math.abs(i - j)));
    if (gap > 0 && (!best || gap > best.gap)) best = { item, gap };
  });
  return best?.item;
}

/** States of one page an address says: its tabs, its views (`?tab=summary`) — not a list's next page, its order or a search. */
const NO_STATE =
  /^(?:page|p|per_?page|offset|cursor|limit|after|before|sort|order|dir|q|query|search|s)$/i;
/** States of a record opened at most: each is one more page in both versions. */
const STATES = 3;

/** The states records of the template are linked to in («?tab=summary»), the most linked first. */
export function statesOf(
  template: string,
  known: readonly Instance[],
  templates: readonly string[],
): string[] {
  const times = new Map<string, number>();
  for (const { path } of known) {
    const query = path.slice(pathname(path).length);
    if (!query || query === "?" || routeOf(templates, path) !== template) continue;
    if ([...new URLSearchParams(query).keys()].some((k) => NO_STATE.test(k))) continue;
    times.set(query, (times.get(query) ?? 0) + 1);
  }
  return [...times]
    .sort(([, a], [, b]) => b - a)
    .slice(0, STATES)
    .map(([q]) => q);
}
