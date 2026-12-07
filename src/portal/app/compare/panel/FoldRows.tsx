// A «values differ» item: one field changed in N rows each its own way. Under the selected item a few rows «was →
// is» with «show all N»; its name with the tail «· values differ» muted is `headline`'s (../headline.tsx).
import { useState } from "react";
import { examplesOf } from "../../../../compare/labels.js";
import type { RowValues } from "../../../../compare/types.js";

/**
 * The rows of the item: up to three, each other before → after first, then all on «show all N». Rows of one edit, after
 * another left them: one is enough to show it.
 */
export function FoldRows({ rows, oneEdit }: { rows: RowValues[]; oneEdit: boolean }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : examplesOf(rows, oneEdit ? 1 : 3);
  return (
    <div className="mt-1.75 overflow-hidden rounded-md text-meta ring-1 ring-border ring-inset">
      {shown.map((r, k) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: rows of one item, in their order
          key={k}
          data-fold-row
          className="flex justify-between gap-2 border-t px-2 py-1 first:border-t-0"
        >
          <span className="min-w-0 truncate text-muted-foreground">{r.row}</span>
          {/* A long value wraps: the edit is often at its end, and the frame shows the whole pair. */}
          <span className="min-w-0 break-words text-right">
            <s className="text-muted-foreground">{r.before || "∅"}</s>
            {" → "}
            {r.after || "∅"}
          </span>
        </div>
      ))}
      {rows.length > shown.length && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="block w-full cursor-pointer border-t px-2 py-1 text-left font-medium underline decoration-border underline-offset-3"
        >
          show all {rows.length} ›
        </button>
      )}
    </div>
  );
}
