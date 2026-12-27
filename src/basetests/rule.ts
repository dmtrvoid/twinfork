// The rule of tests of base on the branch's code: a test of base red on the branch's code while
// the branch's own version of it is green is an item; red while the branch deleted the file — an item too; but only when base's
// version passes on base's own code (the control). The rule names what
// the item is: a test bent to a bug under its own name, loosened to pass
// on both codes (the cross run D: the branch's version on base's code), silenced, deleted, red in the branch too, broken
// without being touched, a new red test, rewritten with the behaviour, fixed after being red before the branch. Pure, no I/O:
// the runs are given. What cannot be said (a run that did not happen) is returned as such — never folded into «clean».
import { cutOut, diffSignals, sameLines } from "./signals.js";
import {
  type BaseTestFinding,
  type ChangedTestFile,
  CRITICAL_KINDS,
  type FileRun,
  type FourRuns,
  type Judgement,
  type TestCase,
  type TestFindingKind,
  type TestSignal,
  type Unjudged,
} from "./types.js";

export interface Runs {
  /**
   * B — base's version of each file on the branch's code; absent: it was not run. For an untouched file base's version is
   * the branch's, so this is its only run on the branch's code. A file the branch added has none.
   */
  base: ReadonlyMap<string, FileRun>;
  /** C — the branch's own version of each changed or added file on its code; absent: not run (or the file is deleted). */
  branch: ReadonlyMap<string, FileRun>;
  /**
   * A — base's version on base's own code; absent: not run. The rule asks it only of the files whose kind turns on it
   * (`controlAsked`); the runner also runs it for the green files that reach changed code (proof.ts).
   */
  control: ReadonlyMap<string, FileRun>;
  /**
   * D — the branch's version of a changed or added file on base's code (the cross run); absent: not run, or the file did not
   * load there. Asked by `crossAsked`; without it the other signals decide and «loosened» is never said.
   */
  cross?: ReadonlyMap<string, FileRun>;
}

/** A judgement with nothing in it; `over` — what a run that could not judge says (every file «not run»). */
export const emptyJudgement = (over: Partial<Judgement> = {}): Judgement => ({
  findings: [],
  stillRed: [],
  pinsNew: [],
  unjudged: [],
  green: 0,
  ...over,
});

/**
 * Whether the pass on base's own code is needed: a control is asked, or a changed file is red on the branch's code
 * in base's version and green in its own — whether it is «loosened» turns on the cross run D.
 */
export const basePassNeeded = (files: ChangedTestFile[], runs: Runs, j: Judgement): boolean =>
  controlAsked(j).length > 0 ||
  files.some(
    (f) =>
      f.change === "modified" &&
      runs.base.get(f.path)?.ok === false &&
      runs.branch.get(f.path)?.ok === true,
  );

/** The files whose judgement waits for the control: the would-be items no control run says anything of yet. */
export const controlAsked = (j: Judgement): string[] =>
  j.unjudged.filter((u) => u.why === "control-not-run").map((u) => u.path);

/**
 * The files the cross run D says something of: every changed file (B ✗ C ✓ — «loosened» or not; B ✓ — «pins new
 * behaviour» or not) and every added file that is green on the branch.
 */
export const crossAsked = (files: ChangedTestFile[], runs: Pick<Runs, "branch">): string[] =>
  files
    .filter(
      (f) =>
        f.change === "modified" || (f.change === "added" && runs.branch.get(f.path)?.ok === true),
    )
    .map((f) => f.path);

/** The tests of a run that failed by name, the file's own record not counted. */
export const failingOf = (r: FileRun | undefined): TestCase[] =>
  r ? r.cases.filter((c) => !c.ok && !c.fileLevel) : [];
/** The cases of a run that passed, skipped ones and the file's own record not counted. */
export const passingOf = (r: FileRun | undefined): TestCase[] =>
  r ? r.cases.filter((c) => c.ok && !c.fileLevel && !c.skipped) : [];
/** The run failed on a test, not only on loading the file. */
const failsOnATest = (r: FileRun | undefined): boolean => !!r && !r.ok && failingOf(r).length > 0;

/**
 * Why a changed file whose base version is red on the branch's code and whose own version is green is what it is: silenced,
 * loosened, locked — or none of them (rewritten under another name, or fixed). With a report the tests are named; without
 * one the diff speaks.
 */
