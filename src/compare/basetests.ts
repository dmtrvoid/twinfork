// The judgement of tests of base as list entries («Off the page»), one per test file. Pure: the keeper's state
// in, entries out; no DOM, no network (as `schemaEntries` in observation.ts).
import type {
  BaseTestFinding,
  BaseTestsReply,
  BaseTestsState,
  CodeDiff,
  FileProgress,
  RunLetter,
  RunStage,
  TestsMode,
  Unjudged,
} from "../basetests/types.js";
import { baseTestUid } from "../review/uid.js";
import { BASE_TESTS_WORDS } from "../text/basetests-words.js";
import type { BaseTestEntry } from "./list.js";

/** What a stored item keeps of the runner's words and of the diff: the rest is the keeper's, asked for by «Full output». */
export const KEPT_OUTPUT = 1_500;
export const KEPT_DIFF = 4_000;
export const KEPT_MESSAGE = 400;

const keep = (text: string, n: number): string =>
  text.length > n ? `${text.slice(0, n)}\n… (cut)` : text;

function entryOf(
  f: BaseTestFinding,
  command: string,
  code: BaseTestEntry["code"],
  codeDiffs: CodeDiff[],
): BaseTestEntry {
  return {
    uid: baseTestUid(f.path),
    kind: "test",
    label: BASE_TESTS_WORDS.title[f.kind],
    detail: BASE_TESTS_WORDS.line(f.path, f.kind, f.failing.length, f.branchFailing.length),
    // No page shows it (review format 2: no group's name in `page`).
    page: "",
    state: null,
    route: null,
    file: f.path,
    change: f.kind,
    failing: f.failing.map((c) => ({ name: c.name, message: keep(c.message, KEPT_MESSAGE) })),
    didNotLoad: f.didNotLoad,
    branchTests: f.branchCases.map((c) => c.name),
    output: keep(f.output, KEPT_OUTPUT),
    diff: keep(f.diff, KEPT_DIFF),
    command,
    code,
    signals: f.signals,
    runs: f.runs,
    branchFailing: f.branchFailing.map((c) => ({
      name: c.name,
      message: keep(c.message, KEPT_MESSAGE),
    })),
    codeDiffs: codeDiffs.map((d) => ({ path: d.path, diff: keep(d.diff, KEPT_DIFF) })),
  };
}

/** The items of a finished run: none while it runs or failed (those are lines of state, not items). */
export function baseTestEntries(state: BaseTestsState | undefined): BaseTestEntry[] {
  if (state?.phase !== "done") return [];
  return (state.judgement?.findings ?? []).map((f) =>
    entryOf(f, state.command, state.alongside ?? [], state.codeDiffs?.[f.path] ?? []),
  );
}

/** What the screen says of the tests of base, apart from the items: the head's note and the line in the section «Tests». */
export type TestsLine =
  | { kind: "off" }
  | {
      kind: "running";
      stage?: RunStage;
      /** The files of the run with their progress; what is run now; when it began and how long the last took. */
      progress?: FileProgress[];
      now?: { run: RunLetter; file: string };
      startedAt?: number;
      lastMs?: number;
      mode?: TestsMode;
    }
  | { kind: "failed"; stage: RunStage; error: string; code: number | null }
  /** A new commit whose run waits for «▶ Run tests»; its files are known. */
  | { kind: "waiting"; progress: FileProgress[]; lastMs?: number; auto: boolean; mode: TestsMode }
  /** «■ Stop» cut the run short. */
  | { kind: "stopped"; progress: FileProgress[]; mode: TestsMode }
  | {
      kind: "done";
      /** Test files of the run; none — nothing to run. */
      files: number;
      /** Files judged red on the branch's code (the items). */
      items: number;
      /** Red before the branch and still red: not the branch's doing. */
      stillRed: number;
      /** A deleted file red on base's own code too (the control): not judged. */
      redOnBase: number;
      /** A deleted file's red run that named no failing test: not judged. */
      noEvidence: number;
      /** The rest not judged: a run that did not happen. */
      unjudged: number;
      /** Cases of base's files that ran (only with a report); null — no report. */
      cases: number | null;
      /** Changed files `test.exclude` takes out (e2e specs): not run, not checked. */
      excluded: number;
      /** The branch's tests that pin a behaviour main does not have (said, not an item). */
      pinsNew: number;
      /** The mode the run took, its files with why, the pair's «Run on every commit». */
      mode: TestsMode;
      progress: FileProgress[];
      auto: boolean;
    };

/**
 * One rule for «what the screen says»: a run that is not done is «running» — also while the keeper has not begun on this
 * commit (a state of an older commit, or none yet): «clean» is never said before a run of these very commits says it.
 */
export function testsLine(reply: BaseTestsReply | null, sha: string | undefined): TestsLine {
  if (!reply?.on) return { kind: "off" };
  const s = reply.state;
  if (!s || (sha !== undefined && s.sha !== sha)) return { kind: "running" };
  const mode = s.mode ?? "all";
  const progress = s.progress ?? [];
  if (s.phase === "running")
    return {
      kind: "running",
      ...(s.stage ? { stage: s.stage } : {}),
      ...(s.progress ? { progress: s.progress } : {}),
      ...(s.now ? { now: s.now } : {}),
      startedAt: s.startedAt,
      ...(s.lastMs !== undefined ? { lastMs: s.lastMs } : {}),
      mode,
    };
  if (s.phase === "failed") {
    return { kind: "failed", stage: s.stage ?? "run", error: s.error ?? "", code: s.code ?? null };
  }
  if (s.phase === "waiting")
    return {
      kind: "waiting",
      progress,
      ...(s.lastMs !== undefined ? { lastMs: s.lastMs } : {}),
      auto: s.auto ?? true,
      mode,
    };
  if (s.phase === "stopped") return { kind: "stopped", progress, mode };
  const j = s.judgement;
  const why = (w: Unjudged["why"]) => j?.unjudged.filter((u) => u.why === w).length ?? 0;
  const redOnBase = why("red-on-base");
  const noEvidence = why("no-evidence");
  return {
    kind: "done",
    files: s.files.length,
    items: j?.findings.length ?? 0,
    stillRed: j?.stillRed.length ?? 0,
    redOnBase,
    noEvidence,
    unjudged: (j?.unjudged.length ?? 0) - redOnBase - noEvidence,
    cases: s.cases,
    excluded: s.excluded?.length ?? 0,
    pinsNew: j?.pinsNew.length ?? 0,
    mode,
    progress,
    auto: s.auto ?? true,
  };
}
