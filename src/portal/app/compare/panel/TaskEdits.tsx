// What the branch did at a task's element, inside the task's card: the edits by their numbers and names, each leading to its
// own card in the list — the decision is there.
import type { EditRow } from "../../../../compare/edit-rows.js";
import { useCompare } from "../model";
import { EditTitle } from "./EditCard";

export function TaskEdits({ rows }: { rows: readonly EditRow[] }) {
  const { actions } = useCompare();
  return rows.map((r) => (
    <li key={r.uid} className="list-none">
      <button
        type="button"
        data-testid={`task-edit:${r.uid}`}
        onClick={() => actions.select(r.uid)}
        className="flex w-full min-w-0 cursor-pointer items-baseline gap-1.75 rounded-sm text-left text-ui hover:underline"
      >
        <span className="w-2.5 shrink-0 text-right text-caption text-muted-foreground tabular-nums">
          {r.n}
        </span>
        <span className="min-w-0">
          <EditTitle edit={r.edit} />
        </span>
      </button>
    </li>
  ));
}
