// What `twinfork replay` prints and when. The screen does the playing (the engine lives in the
// compare screen); the terminal only shows the way and the verdict.
import { plural } from "../text/labels.js";
import { ONE_VERSION } from "../text/one-version-words.js";
import { ACK_MS, REPLAY_CLI_POLL_MS, SCREEN_MS } from "../text/rules.js";
import type { ReplayResult, ReplayView } from "./replay-types.js";

export const scenariosWord = (n: number) => `${n} ${plural(n, "scenario", "scenarios")}`;
const stepsWord = (n: number) => `${n} ${plural(n, "step", "steps")}`;
const entriesWord = (n: number) => `${n} ${plural(n, "item", "items")}`;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** «✓ modal-edit  4 steps  2.1 s» / «■ checkout  stopped: step 3 of 5» and the detail under it. */
export function resultLines(results: ReplayResult["results"]): string[] {
  const width = Math.max(0, ...results.map((r) => r.name.length));
  const stepsCol = Math.max(
    0,
    ...results.filter((r) => r.ok).map((r) => stepsWord(r.steps).length),
  );
  return results.flatMap((r) => {
    const name = r.name.padEnd(width);
    if (r.ok && r.reached)
      return [
        `✓ ${name}  ${ONE_VERSION.reachedTitle(r.reached.at, r.steps).toLowerCase()}  ${seconds(r.ms)}`,
        `    ${r.reached.detail}`,
      ];
    if (r.ok) return [`✓ ${name}  ${stepsWord(r.steps).padEnd(stepsCol)}  ${seconds(r.ms)}`];
    const where =
      r.stoppedAt === undefined
        ? "stopped"
        : r.stoppedAt === 0
          ? "stopped: start page did not open"
          : `stopped: step ${r.stoppedAt} of ${r.steps}`;
    const detail = (r.detail ?? "").split("\n").filter(Boolean);
    return [`■ ${name}  ${where}`, ...detail.map((d) => `    ${d}`)];
  });
}

export function entriesLine(e: ReplayResult["entries"]): string {
  return `List recomputed: ${entriesWord(e.total)}, ${e.added} new`;
}

/** 0 — every scenario went through; 2 — at least one stopped. */
export const exitCodeOf = (results: ReplayResult["results"]): number =>
  results.every((r) => r.ok) ? 0 : 2;

export interface FollowDeps {
  /** One long poll of the run; null — nothing changed within `maxMs`. */
  poll(maxMs: number): Promise<ReplayView | null>;
  /** The compare screen of this pair. */
  url: string;
  count: number;
  log(line: string): void;
  now(): number;
}

/** Wait for the screen to take the run, then for its verdict; print both. */
export async function followReplay(deps: FollowDeps): Promise<number> {
  const { log } = deps;
  const start = deps.now();
  let state: ReplayView["state"] = "waiting-screen";
  let opened = false;
  let hinted = false;
  for (;;) {
    const elapsed = deps.now() - start;
    const budget =
      state !== "waiting-screen"
        ? REPLAY_CLI_POLL_MS
        : hinted
          ? Math.min(REPLAY_CLI_POLL_MS, SCREEN_MS - elapsed)
          : Math.max(1, ACK_MS - elapsed);
    const view = await deps.poll(budget);
    if (view) {
      state = view.state;
      if (state !== "waiting-screen" && !opened) {
        opened = true;
        log(`Comparison open · ${scenariosWord(deps.count)}`);
      }
      if (state === "done") {
        const results = view.results ?? [];
        for (const line of resultLines(results)) log(line);
        if (view.entries) log(entriesLine(view.entries));
        log(`→ ${deps.url}`);
        return exitCodeOf(results);
      }
    }
    const waited = deps.now() - start;
    if (state === "waiting-screen") {
      if (!hinted && waited >= ACK_MS) {
        hinted = true;
        log("The comparison of this branch is not open. Open:");
        log(`  ${deps.url}`);
        log("Waiting for the screen… (Ctrl+C to cancel)");
      } else if (hinted && waited >= SCREEN_MS) {
        log("The comparison screen was never opened — run cancelled.");
        return 1;
      }
    }
  }
}
