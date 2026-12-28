// Tests of base on the branch's code: the forms the pure pieces trade in (no I/O here). The runner step
// (src/pairs/basetests.ts) makes them from a process; the rule (rule.ts) and the item (src/compare/basetests.ts) read them.

/** One test of a file's run; from the report (JUnit XML) when the config has one. */
export interface TestCase {
  name: string;
  ok: boolean;
  /** The failure's message, one line or a few; empty for a pass. */
  message: string;
  /** The runner's record of the file itself (it died on load), not of a test in it: no name of a test to show. */
  fileLevel?: boolean;
  /**
   * Skipped or todo: `ok` — it said nothing against the code, the run is not red for it — but it did not pass
   * either: never shown as «✓ passes», and a failing test of base skipped in the branch is «silenced».
   */
  skipped?: boolean;
}

/** What one run of one test file came to. */
export interface FileRun {
  /** The command's exit code was 0 and no case failed. */
  ok: boolean;
  /** Without a `report`: none. */
  cases: TestCase[];
  /** The end of what the command said, clipped (the item's «output»). */
  output: string;
  /** The command was ended by a signal (our limit, the system's kill): not `ok`, yet the tests gave no result. */
  cut?: boolean;
}

/**
 * A test file to judge (`select.ts`): one the branch changed or deleted, one it added (only the branch has it), or — in the
 * modes All and Affected — one it did not touch (base's version is the branch's).
 */
export interface ChangedTestFile {
  path: string;
  change: "modified" | "deleted" | "added" | "untouched";
  /** Unified diff of the file, base → branch (empty for an untouched file, or when git said nothing). */
  diff: string;
}

/**
 * What a test file is an item for. The
 * four runs: A — base's version on base's code (the control), B — base's version on the branch's code, C — the branch's
 * version on the branch's code, D — the branch's version on base's code (the cross run).
 * - `locked`: A ✓ B ✗ C ✓, the failing test is in the branch's version under the same name — the name promises the old
 *   behaviour, the test checks the new one (a bug locked in by its test).
 * - `loosened`: A ✓ B ✗ C ✓ D ✓ — the branch's version passes on both codes: it no longer tells them apart.
 * - `silenced`: B ✗ C ✓, the failing test is skipped in the branch's version or cut out of it.
 * - `deleted`: A ✓ B ✗, the branch deleted the file.
 * - `red-in-branch`: A ✓ B ✗ C ✗ — the branch broke the test and its own version is red too.
 * - `breaks-untouched`: A ✓ B ✗ on a file the branch did not touch.
 * - `new-red`: a file the branch added is red on its code.
 * - `changed`: A ✓ B ✗ C ✓ under another name — the test was rewritten with the behaviour.
 * - `fixed`: A ✗ B ✗ C ✓ — red before the branch, the branch made it green.
 */
export type TestFindingKind =
  | "locked"
  | "loosened"
  | "silenced"
  | "deleted"
  | "red-in-branch"
  | "breaks-untouched"
  | "new-red"
  | "changed"
  | "fixed";

/** The kinds accepted one by one, never by the section's «Accept N». */
export const CRITICAL_KINDS: ReadonlySet<TestFindingKind> = new Set([
  "locked",
  "loosened",
  "silenced",
  "deleted",
  "red-in-branch",
  "breaks-untouched",
  "new-red",
]);

/**
 * A critical test item, said by its kind — never by a stored flag: an item a review saved earlier has none, and the
 * keeper refuses it in a batch the same as the panel does (review/say.ts).
 */
export const isCriticalTest = (s: { kind: string; change?: string }): boolean =>
  s.kind === "test" && CRITICAL_KINDS.has(s.change as TestFindingKind);

/** The kinds whose item shows the code the branch changed that the test reaches: a test rewritten with a behaviour. */
export const SHOW_CODE_KINDS: ReadonlySet<TestFindingKind> = new Set([
  "locked",
  "loosened",
  "changed",
]);

