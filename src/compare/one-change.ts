// An element's item is one per change in the
// code — the code that draws the element and the change itself (its kind, its element) — its pages inside. One module
// for that rule: what keys an item over pages (`ItemKeys`), its pages (`pagesOf`, `joinPages`),
// when two entries are one change (`changeAcross` for the page on screen, `joinSame` for entries found apart), what a
// page's React facts change (`recode`). Pure: the list (`EntryList`) calls it and keeps the selection and the lens on
// what it gives; the session is the adapter of `ItemKeys`; the review joins two items by `joinPages`.
import { matches } from "../branchmap/templates.js";
import type { MapFile } from "../branchmap/types.js";
import { isPackageFile } from "../data/locate.js";
import type { FrontFacts, WrittenPlace } from "../data/types.js";
import { type OnePage, resultOf, wordsOf } from "../review/signature.js";
import { SIDES, type Side } from "../types.js";
import { type AnchorIndex, anchorKey } from "./anchor.js";
import type { ElementEntry, Entry, Visit } from "./list.js";
import type { DiffItem, ItemKind } from "./types.js";

/** The kind of an element's item (a diff item's): changed, added, removed, moved, reworked. */
export const isElementKind = (kind: string): boolean =>
  kind === "changed" ||
  kind === "added" ||
  kind === "removed" ||
  kind === "moved" ||
  kind === "resized" ||
  kind === "shifted" ||
  kind === "reworked";

export const isElement = (e: Entry): e is ElementEntry => isElementKind(e.kind);

/**
 * The code of a diff item's element as the React facts of its snapshot say it — known, null (none: a
 * production build, no React, outside every component), or undefined (the facts of that snapshot not come yet).
 */
export type CodeOf = (item: DiffItem) => ElementCode | null | undefined;

/**
 * What keys an element's item — the code that draws it (`codeOf`), and without one the route template its
 * page fits (`routeOf`: «/projects/:id»; null — none known: the page itself, as before).
 */
export interface ItemKeys {
  codeOf: CodeOf;
  routeOf: (page: string) => string | null;
}

/**
 * The route template a page fits (`/projects/:id`), as the branch map's files know the app's routes; null —
 * none known (no map yet, no route of a changed file fits). The session keys an element without code by it, the panel
 * says it and finds the route's other pages by it.
 */
export function routeOfPage(
  page: string,
  files: readonly Pick<MapFile, "routes">[],
): string | null {
  for (const f of files) {
    const t = f.routes.find((r) => !r.includes("*") && matches(r, page));
    if (t) return t;
  }
  return null;
}

/** The code that draws an element (`ElementEntry.code`). */
export interface ElementCode {
  /** As the dev server serves it: «/src/components/ExpenseForm.tsx». */
  file: string;
  /** The line its component's body starts at (1-based). */
  line: number;
  /** The component: «ExpenseForm». */
  name: string;
  /**
   * By what of the component's own markup the element is on the page, in each version that has it: null — not told there; none for
   * one that has it — its page has not said yet. Absent — saved before it was asked.
   */
  by?: Partial<Record<Side, DrawnBy | null>>;
  /** The element's own code is not the branch's: the component stands inside the block one version alone has (`codeInside`). */
  inside?: true;
}

/** The way from a component down to an element it draws: what of its markup leads there, as the page tells it. */
export interface DrawnBy {
  /** The components on the way, the one the element is nearest to first: `<ArticleGrid>` of a page, for a picture in it. */
  via: string[];
  /** The markup of the component's file nearest around the element (the column from 0): its own, or of what it stands in. */
  at?: { line: number; column?: number };
}

/**
 * the code that draws snapshot node `node`, as a page's React facts tell it — up the tree from
 * the component that owns the node (`owner`, `comps[].parent`), past a package's (react-router's <Link>, a prebundled
 * dependency: its file says nothing of the branch), to the nearest component whose file the branch changed (`changed`,
 * by the path the dev server serves it at), else the nearest of the project's own (an unchanged UI kit's button keys
 * by the form the branch changed around it, not by every button of the kit); null — no component of the project above
 * it (the item is its route's).
 */
