// The pairs as the portal knows them: one SSE stream (`pairs`, `pair`, `removed`) plus the
// repo meta, shared by every screen that shows pairs. The stream is open while a screen
// listens and closed when none does.
import { useSyncExternalStore } from "react";
import { readyToMerge } from "../../../review/checked.js";
import type { Readiness } from "../../../review/types.js";
import { STATUS_WORD } from "../../../text/shell-words.js";
import type { Pair, Side, StepId } from "../../../types.js";
import { keeper, type ReviewState } from "../../keeper.js";
import { createStore } from "../store";
import { attempt, pairScope } from "./action-errors";

export interface PairsState {
  /** True after the first `pairs` event: before that "not found" would be a lie. */
  loaded: boolean;
  pairs: Map<string, Pair>;
  meta: { repo: string; root: string; login: string | null };
  /** «N of M accepted» of each pair's review. */
  readiness: Map<string, Readiness>;
}

const store = createStore<PairsState>({
  loaded: false,
  pairs: new Map(),
  meta: { repo: "", root: "", login: null },
  readiness: new Map(),
});

/**
 * The review of a pair as the list says it: «ready to merge» only once its round is checked as well — the rule a merge
 * without --force and `twinfork status` read (src/review/checked.ts). Not yet — its count, as for
 * a review not ready.
 */
function putReadiness(
  hash: string,
  { review, readiness }: Pick<ReviewState, "review" | "readiness">,
) {
  const r: Readiness = { ...readiness, ready: readyToMerge(review, readiness) };
  store.set({ readiness: new Map(store.get().readiness).set(hash, r) });
}

/** The review of each pair, once, when the list comes; later changes come as events. */
function loadReadiness(list: Pair[]) {
  for (const p of list) {
    keeper.review
      .get(p.hash)
      .then((r) => putReadiness(p.hash, r))
      .catch(() => {});
  }
}
let readers = 0;
let closeStream: (() => void) | null = null;

function putPair(p: Pair) {
  store.set({ pairs: new Map(store.get().pairs).set(p.hash, p) });
}

function connect() {
  keeper
    .meta()
    .then((meta) => store.set({ meta }))
    .catch(() => {});
  return keeper.events.subscribe({
    pairs: (list) => {
      store.set({ loaded: true, pairs: new Map(list.map((p) => [p.hash, p])) });
      loadReadiness(list);
    },
    review: (e) => putReadiness(e.hash, e),
    pair: putPair,
    removed: ({ hash }) => {
      const pairs = new Map(store.get().pairs);
      pairs.delete(hash);
      store.set({ pairs });
    },
  });
}

function subscribe(fn: () => void) {
  const off = store.subscribe(fn);
  readers++;
  closeStream ??= connect();
  return () => {
    off();
    if (--readers === 0) {
      closeStream?.();
      closeStream = null;
    }
  };
}

export function usePairs(): PairsState {
  return useSyncExternalStore(subscribe, store.get);
}

/**
 * The newest review that is up: the hash the wide portal opens when the address names none (App.tsx), and
 * what the empty canvas stays silent about while it opens (shell/EmptyCanvas.tsx).
 */
export const latestReady = (pairs: ReadonlyMap<string, Pair>): string | undefined =>
  [...pairs.values()]
    .filter((p) => p.status === "ready")
    .sort((a, b) => b.createdAt - a.createdAt)[0]?.hash;

/** The words of a refusal, by the action: «Stop failed: pair is busy…» (action-errors.tsx). */
const FAILED = { stop: "Stop failed", delete: "Remove failed" } as const;

/**
 * Stop or delete; a start goes through branches/start.ts (the limit question). A refusal is a line
 * at the review (`ActionError` of its scope); false — refused.
 */
export const actOnPair = (hash: string, what: "stop" | "delete") =>
  attempt(pairScope(hash), FAILED[what], () =>
    what === "delete" ? keeper.pairs.remove(hash) : keeper.pairs[what](hash),
  );

/** «Follow the branch» on or off; false — refused, and the line is at the review. */
export const setAutoFollow = (hash: string, on: boolean) =>
  attempt(pairScope(hash), STATUS_WORD.follow.failed, () => keeper.pairs.autoFollow(hash, on));

/** The scope of a step's restart: its line sits under the step's button. */
export const stepScope = (hash: string, side: Side, step: StepId) =>
  `${pairScope(hash)}:${side}:${step}`;

/** Restart from a step; false — refused, and the line is under the step. */
export const retryStep = (hash: string, side: Side, step: StepId) =>
  attempt(stepScope(hash, side, step), "Restart failed", () =>
    keeper.pairs.retry(hash, side, step),
  );
