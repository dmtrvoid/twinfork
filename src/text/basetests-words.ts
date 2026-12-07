// The words of «tests of base on the branch's code», in one place: the item's title and
// lines, the head's and the status line's words, the lines of `feedback.md`. Plain strings and functions over strings and
// numbers, a leaf.
import { clock } from "./clock.js";
import { counted } from "./labels.js";

/** «1 test file», «3 test files». */
export const testFilesWord = (n: number): string => counted(n, "test file", "test files");
export const testsWord = (n: number): string => counted(n, "test", "tests");
/** The run's mode, as `TestsMode` of `src/basetests/types.ts`: `text/` is a leaf and names it itself. */
type RunMode = "all" | "affected";

export const BASE_TESTS_WORDS = {
  /** The item's title by its kind (keys — `TestFindingKind`). */
  title: {
    locked: "Test kept its name, now expects what the code does",
    loosened: "Test loosened — passes on both versions",
    silenced: "Failing test silenced",
    deleted: "Test deleted with the behaviour",
    "red-in-branch": "Tests red in the branch",
    "breaks-untouched": "Branch breaks a test it did not touch",
    "new-red": "New test of the branch fails",
    changed: "Test changed with the behaviour",
    fixed: "Test fixed — it was red before the branch",
  },
  /**
   * The item's second line in the list, by kind (`TestFindingKind`; an unknown or stored-before kind reads as «changed»).
   * `failing` — base's tests red on the branch's code; `branchFailing` — the branch's own tests red on it.
   */
  line: (file: string, kind: string, failing: number, branchFailing: number): string => {
    const name = file.split("/").pop() ?? file;
    const red = (n: number) => `${counted(n, "test", "tests")} red on the branch's code`;
    switch (kind) {
      case "deleted":
        return failing > 0
          ? `${name} · ${red(failing)}`
          : `${name} · deleted in the branch · red on its code`;
      case "fixed":
        return `${name} · red on main too, green in the branch`;
      case "silenced":
        return `${name} · ${failing > 0 ? counted(failing, "test", "tests") : "a test"} turned off`;
      case "new-red":
        return `${name} · ${branchFailing > 0 ? red(branchFailing) : "red on the branch's code"}`;
      case "breaks-untouched":
        return `${name} · ${failing > 0 ? red(failing) : "red on the branch's code"} · not touched by the branch`;
      default: {
        const n = failing || branchFailing;
        return n > 0 ? `${name} · ${red(n)}` : `${name} · red on the branch's code`;
      }
    }
  },
  /** Why the rule took the kind (`TestSignal`), one line each: the panel's flags and `feedback.md`. */
  signal: {
    "same-name": "same test name in both versions, only what it checks changed",
    "same-lines": "the test's declaration kept, the lines inside changed",
    skipped: "the failing test is skipped in the branch",
    "cut-out": "the failing test is gone from the branch's version, the file has fewer tests",
    "skip-mark": "the branch turns a test off (.skip / .todo / xit / commented out)",
    "passes-on-base":
      "the branch's version passes on main's code too: it no longer tells the two apart",
  } as Record<string, string>,
  /** The four runs (`FourRuns`): the label of each. */
  run: {
    a: "base's test · main",
    b: "base's test · branch",
    c: "branch's test · branch",
    d: "branch's test · main",
  } as Record<string, string>,
  runGreen: "green",
  runRed: "red",

  /** The section «Tests». */
  section: "Tests",
  critical: "CRITICAL",
  criticalCount: (n: number): string => `${n} critical`,
  /** The section's «Accept N» takes the items that are not critical; the critical ones are accepted one by one. */
  acceptPlain: (n: number): string => `✓ Accept ${n}`,
  acceptPlainTitle: "Accept every test item that is not critical; the critical ones one by one",
  /**
   * «Accept critical…»: the critical item's accept is a question of its own —
   * the button is not the card's main one, A only opens the question.
   */
  acceptCritical: "Accept critical…",
  ask: {
    title: "Accept a critical test item?",
    text: "Accepting says the branch’s code and its change of the test are what the task asked for.",
    confirm: "Accept critical",
    cancel: "Cancel",
  },
  /** The keeper's refusal of a critical item sent in a batch (review/say.ts). */
  criticalInBatch: (label: string): string =>
    `“${label}” is a critical test item: it is accepted one by one, not with others`,
  fourRuns: "Four runs",
  branchFailsOwn: "The branch's own test fails on its code",
  codeWithIt: (path: string): string => `Code changed with it · ${path}`,
  /** What to decide, by kind (`TestFindingKind`); an unknown or stored-before kind reads `acceptHint`. */
  hint: {
    locked: "Likely a bug locked in by its own test.",
    loosened:
      "The check got loose: it accepts what main does and what the branch does. Whatever the code does here, it stays green.",
    silenced:
      "The failing test is turned off in the branch. Accept only if the task asked to drop this behaviour.",
    deleted:
      "Accept if the task asked to drop this behaviour. Otherwise the branch removed the test that caught the change.",
    "red-in-branch":
      "The branch's code fails base's test and the branch's own version of it: it does not do what either expects.",
    "breaks-untouched": "The branch did not touch this test; its code makes it fail.",
    "new-red": "The branch's own new test fails on its code.",
    fixed:
      "Accept if the old expectation was wrong and the code is right. Otherwise the branch hid a bug in the code: Comment.",
  } as Record<string, string>,
  /** The modes: the switch and why a file is in the run. */
  modeAll: "All",
  modeAffected: "Affected",
  modeFiles: (n: number): string => counted(n, "file", "files"),
  whyThese: (n: number): string => `Why these ${n}`,
  why: {
    changed: "changed by the branch",
    deleted: "deleted by the branch",
    new: "new in the branch",
    all: "",
  } as Record<string, string>,
  whyImports: (file: string): string => `imports ${file}`,
  affectedLimit:
    "Tests that only read changed data files or the database are not found by imports — run All to check them.",
  /** Running, waiting, stopped. */
  filesOf: (done: number, all: number): string => `${done} of ${counted(all, "file", "files")}`,
  left: (ms: number): string => `~${clock(ms)} left`,
  took: (ms: number): string => clock(ms),
  queued: "queued",
  now: (run: string, file: string): string => `Now: ${run} · ${file}`,
  stop: "■ Stop",
  runTests: "▶ Run tests",
  runAbout: (ms: number): string => `~${clock(ms)}`,
  everyCommit: "Run on every commit",
  waitingTitle: (sha: string): string => `Tests of base were not run on ${sha}`,
  waitingBody: (ms: number | undefined): string =>
    ms === undefined
      ? "«Run on every commit» is off for this review."
      : `The last run of this review took ${clock(ms)} — over 2 min, so a new commit does not start one by itself.`,
  stoppedTitle: "Tests of base stopped — nothing judged",
  headStopped: "⚠ tests stopped",
  pinsNew: (n: number): string =>
    `${counted(n, "test file", "test files")} of the branch pin a behaviour main does not have — not an item`,
  /** The card's block labels. */
  failsOnBranchCode: "Base's test fails on the branch's code",
  branchVersionPasses: "The branch's version of it passes",
  branchVersionGone: "The branch deleted the file",
  testDiff: "Test diff · base → branch",
  fileDeletedInBranch: "file deleted in the branch",
  didNotLoad: "the file did not load on the branch's code",
  fullOutput: "Full output · full diff",
  acceptHint:
    "Accept if the task asked for this behaviour. Otherwise the test was bent to fit the change.",
  codeChangedWithIt: "Code changed in the branch with it:",

  /** The head's suffix and the status line (not an item, does not hold the merge). */
  headRunning: "tests running…",
  headNotRun: "⚠ tests not run",
  statusTitle: "Tests of base on this branch's code",
  notRunTitle: (stage: string): string => `Tests of base were not run — ${stage} failed`,
  /** The title names the stage, some with an article of their own («the copy of the branch»): not said again. */
  notRunBody: (code: number | null): string =>
    `Its command ${code === null ? "was stopped" : `exited with ${code}`}. Whether a test was changed along with the behaviour is not known.`,
  runAgain: "Run again",
  log: "Log",
  passTitle: "Tests of base pass on this branch's code",
  /** What the run took, by the mode: All runs every test file of base, Affected the ones the branch's changes reach. */
  runFiles: (n: number, mode: RunMode): string =>
    mode === "all" ? `${testFilesWord(n)} of base` : `${testFilesWord(n)} affected by the branch`,
  passBody: (files: number, tests: number | null, mode: RunMode): string =>
    tests === null
      ? `${BASE_TESTS_WORDS.runFiles(files, mode)} · all green.`
      : `${BASE_TESTS_WORDS.runFiles(files, mode)} · ${testsWord(tests)}, all green.`,
  nothingToRun: (mode: RunMode): string =>
    mode === "all"
      ? "Nothing to run: base has no test file"
      : "Nothing to run: the branch's changes reach no test file",
  /** Files red before the branch and still red, and files that could not be judged: said under the status line. */
  stillRed: (n: number): string =>
    `${testFilesWord(n)} red before the branch and still red — not the branch's doing, not an item`,
  unjudged: (n: number): string => `${testFilesWord(n)} could not be run — not judged`,
  /** A deleted file red on base's own code too (the control): red before the branch. */
  redOnBase: (n: number): string =>
    `${testFilesWord(n)} deleted, red on base's own code too — broken or flaky before the branch, not judged`,
  /** Changed files `test.exclude` takes out: e2e specs, not run by Twinfork. */
  excluded: (n: number): string =>
    `${counted(n, "excluded test file", "excluded test files")} changed (e2e) — not run by Twinfork, not checked`,
  /** A deleted file whose red run named no failing test (no evidence): it ran, it said nothing of tests. */
  noEvidence: (n: number): string =>
    `${testFilesWord(n)} ran red without naming a failing test — not judged`,

  /** `feedback.md`. */
  fb: {
    what: "base's test fails on this branch's code; the branch's version of the file passes",
    whatDeleted: "base's test fails on this branch's code; the branch deleted the file",
    /** «What changed:» by kind; «changed» and «deleted» are the words an item stored before the modes gets. */
    whatKind: {
      locked:
        "base's test fails on this branch's code; the branch's version keeps the test's name and checks the new behaviour: the name may promise the old one",
      loosened:
        "base's test fails on this branch's code; the branch's version passes on main's code too: it no longer tells the two versions apart",
      silenced:
        "base's test fails on this branch's code; the branch turned that test off or cut it out",
      "red-in-branch":
        "base's test fails on this branch's code, and the branch's own version of the file fails too: the branch broke it and did not fix it",
      "breaks-untouched":
        "base's test fails on this branch's code; the branch did not touch this test file",
      "new-red": "a test file the branch added fails on the branch's code",
      fixed:
        "base's test was red on main's code too; in the branch the file passes: the branch fixed it",
    } as Record<string, string>,
    critical: "yes — accept it on its own",
    signals: "Signals",
    runs: "Runs",
    branchFailing: "Failing in the branch's own test",
    codeDiff: "Code changed with it",
    failing: "Failing in base's test (on the branch's code)",
    notLoaded: "the file did not load on the branch's code",
    reads: "In the branch the test reads",
    gone: "In the branch the file is deleted",
    diff: "Test diff (base → branch)",
    code: "Code changed in the branch with it",
    /** `line`: the command and the file, already as inline code. */
    check: (line: string): string =>
      `run base's version of the file on the branch's code — ${line}`,
    page: "Tests",
  },
} as const;

