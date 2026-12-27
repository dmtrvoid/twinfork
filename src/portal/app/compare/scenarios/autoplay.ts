// The agent's scenario plays by itself («page ↔ panel»): a change the agent left a scenario
// for shows only after steps, and a person who did not find it sent good branches back. So on opening the review the screen
// walks the agent's scenarios in both versions and stands on the last step, the change an item of the list. Without one —
// the mark «Nothing changed on this page» (nothing-changed.ts). Pure: when to play, which, and whether the plate of the walk
// stands.
import { playsSteps, type QueueView, type RunView } from "../../../../compare/replay.js";
import type { ReviewFile } from "../../../../review/types.js";
import type { ScenarioInfo } from "../../../../scenarios/format.js";

/** The agent's scenarios that can be played: committed in the branch, readable, with steps to take. */
export function agentScenarios(list: readonly ScenarioInfo[]): ScenarioInfo[] {
  return list.filter((s) => s.source === "agent" && !s.error && s.steps > 0);
}

/** The screen as the decision reads it. */
export interface AutoplayScreen {
  /** The pair: another one is another review. */
  hash: string;
  status: string;
  /** Both versions answer on the pair as it is now (`canPlay`). */
  canPlay: boolean;
  /** The branch's commit the frames show: a new one is a new round, walked again. */
  sha: string | null;
  recording: unknown;
  scenarios: Pick<QueueView, "active" | "current">;
  /** The pair's review; null — not loaded yet. */
  review: Pick<ReviewFile, "startedOverAt"> | null;
}

/**
 * What a scenario plays by itself once for: the pair, the branch's commit and the review's last «Start over» — after it the
 * review is as before any page was opened. null — the commit or the review is not there: a review not read yet may have
 * been started over.
 */
export function playMark(
  hash: string,
  sha: string | null | undefined,
  review: AutoplayScreen["review"],
): string | null {
  if (!sha || !review) return null;
  return [hash, sha, review.startedOverAt].filter(Boolean).join("@");
}

/** The mark a walk is decided for; null — not yet: the pair, the review or the list is not there. */
export function autoplayKey(
  s: AutoplayScreen,
  list: readonly ScenarioInfo[] | null,
): string | null {
  return s.status === "ready" && s.canPlay && list ? playMark(s.hash, s.sha, s.review) : null;
}

/**
 * The agent's scenarios to walk now, in the list's order — none while a scenario plays (the person's ▶, `twinfork replay`)
 * or a recording is going: the person is doing something, the screen does not take the frames from them. The screen's own
 * way to an item (the review opening on its first one, an address opened) is no such thing: the walk replaces it.
 */
export function toWalk(s: AutoplayScreen, list: readonly ScenarioInfo[]): ScenarioInfo[] {
  const busy = s.recording != null || playsSteps(s.scenarios);
  return busy ? [] : agentScenarios(list);
}

/**
 * The plate of the walk stands while the queue the screen started plays a step: a run of the person's (▶, Play all, Open, a
 * route) replaces the queue and the plate goes with it; so does a stop — Stop, Esc, a click in the site, R.
 */
export const walking = (q: Pick<QueueView, "active" | "auto">, run: RunView | null): boolean =>
  q.active && q.auto && run?.status.state === "running";
