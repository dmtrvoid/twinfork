// The branch told as reasons (src/reasons/), mounted under /api/pairs/:hash:
//   GET reasons   the branch's own agent's `.twinfork/reasons.json` at the branch's tip, against the pieces of the pair's diff;
//                 else the reasons a model wrote (`.twinfork/state/reasons/`); else {reasons: null}. The project's reasons
//                 mode off (`reasons: off` in its config) — {reasons: null, off: true} whatever is there: the screen keeps its list.
//                 `awaited: <ms>` — nobody told it yet, and an agent's shell started this review then: its telling is on the way.
//                 `stopped: <ms>` — and the agent it was awaited of has stopped then.
// What the person says of the changes is the review's (review/routes.ts: `reasons/accept`, `review/say`).
import { projectReasonsOn } from "../config/load.js";
import { tellingOf } from "../reasons/telling.js";
import { type PairCtx, type Route, send } from "../router.js";
import type { Pair } from "../types.js";
import { PAIR_PATH } from "./pair-route.js";

/** The reviews an agent's shell started (server.ts): since when the branch's telling is awaited, and that it has come. */
export interface Awaited {
  since(hash: string): number | undefined;
  /** When the agent that was to tell the branch is known to have stopped. */
  stopped(pair: Pair): number | undefined;
  told(hash: string): void;
}

export function reasonsRoutes({
  root,
  awaited,
}: {
  root: string;
  awaited?: Awaited;
}): Route<PairCtx>[] {
  return [
    {
      method: "GET",
      path: `${PAIR_PATH}/reasons`,
      handler: ({ res, pair }) => {
        const { told, broken } = tellingOf(root, pair);
        if (!told) {
          const since = awaited?.since(pair.hash);
          const stopped = awaited?.stopped(pair);
          return send(res, 200, {
            reasons: null,
            ...(broken ? { error: broken } : {}),
            ...(projectReasonsOn(root) ? {} : { off: true }),
            ...(since === undefined ? {} : { awaited: since }),
            ...(stopped === undefined ? {} : { stopped }),
          });
        }
        awaited?.told(pair.hash);
        // The agent's file that could not be read is said, never hidden behind another telling.
        const errors = broken
          ? [`The agent's reasons are not taken — ${broken}`, ...(told.errors ?? [])]
          : told.errors;
        send(res, 200, { ...told, ...(errors ? { errors } : {}) });
      },
    },
  ];
}
