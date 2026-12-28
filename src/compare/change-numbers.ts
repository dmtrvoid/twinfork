// Whose number a place on the site carries on a branch told as reasons: the change's, as its card, its tile and its keys have it —
// never the place's own number in Twinfork's list, which is another count on the same screen. A difference is of an edit, an edit
// is lines of the diff, and a change names the lines that are its own. Pure.

import type { EditSubject } from "../review/types.js";
import type { ToldPair } from "./anchor.js";
import type { Entry } from "./list.js";
import type { Place } from "./look-entry.js";
import type { Row } from "./rows.js";

type Lines = EditSubject["parts"][number];

/** A piece of the diff as a change names it (reasons/types.ts): `lines` — its own of the branch's; absent — the piece whole. */
interface Piece extends Lines {
  role: "main" | "supporting" | "test";
  lines?: [number, number][];
}

/** What of the diff a change, or a part of one, is told by, for its place on the page (`madeBy`). */
export interface CodeOf {
  /** Its main lines: what only helps them is no place of it. */
  own: readonly CodePiece[];
  /** The main lines of the other changes, and of the change's other parts when it is a part's. */
  others: readonly CodePiece[];
}
export type CodePiece = Omit<Piece, "role">;

/** A change as the site has to know it. */
export interface ToldChangeMark {
  n: number;
  /** What its card is headed. */
  name?: string;
  accepted: boolean;
  /** The pieces of the diff it is made of. */
  pieces: Piece[];
}

/** The branch as it was told, and where the person is in it. */
export interface ChangesTold {
  list: readonly ToldChangeMark[];
  /** Which element of base is which of the branch, where the telling says it. */
  same?: readonly ToldPair[];
  /**
   * The open change; null — none is. `look` — the place it is looked at by, once the way there was walked; null — its telling names
   * none, or the way is not over: the page may have another element of those words meanwhile.
   */
  open: { n: number; look: Place | null } | null;
}

const meet = (a: number, b: number, c: number, d: number) => a <= b && c <= d && a <= d && c <= b;

/** The edit's lines and the piece's are the same lines: of the branch's file, or — what was only removed — of base's. */
export const shares = (e: Lines, p: CodePiece): boolean =>
  e.file === p.file &&
  ((p.lines ?? [[p.start, p.end]]).some(([from, to]) => meet(e.start, e.end, from, to)) ||
    (p.end < p.start && meet(e.oldStart, e.oldEnd, p.oldStart, p.oldEnd)));

/** The one change the edit is of; undefined — none names its lines, or several do: a number that may be another's says nothing. */
export function changeOfEdit(
  parts: readonly Lines[],
  told: readonly ToldChangeMark[],
): ToldChangeMark | undefined {
  const naming = (role?: Piece["role"]) =>
    told.filter((c) =>
      c.pieces.some((p) => (!role || p.role === role) && parts.some((e) => shares(e, p))),
    );
  // Code several changes need is of the one it is the point of.
  const main = naming("main");
  const of = main.length ? main : naming();
  return of.length === 1 ? of[0] : undefined;
}

/** What each edit of the list and each difference it was seen by is of; one that may be another edit's says nothing. */
export function changesOfRows(
  rows: readonly Row[],
  told: readonly ToldChangeMark[],
): Map<string, ToldChangeMark> {
  const out = new Map<string, ToldChangeMark>();
  for (const r of rows) {
    if (!("edit" in r)) continue;
    const of = changeOfEdit(r.edit.edit.parts, told);
    if (!of) continue;
    out.set(r.edit.uid, of);
    for (const e of r.edit.evidence) if (!r.edit.maybe.has(e.uid)) out.set(e.uid, of);
  }
  return out;
}

/**
 * The differences on screen this very code made: by its main lines, for sure, and by no other's. One that may be another edit's, one
 * another change's main lines made as well, one made by lines two changes call their point, one that is its for want of another edit
 * — none of them is its place. Nor is an
 * element with several differences in it (`reworked`) unless some of its lines are told to be this very code's: else the person would be
 * shown the whole of it for nothing — the card another change took out, under the name of a section that is not drawn today.
 */
export function madeBy(rows: readonly Row[], { own, others }: CodeOf): Entry[] {
  const edits = rows.flatMap((r) => ("edit" in r ? [r.edit] : []));
  const by = (code: readonly CodePiece[]) =>
    edits
      .filter((r) => r.edit.parts.some((e) => code.some((p) => shares(e, p))))
      .flatMap((r) =>
        r.evidence.filter(
          (e) =>
            !r.maybe.has(e.uid) && !r.answered.has(e.uid) && !r.edit.byDefault?.includes(e.uid),
        ),
      );
  /** Of such an element's lines, some are told to be this code's: the difference it made is in there. */
  const inside = new Set(
    by(own).flatMap((e) =>
      edits.some(
        (r) =>
          r.edit.lines?.[e.uid]?.own.length &&
          r.edit.parts.some((x) => own.some((p) => shares(x, p))) &&
          !r.edit.parts.some((x) => others.some((p) => shares(x, p))),
      )
        ? [e.uid]
        : [],
    ),
  );
  const theirs = new Set(by(others).map((e) => e.uid));
  return [...new Set(by(own))].filter((e) =>
    e.kind === "reworked" ? inside.has(e.uid) : !theirs.has(e.uid),
  );
}
