// At any moment the page has ONE subject of the check — what «✓ Accept N»
// or A would take: nothing, a group, or an item — and the marks say exactly what belongs to it. The rule lives here, pure;
// the session asks it on every paint, the overlay only draws what each mark says (`strong`, `lit`, `faint`).
//   - nothing: every mark a thin frame with its number, as before the groups;
//   - a group (chosen in the panel, or under the pointer while nothing is chosen or selected): its live members' marks
//     strong on BOTH sides, every other mark of the page faint — a side without a member of the group is all faint and says
//     so (`subjectNote`); the member whose chip the pointer is on is lit (a white ring) as well;
//   - an item (selected — a member of a group or not, an element or a data item): its own elements' marks strong and lit
//     (a data item's root and echo keep their look), every other mark of the page faint (on a page
//     of many changes the selected one is the only bright frame) — a side without the item is all faint and says so; an
//     item on neither side (a step, a request, another state of the page) fades nothing: there is nothing to find there.
// Hover on a card is no subject while something is chosen or selected (the panel decides what to point at); the chip's
// pointer inside the pointed group is.
import { GROUP, ITEM_NOTE } from "../text/group-words.js";
import { otherSide, SIDES, type Side } from "../types.js";
import { type Entry, isElement } from "./list.js";
import { dataNodes, nodesOf } from "./marks.js";
import type { Mark } from "./protocol.js";
import type { DiffItem, SideMarks } from "./types.js";

/** The group the panel points at: its members, its name for the page's note, whether it is chosen (not only hovered). */
export interface PointedGroup {
  uids: readonly string[];
  label: string;
  chosen: boolean;
}

/** The selected item, as the rule needs it: its uid, and its name for the page's note. */
export interface PickedItem {
  uid: string;
  label: string;
  /** The item's line under its name: what the page's note says when it is about the words of both versions. */
  detail?: string;
}

export type Subject =
  | { kind: "none" }
  | { kind: "item"; uid: string; label: string; detail?: string }
  | { kind: "group"; members: ReadonlySet<string>; label: string; lit: string | null };

/** The subject of the check: the selected item, else the group pointed at (with the member whose chip is pointed at), else none. */
export function subjectOf(
  selected: PickedItem | null,
  group: PointedGroup | null,
  lit: string | null,
): Subject {
  if (selected)
    return { kind: "item", uid: selected.uid, label: selected.label, detail: selected.detail };
  if (group?.uids.length)
    return {
      kind: "group",
      members: new Set(group.uids),
      label: group.label,
      lit: lit && group.uids.includes(lit) ? lit : null,
    };
  return { kind: "none" };
}

/**
 * The nodes of the subject's own marks on one side: `own` — not faint; `strong` — its elements (a frame that stands out);
 * `lit` — all of an item's elements, the pointed member's of a group. A selected data item's root, own elements and echo are
 * its own but keep their look — a solid outline with the number, a dashed «↳N», an objection's dark ring.
 */
function ownNodes(subject: Subject, side: Side, entries: readonly Entry[]) {
  const own = new Set<number>();
  const strong = new Set<number>();
  const lit = new Set<number>();
  if (subject.kind === "none") return { own, strong, lit };
  for (const e of entries) {
    if (subject.kind === "item" ? e.uid !== subject.uid : !subject.members.has(e.uid)) continue;
    if (e.kind === "data") {
      if (subject.kind === "item" && e.live && e.marks)
        for (const d of dataNodes(e.marks, side)) own.add(d.i);
      continue;
    }
    if (!isElement(e) || !e.live) continue;
    for (const i of nodesOf(e.item, side)) {
      own.add(i);
      strong.add(i);
      if (subject.kind === "item" || subject.lit === e.uid) lit.add(i);
    }
  }
  return { own, strong, lit };
}

/**
 * Dress both sides' marks for the subject: `strong` (and `lit`) on the subject's own elements, `faint` on every mark not its own — but
 * for an item that is on neither side, which fades nothing. Returns whether the subject has any mark on each side.
 */
export function dressMarks(
  marks: Record<Side, Mark[]>,
  subject: Subject,
  entries: readonly Entry[],
): Record<Side, boolean> {
  const has: Record<Side, boolean> = { base: false, branch: false };
  if (subject.kind === "none") return has;
  const nodes = {
    base: ownNodes(subject, "base", entries),
    branch: ownNodes(subject, "branch", entries),
  };
  for (const side of SIDES) has[side] = nodes[side].own.size > 0;
  const fade = subject.kind === "group" || has.base || has.branch;
  for (const side of SIDES) {
    const { own, strong, lit } = nodes[side];
    for (const m of marks[side]) {
      if (strong.has(m.i)) m.strong = true;
      if (lit.has(m.i)) m.lit = true;
      if (!own.has(m.i) && fade) m.faint = true;
    }
  }
  return has;
}

/**
 * A branch told as reasons is decided by its open change: the elements of its differences (`uids`) and what carries its number `n`
 * stand out on both sides, whatever item of the list is chosen — that one keeps the rest of its look. The others are not faded
 * for it: each is the next one to open.
 */
