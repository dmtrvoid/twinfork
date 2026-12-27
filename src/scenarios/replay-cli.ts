// What `twinfork replay` prints and when. The screen does the playing (the engine lives in the
// compare screen); the terminal only shows the way and the verdict.
import type { ByCode } from "../compare/look-entry.js";
import { plural } from "../text/labels.js";
import { ONE_VERSION } from "../text/one-version-words.js";
import { ACK_MS, AGENT_SCREEN_MS, REPLAY_CLI_POLL_MS, SCREEN_MS } from "../text/rules.js";
import type { ReplayResult, ReplayView } from "./replay-types.js";

export const scenariosWord = (n: number) => `${n} ${plural(n, "scenario", "scenarios")}`;
const stepsWord = (n: number) => `${n} ${plural(n, "step", "steps")}`;
const entriesWord = (n: number) => `${n} ${plural(n, "item", "items")}`;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** Under the results when a `look` names nothing there: what makes it name something. */
const HIDDEN_WORDS =
  "not seen where the steps end — the page covers it or keeps it closed; add the step that clears it";
const LOOK_HINT =
  "Fix each `look` marked ■: name the element as it stands on that screen — its `testid`, its whole text, or `tag` and `nth` `within` an ancestor — or give the part steps of its own.";

/** What is marked `?`: no fault of the steps, and nothing to run again for. */
const UNCHECKED_HINT =
  "Not checked (?) is not a failure: there is nothing to fix in it, and it plays in the review when the person opens that change.";

/** Not found by its words, and the review shows it all the same: by what its own lines made. The words are still to be mended. */
const byCodeWords = ({ entry: _, label, ...anchor }: ByCode, hidden: boolean) =>
  `its words are not on the page where the steps end; ${
    hidden
      ? "what its lines of code made is there, and the page covers it or keeps it closed"
      : "the review shows it by its lines of code"
  }: ${label} — name it ${JSON.stringify(anchor)}`;

/** «✓ modal-edit  4 steps  2.1 s» / «■ checkout  stopped: step 3 of 5» and the detail under it. */
export function resultLines(results: ReplayResult["results"]): string[] {
  const width = Math.max(0, ...results.map((r) => r.name.length));
  const stepsCol = Math.max(
    0,
    ...results.filter((r) => r.ok).map((r) => stepsWord(r.steps).length),
  );
  const steps = (r: ReplayResult["results"][number]): string[] => {
    const name = r.name.padEnd(width);
    if (r.unchecked) return [`? ${name}  not checked: ${r.unchecked}`];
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
  };
  const looks = (r: ReplayResult["results"][number]) =>
    (r.looks ?? []).map((x) =>
      x.found
        ? `    ✓ ${x.name}`
        : `    ■ ${x.name}: ${x.apart ?? (x.byCode ? byCodeWords(x.byCode, !!x.hidden) : x.hidden ? HIDDEN_WORDS : "not found where the steps end")}`,
    );
  const missed = results.some((r) => r.looks?.some((x) => !x.found && !x.apart));
  return [
    ...results.flatMap((r) => [...steps(r), ...looks(r)]),
    ...(missed ? [LOOK_HINT] : []),
    ...(results.some((r) => r.unchecked) ? [UNCHECKED_HINT] : []),
  ];
}

export function entriesLine(e: NonNullable<ReplayResult["entries"]>): string {
  return `List recomputed: ${entriesWord(e.total)}, ${e.added} new`;
}

/**
 * 0 — every scenario went through and each element it names is there; 2 — at least one stopped or is missing. One that was not
 * checked is neither: there is nothing in it to mend.
 */
export const exitCodeOf = (results: ReplayResult["results"]): number =>
  results.every((r) => r.unchecked || (r.ok && !r.looks?.some((x) => !x.found))) ? 0 : 2;

export interface FollowDeps {
  /** One long poll of the run; null — nothing changed within `maxMs`. */
  poll(maxMs: number): Promise<ReplayView | null>;
  /** The compare screen of this pair. */
  url: string;
  count: number;
  /**
   * A person at a terminal waits for the screen they are told to open. An agent's shell does not: the screen is the
   * person's, they are told of the review only after this check, and the agent gets the output when the command ends.
   */
  patient: boolean;
  /** Take the run back: a screen opened later must not play what nobody waits for. */
  cancel(): Promise<void>;
  log(line: string): void;
  now(): number;
}

/** What an agent hears when no screen is open: not a failure, and nothing for it or the person to do about it. */
export const NOT_PLAYED = [
  "The review is open on no screen, so the steps were not played: whether they reach their places is not known yet.",
  "This is not a failure, and there is nothing to fix now. Do not run this again to wait for a screen, and do not ask the",
  "person to run it: the steps of a change play in the review when the person opens that change.",
];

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
          : Math.max(1, (deps.patient ? ACK_MS : AGENT_SCREEN_MS) - elapsed);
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
      if (!deps.patient && waited >= AGENT_SCREEN_MS) {
        await deps.cancel();
        for (const line of NOT_PLAYED) log(line);
        return 0;
      }
      if (!hinted && waited >= ACK_MS) {
        hinted = true;
        log("The comparison of this branch is not open. Open:");
        log(`  ${deps.url}`);
        log("Waiting for the screen… (Ctrl+C to cancel)");
      } else if (hinted && waited >= SCREEN_MS) {
        await deps.cancel();
        log("The comparison screen was never opened — run cancelled.");
        return 1;
      }
    }
  }
}
