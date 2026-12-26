// The change a comment is on (`NoteChange`), as the agent reads it in `feedback.md`: its name, where its lines are, and what of
// the same files is not its — «Take it out» puts back exactly these lines. Said from what the branch is told as when the person
// speaks: the round after may tell it otherwise. Pure.

import { spanOf } from "../reasons/span.js";
import type {
  Decision,
  Fragment,
  Named,
  Reason,
  ReasonPart,
  ReasonsFile,
} from "../reasons/types.js";
import { filesOf, ownStretches, type ReasonFile } from "./change-code.js";
import { noteLines } from "./note-lines.js";
import type { LinesAt, NoteChange, NoteLines } from "./types.js";

export const range = (from: number, to: number): string =>
  to > from ? `${from}-${to}` : `${from}`;

/** One piece's own lines: «147-152 (base 154-159)», «24», «base 7 (removed)»; nothing — a piece with no changed lines. */
function piece({ of, lines }: ReasonFile["pieces"][number]): string {
  if (spanOf(of).is === "file") return "";
  const added = ownStretches(of, lines).map(([from, to]) => range(from, to));
  const removed = of.lines.some((l) => l.startsWith("-")) ? range(of.oldStart, of.oldEnd) : null;
  if (!added.length) return `base ${removed} (removed)`;
  return `${added.join(", ")}${removed ? ` (base ${removed})` : ""}`;
}

/** A file's place: «src/a.ts:1-3, 24», «src/b.ts (new file)», «src/b.ts:10-40 (new file)» — only a stretch of it is the change's. */
function placeOf(f: ReasonFile): string {
  if (f.is === "deleted") return `${f.path} (deleted file)`;
  if (f.is === "changed") {
    const places = f.pieces.map(piece).filter(Boolean);
    return places.length ? `${f.path}:${places.join(", ")}` : f.path;
  }
  const whole = f.pieces.every(({ of }) => f.added === of.end - of.start + 1);
  return whole ? `${f.path} (new file)` : `${f.path}:${f.pieces.map(piece).join(", ")} (new file)`;
}

/** The pieces a change or a part of one names. */
export const piecesOf = (
  of: Pick<Reason, "fragments">,
  file: Pick<ReasonsFile, "fragments">,
): Fragment[] => {
  const byId = new Map(file.fragments.map((f) => [f.id, f]));
  return of.fragments.flatMap((x) => byId.get(x.id) ?? []);
};

/**
 * The lines `at` of the change, or of the part, as a comment on it keeps them; null — they are not all its own: another change's
 * stretch of the same piece is not to be put back with it.
 */
export function ownLines(
  at: LinesAt,
  of: Pick<Reason, "fragments">,
  file: Pick<ReasonsFile, "fragments">,
): NoteLines | null {
  const lines = noteLines(at, piecesOf(of, file));
  // What a piece removed is of all who name it.
  if (!lines || at.side === "base") return lines;
  const pieces = new Map(file.fragments.map((f) => [f.id, f]));
  const own = of.fragments.flatMap((x) => {
    const f = pieces.get(x.id);
    return f?.file === at.file ? ownStretches(f, x.lines) : [];
  });
  for (let n = at.from; n <= at.to; n++)
    if (!own.some(([from, to]) => n >= from && n <= to)) return null;
  return lines;
}

/** What the comment asks about, when it is of lines: their piece, with those lines alone. */
function pieceAt(
  of: Pick<Reason, "fragments">,
  file: Pick<ReasonsFile, "fragments">,
  at: NoteLines,
): Named[] {
  const own = new Map(of.fragments.map((x) => [x.id, x]));
  const f = piecesOf(of, file).find((p) => noteLines(at, [p]));
  const x = f && own.get(f.id);
  // What a piece removed is of all who name it: its lines are not told apart (change-code.ts).
  return x ? [at.side === "branch" ? { ...x, lines: [[at.from, at.to]] } : x] : [];
}

/** The decision of the change, or of the part, with these words; undefined — it is told of none such. */
export const decisionOf = (
  of: Pick<Reason, "decisions">,
  what: string | undefined,
): Decision | undefined => of.decisions?.find((d) => d.what === what);

/**
 * `n` — the change's number in the list; `part` — the comment is on that part; of it alone — `lines`, or `decision`. A decision
 * told without a place is somewhere in the change: what stays is counted in the change's files.
 */
export function aboutOf(
  n: number,
  reason: Reason,
  file: Pick<ReasonsFile, "fragments" | "reasons">,
  {
    part,
    lines,
    decision,
  }: { part?: ReasonPart; lines?: NoteLines | null; decision?: Decision } = {},
): NoteChange {
  const of = part ?? reason;
  // To a part its sisters are others, as other changes are: they stay when it goes.
  const others = [
    ...file.reasons.filter((r) => r !== reason),
    ...(part ? (reason.parts ?? []).filter((p) => p !== part) : []),
  ];
  const all = { fragments: file.fragments, reasons: others };
  const files = filesOf(of, all);
  const decided = decision ? filesOf(decision, all) : [];
  const asked = lines
    ? filesOf({ fragments: pieceAt(of, file, lines) }, all)
    : decided.length
      ? decided
      : files;
  const also = [...new Set(asked.flatMap((f) => f.also))];
  return {
    n,
    name: reason.name,
    ...(part ? { part: part.name } : {}),
    code: files.map(placeOf),
    ...(lines ? { lines } : {}),
    ...(decision ? { decision: { what: decision.what, code: decided.map(placeOf) } } : {}),
    others: asked.reduce((sum, f) => sum + f.others, 0),
    ...(also.length ? { also } : {}),
  };
}
