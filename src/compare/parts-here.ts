// What is inside the open change of a branch told as reasons, where it stands in the two snapshots on screen: the numbers on the
// site are these, and the lens opens on one of them. The agent names the parts by the elements to look at; none named — what
// Twinfork itself found inside the change's place. They are no items of the list: nothing is counted or accepted by them
// here, the reason they belong to is decided in its own card. Pure.
import type { Side } from "../types.js";
import { otherSide, SIDES } from "../types.js";
import type { Anchor } from "./anchor.js";
import type { CodeOf } from "./change-numbers.js";
import { inside } from "./differs-there.js";
import { type ElementEntry, type Entry, isElement, onScreen } from "./list.js";
import { type ByCode, isByCode, type Place, placeOf } from "./look-entry.js";
import type { ItemKind, Mark, SnapNode } from "./protocol.js";
import type { ElementBoxes } from "./session.js";
import type { DiffItem } from "./types.js";

/** The open change, as its card says it to the session. */
export interface PartsAsked {
  /** Whose parts they are: another change starts with none chosen. */
  of: string;
  name: string;
  /** The place of the change whole; null — nobody named one. */
  whole: Place | null;
  /**
   * `code` — its lines: where it is when its `look` names nothing on the page; absent — it is on a screen of its own, and `own` is
   * its place there.
   */
  parts: {
    name: string;
    look: Anchor | null;
    accepted: boolean;
    code?: CodeOf;
    own?: Place;
  }[];
  /** The card lists them: their numbers stand on the site. Else they are only looked for. */
  listed: boolean;
}

export interface PartHere {
  name: string;
  /** Only the branch has it — added, only base — removed, both — changed; null — it is not on this screen. */
  kind: ItemKind | null;
  boxes: ElementBoxes;
  /** Its place is its code's: its `look` names nothing here. */
  byCode?: ByCode;
  /** What the lens takes for it. */
  seat: SeatBox | null;
}

/** What the lens opens on for a place: an item of the list, or — no item is that very place — the place itself (`partUid`). */
export interface SeatBox {
  uid: string;
  boxes: ElementBoxes;
}

export interface PartsView {
  of: string;
  whole: ElementBoxes;
  /** What the lens takes for the change whole; null — its place is not here. */
  seat: SeatBox | null;
  parts: PartHere[];
  /** The agent named them; false — found by Twinfork inside the place: they are looked at, not decided. */
  named: boolean;
  /** The one the person is on; null — none. */
  chosen: number | null;
  /** The parts on this screen as the lens takes an element (`partUid`). */
  entries: ElementEntry[];
  /** The places that are no item and no part's number on the site, for the lens alone: the change's own, a part's on its own screen. */
  places: ElementEntry[];
}

export type Nodes = Partial<Record<Side, readonly SnapNode[]>>;
/** Where an element is drawn: its node in each version that draws it. */
export type At = Partial<Record<Side, number>>;
/** The node an anchor names in a version; null — it has none. */
export type Resolve = (side: Side, look: Place) => number | null;

/** A list of what Twinfork found by itself is no longer than this: past it, it says less than the page. */
const FOUND_MAX = 9;

const UID = "part:";
export const partUid = (j: number): string => `${UID}${j}`;
/** The change whole, as a part: its own place in the lens. */
export const WHOLE = -1;
/** The part a uid names (`WHOLE` — the change itself); null — it is an item's. */
export const partOf = (uid: string | null): number | null =>
  uid?.startsWith(UID) ? Number(uid.slice(UID.length)) : null;

const kindOf = (at: At): ItemKind | null =>
  at.branch !== undefined
    ? at.base !== undefined
      ? "changed"
      : "added"
    : at.base !== undefined
      ? "removed"
      : null;

/** Where the place's element is drawn, in each version that has it. */
export function drawnAt(look: Place | null, nodes: Nodes, resolve: Resolve): At {
  const at: At = {};
  for (const side of SIDES) {
    const of = nodes[side];
    const i = look && of ? resolve(side, look) : null;
    const n = i === null ? undefined : of?.[i];
    if (i !== null && n?.visible && n.rect.w > 0 && n.rect.h > 0) at[side] = i;
  }
  return at;
}

/** Whether the anchor's element is drawn in either version: what the card's list calls found (`twinfork replay --reasons`). */
export const isDrawn = (look: Place, nodes: Nodes, resolve: Resolve): boolean =>
  kindOf(drawnAt(look, nodes, resolve)) !== null;

const boxesOf = (at: At, nodes: Nodes): ElementBoxes => {
  const box = (side: Side) => {
    const r = nodes[side]?.[at[side] ?? -1]?.rect;
    return r ? { w: Math.round(r.w), h: Math.round(r.h) } : null;
  };
  return { base: box("base"), branch: box("branch") };
};

/** Which node of the other version is the same thing: `twin` — by the word of who told the branch; `pair` — by the comparison. */
export interface Mates {
  twin(side: Side, i: number): number | null;
  pair(side: Side, i: number): number | null;
}

