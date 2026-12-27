// What the panel «Getting the review ready» asks the keeper, and when: once as it opens, then on the keeper's word — the
// pair on other commits, `reasons` (the agent committed its explanation), `sessions` (an agent came to the branch or left
// it), the stream back after a break. No ticking but of the row that counts (PreparePanel.tsx): the window may stand open for
// hours — one timeout, to the moment time alone changes the panel (`until`).
import { useEffect, useState } from "react";
import type { ReasonsFile } from "../../../reasons/types.js";
import type { Pair } from "../../../types.js";
import { keeper } from "../../keeper";
import { agentConnected, type Prepare, prepareOf, type Telling, tellingFrom } from "./prepare";
import { useWays } from "./use-ways";

export function usePrepare(pair: Pair): Prepare {
  const { hash, branch } = pair;
  // A telling is of the pair's commits: of others it is not known yet.
  const at = `${pair.sides.base.sha}..${pair.sides.branch.sha}`;
  const [telling, setTelling] = useState<{
    at: string;
    of: Telling;
    file?: ReasonsFile;
  } | null>(null);
  const [agent, setAgent] = useState<boolean | null>(null);
  /** How many times the keeper said that the telling, or who is on the branch, changed. */
  const [told, setTold] = useState(0);
  const [came, setCame] = useState(0);

  useEffect(
    () =>
      keeper.events.subscribe({
        reasons: (e) => {
          if (e.hash === hash) setTold((n) => n + 1);
        },
        sessions: (e) => {
          if (!e.branches.includes(branch)) return;
          setCame((n) => n + 1);
          // Whether the agent the explanation is awaited of has stopped is said with the telling.
          setTold((n) => n + 1);
        },
        // Said without a word to a listener that came to an open stream; with one — the stream broke, and events were missed.
        open: (restarted) => {
          if (restarted === undefined) return;
          setTold((n) => n + 1);
          setCame((n) => n + 1);
        },
      }),
    [hash, branch],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: `told` is the trigger
  useEffect(() => {
    let alive = true;
    keeper.review.reasons(hash).then(
      (r) =>
        alive && setTelling({ at, of: tellingFrom(r), ...("version" in r ? { file: r } : {}) }),
      // What was known stays; nothing was — nobody told it, as far as anyone can say: the screen is not held by a refusal.
      () => alive && setTelling((had) => (had?.at === at ? had : { at, of: { told: null } })),
    );
    return () => {
      alive = false;
    };
  }, [hash, at, told]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `came` is the trigger
  useEffect(() => {
    let alive = true;
    keeper.review.wakeState(hash).then(
      (w) => alive && setAgent(agentConnected(w)),
      () => alive && setAgent((had) => had ?? false),
    );
    return () => {
      alive = false;
    };
  }, [hash, came]);

  const known = telling?.at === at ? telling : null;
  /** The panel was drawn: it does not give way to «Loading…» for a moment. */
  const [drawn, setDrawn] = useState(false);
  // Only an agent names the ways to its changes: a model's telling is of the diff alone.
  const opening = useWays(pair, known?.file?.by.who === "agent" ? known.file : null, drawn);

  /** The clock as it was last looked at. */
  const [now, setNow] = useState(Date.now);
  const shown = prepareOf({
    pair,
    telling: known?.of ?? null,
    agent,
    opening,
    now,
  });
  const panel = shown.view === "panel";
  useEffect(() => setDrawn(panel), [panel]);
  const until = shown.view === "panel" ? shown.until : undefined;
  useEffect(() => {
    if (until === undefined) return;
    // A timer may come a moment early: the panel is of `until` then, not of just before it.
    const t = setTimeout(
      () => setNow(Math.max(until, Date.now())),
      Math.max(0, until - Date.now()),
    );
    return () => clearTimeout(t);
  }, [until]);
  return shown;
}
