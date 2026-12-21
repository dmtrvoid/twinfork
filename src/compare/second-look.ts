// A value base itself says differently when its page is opened again is
// noise, whatever it looks like: no new form of id, so a real change cannot pass for one by its looks. The evidence is one
// more open of base in a frame nobody sees (`LOOK_FRAME`, src/agent/second-look.ts): a place of an item that differs between
// the page as it showed the item and that open says nothing of the branch. Each place is judged once for its page: a clock
// that ticks stays noise on its next snapshot, a place the open did not move stays a difference of the branch.
//
// What makes the two opens comparable is kept here and in the caller:
// - only the page as an address opens it: what waits for an open is what the caller saw at rest, no state steps led to;
// - only what stands on both opens and differs there: an element one of them has is its moment, not a value of it;
// - the open stands as long as the page on screen had when what it judges came, or it would say «still loading» of a page
//   that has drawn since (`need`), and what came later than an open can reach (`LOOK_MAX_MS`) is judged by nothing;
// - what it judges is the item as first seen, with the very snapshot its nodes are of: a value that flickers has gone by
//   the time the open answers, and comes back.
// One open can come out the same by chance. A word that stays is a real edit at the first such answer; a number or a time can
// fall on the same value, and what went away by itself is no edit at all: those are asked again, a few times, soon, the item
// on the list meanwhile.
// A value that moved is noise only if what the branch says there is what base could say (src/text/value-frame.ts): an edit
// next to a noisy token, or in place of it, stays an item. Whether a noisy value is shown or held is the caller's.
// A leaf of the session: no DOM, no timers, the session's clock.
import { TIME_MARK } from "../text/normalize.js";
import { LOOK_MAX_MS } from "../text/rules.js";
import { fitsFrame } from "../text/value-frame.js";
import { diffSnapshots } from "./diff.js";
import type { Snapshot } from "./protocol.js";
import type { DiffItem, FieldChange } from "./types.js";

/** A page is opened again at most this many times. */
const LOOKS_PER_PAGE = 3;
/** Another open goes only this soon after what waits for it came: a page that takes long to open pays for one. */
const LOOK_AGAIN_WITHIN_MS = 3000;
/** How old a page can have been when what is judged came: an open has to stand as long, and be left with some of its time. */
const LOOK_REACH_MS = LOOK_MAX_MS - 500;
/** Pages remembered. */
const PAGES_KEPT = 50;

/** The frame out now: base's `page`; `n` — a new frame for each open. */
export interface LookFrame {
  page: string;
  n: number;
}

/** A value base said differently on another open, as what is shown of it needs it. */
export interface PageNoise {
  /** The item of the diff it was (`DiffItem.id`). */
  id: string;
  label: string;
  /** The text of the element (""), or the name of what else differs. */
  what: string;
  /** Base on screen, base on the other open, the branch. */
  first: string;
  again: string;
  branch: string;
  /** The element, in the snapshots on screen. */
  nodes: { base?: number; branch?: number };
  /**
   * `itself` — not another open: the value changes on the page with no step, in both versions (src/compare/self-change.ts);
   * `branchAgain` — another value the branch showed by itself. Absent — base said it differently on another open.
   */
  kind?: "itself";
  branchAgain?: string;
}

/** A place of an element: what differs there (`DiffItem.changes`), or that it went among its neighbours. */
const placeOf = (c: FieldChange): string => `${c.field}␟${c.name ?? ""}`;
const MOVED = "moved";

/** A place of an item or of one element: what a verdict and an open's words are kept by. */
export const placeKey = (owner: string | number, place: string): string => `${owner}␟${place}`;

/** One element and one place an item says differ, with base's and the branch's values there (a move has none). */
export interface Place {
  node: number;
  place: string;
  change?: FieldChange;
  before?: string;
  after?: string;
}

/** Every element and place an item says differ; null — it says what no value can be: an element only one version has. */
export function placesOf(it: DiffItem): Place[] | null {
  if (it.kind === "added" || it.kind === "removed") return null;
  const nodes = it.repeat?.base ?? (it.base === undefined ? [] : [it.base]);
  const out: Place[] = [];
  nodes.forEach((node, row) => {
    if (it.kind === "moved") out.push({ node, place: MOVED });
    for (const change of it.changes) {
      // The tail of a long text says a piece around its first difference, not what stands at the place.
      const values = it.repeat?.values?.[row];
      const tail = change.name === "tail";
      const before = tail ? undefined : (values?.before ?? change.before);
      const after = tail ? undefined : (values?.after ?? change.after);
      out.push({
        node,
        place: placeOf(change),
        change,
        ...(before === undefined ? {} : { before }),
        ...(after === undefined ? {} : { after }),
      });
    }
  });
  for (const child of it.children ?? []) {
    const inner = placesOf(child);
    if (!inner) return null;
    out.push(...inner);
  }
  return out;
}