export function codeOfNode(
  front: Pick<FrontFacts, "comps" | "owner">,
  node: number,
  changed: (served: string) => boolean,
): ElementCode | null {
  let own: ElementCode | null = null;
  const seen = new Set<number>();
  for (let c = front.owner[node] ?? -1; c >= 0 && !seen.has(c); c = front.comps[c]?.parent ?? -1) {
    seen.add(c);
    const comp = front.comps[c];
    if (!comp?.src || isPackageFile(comp.src.file)) continue;
    const code = { file: comp.src.file, line: comp.src.line, name: comp.name };
    if (changed(code.file)) return code;
    own ??= code;
  }
  return own;
}

/** A version's page as its elements' code is read: what React says of it, and which node stands in which. */
export interface PageRead {
  front: Pick<FrontFacts, "comps" | "owner" | "places">;
  nodes: ReadonlyArray<{ parent: number }>;
}

/**
 * The changed component inside the block at `node`: of those that stand in no other changed one, what draws the most of it — the
 * first on the page of equal ones —, and the node it begins at; null — none.
 */
function codeInside(
  { front, nodes }: PageRead,
  node: number,
  changed: (served: string) => boolean,
): { code: ElementCode; at: number } | null {
  const found = new Map<number, { code: ElementCode; at: number; drawn: number }>();
  /** Of a node inside: the found component it is in. In preorder a parent is met first, and past the block a node's is before it. */
  const inOf = new Map<number, number | undefined>([[node, undefined]]);
  const own = new Map<number, ElementCode | null>();
  for (let n = node + 1; n < nodes.length; n++) {
    const parent = nodes[n]?.parent ?? -1;
    if (parent < node) break;
    let at = inOf.get(parent);
    const owner = front.owner[n] ?? -1;
    if (at === undefined && owner >= 0) {
      let code = own.get(owner);
      if (code === undefined) {
        code = codeOfNode(front, n, changed);
        if (code && !changed(code.file)) code = null;
        own.set(owner, code);
      }
      if (code) {
        at = n;
        found.set(n, { code, at: n, drawn: 0 });
      }
    }
    inOf.set(n, at);
    const of = at === undefined ? undefined : found.get(at);
    if (of) of.drawn++;
  }
  let most: { code: ElementCode; at: number; drawn: number } | null = null;
  for (const f of found.values()) if (!most || f.drawn > most.drawn) most = f;
  return most;
}

/**
 * The code of an item's element (`codeOfNode`), of the branch first, with the way down to it in each version that has it. A block
 * one version alone has may be put on the page by a file the branch left alone, and drawn inside by one it wrote: that one is its code.
 */
export function codeOfElement(
  item: Pick<DiffItem, Side>,
  pages: Record<Side, PageRead | null>,
  changed: (served: string) => boolean,
): ElementCode | null {
  const side: Side = item.branch !== undefined ? "branch" : "base";
  const [node, page] = [item[side], pages[side]];
  if (node === undefined || !page) return null;
  const code = codeOfNode(page.front, node, changed);
  const other: Side = side === "branch" ? "base" : "branch";
  if (item[other] === undefined && !(code && changed(code.file))) {
    const inner = codeInside(page, node, changed);
    if (inner) {
      const way = drawnBy(page.front, page.nodes, inner.at, inner.code);
      return { ...inner.code, by: { [side]: way }, inside: true };
    }
  }
  if (!code) return null;
  const by: NonNullable<ElementCode["by"]> = {};
  for (const at of SIDES) {
    const [there, read] = [item[at], pages[at]];
    if (there !== undefined && read) by[at] = drawnBy(read.front, read.nodes, there, code);
  }
  return { ...code, by };
}

/**
 * By what of the markup of `code` the page has the element `node` (`DrawnBy`); null — `code` does not draw it there. A Server
 * Component leaves no place of its own tag on the page, only its name on the way: both are told, the code says the rest
 * (src/branchmap/beside.ts).
 */
