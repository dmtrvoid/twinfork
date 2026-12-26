// What is inside the open change of a branch told as reasons, where it stands in the two snapshots on screen: the numbers on the
// site are these, and the lens opens on one of them. The agent names the parts by the elements to look at; none named — what
// Twinfork itself found inside the change's place. They are no items of the list: nothing is counted or accepted by them
// here, the reason they belong to is decided in its own card. Pure.
import type { Side } from "../types.js";
import { SIDES } from "../types.js";
import type { Anchor } from "./anchor.js";
import type { CodeOf } from "./change-numbers.js";
import { type ElementEntry, type Entry, isElement } from "./list.js";
import type { ByCode, Place } from "./look-entry.js";
import type { ItemKind, Mark, SnapNode } from "./protocol.js";
import type { ElementBoxes } from "./session.js";
import type { DiffItem } from "./types.js";

/** The open change, as its card says it to the session. */
export interface PartsAsked {
  /** Whose parts they are: another change starts with none chosen. */
  of: string;
  /** The place of the change whole; null — nobody named one. */
  whole: Place | null;
  /** `code` — its lines: where it is when its `look` names nothing on the page; absent — it is on a screen of its own. */
  parts: { name: string; look: Anchor | null; accepted: boolean; code?: CodeOf }[];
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
}

export interface PartsView {
  of: string;
  whole: ElementBoxes;
  parts: PartHere[];
  /** The agent named them; false — found by Twinfork inside the place: they are looked at, not decided. */
  named: boolean;
  /** The one the person is on; null — none. */
  chosen: number | null;
  /** The parts on this screen as the lens takes an element (`partUid`). */
  entries: ElementEntry[];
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
/** The part a uid names; null — it is an item's. */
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

function inside(i: number, of: number, nodes: readonly SnapNode[]): boolean {
  let p = nodes[i]?.parent ?? -1;
  while (p > of) p = nodes[p]?.parent ?? -1;
  return p === of;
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
  return {
    of: asked.of,
    whole: boxesOf(whole, nodes),
    named,
    parts: at.map((p) => ({
      name: p.name,
      kind: kindOf(p.at),
      boxes: boxesOf(p.at, nodes),
      ...(p.byCode ? { byCode: p.byCode } : {}),
    })),
    chosen: chosen !== null && chosen < at.length ? chosen : null,
    entries: at.flatMap((p, j) => {
      const kind = kindOf(p.at);
      if (!kind) return [];
      const item: DiffItem = {
        id: partUid(j),
        kind,
        label: p.name,
        detail: "",
        key: "",
        area: "",
        ...p.at,
        changes: [],
        childCount: 0,
      };
      const entry: ElementEntry = {
        uid: partUid(j),
        kind,
        label: p.name,
        detail: "",
        page,
        state: null,
        route: null,
        anchor: {},
        keys: [],
        live: true,
        item,
        signature: "",
      };
      return [entry];
    }),
  };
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