/**
 * Why the rule took a kind, said on the item: `same-name` — the failing test is in the branch's version under its name;
 * `skipped` — it is skipped there; `cut-out` — it is gone and the file has fewer tests; `skip-mark` — the diff adds a
 * `.skip` / `.todo` / `xit` / a commented-out test (no report to name tests); `same-lines` — the diff changes the inside of
 * tests but no test's declaration (no report); `passes-on-base` — the branch's version passes on base's code (D ✓).
 */
export type TestSignal =
  | "same-name"
  | "skipped"
  | "cut-out"
  | "skip-mark"
  | "same-lines"
  | "passes-on-base";

/** The four runs of a file, green or red; absent — not run, or not one this file has. */
export interface FourRuns {
  a?: boolean;
  b?: boolean;
  c?: boolean;
  d?: boolean;
}

/** A test file that is an item: what the rule found, with its evidence. */
export interface BaseTestFinding {
  path: string;
  kind: TestFindingKind;
  critical: boolean;
  signals: TestSignal[];
  runs: FourRuns;
  /** Base's cases that failed on the branch's code (B); none when there is no report, the file did not load, or it is new. */
  failing: TestCase[];
  /** The branch's own cases that failed on its code (C): `red-in-branch`, `new-red`. */
  branchFailing: TestCase[];
  /** The file did not load at all on the branch's code (a file-level failure in the report). */
  didNotLoad: boolean;
  /** The branch's version's cases that passed (its names for «what the test reads now»); empty for `deleted`. */
  branchCases: TestCase[];
  /** What the command said of the red run the item stands on (B; C for `new-red`), clipped. */
  output: string;
  diff: string;
}

/**
 * Why a file could not be judged: said, never turned into «clean». `no-evidence` — a red run of a deleted file that names
 * no failing test; `red-on-base` — a deleted file red on base's own code too (the control); `control-not-run` — the control
 * never ran.
 */
export type Unjudged = {
  path: string;
  why: "base-not-run" | "branch-not-run" | "no-evidence" | "red-on-base" | "control-not-run";
};

export interface Judgement {
  findings: BaseTestFinding[];
  /** Red before the branch and still red (A ✗ B ✗, and C ✗ where the branch has a version): not the branch's doing — said. */
  stillRed: string[];
  /**
   * The branch's tests that pin a behaviour main's code does not have, nothing of base's broken: a changed file with B ✓ D ✗,
   * a new file green on the branch whose D fails on a test (not on load). Said, not an item.
   */
  pinsNew: string[];
  unjudged: Unjudged[];
  /** Files with nothing to say: base's version passes on the branch's code, a new file is green. */
  green: number;
}

/** A file of the branch that is not a test, with what the branch did to it: said under the item («money.ts +1 −1»). */
export interface ChangedCode {
  path: string;
  added: number;
  removed: number;
}

/** The stage a run is in, or failed in: said on screen by name. */
export type RunStage = "copy" | "install" | "database" | "run";

/** Which unit-test files a run takes — all of them (the default) or the affected ones. */
export type TestsMode = "all" | "affected";

/** Why a file is in the run: what the branch did to it, the way from it to code the branch changed (itself first), or All. */
export type Why =
  | { kind: "changed" }
  | { kind: "deleted" }
  | { kind: "new" }
  | { kind: "imports"; chain: string[] }
  | { kind: "all" };

/** Which of the four runs (`FourRuns`) a step is. */
export type RunLetter = "a" | "b" | "c" | "d";
/** The four runs in the order they are said (the card, `feedback.md`). */
export const RUN_LETTERS: readonly RunLetter[] = ["a", "b", "c", "d"];

/** One file of a run as the screen follows it. */
export interface FileProgress {
  path: string;
  change: ChangedTestFile["change"];
  why: Why;
  /** `queued` — not reached yet; `running` — a run of it goes now; `done` — every run it needed has ended. */
  state: "queued" | "running" | "done";
  /** Its run on the branch's code (B; C for a new file) was green; absent until it ran. */
  ok?: boolean;
  /** How long its runs took together, ms. */
  ms?: number;
}

/** The code the branch changed that an item's test reaches through imports (for «locked», «loosened»): its diff, clipped. */
export interface CodeDiff {
  path: string;
  diff: string;
}