/** What answers for a place on the page: the one answer for the lens, the choice, the number and the window. */
export interface Seat {
  /** The item of the list; null — none is that very place: the place itself is. */
  uid: string | null;
  /** The nodes it is drawn at. */
  at: At;
  /** One of the elements the item folds, not the item: what is said of it is drawn at its own nodes. */
  row: boolean;
}

/**
 * The seat of the place `look`, drawn at `drawn`. By its node: the item it is, the row of a fold, the item it stands in — unless the
 * telling pairs it with another element than the item does. The words of the items are read only where the node says the same, or
 * where no version draws the place: the same words may be a part of another item's.
 */
export function seatOf(
  look: Place | null,
  drawn: At,
  nodes: Nodes,
  entries: readonly Entry[],
  mates: Mates,
): Seat | null {
  if (!look) return null;
  const here = entries.filter(onScreen);
  const byWords = placeOf(look, here);
  const nodesOf = (e: Entry): At => {
    const { base, branch } = isElement(e) ? e.item : {};
    return { ...(base === undefined ? {} : { base }), ...(branch === undefined ? {} : { branch }) };
  };
  const lead: Side = drawn.branch !== undefined ? "branch" : "base";
  const [i, of] = [drawn[lead], nodes[lead]];
  // By its code it is an item of the list, or — the list has none of it (a box scrolled differently) — the element itself.
  if (i === undefined || !of || (isByCode(look) && byWords))
    return byWords && { uid: byWords.uid, at: nodesOf(byWords), row: false };
  const o = otherSide(lead);
  const items = here.filter(isElement);
  const [twin, pair] = [mates.twin(lead, i), mates.pair(lead, i)];
  const atNodes = (mine: number, theirs: number | null | undefined): At => {
    const n = nodes[o]?.[theirs ?? -1];
    const seen = !!n?.visible && n.rect.w > 0 && n.rect.h > 0;
    return seen ? ({ [lead]: mine, [o]: n.i } as At) : { [lead]: mine };
  };
  const own: Seat = { uid: null, at: atNodes(i, twin ?? pair ?? drawn[o]), row: false };
  /** The item, or the row of a fold, whose own element node `p` is. */
  const itemAt = (p: number, told: number | null): Seat | null => {
    const one = items.find((e) => e.item[lead] === p);
    if (one)
      return told === null || one.item[o] === told
        ? { uid: one.uid, at: nodesOf(one), row: false }
        : null;
    for (const e of items) {
      const [mine, theirs] = [e.item.repeat?.[lead] ?? [], e.item.repeat?.[o] ?? []];
      const k = mine.indexOf(p);
      if (k < 0) continue;
      const beside = mine.length === theirs.length ? theirs[k] : undefined;
      // The lens on a fold shows its first row.
      const first = k === 0 && (told === null || beside === told);
      return {
        uid: first ? e.uid : null,
        at: atNodes(p, told ?? beside ?? mates.pair(lead, p)),
        row: true,
      };
    }
    return null;
  };
  const exact = itemAt(i, twin);
  if (exact) return exact;
  if (twin !== null && twin !== pair) return own;
  const touches = (e: ElementEntry) =>
    SIDES.some((side) => {
      const [a, b, all] = [drawn[side], e.item[side], nodes[side]];
      return (
        a !== undefined && b !== undefined && !!all && (inside(a, b, all) || inside(b, a, all))
      );
    });
  if (byWords && isElement(byWords) && touches(byWords))
    return { uid: byWords.uid, at: nodesOf(byWords), row: false };
  for (let p = of[i]?.parent ?? -1; p >= 0; p = of[p]?.parent ?? -1) {
    const round = itemAt(p, null);
    if (round) return round;
  }
  return own;
}

interface FoundPart {
  name: string;
  at: At;
  byCode?: ByCode;
}

/** The smallest differences Twinfork found inside the place, in the page's order. */
function foundIn(whole: At, nodes: Nodes, entries: readonly Entry[]): FoundPart[] {
  const leaves = (item: DiffItem): DiffItem[] =>
    item.children?.length ? item.children.flatMap(leaves) : [item];
  const out = new Map<string, FoundPart & { order: number }>();
  for (const e of entries) {
    if (!isElement(e) || !e.live) continue;
    for (const item of leaves(e.item)) {
      const at: At = {};
      for (const side of SIDES) {
        const [i, holder, of] = [item[side], whole[side], nodes[side]];
        const n = i === undefined ? undefined : of?.[i];
        if (i === undefined || holder === undefined || !of || !n?.visible) continue;
        if (n.rect.w > 0 && n.rect.h > 0 && inside(i, holder, of)) at[side] = i;
      }
      if (!kindOf(at)) continue;
      const y = nodes.branch?.[at.branch ?? -1]?.rect.y ?? nodes.base?.[at.base ?? -1]?.rect.y ?? 0;
      out.set(`${at.base} ${at.branch}`, { name: item.label, at, order: y });
    }
  }
  return [...out.values()].sort((a, b) => a.order - b.order);
}

