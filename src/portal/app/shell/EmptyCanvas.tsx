// The canvas with no review open: what it says, and when (the start's words, EMPTY_CANVAS; the decision is
// empty-canvas.ts), and the branches to review, in the middle (branches/BranchTable.tsx).
import { EMPTY_CANVAS } from "../../../text/shell-words.js";
import { BranchTable } from "../branches/BranchTable";
import { useBranches } from "../branches/store";
import { branchTableRows } from "../branches/table-rows";
import { latestReady, usePairs } from "../pairs/store";
import { Canvas } from "./Canvas";
import { emptyCanvasSays } from "./empty-canvas";

/**
 * The canvas with no review open: it says how to
 * begin — no branches at all, a review starting, or the branches on the left. Nothing until the lists load.
 */
export function EmptyCanvas() {
  const { pairs, loaded } = usePairs();
  const branches = useBranches();
  const says = emptyCanvasSays({
    loaded: loaded && branches.loaded,
    branchesError: !!branches.error,
    branches: branches.branches.length,
    reviews: [...pairs.values()].map((p) => p.status),
    // A review that is up: the portal opens it in a moment (App.tsx), nothing to say meanwhile.
    opening: latestReady(pairs) !== undefined,
  });
  const rows = branchTableRows(branches.branches, [...pairs.values()]);
  if ((says === "no-reviews" || says === "starting") && rows.length)
    return (
      <Canvas>
        <div data-testid="empty-canvas" className="overflow-y-auto px-9 py-7">
          <BranchTable rows={rows} />
          {says === "starting" && (
            <p className="mt-4 text-ui text-muted-foreground">{EMPTY_CANVAS.starting}</p>
          )}
        </div>
      </Canvas>
    );
  return (
    <Canvas>
      <div
        data-testid="empty-canvas"
        className="m-auto flex max-w-104 flex-col items-center gap-1 px-6 text-center"
      >
        {says === "no-branches" && (
          <>
            <h1 className="text-title font-semibold">{EMPTY_CANVAS.noBranches.title}</h1>
            <p className="text-ui text-muted-foreground">
              {EMPTY_CANVAS.noBranches.text}{" "}
              <code className="font-mono text-caption">{EMPTY_CANVAS.noBranches.command}</code>
            </p>
          </>
        )}
        {says === "all-merged" && (
          <>
            <h1 className="text-title font-semibold">{EMPTY_CANVAS.allMerged.title}</h1>
            <p className="text-ui text-muted-foreground">{EMPTY_CANVAS.allMerged.text}</p>
          </>
        )}
        {says === "starting" && (
          <p className="text-ui text-muted-foreground">{EMPTY_CANVAS.starting}</p>
        )}
        {says === "no-reviews" && (
          <p className="text-ui text-muted-foreground">{EMPTY_CANVAS.noReviews}</p>
        )}
      </div>
    </Canvas>
  );
}
