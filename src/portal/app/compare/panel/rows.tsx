// The screen's rows read once per panel: the list's page groups
// with the tasks put in, the rows top to bottom — the same order the page numbers its elements by (src/compare/rows.ts) —
// the items' numbers, the elements that stand in for a data item while it waits, and the selected row. `ItemPanel` reads them; the list, the cards, the rail and the collapsed bar take them from here — a
// card does not read the list again.
import { createContext, type ReactNode, useContext, useMemo } from "react";
import { type Group, groupIndex, groupsOf } from "../../../../compare/groups.js";
import { type Entry, listSections, standIns } from "../../../../compare/list.js";
import {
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
  /** The selected row and where it stands among `rows`; none — undefined and -1. */
  picked: Row | undefined;
  at: number;
}

const Rows = createContext<PanelRows | null>(null);

/** Reads the rows for everything inside: the panel's root. */
export function PanelRowsProvider({ children }: { children: ReactNode }) {
  const { state } = useCompare();
  const { entries, tasks, app, selection } = state;
  const read = useMemo(() => {
    const aside = stepsAside(entries);
    const { attached } = aside;
    const { pages, offPage, lines, earlier } = listSections(aside.entries);
    const rows = screenRows(entries, tasks, app);
    const ordered = rows.flatMap((r) => ("entry" in r ? [r.entry] : []));
    const groups = groupsOf(entries);
    return {
      pages: withTasks(pages, tasks, app),
      offPage,
      lines,
      earlier,
      rows,
      numbers: new Map(ordered.map((e, k) => [e.uid, k + 1])),
      standIns: standIns(entries),
      groups,
      groupOf: groupIndex(groups),
      attached,
    };
  }, [entries, tasks, app]);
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
