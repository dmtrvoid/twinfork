// «always the exemplar»): a group's lens is shown by what kind of group it is — one answer,
// read by the session (what the agents focus) and the portal (what the band draws). Pure.
//   - `frames` (C): every member changed only its place or size (a shift, a size; a reworked member whose every change
//     inside is one of those) — no content to look at: frames of the members and their parts from the snapshots;
//   - `exemplar`: any other — one member large (live, as an element's lens): the exemplar, the member that says the most
//     of what most members say (`exemplarOf`); the pattern's lines numbered on it, all members as frames in a strip,
//     each «like the exemplar» or how it differs. Another member picked goes «into» it (its own lens under the group's
//     crumbs); back — the exemplar again. One view for members
//     that stand together and those spread over the page, the canvas over the band shows where they are.
// A group of steps (`steps`) has no lens: its items have no element on the page; nor has a group with no member live.
import { GROUP_LENS_WORDS } from "../text/lens-words.js";
import type { Side } from "../types.js";
import type { Group } from "./groups.js";
import type { GroupLensShape } from "./lens-subject.js";
import { type ElementEntry, type Entry, explainOf, isElement } from "./list.js";
import { isGeometryKind, type Rect, type Snapshot } from "./protocol.js";
import { endOf, type GroupLine, groupLines } from "./rework-words.js";
import type { DiffItem, ExplainLine } from "./types.js";

/**
 * The group in the lens, as the screen holds it (`CompareState.lensGroup`): what the session read of the group when the
 * lens opened it, and again on every new list.
 */
export interface GroupLensView {
  /** The group's key (`Group.key`). */
  key: string;
  shape: GroupLensShape;
  /** The group's title, as its card says it («Slot rows Mon…Sun»). */
  title: string;
  /** Its members on the page, in list order. */
  members: string[];
  /** The member shown large (its element is the lens's live one, `CompareState.lens`); null in C, or it left the page. */
  big: string | null;
  /** The exemplar (`exemplarOf`); `big` is another member — the lens went into that member. Null in C. */
  exemplar: string | null;
  /** The group's pattern, each line with the members that say it. */
  lines: PatternLine[];
  /** Each member in each version as frames (the snapshots): C's view, B's strip, A's lit members in the block. */
  frames: Record<Side, MemberFrame[]>;
}

/** Only its place or size changed: a shift, a size, a move in the page's structure. */
export const placeOnly = (kind: DiffItem["kind"]) => isGeometryKind(kind) || kind === "moved";

/** The element changed only its place or size — itself, or (reworked) every change inside it. */
export function layoutOnly(item: DiffItem): boolean {
  if (item.kind !== "reworked") return placeOnly(item.kind);
  const kids = item.children ?? [];
  return kids.length > 0 && kids.every((c) => placeOnly(c.kind));
}

/** The group's members on the page now, in list order. */
export function liveMembers(group: Group, entries: readonly Entry[]): ElementEntry[] {
  const byUid = new Map(entries.map((e) => [e.uid, e]));
  return group.members.flatMap((uid) => {
    const e = byUid.get(uid);
    return e && isElement(e) && e.live ? [e] : [];
  });
}

/** The box round `rects`; null — none. */
export function unionOf(rects: readonly Rect[]): Rect | null {
  if (!rects.length) return null;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    w: Math.max(...rects.map((r) => r.x + r.w)) - x,
    h: Math.max(...rects.map((r) => r.y + r.h)) - y,
  };
}

/** A node's box in a snapshot while it is visible; null — none, or hidden. */
const visibleRect = (snap: Snapshot, i: number | undefined): Rect | null => {
  const n = i === undefined ? undefined : snap.nodes[i];
  return n?.visible ? n.rect : null;
};

/** How a group's lens shows it; null — it has none (a group of steps, or no member on the page). */
export function groupLensShape(group: Group, entries: readonly Entry[]): GroupLensShape | null {
  if (group.kind !== "change") return null;
  const items = liveMembers(group, entries).map((e) => e.item);
  if (!items.length) return null;
  return items.every(layoutOnly) ? "frames" : "exemplar";
}

/**
 * The member shown first — the one that says the most of what at least half the members say, and
 * the least of its own; the first in list order of those alike. On «Slot rows» it is a row like Mon, not Sat
 * (Sat says «Skip · Hold» and «move 2.2» of its own).
 */
