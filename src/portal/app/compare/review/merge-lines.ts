// The merge dialog's list in the unit of its title — one line per decision. The title counts decisions
// (a group of changes is one, a step goes with its element: review/decisions.ts), so the list folds the same way, by the
// same rule (`decisionOf`), or «5 decisions not made» stands over eleven lines.
import { groupTitle } from "../../../../compare/groups.js";
import { madeOfEdits } from "../../../../review/counting.js";
import { decisionOf, entriesOf } from "../../../../review/decisions.js";
import type { ReviewItem } from "../../../../review/types.js";

/** One line of the dialog: the items of one decision that hold the merge, list order (never empty). */
export interface MergeLine {
  ids: [string, ...string[]];
  /** A group's line (two or more of its members hold the merge): its name, and how many members the count holds. */
  group?: { title: string; held: number };
}

/**
 * The items that hold the merge (`open`, then `recheck` — accepted, not checked in this round; list order) as the dialog's
 * lines, over the review's `items`; `held` — the items the count holds (`countsItem`), the set the keeper counts with; `block` —
 * the ids of «Nothing differs» (`Readiness.same`), one line as they are one decision. An
 * item to recheck whose decision is not made anyway goes on that decision's line: the title does not count it apart.
 */
export function mergeLines(
  open: readonly string[],
  recheck: readonly string[],
  items: readonly ReviewItem[],
  held: { has(id: string): boolean },
  block?: ReadonlySet<string>,
): { open: MergeLine[]; recheck: MergeLine[] } {
  const entries = entriesOf(items);
  const unit = decisionOf(entries, held, !madeOfEdits(items), block);
  const opened = new Map<string, MergeLine>();
  const rechecked = new Map<string, MergeLine>();
  const add = (id: string, into: Map<string, MergeLine>) => {
    const { key, group } = unit(id);
    const line = opened.get(key) ?? into.get(key);
    if (line) {
      line.ids.push(id);
      // A group's name once two of its members are on the line: one member alone is said by its own name.
      if (group && !line.group)
        line.group = { title: groupTitle(group.of, entries), held: group.held };
    } else into.set(key, { ids: [id] });
  };
  for (const id of open) add(id, opened);
  for (const id of recheck) add(id, rechecked);
  return { open: [...opened.values()], recheck: [...rechecked.values()] };
}