export function drawnBy(
  front: Pick<FrontFacts, "comps" | "owner" | "places">,
  parents: ReadonlyArray<{ parent: number }>,
  node: number,
  code: Pick<ElementCode, "file" | "name">,
): DrawnBy | null {
  const via: string[] = [];
  let c = front.owner[node] ?? -1;
  for (let comp = front.comps[c]; ; comp = front.comps[c]) {
    // None left, or a loop of parents.
    if (!comp || via.length > front.comps.length) return null;
    if (comp.name === code.name && comp.src?.file === code.file) break;
    via.push(comp.name);
    c = comp.parent;
  }
  const written = writtenIn(front.places, code.file);
  for (let n = node, steps = 0; n >= 0 && steps <= parents.length; steps++) {
    const at = written.get(n);
    if (at) return { via, at };
    n = parents[n]?.parent ?? -1;
  }
  return { via };
}

type Written = ReadonlyMap<number, NonNullable<DrawnBy["at"]>>;
/** The list asks of each of its elements, of a page of thousands: the places of a snapshot are read once a file. */
const WRITTEN = new WeakMap<readonly WrittenPlace[], Map<string, Written>>();

/** Which tag of `file` begins at each node of the page; of several, the inner one: it is written after the outer. */
function writtenIn(places: readonly WrittenPlace[] | undefined, file: string): Written {
  if (!places) return new Map();
  const files = WRITTEN.get(places) ?? new Map<string, Written>();
  WRITTEN.set(places, files);
  const known = files.get(file);
  if (known) return known;
  const out = new Map<number, NonNullable<DrawnBy["at"]>>();
  for (const { line, column, nodes, file: of } of places) {
    if (of !== file) continue;
    const at = { line, ...(column === undefined ? {} : { column }) };
    for (const n of nodes) {
      const had = out.get(n);
      if (!had || line > had.line || (line === had.line && (column ?? 0) > (had.column ?? 0)))
        out.set(n, at);
    }
  }
  files.set(file, out);
  return out;
}

/** One page an element's change was seen on, and what it showed there. */
export interface PageResult {
  /** Path + search, as `page`. */
  page: string;
  /** The item's name and «before → after» there. */
  label: string;
  detail: string;
  /** What an accept of it there stands on (`resultOf`, review/signature.ts). */
  content: string;
  /**
   * The same without an added block's content (`wordsOf`) — what «differs by page» compares; absent — `content` is it
   * (no block content, or a result saved before).
   */
  words?: string;
  /**
   * The last round the page was seen in, as the review keeps it (the keeper stamps
   * the page on screen, review/store.ts); absent — the item's `seenIn`. «To recheck» goes once every page has the
   * going round. The list never sets it; the format is the same version.
   */
  seenIn?: number;
}

/** The same code: one file and one component (its line moves with any edit above it — not part of what it is). */
export const sameCode = (a: ElementCode | null | undefined, b: ElementCode | null | undefined) =>
  !!a && !!b && a.file === b.file && a.name === b.name;

/** What an element shows on `page` — its name, «before → after» and what an accept of it there stands on. */
export function pageResult(page: string, s: OnePage): PageResult {
  const content = resultOf(s);
  const words = wordsOf(s);
  return {
    page,
    label: s.label,
    detail: s.detail,
    content,
    ...(words !== content ? { words } : {}),
  };
}

/** The pages an element was seen on — `on`, or the one page of an entry that has none. */
export function pagesOf(e: ElementEntry): PageResult[] {
  return e.on ?? [pageResult(e.page, e)];
}

/**
 * The pages of `a`, then those of `b` it does not have — a page both have keeps `b`'s result when `b` is
 * newer (`fresh`), else `a`'s. One rule for the list joining two entries of one change and the review joining two
 * items (review/join.ts).
 */
export function joinPages(a: ElementEntry, b: ElementEntry, fresh = false): PageResult[] {
  const out = pagesOf(a).map((p) => (fresh ? (pagesOf(b).find((q) => q.page === p.page) ?? p) : p));
  for (const p of pagesOf(b)) if (!out.some((q) => q.page === p.page)) out.push(p);
  return out;
}