export function markOpen(
  marks: Record<Side, Mark[]>,
  n: number,
  uids: ReadonlySet<string>,
  entries: readonly Entry[],
): void {
  const change: Subject = { kind: "group", members: uids, label: "", lit: null };
  for (const side of SIDES) {
    const { strong } = ownNodes(change, side, entries);
    for (const m of marks[side]) {
      const own = m.n === n || strong.has(m.i);
      if (own) m.strong = true;
      else delete m.strong;
      if (own) delete m.faint;
    }
  }
}

/** What the person has in hand: its entries, its number in the panel's list, the nodes it stands at without an entry. */
export interface InHand {
  uids: ReadonlySet<string>;
  n?: number;
  nodes?: readonly number[];
}

/**
 * One frame on the page: of both sides' paint only what is in hand stays — its elements, its number, what followed from it, the
 * line where it stood. The values the person points at in the block of noise are their own question, and stay.
 */
export function keepInHand(
  paint: Record<Side, SideMarks>,
  hand: InHand,
  entries: readonly Entry[],
): void {
  const { uids, n, nodes = [] } = hand;
  const subject: Subject = { kind: "group", members: uids, label: "", lit: null };
  const data = entries.filter((e) => e.kind === "data" && e.live && uids.has(e.uid));
  for (const side of SIDES) {
    const { own } = ownNodes(subject, side, entries);
    for (const e of data)
      if (e.kind === "data" && e.marks) for (const d of dataNodes(e.marks, side)) own.add(d.i);
    if (side === "branch") for (const i of nodes) own.add(i);
    const mine = (m: Mark) =>
      own.has(m.i) ||
      m.data === "noise" ||
      (n !== undefined && [m.n, m.of, m.effectOf].includes(n));
    paint[side].marks = paint[side].marks.filter(mine);
    paint[side].seams = paint[side].seams.filter((s) => s.of !== undefined && own.has(s.of));
  }
}

/**
 * The change stands on several alike elements, and each of them is a place of it: framed as its first one is. The dot they carry
 * otherwise keeps the page readable while the frames of everything are on it unasked.
 */
export function frameRepeats(paint: Record<Side, SideMarks>, entries: readonly Entry[]): void {
  for (const side of SIDES) {
    const at = new Map<number, Mark[]>();
    for (const m of paint[side].marks) at.set(m.i, [...(at.get(m.i) ?? []), m]);
    for (const e of entries) {
      if (!isElement(e) || !e.live || !e.item.repeat) continue;
      const marks = e.item.repeat[side].flatMap((i) => at.get(i) ?? []);
      const n = marks.find((m) => m.n !== undefined)?.n;
      for (const m of marks) {
        if (m.style === "dot") m.style = "outline";
        if (m.n === undefined && n !== undefined) m.of = n;
      }
    }
  }
}

/**
 * What a side says over its page when the subject has no element there: the elements are in the other version only, or
 * (a group) the group's items are all in other states of the page. null — the subject is on this side, or none, or an item
 * on neither side (the page is not faded for it).
 */
export function subjectNote(
  subject: Subject,
  side: Side,
  has: Record<Side, boolean>,
): string | null {
  if (subject.kind === "none" || has[side]) return null;
  const other = otherSide(side);
  if (subject.kind === "item") {
    if (!has[other]) return null;
    // Words that turned into a link are in this version too, as text — say that, not «nothing
    // of it here» (the item's own line: «column header “Notes” was text in base — a link in branch»).
    if (
      subject.detail &&
      /\bwas (text|a link|a button) in base\b|\bwere (text|links|buttons) in base\b/.test(
        subject.detail,
      )
    )
      return `${subject.label} · ${subject.detail}`;
    return ITEM_NOTE.nothingIn(subject.label, side, other);
  }
  return has[other]
    ? GROUP.nothingIn(subject.label, side, other)
    : GROUP.nothingOnPage(subject.label);
}

/**
 * The lens is about its element
 * only. Of one side's paint it keeps the marks of the changes inside the element (`nodesOf` its parts: their fill, dot)
 * — not a ghost of base, not the element's own frame (the crop is the element), not another item's
 * mark, nor a seam. A kept mark says only where and what kind (the fields listed): no number, no verdict — the lens's
 * rows and numbers say them. `items` — the elements in the lens: one, or (step 3) a group's members.
 */
export function lensPaint(paint: SideMarks, items: readonly DiffItem[], side: Side): SideMarks {
  const own = new Set<number>();
  const self = new Set<number>();
  for (const item of items) {
    const i = item[side];
    if (i !== undefined) self.add(i);
    for (const c of item.children ?? []) for (const k of nodesOf(c, side)) own.add(k);
  }
  const marks = paint.marks.flatMap((m): Mark[] => {
    // In the lens only the changes inside, numbered by the portal — no ghost of base (its frame and
    // arrow lay over the parts the numbers point at).
    if (m.style === "ghost" || !own.has(m.i) || self.has(m.i)) return [];
    // Not `faint`: the lens has its own crop and dimming, «only the selected» is about the page — a group's
    // members in the lens keep their marks while one of them is selected.
    const kept: Mark = { i: m.i, kind: m.kind, style: m.style };
    if (m.strong) kept.strong = true;
    if (m.lit) kept.lit = true;
    return [kept];
  });
  return { marks, seams: [] };
}