/** What the tests of both versions say of an edit (proof.ts). */
export type TestsProof =
  /** Every test that reaches its code gives the same in both versions, and at least one does: it is a refactoring. */
  | { kind: "same"; tests: string[] }
  /** A test that reaches it gives another result in the branch (A ≠ B), or a new one fails on base (D ✗): behaviour changed. */
  | { kind: "differs"; tests: string[] }
  /** Red on base's code with no failed test named: a change of behaviour, or a command that did not start there — not known which. */
  | { kind: "unclear"; tests: string[] }
  /** The run goes on: nothing is said yet, the item waits. */
  | { kind: "running" }
  /** No test reaches it, the run did not happen or failed, or what reaches it said nothing (skipped, not judged). */
  | { kind: "none" };

/** A test file of a run that reaches code the branch changed, through imports. */
export interface TestReach {
  /** The changed files of code (not tests) it imports, directly or through others. */
  code: string[];
  /**
   * Of the run its verdict stands on — B for base's version, C for a file only the branch has —, the cases that passed, skipped ones
   * not counted; absent — the run has no report to count by.
   */
  passed?: number;
  /** A — base's version on base's code — was green in the same cases as B (`heldOnBase`); absent — not run, or no result. */
  a?: boolean;
  /** D — the branch's version on base's code — was green, in the same cases as C where C ran; absent — not run, or no result. */
  d?: boolean;
  /** A or D was red and nothing names a test that failed: no word that it fails there, and none that it is the same. */
  unclear?: true;
  /** Of `code`: with the branch's version of these files alone, base's code gives the test what it gave before — it differs by others. */
  apart?: string[];
}

/** What the keeper knows of the tests of base on one pair's branch code: the line of state, and the judgement once it is made. */
export interface BaseTestsState {
  /** The commits it is about (`base branch`): a state of other commits is out of date. */
  key: string;
  sha: string;
  /**
   * `waiting` — a new commit whose run did not start by itself (the last run of the pair took over the limit, or the
   * pair's «Run on every commit» is off): «▶ Run tests»; `stopped` — «■ Stop» cut it short.
   */
  phase: "running" | "done" | "failed" | "waiting" | "stopped";
  /** The mode the run takes (`all` when absent — a state from before). */
  mode?: TestsMode;
  /** The files of the run with their progress; absent until they are picked. */
  progress?: FileProgress[];
  /** What is being run now — which of the four runs, and the file. */
  now?: { run: RunLetter; file: string };
  /** How long this pair's last finished run in this mode took, ms: «~N left», and whether a new commit runs by itself. */
  lastMs?: number;
  /** The pair's «Run on every commit» (on when absent). */
  auto?: boolean;
  /** The code the branch changed that the items' tests reach, per test file (for «locked», «loosened»). */
  codeDiffs?: Record<string, CodeDiff[]>;
  /** Done: the test files of the run that reach code the branch changed, by path — what says a change is a refactoring (proof.ts). */
  reach?: Record<string, TestReach>;
  /** While running: where it is; once failed: where it stopped. */
  stage?: RunStage;
  startedAt: number;
  endedAt?: number;
  /** Failed: why (the command's exit code and its cause line, or the reason it never started). */
  error?: string;
  /** Failed: the exit code of the command, null when it was cut short. */
  code?: number | null;
  /** The test files the branch changed or deleted; what was to be run. */
  files: ChangedTestFile[];
  /** Changed files that look like tests but `test.exclude` takes out (e2e specs): not run, not checked — said. */
  excluded?: string[];
  /** The other files the branch changed (not tests), as many as the card has room for: the code changed with the test. */
  alongside?: ChangedCode[];
  /** Done: the judgement. */
  judgement?: Judgement;
  /** The test command, as it was run (without the file). */
  command: string;
  /** How many cases of base's files ran (only with a report), for «N tests, all green». */
  cases: number | null;
}

/** What the keeper answers the screen (`GET basetests`): whether the project asked for it, and the state of the pair's last run. */
export interface BaseTestsReply {
  /** The pair's tests run (`testOf`, src/pairs/basetests.ts). Else the screen says nothing of tests of base. */
  on: boolean;
  state?: BaseTestsState;
}
