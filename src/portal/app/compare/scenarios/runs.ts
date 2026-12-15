// The client side of the scenario layer: which pair, its scenario files, a recording waiting
// for its name. Playing is the compare session's (src/compare/replay.ts): queues, verdicts
// and the summary live in its state (`state.run`, `state.scenarios`); here they are started.
import { useSyncExternalStore } from "react";
import type { PlayItem } from "../../../../compare/replay.js";
import type { ScenarioFile, ScenarioInfo } from "../../../../scenarios/format.js";
import type { ResultLine } from "../../../../scenarios/replay-types.js";
import { keeper } from "../../../keeper";
import { createStore } from "../../store";
import { type CompareActions, type RecordedScenario, useCompare } from "../model";

export interface LayerState {
  /** The pair this screen shows; set by `useReplayFromCli`. */
  hash: string | null;
  list: ScenarioInfo[] | null;
  listError: string | null;
  /** Bumped by every change of the files: lists reload. */
  rev: number;
  /** A finished recording waiting for its name. */
  draft: RecordedScenario | null;
  /** The pair the draft was recorded on: the screen may have moved to another pair by the time it is saved. */
  draftHash: string | null;
}

const INITIAL: LayerState = {
  hash: null,
  list: null,
  listError: null,
  rev: 0,
  draft: null,
  draftHash: null,
};

const store = createStore<LayerState>(INITIAL);

export const layer = Object.assign(store, {
  /** For tests: back to the start (INITIAL names every key, so the patch replaces the state). */
  reset: () => store.set(INITIAL),
});

export const useLayer = (): LayerState => useSyncExternalStore(store.subscribe, store.get);

/** How a scenario's last run ended, as the panel shows it. */
export type Verdict =
  | { kind: "ok" }
  /** Got to the branch's change at step `at`: the branch did it, base has no such element (`ResultLine.reached`). */
  | { kind: "reached"; at: number; steps: number; detail: string }
  | { kind: "cancelled" }
  /** `at` — step number, 1-based; 0 — the start page did not open. */
  | { kind: "stopped"; at: number; steps: number; detail: string };

export function verdictOf(line: ResultLine | undefined): Verdict | undefined {
  if (!line) return undefined;
  if (line.ok && line.reached)
    return { kind: "reached", at: line.reached.at, steps: line.steps, detail: line.reached.detail };
  if (line.ok) return { kind: "ok" };
  if (line.cancelled) return { kind: "cancelled" };
  return { kind: "stopped", at: line.stoppedAt ?? 0, steps: line.steps, detail: line.detail ?? "" };
}

export function loadList(hash: string) {
  keeper.scenarios
    .list(hash)
    .then((list) => store.set({ list, listError: null }))
    .catch((e) => store.set({ listError: (e as Error).message }));
}

/** The files changed (saved, renamed, deleted): lists reload. */
export function touchFiles() {
  store.set({ rev: store.get().rev + 1 });
}

export function setHash(hash: string) {
  if (store.get().hash !== hash) store.set({ hash, list: null });
  loadList(hash);
}

/** A scenario file as the compare session plays it. */
const toPlayItem = (f: ScenarioFile): PlayItem => ({
  name: f.name,
  start: f.start,
  steps: f.steps,
  source: f.source,
});

/** The agent's scenarios walked by the screen itself, on opening: the walk's plate stands while they play. */
export async function playAuto(hash: string, list: ScenarioInfo[], actions: CompareActions) {
  const items = await loadItems(hash, list);
  if (!items.length || store.get().hash !== hash) return;
  actions.playScenarios(items, "all", true);
}

/** Every scenario that can be played, with its steps, from the daemon. */
export async function loadItems(hash: string, list: ScenarioInfo[]): Promise<PlayItem[]> {
  const ok = list.filter((s) => !s.error);
  const files = await Promise.all(ok.map((s) => keeper.scenarios.get(hash, s.name)));
  return files.map(toPlayItem);
}

/** «▶ Play all» over the files the daemon lists; the session plays them one after another. */
export function useRunAll() {
  const { state: cs, actions } = useCompare();
  const L = useLayer();
  const playable = (L.list ?? []).filter((s) => !s.error);
  return {
    running: cs.scenarios.active,
    count: playable.length,
    async start() {
      if (!L.hash || !playable.length || cs.scenarios.active) return;
      actions.playScenarios(await loadItems(L.hash, playable), "all");
    },
  };
}

/** Play one scenario: whole (▶) or step by step (⏭). */
export async function playOne(
  info: Pick<ScenarioInfo, "name">,
  mode: "all" | "step",
  actions: CompareActions,
) {
  const hash = store.get().hash;
  if (!hash) return;
  actions.playScenarios([toPlayItem(await keeper.scenarios.get(hash, info.name))], mode);
}

/** R: stop a recording and open the save sheet, or start one. */
export function toggleRecording(actions: CompareActions, recording: boolean) {
  if (!recording) {
    actions.startRecording();
    return;
  }
  const r = actions.stopRecording();
  if (r) store.set({ draft: r, draftHash: store.get().hash });
}
