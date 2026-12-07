// The mode of the unit-test runs — All (the default) or Affected — is the repository's setting,
// chosen on the screen and kept by Twinfork in its own state folder (`.twinfork/state/settings/tests.json`), as the setting of
// `review/self-accept.ts`. Never the project's code, never `.twinfork/config.yml`.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { TestsMode } from "../basetests/types.js";
import { writeAtomic } from "../fs-atomic.js";
import { stateDir } from "../state.js";

const fileOf = (root: string) => join(stateDir(root, "settings"), "tests.json");

export const isTestsMode = (m: unknown): m is TestsMode => m === "all" || m === "affected";

/** The mode set for the repository; All when none is, or the file cannot be read. */
export function readTestsMode(root: string): TestsMode {
  try {
    const mode = JSON.parse(readFileSync(fileOf(root), "utf8"))?.mode;
    return isTestsMode(mode) ? mode : "all";
  } catch {
    return "all";
  }
}

export function setTestsMode(root: string, mode: TestsMode): void {
  writeAtomic(fileOf(root), `${JSON.stringify({ mode }, null, 2)}\n`);
}
