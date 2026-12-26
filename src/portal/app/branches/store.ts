// The branches a review can start from (GET /api/branches), shared by every screen that shows
// them. Fetched when the first screen starts listening, then every 30 s — the keeper's own
// liveness period — and at once after an action (`refreshBranches`). Nothing is fetched while
// no screen listens.
import { useEffect, useSyncExternalStore } from "react";
import type { BranchInfo } from "../../../types.js";
import { keeper } from "../../keeper.js";
import { createStore } from "../store";

/** As often as the keeper looks at git for the pairs' liveness (src/daemon.ts). */
export const BRANCHES_EVERY_MS = 30_000;

export interface BranchesState {
  /** True after the first answer: before it «no branches» would be a lie. */
  loaded: boolean;
  branches: BranchInfo[];
  /** Why the last fetch failed; null — it did not. */
  error: string | null;
}

const store = createStore<BranchesState>({ loaded: false, branches: [], error: null });

let inFlight: Promise<void> | null = null;
let again = false;

/** Fetch the list now; a call while one is on its way makes one more fetch after it. */
export function refreshBranches(): Promise<void> {
  if (inFlight) {
    again = true;
    return inFlight;
  }
  inFlight = keeper
    .branches()
    .then((branches) => store.set({ loaded: true, branches, error: null }))
    .catch((e: Error) => store.set({ loaded: true, error: e.message }))
    .finally(() => {
      inFlight = null;
      if (again) {
        again = false;
        void refreshBranches();
      }
    });
  return inFlight;
}

let readers = 0;
let timer: ReturnType<typeof setInterval> | null = null;

function subscribe(fn: () => void) {
  const off = store.subscribe(fn);
  if (readers++ === 0) {
    void refreshBranches();
    timer = setInterval(() => void refreshBranches(), BRANCHES_EVERY_MS);
  }
  return () => {
    off();
    if (--readers === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

export function useBranches(): BranchesState {
  return useSyncExternalStore(subscribe, store.get);
}

/** The branch's entry, if the list has it (the review's footer asks where a branch is open). */
export function useBranch(name: string): BranchInfo | undefined {
  return useBranches().branches.find((b) => b.name === name);
}

/** The same for a screen that wants it once: the list is asked for as it appears, and no timer starts for it. */
export function useBranchOnce(name: string): BranchInfo | undefined {
  const { branches } = useSyncExternalStore(store.subscribe, store.get);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another branch — asked again
  useEffect(() => void refreshBranches(), [name]);
  return branches.find((b) => b.name === name);
}
