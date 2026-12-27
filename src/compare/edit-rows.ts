// The list of a review made of the branch's edits: its rows are the edits, and the differences the screen finds stand inside
// them. What the page on screen shows comes first, the rest after it in the order the person goes (walk.ts), then what stands in
// the blocks under the cards — «Nothing differs», «Cannot be shown» (review/pile-rule.ts); an edit keeps its number wherever it
// stands. Pure: the
// session numbers the page by it, the panel draws it, J / K walk it.

import { headlineOn } from "../data/head.js";
import { countsItem, isDifference, placeOf, type Roots, rootsOf } from "../review/counting.js";
import { pileOf } from "../review/pile-rule.js";
import { isEdit } from "../review/subject.js";
import type { EditSubject, ReviewItem } from "../review/types.js";
import { type Alone, NOT_ALONE } from "./alone.js";
import { liveMembers } from "./group-lens.js";
import { type Group, groupsOf } from "./groups.js";
import { type Entry, explainOf, isElement, isLive, isOffPage, sameWhere } from "./list.js";
import { pickLines } from "./rework-words.js";
import type { ExplainLine } from "./types.js";
import { cameFirst, inWalkOrder, NOWHERE, type WalkOnPage } from "./walk.js";

export interface EditRow {
  uid: string;
  edit: EditSubject;
  /** Its number in the list, from 1: the same on every page. */
  n: number;
  /** The differences of it this tab's list has: those on screen now first, a value before what follows it. */
  evidence: Entry[];
  /** Of them, those that may come from another edit. */
  maybe: ReadonlySet<string>;
  /** Of them, those no page draws, of an edit that draws an element (`EditSubject.answered`): no look at it, and no way to it. */
  answered: ReadonlySet<string>;
  /**
   * The page on screen shows it: by a difference of its own, or on elements base has nothing to set beside — `sure`; by one that may be another edit's — `maybe`; null — no
   * difference of it is on screen.
   */
  here: "sure" | "maybe" | null;
}

/** The review's edits and which of them each difference comes from; null — the review is not made of edits. */
export interface EditIndex {
  edits: ReviewItem[];
  /** A difference's uid → its edits still there. */
  of: ReadonlyMap<string, readonly string[]>;
  /** The differences no edit explains that are not the branch's: they change by themselves. */
  itself: ReadonlySet<string>;
  /** Those found a moment ago, their edit not told yet. */
  waiting: ReadonlySet<string>;
  /** What stands under another difference: said and decided with it. */
  under: ReadonlySet<string>;
  /** Every record the review has: a difference not among them was found a moment ago. */
  known: ReadonlySet<string>;
  /** The records that are items (`countsItem`). */
  counted: ReadonlySet<string>;
  /** Those no edit explains and nothing else does: items of their own, told as such. */
  loose: ReadonlySet<string>;
  /** Of a reworked element, by uid: the lines told to be of some edit, surely or maybe. */
  told: ReadonlyMap<string, ReadonlySet<string>>;
  /** Of a reworked element, by uid: the lines that take two elements for one (`ExplainLine.pair`). */
  apart: ReadonlyMap<string, ReadonlySet<string>>;
}

const indexes = new WeakMap<readonly ReviewItem[], EditIndex | null>();

export function editIndex(items: readonly ReviewItem[], round: number): EditIndex | null {
  const had = indexes.get(items);
  if (had !== undefined) return had;
  const roots: Roots = rootsOf(items, round);
  const index = roots.byEdit ? read(items, roots) : null;
  indexes.set(items, index);
  return index;
}