/** One or none is no list, and a list is no longer than `FOUND_MAX`. */
const asList = (found: FoundPart[]): FoundPart[] =>
  found.length < 2 ? [] : found.slice(0, FOUND_MAX);

/**
 * What to look at in a place taller than the window (`windows` — the height of each version's): the first thing in it that
 * differs. All of it is never seen at once, and by itself it does not say where to look. Null — the place is seen whole, or
 * nothing found in it differs.
 */
export function differsIn(
  look: Place,
  nodes: Nodes,
  resolve: Resolve,
  entries: readonly Entry[],
  windows: Partial<Record<Side, number>>,
): At | null {
  const whole = drawnAt(look, nodes, resolve);
  const tall = SIDES.some((side) => {
    const [n, high] = [nodes[side]?.[whole[side] ?? -1], windows[side]];
    return !!n && high !== undefined && n.rect.h > high;
  });
  return (tall && foundIn(whole, nodes, entries)[0]?.at) || null;
}

/** The change's parts in the snapshots on screen. */
export function partsHere(
  asked: PartsAsked,
  nodes: Nodes,
  resolve: Resolve,
  entries: readonly Entry[],
  page: string,
  chosen: number | null,
  /** What this code made on the page; null — nothing. */
  madeBy: (code: CodeOf) => ByCode | null,
  mates: Mates,
  /** Base is left on another page (own-move.ts): what it lacks there is no difference, and nothing has a lens. */
  leftBehind = false,
): PartsView {
  const whole = drawnAt(asked.whole, nodes, resolve);
  const named = asked.parts.length > 0;
  const place = (p: PartsAsked["parts"][number]): FoundPart => {
    const at = drawnAt(p.look, nodes, resolve);
    const byCode = !kindOf(at) && p.code ? madeBy(p.code) : null;
    return byCode
      ? { name: p.name, at: drawnAt(byCode, nodes, resolve), byCode }
      : { name: p.name, at };
  };
  const at = named ? asked.parts.map(place) : asList(foundIn(whole, nodes, entries));
  const places: ElementEntry[] = [];
  /** The seat of a place; `j` — whose it is when no item answers for it. */
  const seat = (look: Place | null, name: string, j: number): SeatBox | null => {
    const s = leftBehind
      ? null
      : seatOf(look, drawnAt(look, nodes, resolve), nodes, entries, mates);
    if (!s) return null;
    if (s.uid === null) places.push(...asEntry(j, name, s.at, page));
    return { uid: s.uid ?? partUid(j), boxes: boxesOf(s.at, nodes) };
  };
  const whose = seat(asked.whole, asked.name, WHOLE);
  const seats = at.map((p, j) => {
    const of = named ? asked.parts[j] : undefined;
    return seat(p.byCode ?? of?.look ?? of?.own ?? null, p.name, j);
  });
  return {
    of: asked.of,
    whole: boxesOf(whole, nodes),
    seat: whose,
    named,
    parts: at.map((p, j) => ({
      name: p.name,
      kind: kindOf(p.at),
      boxes: boxesOf(p.at, nodes),
      ...(p.byCode ? { byCode: p.byCode } : {}),
      seat: seats[j] ?? null,
    })),
    chosen: chosen !== null && chosen < at.length ? chosen : null,
    entries: leftBehind ? [] : at.flatMap((p, j) => asEntry(j, p.name, p.at, page)),
    places,
  };
}

/** What stands at `at` as the lens takes an element; none — no version draws it. */
function asEntry(j: number, name: string, at: At, page: string): ElementEntry[] {
  const kind = kindOf(at);
  if (!kind) return [];
  const item: DiffItem = {
    id: partUid(j),
    kind,
    label: name,
    detail: "",
    key: "",
    area: "",
    ...at,
    changes: [],
    childCount: 0,
  };
  return [
    {
      uid: partUid(j),
      kind,
      label: name,
      detail: "",
      page,
      state: null,
      route: null,
      anchor: {},
      keys: [],
      live: true,
      item,
      signature: "",
    },
  ];
}

/** The numbers of the parts on one version's page; the chosen one stands out, the others step back. */
export function partMarks(
  view: PartsView,
  accepted: (part: number) => boolean,
  side: Side,
): Mark[] {
  return view.entries.flatMap((e): Mark[] => {
    const j = partOf(e.uid) ?? 0;
    const i = e.item[side];
    if (i === undefined) return [];
    return [
      {
        i,
        kind: e.item.kind,
        style: "outline",
        n: j + 1,
        ...(accepted(j) ? { verdict: "accepted" as const } : {}),
        ...(view.chosen === j ? { strong: true as const, lit: true as const } : {}),
        ...(view.chosen !== null && view.chosen !== j ? { faint: true as const } : {}),
      },
    ];
  });
}

/** The part drawn at node `i`; null — none. */
export const partAt = (view: PartsView | null, side: Side, i: number): string | null =>
  view?.entries.find((e) => e.item[side] === i)?.uid ?? null;
