// On opening the review the screen walks the agent's scenarios by itself (autoplay.ts says when and which), once per
// commit of the branch in this browser, and once more after each «Start over». Mount once in the compare screen, after
// `useReplayFromCli` (which loads the list). Not on a branch told as reasons: there the reason in focus plays its own way
// (panel/open-change.tsx). Both at once put the screen of one change under the card of another, for minutes, with the walk's
// plate folded away.
// The walk is the session's ordinary queue, like «▶ Play all» over the agent's files, marked as the screen's
// (`QueueView.auto`), so the canvas says what goes on (AgentWay.tsx). Any input of the person's ends it: Stop, Esc, a click
// in a site (the session hears it as an action, or the window's blur with a frame focused), R, an address opened,
// another run.
import { useEffect, useRef } from "react";
import { canPlay } from "../../../../compare/answering.js";
import { keeper } from "../../../keeper";
import { marks } from "../../lib/remembered";
import { useEscOrSiteClick } from "../dismiss-keys";
import { useCompare } from "../model";
import { autoplayKey, toWalk, walking } from "./autoplay";
import { playAuto, useLayer } from "./runs";

/** The marks walked (or left to the person) in this browser (`playMark`): a reload or a second visit does not walk again. */
const walked = marks("twinfork.walked:", "walked");

/** The walk's plate stands: the player under the site keeps quiet meanwhile — one voice for one run. */
export function useWalking(): boolean {
  const { state } = useCompare();
  return walking(state.scenarios, state.run);
}

export function useAgentAutoplay(hash: string) {
  const { state, actions } = useCompare();
  const L = useLayer();
  const screen = {
    hash,
    status: state.status,
    canPlay: canPlay(state.answering),
    sha: state.view?.sides.branch.sha ?? null,
    recording: state.recording,
    scenarios: state.scenarios,
    review: state.review?.review ?? null,
  };
  const list = L.hash === hash ? L.list : null;
  const key = autoplayKey(screen, list);
  // The screen as it is when the key comes: read by the effect, which runs once per key.
  const now = useRef({ screen, list });
  now.current = { screen, list };
  useEffect(() => {
    if (!key || walked.has(key)) return;
    let alive = true;
    const walk = (told: boolean) => {
      if (!alive) return;
      walked.set(key);
      if (told) return;
      const { screen, list } = now.current;
      const play = toWalk(screen, list ?? []);
      if (play.length) void playAuto(hash, play, actions).catch(() => {});
    };
    void keeper.review.reasons(hash).then(
      (r) => walk("version" in r),
      () => walk(false),
    );
    return () => {
      alive = false;
    };
  }, [key, hash, actions]);

  // Esc and a click in a site stop the walk; the versions stay where it got to.
  useEscOrSiteClick(walking(state.scenarios, state.run), actions.stopRun);
}