/**
 * The change shows otherwise on another page (h1 → the project's name): «differs by page». Its words, not
 * an added block's content: the accept stands on that
 * content, the rows by page say nothing of it.
 */
export const differsByPage = (e: ElementEntry): boolean =>
  new Set(pagesOf(e).map((p) => p.words ?? p.content)).size > 1;

/**
 * An element without its place on screen (`shown`, `unsure` — this tab's); `live` as given. Off screen it reads as the page it names (`page`) — that page's name and «before → after», not those
 * of the last page it was on screen on.
 */
export function asleep(e: ElementEntry, live = false): ElementEntry {
  const { shown: _s, unsure: _u, ...rest } = e;
  return { ...named(rest), live };
}

/** The result of the page an element's item names (`page`) among its pages; undefined — one page, no `on`. */
export const namedPage = (e: ElementEntry): PageResult | undefined =>
  e.on?.find((p) => p.page === e.page);

/** The entry with the name and «before → after» of the page it names. */
function named<T extends ElementEntry>(e: T): T {
  const p = namedPage(e);
  return p && (p.label !== e.label || p.detail !== e.detail)
    ? { ...e, label: p.label, detail: p.detail }
    : e;
}

/**
 * the entry with these pages (its own, `page`, among them), read as its own page. One left —
 * of one page again: no `on`, unless its diff item is of another page (it was last on screen there) — then the page's
 * result stays in `on`, what an accept of it stands on (review/signature.ts).
 */
export function withPages(e: ElementEntry, pages: PageResult[]): ElementEntry {
  const { on: _on, ...rest } = e;
  const own = pages.find((p) => p.page === e.page);
  const one = own ? { ...rest, label: own.label, detail: own.detail } : rest;
  return pages.length > 1 || (own && resultOf(one) !== own.content) ? { ...one, on: pages } : one;
}

/**
 * Found on the page as it opens (no dialog, no step inside it). Only such changes are one over pages: a
 * change in a dialog or after a click keeps its page — its way there is that page's steps (the header's «Settings»
 * dialog found by a scenario from «/» is not reached by the person's clicks on a project page).
 */
export const asOpens = (e: { state: string | null; signature: string }): boolean =>
  e.state === null && e.signature === "";

/** One of the pages it was seen on (beside where it was found) is `page`. */
export const seenOnPage = (e: ElementEntry, page: string): boolean =>
  !!e.on?.some((p) => p.page === page);

/**
 * The diff item with a `part` on each change inside — the id a
 * mark on that change is said by. Made as an item's uid is (its kind and its element's anchor, the version that has it,
 * base first), without the page: the same change on another page of the item, or in a later round, is the same part —
 * unlike `DiffItem.id` (`nodeKey#n`). Two changes of one element that would share one are told apart by their order.
 */
export function withParts(item: DiffItem, index: Record<Side, AnchorIndex>): DiffItem {
  if (!item.children?.length) return item;
  const seen = new Map<string, number>();
  const children = item.children.map((c) => {
    const i = c.base ?? c.branch;
    if (i === undefined) return c;
    const side: Side = c.base !== undefined ? "base" : "branch";
    const id = `${c.kind}␟${anchorKey(index[side].anchorOf(i))}`;
    const n = (seen.get(id) ?? 0) + 1;
    seen.set(id, n);
    return { ...c, part: n > 1 ? `${id}␟${n}` : id };
  });
  return { ...item, children };
}

/** The anchor key its uid was made of (the version that has it, base first); none — an entry with no anchor. */
const firstKey = (e: ElementEntry): string | null => {
  const a = e.anchor.base ?? e.anchor.branch;
  return a && Object.keys(a).length ? anchorKey(a) : null;
};

/** What one change over pages is told by: where it was seen (a page as it opens), its element and kind, its app, its code. */
export interface Change {
  page: string;
  state: string | null;
  signature: string;
  kind: ItemKind;
  /** Its anchor key (the version that has it, base first); null — none. */
  anchor: string | null;
  /** Absent — any app's (a screen that did not say, an entry saved before entries had it). */
  app?: string;
  /** Known, none (null — the route instead), or not known yet (undefined). */
  code: ElementCode | null | undefined;
}