function rewritten(base: FileRun, branch: FileRun, cross: FileRun | undefined, diff: string) {
  const failing = failingOf(base).map((c) => c.name);
  const named = branch.cases.length > 0 && failing.length > 0;
  const d = diffSignals(diff);
  const silenced: TestSignal[] = [];
  const kept: TestSignal[] = [];
  if (named) {
    const byName = new Map(branch.cases.map((c) => [c.name, c]));
    if (failing.some((n) => byName.get(n)?.skipped)) silenced.push("skipped");
    const gone = failing.some((n) => !byName.has(n));
    const fewer =
      branch.cases.filter((c) => !c.skipped && !c.fileLevel).length <
      base.cases.filter((c) => !c.skipped && !c.fileLevel).length;
    if (gone && fewer) silenced.push("cut-out");
    // a runner that leaves skipped tests out of its report: the test is gone, and the diff turned it off
    else if (gone && d.skipMark) silenced.push("skip-mark");
    if (failing.some((n) => byName.get(n)?.ok && !byName.get(n)?.skipped)) kept.push("same-name");
  } else {
    if (d.skipMark) silenced.push("skip-mark");
    else if (cutOut(d)) silenced.push("cut-out");
    if (sameLines(d)) kept.push("same-lines");
  }
  return { silenced, kept, passesOnBase: cross?.ok === true };
}

function finding(
  f: ChangedTestFile,
  kind: TestFindingKind,
  o: {
    signals?: TestSignal[];
    runs: FourRuns;
    base?: FileRun;
    branch?: FileRun;
    output: string;
  },
): BaseTestFinding {
  return {
    path: f.path,
    kind,
    critical: CRITICAL_KINDS.has(kind),
    signals: o.signals ?? [],
    runs: o.runs,
    failing: failingOf(o.base),
    branchFailing: kind === "red-in-branch" || kind === "new-red" ? failingOf(o.branch) : [],
    didNotLoad: !!o.base?.cases.some((c) => c.fileLevel && !c.ok),
    branchCases: passingOf(o.branch),
    output: o.output,
    diff: f.diff,
  };
}

export function judge(files: ChangedTestFile[], runs: Runs): Judgement {
  const findings: BaseTestFinding[] = [];
  const stillRed: string[] = [];
  const pinsNew: string[] = [];
  const unjudged: Unjudged[] = [];
  let green = 0;
  const not = (path: string, why: Unjudged["why"]) => unjudged.push({ path, why });
  for (const f of files) {
    const cross = runs.cross?.get(f.path);
    const d = cross?.ok;
    // A file only the branch has: green — nothing to say (D tells whether it pins a behaviour main lacks); red — the branch
    // left its own new test failing.
    if (f.change === "added") {
      const branch = runs.branch.get(f.path);
      if (!branch) not(f.path, "branch-not-run");
      else if (branch.ok) {
        green++;
        if (failsOnATest(cross)) pinsNew.push(f.path);
      } else
        findings.push(finding(f, "new-red", { runs: { c: false }, branch, output: branch.output }));
      continue;
    }
    const base = runs.base.get(f.path);
    if (!base) {
      not(f.path, "base-not-run");
      continue;
    }
    if (base.ok) {
      green++;
      if (f.change === "modified" && failsOnATest(cross)) pinsNew.push(f.path);
      continue;
    }
    const control = runs.control.get(f.path);
    const a = control?.ok;
    if (f.change === "untouched") {
      if (!control) not(f.path, "control-not-run");
      else if (a) {
        findings.push(
          finding(f, "breaks-untouched", { runs: { a, b: false }, base, output: base.output }),
        );
      } else stillRed.push(f.path);
      continue;
    }
    if (f.change === "deleted") {
      // A deleted file has no branch version to control the run by: red alone could be a file that holds no tests (a fixture,
      // a helper under `tests/`) or a command that could not start. It is an item only when the report names a test that
      // failed or a file the runner could not load; a red run that says nothing about tests is «not judged».
      if (!base.cases.some((c) => !c.ok)) not(f.path, "no-evidence");
      else if (!control) not(f.path, "control-not-run");
      else if (a) {
        findings.push(finding(f, "deleted", { runs: { a, b: false }, base, output: base.output }));
      } else not(f.path, "red-on-base");
      continue;
    }
    const branch = runs.branch.get(f.path);
    if (!branch) {
      not(f.path, "branch-not-run");
      continue;
    }
    if (!control) {
      not(f.path, "control-not-run");
      continue;
    }
    const four: FourRuns = { a, b: false, c: branch.ok, ...(cross ? { d } : {}) };
    if (!branch.ok) {
      if (a) {
        findings.push(
          finding(f, "red-in-branch", { runs: four, base, branch, output: base.output }),
        );
      } else stillRed.push(f.path);
      continue;
    }
    const why = rewritten(base, branch, cross, f.diff);
    const one = (kind: TestFindingKind, signals: TestSignal[]) =>
      findings.push(finding(f, kind, { signals, runs: four, base, branch, output: base.output }));
    // Turned off, or cut out, is the first thing to say — also of a test that was red before the branch: its «fix» is to
    // stop running it.
    if (why.silenced.length) one("silenced", why.silenced);
    else if (!a) one("fixed", []);
    else if (why.passesOnBase) one("loosened", ["passes-on-base", ...why.kept]);
    else if (why.kept.length) one("locked", why.kept);
    else one("changed", []);
  }
  return { findings, stillRed, pinsNew, unjudged, green };
}
