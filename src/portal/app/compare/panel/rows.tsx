// The screen's rows read once per panel: the list's page groups
// with the tasks put in, the rows top to bottom — the same order the page numbers its elements by (src/compare/rows.ts) —
// the items' numbers, the elements that stand in for a data item while it waits, and the selected row. `ItemPanel` reads them; the list, the cards, the rail and the collapsed bar take them from here — a
// card does not read the list again.
import { createContext, type ReactNode, useContext, useMemo } from "react";
import {
  type EditIndex,
  type EditRow,
  editIndex,
  isWaiting,
} from "../../../../compare/edit-rows.js";
import { type Group, groupIndex, groupsOf } from "../../../../compare/groups.js";
import { type Entry, listSections, standIns } from "../../../../compare/list.js";
import {
  isOwn,
  numbersOf,
  type PageGroup,
  type Row,
  rowAt,
  screenRows,
  withTasks,
} from "../../../../compare/rows.js";
import { stepsAside } from "../../../../compare/step-cause.js";
import { useCompare } from "../model";

export interface PanelRows {
  /** The list's page groups, the tasks put in (`withTasks`): what the list draws. */
  pages: PageGroup[];
  /** The entries no page shows: «Off the page». */
  offPage: Entry[];
  /** The lines of state under the items. */
  lines: Entry[];
  /** Of states the person left: «Earlier states», no row, no number. */
  earlier: Entry[];
  /** The rows top to bottom, tasks and entries (`screenRows`): the rail, the bar and J / K go by them. */
  rows: Row[];
  /** An entry's uid → its number in the list, from 1 (a task has none: it says «Task <n>»). */
  numbers: Map<string, number>;
  /** The groups of items (`groupsOf`): a bar over their members, a count, «Accept all». */
  groups: Group[];
  /** An entry's uid → its group (a `step` group's head too): read once, not per render of the list. */
  groupOf: Map<string, Group>;
  /** A data item → the first element waiting under it (`standIns`): its card says «Checking…» meanwhile. */
  standIns: ReturnType<typeof standIns>;
  /**
   * The steps done in one version that stand under an element — by that item's
   * uid, in list order. No rows of their own: the item's card says them, accepting it accepts them.
   */
  attached: Map<string, Entry[]>;
  /** The edits of the branch the list is made of: what the page on screen shows, the rest; null — not made of edits. */
  edits: {
    index: EditIndex;
    here: EditRow[];
    next: EditRow[];
    /** The differences no edit explains. */
    loose: Entry[];
    /** A difference was found whose edit is not told yet. */
    waiting: boolean;
  } | null;
  /** The selected row and where it stands among `rows`; none — undefined and -1. */
  picked: Row | undefined;
  at: number;
}

const Rows = createContext<PanelRows | null>(null);

/** Reads the rows for everything inside: the panel's root. */
export function PanelRowsProvider({ children }: { children: ReactNode }) {
  const { state } = useCompare();
  const { entries: all, tasks, app, selection, path, alone, landed } = state;
  const walk = state.walk.on;
  const review = state.review?.review;
  const read = useMemo(() => {
    const index = review ? editIndex(review.items, review.rounds.at(-1)?.n ?? 0) : null;
    // A difference an edit explains stands in its card: the rest of the list is read without it.
    const own = index ? all.filter((e) => isOwn(e, index)) : all;
    const loose = own.filter((e) => !!index?.loose.has(e.uid));
    const entries = index ? own.filter((e) => !loose.includes(e)) : own;
    const aside = stepsAside(entries);
    // The steps under a difference an edit explains are said in the edit's card.
    const { attached } = index ? stepsAside(all) : aside;
    const { pages, offPage, lines, earlier } = listSections(aside.entries);
    const rows = screenRows(all, tasks, app, index && { index, path, walk, alone, landed });
    const edits = rows.flatMap((r) => ("edit" in r ? [r.edit] : []));
    // An edit is what a group of changes stood for: in a list of edits nothing is grouped.
    const groups = index ? [] : groupsOf(entries);
    return {
      pages: withTasks(pages, tasks, app),
      offPage,
      lines,
      earlier,
      rows,
      edits: index && {
        index,
        here: edits.filter((e) => e.here),
        next: edits.filter((e) => !e.here),
        loose,
        waiting: all.some((e) => isWaiting(e, index)),
      },
      numbers: numbersOf(rows),
      standIns: standIns(entries),
      groups,
      groupOf: groupIndex(groups),
      attached,
    };
  }, [all, tasks, app, review, path, walk, alone, landed]);
  const value = useMemo(() => {
    const at = rowAt(read.rows, selection);
    return { ...read, at, picked: at >= 0 ? read.rows[at] : undefined };
  }, [read, selection]);
  return <Rows.Provider value={value}>{children}</Rows.Provider>;
}

/** The panel's rows (`PanelRowsProvider` above). */
export function usePanelRows(): PanelRows {
  const rows = useContext(Rows);
  if (!rows) throw new Error("usePanelRows: outside the review panel (PanelRowsProvider)");
  return rows;
}