/** An entry as one change over pages is told by. */
const changeOf = (e: ElementEntry): Change => ({
  page: e.page,
  state: e.state,
  signature: e.signature,
  kind: e.kind,
  anchor: firstKey(e),
  app: e.app,
  code: e.code,
});

/**
 * Change `a` is change `b`, seen on another page. Both on a page
 * as it opens, the same element and kind, apps that do not differ, the same code (one file, one component) — with no
 * line of code, the same route. `a`'s code not known yet while `b`'s is: a guess (`unsure`), its facts confirm it or
 * not. The page on screen (`changeAcross`), its facts (`recode`) and entries found apart (`joinSame`) ask here.
 */
export function oneChange(a: Change, b: Change, keys: ItemKeys): "same" | "guess" | false {
  if (!asOpens(a) || !asOpens(b) || a.kind !== b.kind) return false;
  if (a.anchor === null || a.anchor !== b.anchor) return false;
  if (a.app && b.app && a.app !== b.app) return false;
  if (a.code === undefined) return b.code ? "guess" : false;
  if (a.code) return sameCode(a.code, b.code) ? "same" : false;
  const route = keys.routeOf(a.page);
  return b.code === null && route !== null && route === keys.routeOf(b.page) ? "same" : false;
}

/**
 * The entry, found on another page (or seen there: a page of its own `on`), whose change the element
 * on screen is (`oneChange`); none — undefined. `taken` — entries the visit already gave an element to.
 */
export function changeAcross(
  entries: readonly Entry[],
  at: Change,
  keyed: ItemKeys,
  taken: (uid: string) => boolean,
): ElementEntry | undefined {
  return entries.find(
    (e): e is ElementEntry =>
      isElement(e) && !taken(e.uid) && oneChange(at, changeOf(e), keyed) !== false,
  );
}

/** The pages with `r` in: its page's result replaced, or one more page. */
export function upsertPage(pages: PageResult[], r: PageResult): PageResult[] {
  return pages.some((p) => p.page === r.page)
    ? pages.map((p) => (p.page === r.page ? r : p))
    : [...pages, r];
}

/** The same code to the line (or both none): nothing new to take. */
const sameLine = (a: ElementCode | null | undefined, b: ElementCode | null): boolean =>
  a === b ||
  (!!a &&
    !!b &&
    sameCode(a, b) &&
    a.line === b.line &&
    JSON.stringify(a.by) === JSON.stringify(b.by));

/**
 * `from` joined into `into` — `into`'s identity and way there, the pages of both (the live one's result is
 * the newer), the place on screen and the diff item of the one that is live. Gone only if both are.
 */
export function joinEntries(into: ElementEntry, from: ElementEntry): ElementEntry {
  const live = from.live && !into.live ? from : into;
  const { gone: _g, shown: _s, unsure: _u, namedKey: _k, ...base } = into;
  const gone = into.gone && from.gone;
  // The item of the live one; the key of the page `into` names stays for the group when that item is another page's.
  const namedKey =
    live === from && from.page !== into.page ? (into.namedKey ?? into.item.key) : into.namedKey;
  return {
    ...base,
    kind: live.kind,
    label: live.label,
    detail: live.detail,
    anchor: live.anchor,
    keys: live.keys,
    item: live.item,
    live: into.live || from.live,
    code: live.code ?? into.code ?? from.code ?? null,
    on: joinPages(into, from, live === from),
    ...(namedKey !== undefined ? { namedKey } : {}),
    ...(live.shown
      ? { shown: live.shown }
      : live === from
        ? { shown: { page: from.page, state: from.state } }
        : {}),
    ...(gone ? { gone: true as const } : {}),
  };
}

/** Entries joined into another: in the order they joined, each `from` → the one it joined. */
export type Moved = Array<[from: string, into: string]>;

