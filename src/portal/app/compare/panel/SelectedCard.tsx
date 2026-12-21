// The panel's selected row drawn beside the list — an edit, an entry, a task: one card, whole.
import { markIn, useReviewView } from "../review/state";
import { EditCard } from "./EditCard";
import { EntryCard } from "./ItemCard";
import { usePanelRows } from "./rows";
import { TaskRow } from "./TaskRow";

/**
 * The selected item beside the list (from 768 px up): its card — an entry's or a task's — the
 * panel's selected row; nothing selected — how to pick one.
 */
export function SelectedCard() {
  const { picked } = usePanelRows();
  const view = useReviewView();
  if (picked && "entry" in picked)
    return (
      <ul className="m-0 p-1.5" data-selected-card>
        <EntryCard entry={picked.entry} mode="aside" />
      </ul>
    );
  if (picked && "edit" in picked)
    return (
      <ul className="m-0 p-1.5" data-selected-card>
        <EditCard row={picked.edit} mode="aside" />
      </ul>
    );
  if (picked)
    return (
      <ul className="m-0 p-1.5" data-selected-card>
        <TaskRow
          view={picked.task}
          n={picked.n}
          mark={markIn(view, picked.task.uid)}
          selected
          mode="aside"
          review={!!view}
        />
      </ul>
    );
  return (
    <p className="px-3 py-3 text-ui text-muted-foreground">Pick an item on the left — or J / K.</p>
  );
}
