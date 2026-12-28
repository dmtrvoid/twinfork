// The rows of the lens: the reworked element's inner changes, each
// cut like the canvas — what was in base on the left, what the branch has on the right. A change with field
// changes says each side's values; one without says its word whole on the sides that have it (an added one in the
// branch only, a removed one in base only, any other on both). The API row is there only when the element is the echo of a data item
// (`ElementEntry.under`): the data item's own headline and values, nothing guessed.

import type { GroupLensView } from "../../../compare/group-lens.js";
import { fieldWords, isTailUnsaid } from "../../../compare/labels.js";
import type { LensShift } from "../../../compare/lens-shift.js";
import {
  type DataEntry,
  type ElementEntry,
  type Entry,
  type EntryKind,
  isElement,
} from "../../../compare/list.js";
import type { DiffItem } from "../../../compare/types.js";
import type { SayInput } from "../../../review/types.js";
import { LENS_WORDS } from "../../../text/lens-words.js";
import { lensView } from "./lens-view";
import type { CompareActions, CompareState, ComposerRow } from "./model";
import { attempt, lineOf } from "./review/refusal";
import { markIn, partsIn, type ReviewView } from "./review/state";

export interface LensRow {
  /** The change's id; the data item's uid for the API row. */
  id: string;
  /** The tile's kind. */
  kind: EntryKind;
  /** What base has; empty — nothing (the row shows «—»). */
  before: string;
  /** What the branch has; empty — nothing. */
  after: string;
  /** The inner change (none on the API row). */
  change?: DiffItem;
  /** What a mark on the change is said by (`DiffItem.part`); none — the API row, or saved before. */
  part?: string;
  /** The API row: the data item the element echoes. */
  data?: DataEntry;
}

/** The two sides of an inner change. */
export function changeSides(c: DiffItem): { before: string; after: string } {
  // A change past the 200th character that says only that (the versions did not keep the text there) has no side to show.
  const shown = c.changes.filter((f) => !isTailUnsaid(f));
  if (shown.length) {
    const sides = (w: "before" | "after") =>
      `${c.label} ${LENS_WORDS.none} ${shown.map((f) => fieldWords(f)[w]).join(", ")}`;
    return { before: sides("before"), after: sides("after") };
  }
  // An added one has nothing in base, a removed one nothing in the branch; any other is in both.
  if (c.kind === "added") return { before: "", after: c.label };
  if (c.kind === "removed") return { before: c.label, after: "" };
  return { before: c.label, after: c.label };
}

/** The narrow sheet's rows («was → now»): a word both sides share is said once, as what the branch has. */
export const inlineRows = (rows: readonly LensRow[]): LensRow[] =>
  rows.map((r) => (r.before && r.before === r.after ? { ...r, before: "" } : r));

/**
 * The lens's shape on screen — the one answer the stage and the lens read: a band under the element on a wide window,
 * a bottom sheet on a narrow one, none while the lens holds no live element (the stage then leaves its iframes where
 * its view puts them).
 */
export type LensShape = "band" | "sheet" | null;
export const lensShape = (
  state: Pick<CompareState, "lens" | "entries"> & Partial<Pick<CompareState, "lensGroup">>,
  wide: boolean,
): LensShape => (lensEntry(state) ? (wide ? "band" : "sheet") : null);

/**
 * The rows of a group's lens Shift+↓ / ↑ walk — the lines of its pattern by their place (on
 * the exemplar, and in C); J / K on the exemplar pick the member shown large (`groupMembersStep`).
 */
export const patternRowIds = (view: GroupLensView): string[] =>
  view.lines.map((_, k) => `line:${k}`);

/** The members the selected row of a group's pattern lights; none — no row selected (or not a line). */
export function litMembers(view: GroupLensView, row: string | null): string[] {
  const k = row?.startsWith("line:") ? Number(row.slice("line:".length)) : -1;
  return view.lines[k]?.members ?? [];
}