/** An entry `joinSame` may join: an element whose code is known and confirmed. */
const known = (e: Entry): e is ElementEntry => isElement(e) && !e.unsure && e.code !== undefined;

/**
 * Entries found apart that are one change in the code (`oneChange`, both known) become one: the later
 * joins the earlier (its pages, the live one's place on screen). `moved` says which joined which, for the review and
 * the selection.
 */
export function joinSame(
  entries: readonly Entry[],
  keys: ItemKeys,
): { entries: Entry[]; moved: Moved } {
  const out: Entry[] = [];
  const moved: Moved = [];
  // A step's consequence (`afterStep`) is a decision of its own — the element as it read after the step — never
  // joined with the element's item, nor it with another.
  const joins = (e: Entry): e is ElementEntry => known(e) && !e.afterStep;
  for (const e of entries) {
    const at = joins(e)
      ? out.findIndex((o) => joins(o) && oneChange(changeOf(e), changeOf(o), keys) === "same")
      : -1;
    const into = out[at] as ElementEntry | undefined;
    if (!into) {
      out.push(e);
      continue;
    }
    const from = e as ElementEntry;
    out[at] = joinEntries(into, from);
    moved.push([from.uid, into.uid]);
  }
  return { entries: out, moved };
}

/** One version redrew its page and has not told of it yet: till then the element stands there where it stood. */
export function withWay(
  code: ElementCode,
  had: ElementCode | null | undefined,
  item: Pick<DiffItem, Side>,
): ElementCode {
  if (!sameCode(code, had)) return code;
  const by: NonNullable<ElementCode["by"]> = {};
  for (const s of SIDES)
    if (item[s] !== undefined) {
      const way = code.by?.[s] === undefined ? had?.by?.[s] : code.by[s];
      if (way !== undefined) by[s] = way;
    }
  return { ...code, by };
}

/**
 * The React facts of the snapshots on screen came — the code of the live elements is known now, and each
 * takes it. One joined to the item of another page by its element and change alone (`unsure`) stays there when the
 * code is that item's; else its change here is an entry of its own, found here now (`split`: the item's uid → that
 * entry's, for the selection on it to go with what is on screen). `visit` — the state on screen.
 */
export function recode(
  entries: readonly Entry[],
  keys: ItemKeys,
  visit: Visit | null,
): { entries: Entry[]; split: Record<string, string> } {
  const out: Entry[] = [];
  const own: ElementEntry[] = [];
  const split: Record<string, string> = {};
  for (const e of entries) {
    const now = isElement(e) && e.live ? keys.codeOf(e.item) : undefined;
    const code = isElement(e) && now ? withWay(now, e.code, e.item) : now;
    if (!isElement(e) || code === undefined) {
      out.push(e);
      continue;
    }
    if (!e.unsure) {
      out.push(sameLine(e.code, code) ? e : { ...e, code });
      continue;
    }
    const { unsure: _u, ...confirmed } = e;
    const page = e.shown?.page ?? e.page;
    if (oneChange({ ...changeOf(e), page, code }, changeOf(e), keys) === "same") {
      out.push({ ...confirmed, code });
      continue;
    }
    // Other code than the item's: the change here is an item of its own, found here now.
    out.push(
      withPages(
        asleep(e),
        pagesOf(e).filter((p) => p.page !== page),
      ),
    );
    const mine = foundHere(confirmed, page, code, visit);
    own.push(mine);
    split[e.uid] = mine.uid;
  }
  return { entries: [...out, ...own], split };
}

/** What `recode` took out of another page's item — its own entry, found on `page` by this visit. */
function foundHere(
  e: ElementEntry,
  page: string,
  code: ElementCode | null,
  visit: Visit | null,
): ElementEntry {
  const { on: _on, shown: _s, ...rest } = e;
  const first = firstKey(e) ?? e.item.key;
  const way = visit && visit.page === page ? visit : null;
  return {
    ...rest,
    uid: `${page}␟${e.kind}␟${first}`,
    page,
    state: e.shown?.state ?? null,
    route: way?.route ?? null,
    signature: way?.signature ?? "",
    code,
    live: true,
  };
}
