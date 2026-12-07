// The lines «Code» shows for an element a component of a changed file draws in a production build (`DiffItem.ownFile`):
// that file's edit, run by run, − / + — at most `OWN_LINES_MAX` of them; the rest is a count.
// A leaf over the branch map's file, apart from the card so its cap and its «nothing to show» are tested without a browser.

import type { MapFile } from "../../../../branchmap/types.js";
import { byLine, pairedRemoved, runOf } from "../../../../branchmap/unshown.js";

/** Changed lines (− and + together) a card shows of the file; past them — «N more». */
export const OWN_LINES_MAX = 12;

export type OwnRun = ReturnType<typeof runOf>;

/**
 * The runs of `file`'s edit within `max` lines, and how many changed lines are left out. No runs — nothing to show (no such
 * file, its lines not kept): the card says «no line of code» instead.
 */
export function ownRuns(
  file: Pick<MapFile, "hunks" | "addedLines" | "removedLines"> | undefined,
  max = OWN_LINES_MAX,
): { runs: OwnRun[]; more: number } {
  if (!file) return { runs: [], more: 0 };
  const added = byLine(file.addedLines);
  const removed = byLine(pairedRemoved(file));
  const all = file.hunks
    .filter((h) => h.lines > 0)
    .map((h) =>
      runOf(
        Array.from({ length: h.lines }, (_, k) => h.start + k),
        added,
        removed,
      ),
    )
    .filter((r) => r.minus.length || r.plus.length);
  const runs: OwnRun[] = [];
  let room = max;
  let more = 0;
  for (const r of all) {
    const n = r.minus.length + r.plus.length;
    if (room <= 0) {
      more += n;
      continue;
    }
    if (n <= room) {
      runs.push(r);
      room -= n;
      continue;
    }
    // The first run past the room: as much of it as fits, the removed lines first.
    const minus = r.minus.slice(0, room);
    const plus = r.plus.slice(0, Math.max(0, room - minus.length));
    runs.push({ ...r, minus, plus });
    more += n - minus.length - plus.length;
    room = 0;
  }
  return { runs, more };
}
