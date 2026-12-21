// Whether the tests of both versions say a change of the branch is a refactoring: the tests that reach its code give the same in
// both versions, case by case, and the branch's new tests pass on base's code too. Pure: the run's state in,
// a word on the change out. «Reach» is by imports for now — a test that imports the file may not call what changed — so the word
// is «the tests of this file», never «the function is tested».
import { passingOf } from "./rule.js";
import type { BaseTestsState, FileRun, TestReach, TestsProof } from "./types.js";

/** How one test file that reaches the change came out. */
type Says = "same" | "differs" | "nothing";

function saysOf(path: string, reach: TestReach, s: BaseTestsState): Says {
  const j = s.judgement;
  if (!j) return "nothing";
  // An item of any kind — a test changed with the behaviour, deleted, silenced, red — and a test that pins what base lacks.
  if (j.findings.some((f) => f.path === path) || j.pinsNew.includes(path)) return "differs";
  if (j.stillRed.includes(path) || j.unjudged.some((u) => u.path === path)) return "nothing";
  // Skipped and silenced cases are not counted: a file whose every case was skipped proves nothing.
  if (reach.passed === 0) return "nothing";
  const change = s.files.find((f) => f.path === path)?.change;
  // A new test of the branch holds the old behaviour only if it passes on base's code too (C = D).
  if (change === "added")
    return reach.d === true ? "same" : reach.d === false ? "differs" : "nothing";
  if (change === "deleted") return "nothing";
  return reach.d === false ? "differs" : "same";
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
  const said = reaching.map(([path, r]) => [path, saysOf(path, r, state)] as const);
  const differs = said.filter(([, w]) => w === "differs").map(([p]) => p);
  if (differs.length) return { kind: "differs", tests: differs };
  const same = said.filter(([, w]) => w === "same").map(([p]) => p);
  // One test that said nothing is no proof against the others, and none for them either: all must say «same».
  return same.length && same.length === said.length
    ? { kind: "same", tests: same }
    : { kind: "none" };
}

/** How many cases of a run passed, skipped ones not counted (rule.ts `passingOf`). */
export const passedOf = (run: FileRun): number => passingOf(run).length;
