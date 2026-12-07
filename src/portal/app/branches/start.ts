// «Start review» and «Start»: the same start as `twinfork review` (POST /api/pairs and
// /start). Over the limit of live pairs the keeper names the oldest one and nothing stops by
// itself: the screen asks «Stop the oldest review — <branch>?» and only «yes» stops it.
import { useState } from "react";
import type { OldestPair } from "../../../types.js";
import { keeper, type StartResult } from "../../keeper.js";
import { branchScope, clearFailure, pairScope, reportFailure } from "../pairs/action-errors";
import { navigate } from "../router";
import { refreshBranches } from "./store";

/** What is being started: a branch with no review yet, or a stopped review. */
export type StartTarget =
  | { kind: "branch"; branch: string }
  | { kind: "pair"; hash: string; branch: string };

/** The question over the limit: start `target`, stopping `oldest`? */
export interface LimitQuestion {
  target: StartTarget;
  oldest: OldestPair;
  /** Live reviews now. */
  live: number;
}

export interface StartReview {
  /** The branch or review being started right now; null — none. */
  busy: string | null;
  question: LimitQuestion | null;
  /** Start a review of a branch; up — its environments status, where the progress shows. */
  begin(branch: string): Promise<void>;
  /** Start a stopped review again; the screen stays where it is. */
  restart(hash: string, branch: string): Promise<void>;
  /** «Stop <oldest> and start». */
  confirm(): Promise<void>;
  /** «Cancel»: nothing is stopped, nothing starts. */
  cancel(): void;
}

/** Where a refusal of the start is said: under the branch's row, or under the review's. */
const scopeOf = (t: StartTarget) =>
  t.kind === "branch" ? branchScope(t.branch) : pairScope(t.hash);

const call = (t: StartTarget, stop?: string): Promise<StartResult> =>
  t.kind === "branch"
    ? keeper.pairs.create({ branch: t.branch, stop })
    : keeper.pairs.start(t.hash, stop);

export function useStartReview(): StartReview {
  const [busy, setBusy] = useState<string | null>(null);
  const [question, setQuestion] = useState<LimitQuestion | null>(null);

  const run = async (target: StartTarget, stop?: string) => {
    setBusy(target.branch);
    const scope = scopeOf(target);
    clearFailure(scope);
    try {
      const r = await call(target, stop);
      if (r.state === "limit") {
        setQuestion({ target, oldest: r.oldest, live: r.live });
        return;
      }
      setQuestion(null);
      if (target.kind === "branch") navigate(`/pair/${r.pair.hash}`);
    } catch (e) {
      setQuestion(null);
      reportFailure(scope, "Start failed", e);
    } finally {
      setBusy(null);
      void refreshBranches();
    }
  };

  return {
    busy,
    question,
    begin: (branch) => run({ kind: "branch", branch }),
    restart: (hash, branch) => run({ kind: "pair", hash, branch }),
    confirm: async () => {
      if (question) await run(question.target, question.oldest.hash);
    },
    cancel: () => setQuestion(null),
  };
}