export function exemplarOf(members: readonly ElementEntry[]): string | null {
  const said = members.map((e) => new Set(explainOf(e).map((l) => l.shape)));
  const count = new Map<string, number>();
  for (const shapes of said) for (const sh of shapes) count.set(sh, (count.get(sh) ?? 0) + 1);
  const common = (sh: string) => (count.get(sh) ?? 0) * 2 >= members.length;
  let best: { uid: string; score: number; own: number } | null = null;
  members.forEach((e, k) => {
    const shapes = [...(said[k] ?? [])];
    const score = shapes.filter(common).length;
    const own = shapes.length - score;
    if (!best || score > best.score || (score === best.score && own < best.own))
      best = { uid: e.uid, score, own };
  });
  return (best as { uid: string } | null)?.uid ?? null;
}

/** A change inside a member as a frame draws it: its kind, its box relative to the member's (snapshot). */
export interface FramePart {
  /** The change inside (`DiffItem.id` of the child); the member's own when it changed as a whole. */
  id: string;
  kind: DiffItem["kind"];
  box: Rect;
}

/** A member in one version as frames: its box in the page (snapshot), its changes inside, its parts that did not change. */
export interface MemberFrame {
  uid: string;
  box: Rect;
  parts: FramePart[];
  /** The parts that did not change (relative to the member's box): a faint frame each, for the member's shape. */
  kept: Rect[];
}

/** The parts that did not change a frame draws at most: the member's shape, not its every node. */
const KEPT_MAX = 8;

/**
 * Each member in each version as frames, from the snapshots — no pixels of
 * other members are the portal's. Its parts are its changes inside, each where that version has it (an added
 * part only in the branch, a removed one only in base); a member that changed as a whole is one part of its own kind.
 */
export function groupFrames(
  members: readonly ElementEntry[],
  snaps: Record<Side, Snapshot | null>,
): Record<Side, MemberFrame[]> {
  const sideOf = (side: Side): MemberFrame[] => {
    const s = snaps[side];
    if (!s) return [];
    return members.flatMap((e) => {
      const box = visibleRect(s, e.item[side]);
      if (!box) return [];
      const rel = (r: Rect): Rect => ({ x: r.x - box.x, y: r.y - box.y, w: r.w, h: r.h });
      const kids = e.item.kind === "reworked" ? (e.item.children ?? []) : [];
      const parts: FramePart[] = kids.length
        ? kids.flatMap((c) => {
            const r = visibleRect(s, c[side]);
            return r ? [{ id: c.id, kind: c.kind, box: rel(r) }] : [];
          })
        : [{ id: e.item.id, kind: e.item.kind, box: rel(box) }];
      return [{ uid: e.uid, box, parts, kept: keptParts(s, e.item[side], kids, side).map(rel) }];
    });
  };
  return { base: sideOf("base"), branch: sideOf("branch") };
}

/** A line of the group's pattern and the members that say it — the row lights only them. */
export interface PatternLine extends GroupLine {
  members: string[];
}

/** The group's pattern (`groupLines`): each line once, the most said first, with the members that say it. */
export function patternLines(members: readonly ElementEntry[]): PatternLine[] {
  const said = members.map((e) => explainOf(e));
  return groupLines(said).map((line) => ({
    ...line,
    members: members.flatMap((e, k) =>
      said[k]?.some((l) => l.shape === line.shape) ? [e.uid] : [],
    ),
  }));
}

/**
 * The strip: what a member says otherwise than the exemplar — a line of its own first, else a line of the
 * exemplar it lacks; null — it says what the exemplar says.
 */
export function differsFrom(
  exemplar: readonly ExplainLine[],
  member: readonly ExplainLine[],
): string | null {
  const theirs = new Set(exemplar.map((l) => l.shape));
  const own = new Set(member.map((l) => l.shape));
  const extra = member.find((l) => !theirs.has(l.shape));
  if (extra) return GROUP_LENS_WORDS.differs(`${extra.sign} ${extra.text}`);
  const lack = exemplar.find((l) => !own.has(l.shape));
  return lack ? GROUP_LENS_WORDS.lacks(`${lack.sign} ${lack.text}`) : null;
}

/**
 * The member's parts that did not change, for its shape: the outermost meaningful visible elements inside it that are not
 * a change inside nor in one, at most KEPT_MAX.
 */
function keptParts(
  s: Snapshot,
  root: number | undefined,
  kids: readonly DiffItem[],
  side: Side,
): Rect[] {
  if (root === undefined) return [];
  const tree = { n: s.nodes };
  const changed = new Set(kids.flatMap((c) => c[side] ?? []));
  const out: Rect[] = [];
  for (let i = root + 1, end = endOf(tree, root); i < end && out.length < KEPT_MAX; i++) {
    const n = s.nodes[i];
    const own = n && !changed.has(i) && n.meaningful && n.visible;
    if (own) out.push(n.rect);
    // A change inside, or a part taken: what is inside it is not looked at.
    if (own || changed.has(i)) i = endOf(tree, i) - 1;
  }
  return out;
}
