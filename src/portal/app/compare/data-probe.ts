// The portal's side of the branch's probe (src/compare/data-look.ts). When the branch changed a data file
// and the branch's page on screen is at rest, the branch is opened once more out of sight on its probe port (DATA_FRAME), walked
// to the same state, and snapped — once per way the file's values move: `same`, `rotate`, `shrink`, then each top-level key alone
// if anything moved. What moved goes to the session (`heardData`), the list puts it under the file.
// One probe at a time, each state once. The frame is drawn by the stage from `probeFrame` (a store of its own: the session's
// state is the versions', the probe is no version on screen); its element is the controller's, as base's second open's is.
import { useSyncExternalStore } from "react";
import { dependents, keyVariants, withKeys } from "../../../compare/data-look.js";
import type { AgentMessage, Snapshot } from "../../../compare/protocol.js";
import type { DataTarget } from "../../../compare/session.js";
import type { Step } from "../../../compare/steps.js";
import type { ProbeApp } from "../../../compare/view.js";
import type { SwapVariant } from "../../../data/perturb.js";
import { createStore } from "../store";

/** How long one probe load may take, from its address to its snapshot: a page that takes longer is not probed. */
const DATA_LOOK_MS = 20_000;

/** The probe frame out now: its address and a new number for each load (a new frame, no history). */
export interface DataFrame {
  n: number;
  src: string;
}

const probeFrame = createStore<{ frame: DataFrame | null }>({ frame: null });
const setFrame = (frame: DataFrame | null) => probeFrame.set({ frame });

/** The probe frame out now; the stage reads it through `useDataFrame`, the tests here. */
export const currentDataFrame = (): DataFrame | null => probeFrame.get().frame;

/** The probe frame the stage draws; null — none out. */
export const useDataFrame = (): DataFrame | null =>
  useSyncExternalStore(probeFrame.subscribe, currentDataFrame);

export interface DataProbeDeps {
  hash: string;
  /** The web service on screen: its probe app is the one used. */
  service(): string | undefined;
  probe(hash: string): Promise<{ apps: ProbeApp[] }>;
  probeSwap(hash: string, variant: SwapVariant): Promise<void>;
  target(): DataTarget | null;
  heard(key: string, deps: ReturnType<typeof dependents>): void;
  /** The probe frame's window (the controller holds the element, as it holds base's second open's). */
  frameWindow(): Window | null;
}

interface Pending {
  n: number;
  origin: string;
  steps: Step[];
  done(s: Snapshot | null): void;
}

export class DataProbe {
  private apps: ProbeApp[] | null = null;
  private asking: Promise<ProbeApp[]> | null = null;
  private busy = false;
  private judged = new Set<string>();
  private n = 0;
  private pending: Pending | null = null;

  constructor(private deps: DataProbeDeps) {}

  /** The screen went away: no frame, no answer waited for. */
  dispose() {
    this.pending = null;
    setFrame(null);
  }

  /** The pair moved on (a new round, the versions restarted): its probe ports and what was judged start over. */
  reset() {
    this.apps = null;
    this.asking = null;
    this.judged.clear();
  }

  /** Called whenever the screen may have come to rest: a state not probed yet is probed, one at a time. */
  tick() {
    if (this.busy) return;
    // Asked already and no probe port for the service on screen: nothing to probe, the target is not even made.
    const service = this.deps.service();
    if (this.apps && !this.apps.some((a) => a.service === service)) return;
    const t = this.deps.target();
    if (!t || this.judged.has(t.key)) return;
    this.judged.add(t.key);
    this.busy = true;
    void this.probe(t).finally(() => {
      this.busy = false;
      setFrame(null);
    });
  }

  /** The probe frame loaded: it is given the steps to the state. */
  loaded() {
    const p = this.pending;
    const w = this.deps.frameWindow();
    if (!p || !w) return;
    w.postMessage(
      {
        twinfork: 1,
        pair: this.deps.hash,
        side: "branch",
        type: "data-steps",
        n: p.n,
        steps: p.steps,
      },
      p.origin,
    );
  }

  /** What the probe frame said (only its window is heard: the controller checks it). */
  heard(m: Extract<AgentMessage, { type: "data-look" }>) {
    const p = this.pending;
    if (!p || m.n !== p.n) return;
    this.pending = null;
    // A state the probe did not reach, or a page that tried to write: what it shows says nothing of the file.
    p.done(m.failed || m.wrote ? null : m.snapshot);
  }

  private async appsNow(): Promise<ProbeApp[]> {
    if (this.apps) return this.apps;
    this.asking ??= this.deps.probe(this.deps.hash).then(
      (r) => r.apps,
      () => [],
    );
    this.apps = await this.asking;
    return this.apps;
  }

  private async probe(t: DataTarget) {
    const service = this.deps.service();
    const app = (await this.appsNow()).find((a) => a.service === service);
    if (!app) return;
    const look = (v: SwapVariant) => this.look(app, t, v);
    // One that did not reach the state ends the probe: nothing is said of the file.
    const same = await look({ kind: "same" });
    if (!same) return;
    const rotate = await look({ kind: "rotate" });
    if (!rotate) return;
    const shrink = await look({ kind: "shrink" });
    if (!shrink) return;
    let found = dependents(app.files, t.normal, { same, rotate, shrink });
    if (found.elements.size && app.keys.length > 1) {
      const byKey = new Map<string, Snapshot[]>();
      for (const key of app.keys) {
        const shots: Snapshot[] = [];
        for (const v of keyVariants(key)) {
          const s = await look(v);
          if (s) shots.push(s);
        }
        byKey.set(key, shots);
      }
      found = withKeys(found, t.normal, byKey);
    }
    this.deps.heard(t.key, found);
  }

  /** One load of the probe frame with the file moved by `variant`, walked to the state; null — no snapshot of it. */
  private async look(app: ProbeApp, t: DataTarget, variant: SwapVariant): Promise<Snapshot | null> {
    try {
      await this.deps.probeSwap(this.deps.hash, variant);
    } catch {
      return null;
    }
    const n = ++this.n;
    return new Promise((done) => {
      const timer = setTimeout(() => {
        if (this.pending?.n === n) this.pending = null;
        done(null);
      }, DATA_LOOK_MS);
      this.pending = {
        n,
        origin: app.origin,
        steps: t.steps,
        done: (s) => {
          clearTimeout(timer);
          done(s);
        },
      };
      setFrame({ n, src: `${app.origin}${t.start}` });
    });
  }
}
