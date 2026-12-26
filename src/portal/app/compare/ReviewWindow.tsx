// The agent's window, `/review/<branch>?session=<id>`: one branch, no way to other branches. Until the review is ready it
// shows the steps of getting it ready (PreparePanel.tsx); on a wide window the compare screen then takes their place, on a
// narrow one the review opens in the person's own browser. A start that failed, or a review that is stopped, is the
// compare screen's to say, as everywhere. A strip warns when the session works on another branch (it does not block).
import { useEffect, useRef, useState } from "react";
import type { AgentSession } from "../../../adapters/types.js";
import { BRANCH_NOT_FOUND } from "../../../text/gone-words.js";
import { NOW_MARK } from "../../../text/review-address.js";
import { keeper } from "../../keeper";
import { usePairs } from "../pairs/store";
import { navigate, useLocation } from "../router";
import { Workspace } from "../shell/Workspace";
import { CompareScreen } from "./CompareScreen";
import { PreparePanel } from "./PreparePanel";
import { isDown } from "./prepare";

export function ReviewWindow({ branch }: { branch: string }) {
  const { loaded, pairs } = usePairs();
  const { search } = useLocation();
  const sessionId = new URLSearchParams(search).get("session");
  /** Opened by «Open now, without waiting»: the person will not wait for the steps here either. */
  const now = new URLSearchParams(search).has(NOW_MARK);
  const [session, setSession] = useState<AgentSession | null>(null);
  useEffect(() => {
    if (!sessionId) return;
    let alive = true;
    const load = () =>
      keeper.sessions
        .get(sessionId)
        .then((s) => alive && setSession(s))
        .catch(() => {});
    void load();
    const t = window.setInterval(load, 5000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [sessionId]);

  const pair = [...pairs.values()].find((p) => p.branch === branch);
  // The pair leaves the keeper's list when the branch is discarded —
  // the window stays on its screen («Branch discarded», the way back) until the person leaves it. The hash is the one
  // this window saw for this branch; an address opened anew has never seen one and says the branch has no review.
  // Only the compare screen has words for a review that is gone: a window still on the steps says the branch has none.
  const seen = useRef<{ branch: string; hash: string } | null>(null);
  /** The review this window has gone into: a new round, a restart, a narrower window do not take it from the person. */
  const [entered, setEntered] = useState<string | null>(null);
  const preparing = pair && entered !== pair.hash && !now && !isDown(pair) ? pair : null;
  if (pair && !preparing) seen.current = { branch, hash: pair.hash };
  const hash = pair?.hash ?? (seen.current?.branch === branch ? seen.current.hash : undefined);
  // The keeper says whether the branch is in the repository, once there is no review to show; an answer it cannot give
  // leaves the old words («not started»).
  const [answer, setAnswer] = useState<{ branch: string; there: boolean } | null>(null);
  const branchIsThere = answer?.branch === branch ? answer.there : undefined;
  const noReview = loaded && !hash;
  useEffect(() => {
    if (!noReview) return;
    let alive = true;
    keeper
      .branchKnown(branch)
      .catch(() => true)
      .then((there) => alive && setAnswer({ branch, there }));
    return () => {
      alive = false;
    };
  }, [noReview, branch]);
  const other = session && session.branch !== branch ? session.branch : null;
  const strip = other ? (
    <div className="flex items-center gap-2 border-b border-border px-3 py-2 text-item">
      <span className="min-w-0 flex-1">
        You are viewing branch <b className="font-mono font-medium">{branch}</b>; the session works
        on <b className="font-mono font-medium">{other}</b>
      </span>
      <button
        type="button"
        className="h-6 shrink-0 rounded-md border bg-background px-2 text-ui font-medium"
        onClick={() =>
          navigate(
            `/review/${encodeURIComponent(other)}?session=${encodeURIComponent(sessionId ?? "")}`,
          )
        }
      >
        To {other}
      </button>
    </div>
  ) : null;

  if (!hash) {
    // No review: the branch is in the repository («not started»), or it is not («not found»: discarded, merged and
    // deleted — nothing to start). Unknown while the keeper is asked, and when it cannot say.
    return (
      <div className="flex min-h-dvh flex-col">
        {strip}
        <div className="mx-auto flex max-w-105 flex-1 flex-col justify-center gap-2 px-6 text-center">
          {!loaded || branchIsThere === undefined ? (
            <h1 className="text-title font-semibold">Loading…</h1>
          ) : branchIsThere ? (
            <>
              <h1 className="text-title font-semibold">Review not started</h1>
              <p className="text-ui text-muted-foreground">
                Branch <span className="font-mono">{branch}</span> has no review. Run{" "}
                <code className="rounded bg-muted px-1.5 font-mono text-item">
                  npx twinfork review
                </code>{" "}
                in its folder.
              </p>
            </>
          ) : (
            <>
              <h1 className="text-title font-semibold">{BRANCH_NOT_FOUND.title}</h1>
              <p className="text-ui text-muted-foreground">{BRANCH_NOT_FOUND.rest(branch)}</p>
            </>
          )}
        </div>
      </div>
    );
  }
  return (
    <Workspace agent>
      {preparing ? (
        <PreparePanel
          key={hash}
          pair={preparing}
          strip={strip}
          onEnter={() => setEntered(preparing.hash)}
        />
      ) : (
        <CompareScreen key={hash} hash={hash} strip={strip} />
      )}
    </Workspace>
  );
}
