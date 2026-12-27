// Whether the tests of both versions say a change of the branch is a refactoring: the tests that reach its code give the same in
// both versions, case by case, and the branch's new tests pass on base's code too. Pure: the run's state in,
// a word on the change out. «Reach» is by imports for now — a test that imports the file may not call what changed — so the word
// is «the tests of this file», never «the function is tested».
import { failingOf, passingOf } from "./rule.js";
import type { BaseTestsState, FileRun, TestCase, TestReach, TestsProof } from "./types.js";

/** How one test file that reaches the change came out. */
type Says = "same" | "differs" | "unclear" | "nothing" | "aside";

function saysOf(path: string, reach: TestReach, s: BaseTestsState, own: ReadonlySet<string>): Says {
  const j = s.judgement;
  if (!j) return "nothing";
  // It differs, and not by these files: with them alone changed it gave what base gives. Neither for them nor against them.
  if (reach.apart && reach.code.every((c) => !own.has(c) || reach.apart?.includes(c)))
    return "aside";
  // An item of any kind — a test changed with the behaviour, deleted, silenced, red — and a test that pins what base lacks.
  if (j.findings.some((f) => f.path === path) || j.pinsNew.includes(path)) return "differs";
  if (j.stillRed.includes(path) || j.unjudged.some((u) => u.path === path)) return "nothing";
  // Skipped and silenced cases are not counted: a file whose every case was skipped proves nothing.
  if (reach.passed === 0) return "nothing";
  const change = s.files.find((f) => f.path === path)?.change;
  if (change === "deleted") return "nothing";
  // Green in the branch says nothing alone: every version of the file must be green on base's code too — base's own (A), the
  // branch's (D). Red there: the change made it green, a change of behaviour. No result there: nothing is said.
  const onBase =
    change === "added" ? [reach.d] : change === "modified" ? [reach.a, reach.d] : [reach.a];
  if (onBase.includes(false)) return "differs";
  if (reach.unclear) return "unclear";
  return onBase.every((ok) => ok) ? "same" : "nothing";
}

/** What the tests say of a change whose lines are in `files` (repo-relative). */
export function testsProof(
  files: readonly string[],
  state: BaseTestsState | null | undefined,
): TestsProof {
  if (!state) return { kind: "none" };
  if (state.phase === "running") return { kind: "running" };
  if (state.phase !== "done" || !state.reach) return { kind: "none" };
  const own = new Set(files);
  const reaching = Object.entries(state.reach).filter(([, r]) => r.code.some((c) => own.has(c)));
  const said = reaching
    .map(([path, r]) => [path, saysOf(path, r, state, own)] as const)
    .filter(([, w]) => w !== "aside");
  const differs = said.filter(([, w]) => w === "differs").map(([p]) => p);
  if (differs.length) return { kind: "differs", tests: differs };
  const unclear = said.filter(([, w]) => w === "unclear").map(([p]) => p);
  if (unclear.length) return { kind: "unclear", tests: unclear };
  const same = said.filter(([, w]) => w === "same").map(([p]) => p);
  // One test that said nothing is no proof against the others, and none for them either: all must say «same».
  return same.length && same.length === said.length
    ? { kind: "same", tests: same }
    : { kind: "none" };
}

/**
 * Whether a test green on the branch's code (`onBranch`; absent — not run there) holds on base's code: true — green in the same
 * cases, false — a test failed there by name; `unclear` — red, and no failed test is named: the command may not have started
 * there at all; undefined — not run, cut short, the file did not load (it calls what only the branch has), or green in other
 * cases (one skipped there, or absent).
 */
export function heldOnBase(
  onBase: FileRun | undefined,
  onBranch: FileRun | undefined,
): boolean | "unclear" | undefined {
  if (!onBase || onBase.cut) return undefined;
  if (!onBase.ok) {
    if (failingOf(onBase).length) return false;
    return onBase.cases.some((c) => c.fileLevel && !c.ok) ? undefined : "unclear";
  }
  if (!onBranch) return true;
  return namesOf(passingOf(onBase)) === namesOf(passingOf(onBranch)) ? true : undefined;
}

const namesOf = (cases: readonly TestCase[]): string =>
  JSON.stringify(cases.map((c) => c.name).sort());

/** Two runs of a file came to the same: the same tests passed, and the same failed, at least one by name. */
export const sameResult = (x: FileRun, y: FileRun): boolean =>
  !x.cut &&
  !y.cut &&
  failingOf(x).length > 0 &&
  namesOf(failingOf(x)) === namesOf(failingOf(y)) &&
  namesOf(passingOf(x)) === namesOf(passingOf(y));

/** A test that fails on base's code and reaches several changed files: which of them it differs by is not known by its red alone. */
export interface ApartAsked {
  /** The changed files another test calls the same in both versions: laid over base's code, all at once. */
  code: string[];
  /** The tests to run then: one that gives what it gave on base does not differ by those files. */
  tests: string[];
}

/** What is worth one more run each: null — no test differs, or nothing it reaches is told to be the same by another. */
export function apartAsked(state: BaseTestsState): ApartAsked | null {
  const reaching = Object.entries(state.reach ?? {});
  const same = new Set(
    reaching.flatMap(([path, r]) => (saysOf(path, r, state, NONE) === "same" ? r.code : [])),
  );
  const found = new Set(state.judgement?.findings.map((f) => f.path));
  const tests = reaching.filter(
    ([path, r]) =>
      saysOf(path, r, state, NONE) === "differs" &&
      // An item of its own is red on the branch's code too: what base's code gives says nothing of it.
      !found.has(path) &&
      r.code.some((c) => same.has(c)) &&
      !r.code.every((c) => same.has(c)),
  );
  if (!tests.length) return null;
  return {
    code: [...same].filter((c) => tests.some(([, r]) => r.code.includes(c))).sort(),
    tests: tests.map(([path]) => path),
  };
}
const NONE: ReadonlySet<string> = new Set();

/** How many cases of a run passed, skipped ones not counted (rule.ts `passingOf`). */
export const passedOf = (run: FileRun): number => passingOf(run).length;