/** The block's row of an item: its place `shown` says the values; `extra` — what the source of the noise adds. */
export function noiseRow(
  it: DiffItem,
  shown: Place | undefined,
  extra: Pick<PageNoise, "again"> & Partial<PageNoise>,
): PageNoise {
  const c = shown?.change;
  return {
    id: it.id,
    label: it.label,
    what: c && c.field !== "text" ? (c.name ?? c.field) : "",
    first: c?.before ?? "",
    branch: c?.after ?? "",
    nodes: {
      ...(it.base === undefined ? {} : { base: it.base }),
      ...(it.branch === undefined ? {} : { branch: it.branch }),
    },
    ...extra,
  };
}

/** What the other open said differently from `base`, element by element; null — not one page with it. */
export function differences(base: Snapshot, look: Snapshot): Map<string, string> | null {
  if (look.path !== base.path) return null;
  const diff = diffSnapshots(base, look);
  if (diff.state !== "normal") return null;
  const out = new Map<string, string>();
  const walk = (it: DiffItem) => {
    if (it.kind === "added" || it.kind === "removed") return;
    const nodes = it.repeat?.base ?? (it.base === undefined ? [] : [it.base]);
    nodes.forEach((node, row) => {
      if (it.kind === "moved") out.set(placeKey(node, MOVED), "");
      for (const c of it.changes)
        out.set(placeKey(node, placeOf(c)), it.repeat?.values?.[row]?.after ?? c.after ?? "");
    });
    for (const child of it.children ?? []) walk(child);
  };
  for (const it of diff.items) walk(it);
  return out;
}

/** The item says a number or a time: another open can fall on the same one by chance. */
const mayFallTheSame = (it: DiffItem): boolean =>
  [it, ...(it.children ?? [])].some((x) =>
    x.changes.some((c) =>
      [c.before, c.after].some((v) => !!v && (/\d/.test(v) || v.includes(TIME_MARK))),
    ),
  );

interface Looked {
  /** Item and place → what the other open said there; null — no value of base's: the same, or not of its form, for good. */
  judged: Map<string, string | null>;
  /**
   * Item and place → what base said there so far, on screen and on each open that moved it. No element in the key: a node
   * means something for one snapshot only, and this is read on every one of them (`noisy`).
   */
  said: Map<string, string[]>;
  tries: number;
  /** Since when something of the page waits to be judged while an open could go; null — nothing. */
  since: number | null;
  /** Item → how old the page was when it first came: one that went and came back has not come later for it. */
  came: Map<string, number>;
}

/** What base said at the place now includes these. */
function hear(p: Looked, key: string, values: readonly (string | undefined)[]) {
  const seen = p.said.get(key) ?? [];
  for (const v of values) if (v !== undefined && !seen.includes(v)) seen.push(v);
  p.said.set(key, seen);
}

/**
 * The branch's value at a place is one base could say (`fitsFrame`): a real edit next to the noise, or in place of it, is no
 * noise, whenever it comes. Base's value on screen is one it said too. A place with no value to read (the tail of a long
 * text): no telling, no noise. A move has none by nature.
 */
function keepsForm(p: Looked, key: string, at: Place): boolean {
  return fitsSaid(p.said.get(key) ?? [], at);
}

/** `keepsForm` against what base said at the place on any page. */
function fitsSaid(said: readonly string[], { place, before, after }: Place): boolean {
  if (place === MOVED) return true;
  if (before === undefined || after === undefined) return false;
  return fitsFrame(after, [before, ...said]);
}

interface Out extends LookFrame {
  at: number;
  /** How old the page on screen was when what waits came: the open is not done before it stood as long. */
  need: number;
  got: Snapshot | null;
  wrote: boolean;
  /** What it judges: each item as first seen waiting, with the snapshot its nodes are of. */
  seen: Map<string, { base: Snapshot; item: DiffItem }>;
}

