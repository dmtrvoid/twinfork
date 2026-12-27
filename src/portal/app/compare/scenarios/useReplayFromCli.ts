// `twinfork replay` runs in the terminal; the playing happens here, in the open compare
// screen. The pair keeper announces a run over SSE (`replay` {hash, id}); a screen opened
// after the command asks for the run that is waiting. The first screen to ack takes it,
// plays every scenario like «▶ Play all» and posts the verdicts with the list recount. A screen
// nobody sees (a background tab, another window) gives a visible one a head start.
//
// Mount once in the compare screen. This hook also owns the scenario layer's setup: it tells
// the layer which pair this is and loads the list. The session plays the queue
// (src/compare/replay.ts); its summary is what goes back to the terminal.
import { useEffect, useRef, useState } from "react";
import { canPlay } from "../../../../compare/answering.js";
import type { PlayItem } from "../../../../compare/replay.js";
import { REPLAY_YIELD_MS } from "../../../../text/rules.js";
import { keeper } from "../../../keeper";
import { useCompare } from "../model";
import { loadItems, setHash, touchFiles, useLayer } from "./runs";

export function useReplayFromCli(hash: string) {
  const { state, actions } = useCompare();
  const { rev } = useLayer();
  const [pending, setPending] = useState<string | null>(null);
  const latest = useRef(state);
  latest.current = state;
  /** The CLI run this screen plays: its id, and the summary id it must be newer than. */
  const waiting = useRef<{ id: string; after: number } | null>(null);
  /** A run taken and not played yet. */
  const [taken, setTaken] = useState<{ id: string; items: PlayItem[] } | null>(null);

  // The pair, and its list: loaded again whenever the files change (`rev`).
  // biome-ignore lint/correctness/useExhaustiveDependencies: `rev` is the trigger
  useEffect(() => setHash(hash), [hash, rev]);

  // A run announced while this screen is open, or one that was waiting before it opened.
  useEffect(() => {
    let closed = false;
    const look = () =>
      keeper.replay
        .pending(hash)
        .then((r) => !closed && r.pending && setPending(r.pending.id))
        .catch(() => {});
    const unsubscribe = keeper.events.subscribe({
      replay: (e) => e.hash === hash && setPending(e.id),
      scenarios: (e) => e.hash === hash && touchFiles(),
      open: look,
    });
    void look();
    return () => {
      closed = true;
      unsubscribe();
    };
  }, [hash]);

  // Take the run once both versions answer on the pair as it is now — not at the pair's `ready`:
  // after a new commit its proxies come back only with the next view, and the frames load anew
  // (src/compare/answering.ts). Only the first screen to ack plays. A hidden screen takes it
  // when it is shown, or after the grace if no visible screen did.
  const can = state.status === "ready" && canPlay(state.answering);
  useEffect(() => {
    if (!pending || !can) return;
    const id = pending;
    const take = async () => {
      setPending(null);
      try {
        const ack = await keeper.replay.ack(hash, id);
        if (!ack.accepted) return;
        // The CLI brought its own (the reasons' scenarios, `twinfork replay --reasons`); else the pair's files.
        const items =
          ack.items?.map((i) => ({ ...i, trial: true as const })) ??
          (await loadItems(hash, await keeper.scenarios.list(hash)));
        if (!items.length) {
          const entries = { total: latest.current.entries.length, added: 0 };
          void keeper.replay.result(hash, id, { results: [], entries }).catch(() => {});
          return;
        }
        setTaken({ id, items });
      } catch {
        // The daemon went away or the run expired: nothing to play.
      }
    };
    if (document.visibilityState === "visible") {
      void take();
      return;
    }
    const shown = () => {
      if (document.visibilityState === "visible") void take();
    };
    const timer = window.setTimeout(take, REPLAY_YIELD_MS);
    document.addEventListener("visibilitychange", shown);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", shown);
    };
  }, [pending, can, hash]);

  // Played once the way to a change shown to the person now has ended — by itself, in seconds: broken off, it would leave the
  // change «not seen», and nothing would show it again. Nor over a recording: what is recorded is the person's.
  const showing =
    !!state.preparing ||
    !!state.recording ||
    (state.scenarios.active && !!state.scenarios.current?.show);
  useEffect(() => {
    if (!taken || showing || !can) return;
    setTaken(null);
    const run = { id: taken.id, after: latest.current.scenarios.summary?.id ?? 0 };
    // From the data the review began with, as the person is shown them: else what they saw would be used up for the agent's check.
    void actions.playAfresh(taken.items, "all").then((played) => {
      if (played) waiting.current = run;
      // A change the person opened meanwhile took its place, or the versions did not come back: played after it, once they answer.
      else setTaken(taken);
    });
  }, [taken, showing, can, actions]);

  // The queue ended (played through, stopped or taken over): its summary goes to the terminal.
  const summary = state.scenarios.summary;
  useEffect(() => {
    const w = waiting.current;
    if (!w || !summary || summary.id <= w.after) return;
    waiting.current = null;
    const { results, entries } = summary;
    void keeper.replay.result(hash, w.id, { results, entries }).catch(() => {});
  }, [summary, hash]);
}
