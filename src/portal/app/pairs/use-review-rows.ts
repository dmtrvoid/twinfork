// The review sidebar's rows for a component (review-rows.ts has the reading): the pairs, their readiness and the
// branches, from their stores. The sidebar's list, the narrow window's page and the rail's cells all take it
// from here. A change in the set of reviews or in a review's liveness may change a branch's marks, so the
// branches are fetched again then.
import { useEffect, useMemo } from "react";
import { refreshBranches, useBranches } from "../branches/store";
import { type ReviewRows, reviewRows } from "./review-rows";
import { usePairs } from "./store";

export interface ReviewRowsState extends ReviewRows {
  /** Both stores have answered: before it an empty list says nothing. */
  loaded: boolean;
  /** Why the branches could not be read; null — they could. */
  error: string | null;
  /** No review and no branch at all. */
  empty: boolean;
}

export function useReviewRows(): ReviewRowsState {
  const { pairs, readiness, loaded: pairsLoaded } = usePairs();
  const branches = useBranches();
  const key = [...pairs.values()].map((p) => `${p.hash}:${p.liveness}`).join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` is the trigger
  useEffect(() => {
    void refreshBranches();
  }, [key]);
  const rows = useMemo(
    () =>
      reviewRows(
        pairs,
        { loaded: branches.loaded, error: branches.error, list: branches.branches },
        readiness,
      ),
    [pairs, readiness, branches],
  );
  const loaded = pairsLoaded && branches.loaded;
  return {
    ...rows,
    loaded,
    error: branches.error,
    empty: loaded && !branches.error && !rows.branches.length && pairs.size === 0,
  };
}