/** The lens is inside a member of the group, not on its exemplar — the crumbs lead back. */
export const insideMember = (view: GroupLensView): boolean =>
  view.shape === "exemplar" && view.big !== null && view.big !== view.exemplar;

/** The member `by` away from the one shown large, in the group's order; they stop at the ends. */
export function groupMembersStep(view: GroupLensView, by: 1 | -1): string | null {
  const at = view.members.indexOf(view.big ?? "");
  const next = Math.min(view.members.length - 1, Math.max(0, at + by));
  return view.members[at < 0 ? 0 : next] ?? null;
}

/**
 * The entry in the lens while the lens holds: a live element (not `hasLens` — that is the button's and Z's; an
 * element that goes on waiting for its data item keeps its open lens). Otherwise none: the lens closes by itself.
 */
export function lensEntry(
  state: Pick<CompareState, "lens" | "entries"> & Partial<Pick<CompareState, "parts">>,
): ElementEntry | undefined {
  const of = (all: readonly Entry[] | undefined) => all?.find((x) => x.uid === state.lens);
  // A part of the open change is no item of the list, and the lens holds it as one.
  const e = state.lens
    ? (of(state.entries) ?? of(state.parts?.places) ?? of(state.parts?.entries))
    : undefined;
  return e && isElement(e) && e.live ? e : undefined;
}

/**
 * Where a row stands — a change inside by its mark (`partsIn`), the API row by its data item's verdict;
 * «changed» (accepted, changed since) reads as open, as an item's does.
 */
export function rowAccepted(view: ReviewView | null, entry: ElementEntry, row: LensRow): boolean {
  if (row.part) return partsIn(view, entry)?.marks.get(row.part) === "accepted";
  if (row.data) return markIn(view, row.data.uid).verdict === "accepted";
  return false;
}

/**
 * What accepting a row — or taking its accept back — says, and to which item: a change inside is a mark on
 * the element's item (`part`); the API row is its data item's own accept. Null — a row
 * nothing can be said on (saved before its change had a part).
 */
export function rowSay(
  entry: ElementEntry,
  row: LensRow,
  undo: boolean,
): { item: string; input: SayInput } | null {
  const type = undo ? "unaccept" : "accept";
  if (row.part) return { item: entry.uid, input: { type, part: row.part } };
  if (row.data) return { item: row.data.uid, input: { type } };
  return null;
}

/**
 * What A and C mean at a lens's row — the one description the keys (keys.ts), the row's
 * buttons and mark (LensRowList.tsx) and a site's A / C (`useDecisionPoint`) read. A — accept that change (`rowSay`)
 * and go on to the next row; C, «Comment», «Question» — the composer on the item the row speaks to: a change inside —
 * the element's item, the row its chip; the API row — its data item.
 */
export interface RowActs {
  entry: ElementEntry;
  rows: readonly LensRow[];
  row: LensRow;
  /** The item C and the row's «Comment» / «Question» speak to. */
  about: string;
  /** The composer's chip: the row's number in the lens and its change's words; none — the API row. */
  chip?: ComposerRow;
}

/** `RowActs` of a row of the element's lens; null — nothing can be said at it (A and C are the item's then). */
export function rowActs(
  entry: ElementEntry,
  rows: readonly LensRow[],
  row: LensRow,
): RowActs | null {
  if (!rowSay(entry, row, false)) return null;
  const n = rows.findIndex((r) => r.id === row.id) + 1;
  const chip = row.change ? { n, change: row.change.label } : undefined;
  return {
    entry,
    rows,
    row,
    about: row.data ? row.data.uid : entry.uid,
    ...(chip ? { chip } : {}),
  };
}

/** «Comment» / «Question» in a row's «⋯»: the composer on the item it speaks to, its chip the row. */
export const commentAtRow = (
  acts: RowActs,
  actions: Pick<CompareActions, "comment">,
  question = false,
) =>
  actions.comment(acts.about, {
    ...(question ? { question } : {}),
    ...(acts.chip ? { row: acts.chip } : {}),
  });