export class SecondLook {
  private pages = new Map<string, Looked>();
  /**
   * Item and place → what base said there, on any page where an open moved it: the same element at the same place on
   * another page (a footer's render time) is noise there too, before that page's own open — or without one. What that
   * page's own open says comes first.
   */
  private everywhere = new Map<string, string[]>();
  private out: Out | null = null;
  private serial = 0;
  /**
   * Base's page on screen: where, since when it shows it, when it showed it last — and when the same document last showed the
   * page before it.
   */
  private here: { path: string; since: number; last: number; left?: number } | null = null;

  constructor(private readonly now: () => number) {}

  /** Base's new snapshot; null — a new document, its page begins anew. */
  saw(snapshot: Snapshot | null) {
    if (!snapshot) {
      this.here = null;
      return;
    }
    const now = this.now();
    if (this.here?.path === snapshot.path) this.here.last = now;
    else {
      const left = this.here?.last;
      this.here = {
        path: snapshot.path,
        since: now,
        last: now,
        ...(left === undefined ? {} : { left }),
      };
    }
  }

  /**
   * What the document asked before this was asked by a page it has left since (a site that changes its pages without a load);
   * 0 — the page on screen is the one it opened with.
   */
  openedAfter(): number {
    return this.here?.left ?? 0;
  }

  private page(path: string): Looked {
    let p = this.pages.get(path);
    if (!p) {
      p = { judged: new Map(), said: new Map(), tries: 0, since: null, came: new Map() };
      this.pages.set(path, p);
      for (const old of this.pages.keys()) {
        if (this.pages.size <= PAGES_KEPT) break;
        if (old !== path) this.pages.delete(old);
      }
    }
    return p;
  }

  /** The frame that should be out now. */
  get frame(): LookFrame | null {
    const o = this.out;
    return o && { page: o.page, n: o.n };
  }

  /** How old the page on screen is now. */
  private age(path: string): number {
    return this.here?.path === path ? this.now() - this.here.since : 0;
  }

  /** Of `items`, those base says differently on another open, as far as one said so. */
  noisy(base: Snapshot, items: readonly DiffItem[], keep: (it: DiffItem) => boolean): PageNoise[] {
    const p = this.pages.get(base.path);
    if (!p?.judged.size && !this.everywhere.size) return [];
    const out: PageNoise[] = [];
    for (const it of items) {
      const places = placesOf(it);
      if (!places?.length || keep(it)) continue;
      const stands = (at: Place) => {
        const key = placeKey(it.id, at.place);
        const own = p?.judged.get(key);
        if (own !== undefined) return own !== null && !!p && keepsForm(p, key, at);
        const said = this.everywhere.get(key);
        return !!said && fitsSaid(said, at);
      };
      if (!places.every(stands)) continue;
      const shown = places.find(({ change }) => change) ?? places[0];
      const key = shown && placeKey(it.id, shown.place);
      const again = key ? (p?.judged.get(key) ?? this.everywhere.get(key)?.at(-1)) : undefined;
      out.push(noiseRow(it, shown, { again: again ?? "" }));
    }
    return out;
  }

  /**
   * What is still to be judged waits for the first open only: the page is not read as the branch's until one said what it
   * shows. Another open goes behind the items: a number that fell on the same value is an item for that moment.
   */
  waits(path: string): boolean {
    const p = this.page(path);
    return p.tries === 0 || (p.tries === 1 && this.out?.page === path);
  }

  /** The items of the page still to be judged, and that an open may yet judge. The open out takes them in. */
  undecided(base: Snapshot, items: readonly DiffItem[]): DiffItem[] {
    const p = this.page(base.path);
    const open = items.filter((it) => {
      const places = placesOf(it);
      return !!places?.length && places.some(({ place }) => !p.judged.has(placeKey(it.id, place)));
    });
    const age = this.age(base.path);
    for (const item of open) if (!p.came.has(item.id)) p.came.set(item.id, age);
    const o = this.out?.page === base.path ? this.out : null;
    if (!open.length) {
      if (!o) p.since = null;
      return [];
    }
    if (o) {
      for (const item of open) {
        const came = p.came.get(item.id) ?? age;
        if (o.seen.has(item.id) || came > LOOK_REACH_MS) continue;
        o.seen.set(item.id, { base, item });
        o.need = Math.max(o.need, came);
      }
      p.since ??= this.now();
      return open;
    }
    const now = this.now();
    const waited = p.since === null ? 0 : now - p.since;
    const over = waited >= (p.tries ? LOOK_AGAIN_WITHIN_MS : LOOK_MAX_MS);
    if (p.tries >= LOOKS_PER_PAGE || over) {
      p.since = null;
      p.tries = LOOKS_PER_PAGE;
      return [];
    }
    p.since ??= now;
    return open;
  }