function read(items: readonly ReviewItem[], roots: Roots): EditIndex {
  const of = new Map<string, string[]>();
  const [itself, waiting, loose] = [new Set<string>(), new Set<string>(), new Set<string>()];
  const under = new Set<string>();
  for (const i of items) {
    if (isEdit(i.subject)) continue;
    const place = placeOf(i, roots);
    if (place === "evidence")
      of.set(
        i.id,
        (i.edits ?? []).filter((e) => roots.ids.has(e)),
      );
    else if (place === "itself") itself.add(i.id);
    else if (place === "waiting") waiting.add(i.id);
    else if (place === "loose") loose.add(i.id);
    else if (place === "under") under.add(i.id);
  }
  const [told, apart] = [new Map<string, Set<string>>(), new Map<string, Set<string>>()];
  const add = (to: Map<string, Set<string>>, uid: string, keys: readonly string[]) =>
    to.set(uid, new Set([...(to.get(uid) ?? []), ...keys]));
  for (const { subject: s } of items)
    if (isEdit(s))
      for (const [uid, lines] of Object.entries(s.lines ?? {})) {
        add(told, uid, [...lines.own, ...lines.maybe]);
        add(apart, uid, lines.apart ?? []);
      }
  return {
    told,
    apart,
    known: new Set(items.map((i) => i.id)),
    counted: new Set(items.flatMap((i) => (countsItem(i, roots) ? [i.id] : []))),
    edits: items.filter((i) => isEdit(i.subject) && countsItem(i, roots)),
    of,
    itself,
    waiting,
    under,
    loose,
  };
}

/** A difference whose edit is still to be told: the review has it so, or has not heard of it yet. */
export const isWaiting = (e: Entry, index: EditIndex): boolean =>
  index.waiting.has(e.uid) || (!index.known.has(e.uid) && isDifference(e));

/** Its edit is about to be told: a moment, or the open of base that judges it. Not a value left before it was judged. */
export const isBeingTold = (e: Entry, index: EditIndex): boolean =>
  isWaiting(e, index) && !(e.kind === "data" && !e.live && e.root.judging);

/**
 * What of a reworked element an edit made: `own` — its lines; `shared` — those it or another did, and those no edit is told by (a
 * width, a place: they follow from several). Null — the element is not told apart by edits: its lines are all there is to say.
 */
export function linesOf(
  e: Entry,
  edit: EditSubject | undefined,
  index: EditIndex | null | undefined,
): { own: ExplainLine[]; shared: ExplainLine[] } | null {
  const told = index?.told.get(e.uid);
  const lines = explainOf(e);
  if (!edit || !told || !lines.length || !isElement(e)) return null;
  const of = edit.lines?.[e.uid];
  const [own, maybe] = [new Set(of?.own), new Set(of?.maybe)];
  const count = e.item.repeat?.count ?? 1;
  const pick = (picked: (key: string) => boolean) =>
    pickLines(lines, picked, count, index?.apart.get(e.uid));
  return {
    own: pick((k) => own.has(k)),
    shared: pick((k) => maybe.has(k) || !told.has(k)),
  };
}

/** What tells most of what an edit made: something came, left or became another thing, then a look, then a size or a place. */
const TELLS = ["+", "−", "→", "~", "↔"];

/**
 * The one line a closed card says of what its edit made of a reworked element, and how many more there are: its name may be of
 * a word nearby («Something by “Created”»). Undefined — the edit was not seen in one, or no line is its own.
 */
export function briefOf(
  { edit, evidence }: Pick<EditRow, "edit" | "evidence">,
  index: EditIndex | null | undefined,
): { line: ExplainLine; more: number } | undefined {
  for (const e of evidence) {
    const own = linesOf(e, edit, index)?.own ?? [];
    const [line] = [...own].sort((a, b) => TELLS.indexOf(a.sign) - TELLS.indexOf(b.sign));
    if (line) return { line, more: own.length - 1 };
  }
  return undefined;
}

/**
 * The rows of the edits: those the page on screen shows (the sure ones first), then the rest in the order the person goes —
 * what the page was opened for, what is ahead, what was passed (walk.ts) —, the rows of the blocks last, block by block.
 */