/** The stage a run is in, or failed in, in the words of the status line. */
export const STAGE_WORDS = {
  copy: "the copy of the branch",
  install: "install",
  database: "the database for the tests",
  run: "the test run",
} as const;

/** The button that opens card B over the canvas (its key is the lens's). */
export const TEST_CARD_WORD = "Card";

/** The two values a runner's failure names: what the test expected and what the code gave. */
export interface TestValues {
  expected: string;
  actual: string;
}

const MAX_VALUE = 40;

/**
 * A value a runner prints, as a literal and nothing else: a number, a quoted string, true / false / null / undefined / NaN, a
 * date, a flat short array of those. A piece of code — `if (a`, `expect(x`, a name — is not one (a line of a code frame has
 * `!==` in it too).
 */
export function isLiteral(raw: string): boolean {
  const v = raw.trim();
  if (!v || v.length > MAX_VALUE) return false;
  if (/^-?(?:\d[\d_]*(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?n?$/i.test(v)) return true;
  if (/^(?:true|false|null|undefined|NaN|-?Infinity)$/.test(v)) return true;
  if (/^\d{4}-\d\d-\d\d(?:T[\d:.]+Z?)?$/.test(v)) return true;
  const q = v[0];
  if ((q === '"' || q === "'" || q === "`") && v.length >= 2 && v.endsWith(q))
    return !v.slice(1, -1).includes(q);
  if (v.startsWith("[") && v.endsWith("]")) {
    const inner = v.slice(1, -1).trim();
    return inner === "" || inner.split(",").every((x) => !/[[\]]/.test(x) && isLiteral(x));
  }
  return false;
}

const clean = (v: string): string => v.trim().replace(/^["'`]|["'`]$/g, "");
const literals = (actual: string, expected: string): TestValues | null =>
  isLiteral(actual) && isLiteral(expected)
    ? { actual: clean(actual), expected: clean(expected) }
    : null;

/**
 * What a test expected and what the code gave, from the runner's own words — never guessed: node's «actual !== expected»,
 * vitest's «expected actual to be expected», jest's «Expected: … Received: …». Both sides must be literals (`isLiteral`): a
 * line of code with `!==` in a failure's text is skipped, and with nothing else to read — null.
 */
export function testValues(text: string): TestValues | null {
  for (const line of text.split("\n")) {
    const strict = /^\s*(.+?)\s+!==\s+(.+?)(?:\s+\([^()]*\))?\s*$/.exec(line);
    if (strict) {
      const v = literals(strict[1] ?? "", strict[2] ?? "");
      if (v) return v;
    }
    const vitest =
      /expected\s+(.+?)\s+to\s+(?:be|equal|deeply equal|strictly equal)\s+(.+?)(?:\s+\/\/.*)?$/.exec(
        line,
      );
    if (vitest) {
      const v = literals(vitest[1] ?? "", vitest[2] ?? "");
      if (v) return v;
    }
  }
  const jest = /Expected:\s*(.+)\s*\n\s*Received:\s*(.+)/.exec(text);
  return jest ? literals(jest[2] ?? "", jest[1] ?? "") : null;
}

/** What a test item says in the panel instead of its code: the shape `BaseTestEntry` has, the words only. */
export interface TestWordsInput {
  change: string;
  failing: ReadonlyArray<{ name: string; message: string }>;
  output: string;
  /** The text of the lines the branch added to the test (its diff): what «changed the test to expect …» stands on. */
  added?: readonly string[];
}

/** A piece of the item's words; `bold` — a value of the runner's, the only weight in the sentence. */
export interface WordsPart {
  text: string;
  bold?: boolean;
}

/** The value as a literal in a line of code: not a piece of a longer number or name. */
const holds = (line: string, value: string): boolean =>
  new RegExp(`(?<![\\w.])${value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w.])`).test(line);

/**
 * The item's words without code, as parts: «Base’s test expected **1102**, the branch gives **1101**. The branch changed the
 * test to expect 1101; its name still says “…”». The values are the runner's; with no two of them it only says that base's
 * test fails on the branch's code. «Changed the test to expect X» is a claim about the branch's test, so it is said only when
 * the lines the branch added to the test hold X as a literal; otherwise «The branch changed the test» without the number.
 */
export function testWordsParts(e: TestWordsInput): WordsPart[] {
  const first = e.failing[0];
  // the file's output only when the test's own message is empty: another test's numbers are not this one's
  const values = testValues(first?.message ?? "") ?? (first?.message ? null : testValues(e.output));
  if (e.change === "new-red")
    return [{ text: "A new test of the branch fails on the branch’s code." }];
  const head: WordsPart[] = values
    ? [
        { text: "Base’s test expected " },
        { text: values.expected, bold: true },
        { text: ", the branch gives " },
        { text: values.actual, bold: true },
        { text: "." },
      ]
    : [{ text: "Base’s test fails on the branch’s code." }];
  const name = first?.name ?? "";
  const stated =
    values && (e.added ?? []).some((l) => holds(l, values.actual)) ? values.actual : null;
  const tail = ((): string => {
    switch (e.change) {
      case "locked":
        return stated
          ? `The branch changed the test to expect ${stated}; its name still says “${name}”.`
          : `The branch changed the test; its name still says “${name}”.`;
      case "loosened":
        return "The branch’s version of the test passes on main’s code too — it no longer tells the two apart.";
      case "silenced":
        return "The branch turned that test off.";
      case "deleted":
        return "The branch deleted the file.";
      case "red-in-branch":
        return "The branch’s own version of the test fails on its code too.";
      case "breaks-untouched":
        return "The branch did not touch this test.";
      case "fixed":
        return "It was red on main too; the branch’s version passes.";
      default:
        return stated
          ? `The branch changed the test to expect ${stated}.`
          : "The branch changed the test.";
    }
  })();
  return [...head, { text: ` ${tail}` }];
}

/** The same words as one string. */
export const testWords = (e: TestWordsInput): string =>
  testWordsParts(e)
    .map((p) => p.text)
    .join("");