  /** No open of this page: what waited for one is as if it was not asked. */
  noLook(path: string) {
    const p = this.page(path);
    p.tries = LOOKS_PER_PAGE;
    p.since = null;
  }

  /** The list is held, no open can go: this time is not the open's to lose (`LOOK_MAX_MS`). */
  held(path: string) {
    this.page(path).since = null;
  }

  /** Open `base`'s page now for what waits (`items`), if nothing is out; too late for all of what came, it is not opened. */
  start(base: Snapshot, items: readonly DiffItem[]) {
    if (this.out) return;
    const p = this.page(base.path);
    const came = (item: DiffItem) => p.came.get(item.id) ?? 0;
    const inReach = items.filter((item) => came(item) <= LOOK_REACH_MS);
    if (!inReach.length) {
      this.noLook(base.path);
      return;
    }
    p.tries++;
    this.out = {
      page: base.path,
      n: ++this.serial,
      at: this.now(),
      need: Math.max(...inReach.map(came)),
      got: null,
      wrote: false,
      seen: new Map(inReach.map((item) => [item.id, { base, item }])),
    };
  }

  /** What the open says it shows now. */
  heard(snapshot: Snapshot, wrote: boolean) {
    const o = this.out;
    if (!o) return;
    o.got = snapshot;
    o.wrote ||= wrote;
  }

  /**
   * The clock; `items` — of the page on screen now. True — the open is over, what it judged is judged, and what waited for
   * it is to be read anew.
   */
  tick(items: readonly DiffItem[]): boolean {
    const o = this.out;
    if (!o) return false;
    const stood = this.now() - o.at;
    const over = stood >= LOOK_MAX_MS;
    if (!over && (!o.got || (stood < o.need && !o.wrote))) return false;
    this.out = null;
    const p = this.page(o.page);
    // Silent, or stopped from writing: what it shows is not what a page left alone shows.
    if (!o.got || o.wrote) {
      p.tries = LOOKS_PER_PAGE;
      return true;
    }
    const stays = new Set(items.map((i) => i.id));
    const read = new Map<Snapshot, Map<string, string> | null>();
    for (const { base, item } of o.seen.values()) {
      if (!read.has(base)) read.set(base, differences(base, o.got));
      const of = read.get(base);
      // Not one page with it: no open of it says anything.
      if (!of) {
        p.tries = LOOKS_PER_PAGE;
        continue;
      }
      const last = p.tries >= LOOKS_PER_PAGE;
      const settled = last || (stays.has(item.id) && !mayFallTheSame(item));
      const places = placesOf(item) ?? [];
      // All of what it said first: an element of the item is judged against what base says at the place.
      for (const { node, place, before, after } of places) {
        const said = of.get(placeKey(node, place));
        if (said !== undefined && after !== undefined)
          hear(p, placeKey(item.id, place), [before, said]);
      }
      const byPlace = new Map<string, { moved: boolean; fits: boolean; said: string }>();
      for (const at of places) {
        const { node, place } = at;
        const said = of.get(placeKey(node, place));
        const was = byPlace.get(place) ?? { moved: true, fits: true, said: said ?? "" };
        const fits = said === undefined || keepsForm(p, placeKey(item.id, place), at);
        byPlace.set(place, {
          moved: was.moved && said !== undefined,
          fits: was.fits && fits,
          said: was.said,
        });
      }
      for (const [place, { moved, fits, said }] of byPlace) {
        const key = placeKey(item.id, place);
        if (p.judged.has(key)) continue;
        if (moved && fits) {
          p.judged.set(key, said);
          this.everywhere.set(key, [...(p.said.get(key) ?? []), said]);
        }
        // It moved, and the branch says what base never does: an edit, unless base says more of it on another open.
        else if (moved ? last : settled) p.judged.set(key, null);
      }
    }
    return true;
  }

  /** The open is called off: the person went on, the versions left. It can be asked again. */
  abort() {
    if (!this.out) return;
    const p = this.page(this.out.page);
    p.tries = Math.max(0, p.tries - 1);
    p.since = null;
    this.out = null;
  }

  clear() {
    this.pages.clear();
    this.everywhere.clear();
    this.out = null;
    this.here = null;
  }
}
