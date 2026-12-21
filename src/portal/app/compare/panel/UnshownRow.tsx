// One run of changed lines as the merge dialog shows it (Unshown.tsx `MergeUnshown`): the − / + lines whole, and over them, when
// the screen cannot prove the run (`Unshown.beyond`), the tag and why.
import { cn } from "@/lib/utils";
import type { Unshown } from "../../../../review/types.js";
import { linesWord, UNSHOWN } from "../../../../text/unshown-words.js";

/** A long line wraps, its rest under the code past the − / +: the change can be at its end, and a cut line hides it. */
const LINE = "whitespace-pre-wrap wrap-anywhere pl-[1.2em] -indent-[1.2em]";

/**
 * The lines of one row, as the card shows them: the removed, then the added, each whole (`LINE`). A row the screen cannot
 * prove (`beyond`) says so over its lines — the reason is in the line (`if (!isTouch || !isSafari())`), not in its first half.
 */
export function Row({ row, labelled, path }: { row: Unshown; labelled: boolean; path: string }) {
  const where = linesWord(row.line, row.end);
  return (
    <div data-testid={`unshown-row:${path}:${row.line}`} data-lines={`${row.line}-${row.end}`}>
      {row.beyond && (
        <div className="mt-1.5" data-testid="beyond">
          <span className="rounded bg-kind-changed-soft px-1.5 py-px text-meta font-semibold text-kind-changed-ink">
            {UNSHOWN.beyondTag(row.beyond)}
          </span>
        </div>
      )}
      {(labelled || row.beyond) && (
        <div className="mt-1 text-meta text-muted-foreground">
          {row.beyond ? `${where} · ${UNSHOWN.beyondWhy(row.beyond)}` : where}
        </div>
      )}
      <pre className="mt-1.5 overflow-hidden rounded-md bg-sunk px-2 py-1.5 font-mono text-meta leading-normal">
        {row.minus.map((l, k) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: lines repeat, their order is their identity
          <div key={`m${k}`} className={cn(LINE, "text-danger")}>{`- ${l}`}</div>
        ))}
        {row.plus.map((l, k) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: lines repeat, their order is their identity
          <div key={`p${k}`} className={cn(LINE, "text-state-done")}>{`+ ${l}`}</div>
        ))}
      </pre>
    </div>
  );
}