export function editRows(
  entries: readonly Entry[],
  index: EditIndex,
  /** The page on screen: what no page shows (an answer of the API) is of the page it was asked on. */
  path: string,
  walk: WalkOnPage = NOWHERE,
  alone: Alone = NOT_ALONE,
  landed: string | null = null,
): { here: EditRow[]; next: EditRow[] } {
  const found = new Map<string, Entry[]>();
  for (const e of entries)
    for (const uid of index.of.get(e.uid) ?? []) found.set(uid, [...(found.get(uid) ?? []), e]);
  const rows = inOrder(index.edits).flatMap((item, k): EditRow[] => {
    const edit = item.subject;
    if (!isEdit(edit)) return [];
    const evidence = [...(found.get(item.id) ?? [])].sort((a, b) => rank(a) - rank(b));
    const answered = new Set(edit.answered?.map((a) => a.uid));
    const maybe = new Set([
      ...edit.maybe,
      ...(edit.answered ?? []).flatMap((a) => (a.unsure ? [a.uid] : [])),
    ]);
    const on = evidence.filter((e) => !answered.has(e.uid) && shownOn(e, path));
    const sure =
      on.some((e) => !maybe.has(e.uid)) || !!alone[item.id] || (!!edit.led && landed === item.id);
    const here = sure ? "sure" : on.length ? "maybe" : null;
    return [{ uid: item.id, edit, n: k + 1, evidence, maybe, answered, here }];
  });
  return {
    here: cameFirst(
      [...rows.filter((r) => r.here === "sure"), ...rows.filter((r) => r.here === "maybe")],
      walk,
    ),
    next: blocksLast(
      inWalkOrder(
        rows.filter((r) => !r.here),
        walk,
      ),
      index.edits,
    ),
  };
}

/** The cards first, then the rows of «Nothing differs», then of «Cannot be shown»: each in the order it had. */
function blocksLast(rows: readonly EditRow[], edits: readonly ReviewItem[]): EditRow[] {
  const piles = new Map(edits.map((i) => [i.id, pileOf(i)?.pile]));
  const at = ({ uid }: EditRow) => {
    const pile = piles.get(uid);
    return pile === "read" ? 2 : pile === "same" ? 1 : 0;
  };
  return [...rows].sort((a, b) => at(a) - at(b));
}

/** What runs comes before what runs nowhere; else the order of the branch's files. */
const inOrder = (edits: readonly ReviewItem[]): ReviewItem[] => {
  const last = (i: ReviewItem) => Number(isEdit(i.subject) && i.subject.tier === "nothing");
  return [...edits].sort((a, b) => last(a) - last(b));
};

/** The page on screen shows it: it is live there, or — an answer of the API, which no page draws — it was asked on this page. */
export const shownOn = (e: Entry, path: string): boolean =>
  isLive(e) || (isOffPage(e) && sameWhere(e.page || undefined, path));

/** On screen before off it; a value before the elements that follow it. */
const rank = (e: Entry): number => (isLive(e) ? 0 : 2) + ("under" in e && e.under ? 1 : 0);

/**
 * The elements an edit changed alike, when the page in front has several: they are looked at together, as one pattern with
 * what each says of its own; undefined — there is one, or no two are alike.
 */
export const alikeIn = (row: Pick<EditRow, "evidence">): Group | undefined =>
  groupsOf(row.evidence).find(
    (g) => g.kind === "change" && liveMembers(g, row.evidence).length > 1,
  );

/** The line under an edit's name, a number in it the one of the page in front: each record of a page has its own. */
export function lineOn(row: Pick<EditRow, "edit" | "evidence">, path: string): string {
  const { change, detail } = row.edit;
  const [value] = row.evidence.flatMap((e) =>
    e.kind === "data" && e.live ? (headlineOn(e.root, e.page, path).value ?? []) : [],
  );
  return change && value ? detail.replace(change, `${value.base} → ${value.branch}`) : detail;
}

/**
 * The difference an edit is shown by as it is chosen: its own that needs no way to it — on screen, or of no page —, else one on
 * screen that may be another's, else the first this tab knows the way to; undefined — none is known. What is on screen comes
 * before a surer one elsewhere: a card chosen never takes the person off a page that may show it. An answer of the server leads
 * to nothing of an edit that draws an element: it is looked for as one not seen.
 */
export const leadOf = ({
  evidence,
  maybe,
  answered,
}: Pick<EditRow, "evidence" | "maybe" | "answered">): Entry | undefined => {
  const all = evidence.filter((e) => !answered.has(e.uid));
  const own = all.filter((e) => !maybe.has(e.uid));
  return own.find((e) => isLive(e) || isOffPage(e)) ?? all.find(isLive) ?? own[0] ?? all[0];
};