/**
 * Say `undo` (take the accept back) or accept at a row, unless it already stands so. A refusal is not swallowed: the
 * row is picked again and says it (review/refusal.ts).
 */
async function tell(
  acts: RowActs,
  view: ReviewView | null,
  actions: Pick<CompareActions, "say">,
  undo: boolean,
) {
  const { entry, row } = acts;
  const said = rowAccepted(view, entry, row) === undo ? rowSay(entry, row, undo) : null;
  const taken = await attempt(lineOf("row", row.id), async () => {
    if (said) await actions.say(said.item, said.input);
  });
  if (!taken) lensView.set({ row: row.id });
}

/** A row's «⋯»: accept only that change or take its accept back; the row J / K stand on stays. */
export const markAtRow = (
  acts: RowActs,
  view: ReviewView | null,
  actions: Pick<CompareActions, "say">,
  undo: boolean,
): Promise<void> => tell(acts, view, actions, undo);

/** The lens's rows of an element: its inner changes, then the API row when a data item is linked. */
export function lensRows(entry: ElementEntry, entries: readonly Entry[]): LensRow[] {
  const rows: LensRow[] = (entry.item.children ?? []).map((c) => ({
    id: c.id,
    kind: c.kind,
    ...changeSides(c),
    change: c,
    ...(c.part ? { part: c.part } : {}),
  }));
  const data = entry.under
    ? entries.find((e): e is DataEntry => e.kind === "data" && e.uid === entry.under)
    : undefined;
  if (data) {
    const v = data.root.values[0];
    const said = (x: string | undefined) =>
      x === undefined ? data.root.label : `${data.root.label} · ${x}`;
    rows.push({ id: data.uid, kind: "data", before: said(v?.base), after: said(v?.branch), data });
  }
  return rows;
}

/** The version an added element is not in, and a removed one is gone from. */
const NOT_IN: Partial<Record<string, "base" | "branch">> = { added: "base", removed: "branch" };

/**
 * What the crop of `side` says, `rect` its element's rect there: nothing while the element is there; else an added element is
 * not in base and a removed one not in the branch — the crop is empty and says which; any
 * other — the element is lost there.
 */
export function absentWord(
  entry: Pick<ElementEntry, "kind"> | undefined,
  side: "base" | "branch",
  rect: object | null,
  undrawn = false,
): string | null {
  return rect ? null : lackWord(entry, side, undrawn);
}

/**
 * Over the place an added or removed element has in the version without it: the neighbour that stands there, by name,
 * when it moved (`lens-shift.ts`); else that what is seen there is not the element.
 */
export function placeWord(
  entry: Pick<ElementEntry, "kind"> | undefined,
  side: "base" | "branch",
  shift: LensShift | null,
): string {
  const name = shift?.stander?.name;
  if (name && entry && NOT_IN[entry.kind] === side)
    return side === "base" ? LENS_WORDS.shift.stood(name) : LENS_WORDS.shift.stands(name);
  return lackWord(entry, side, false, true);
}

/** The line under the lens's head on the neighbours an added or removed element moved; none moved — "". */
export function shiftLine(entry: Pick<ElementEntry, "kind">, shift: LensShift | null): string {
  if (!shift || (entry.kind !== "added" && entry.kind !== "removed")) return "";
  const { where, area, names, count, dir } = shift;
  return LENS_WORDS.shift.line(entry.kind, where, area, names, count, dir);
}

/** Why `side` has no such element to show: said in an empty crop, or over the place the element has in the other version. */
export function lackWord(
  entry: Pick<ElementEntry, "kind"> | undefined,
  side: "base" | "branch",
  undrawn = false,
  place = false,
): string {
  // The page has the element but does not draw it here (no box): not «not in this version».
  if (undrawn) return LENS_WORDS.notShown[side];
  if (!entry || NOT_IN[entry.kind] !== side) return LENS_WORDS.absent;
  // Over the place it has in the other version: what is seen there is dimmed and not the element.
  return place ? LENS_WORDS.placeOf[side] : LENS_WORDS.notIn[side];
}
