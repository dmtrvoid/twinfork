// Twinfork runs unit tests only — e2e specs go to another runner, and given to the unit command
// they would read as «red in the branch». `init` guesses `test.exclude` from the e2e runners' configs it finds, in the root and
// in the top-level apps: Playwright's `testDir` (its default is the config's own folder — then its files cannot be told from unit
// tests by folder, and nothing is guessed), Cypress's `cypress/` folder. Pure over `ProjectFiles`.
import { posix } from "node:path";
import type { ProjectFiles } from "./types.js";

const PLAYWRIGHT = ["playwright.config.ts", "playwright.config.js", "playwright.config.mjs"];
const CYPRESS = ["cypress.config.ts", "cypress.config.js", "cypress.config.mjs", "cypress.json"];
/** `testDir: "./e2e"` / `testDir: 'tests/e2e'` — a literal only. */
const TEST_DIR = /\btestDir\s*:\s*["'`]([^"'`$]+)["'`]/;

const join = (dir: string, rel: string) => {
  const r = posix.normalize(rel).replace(/\/+$/, "");
  const joined = dir === "." ? r : posix.normalize(`${dir}/${r}`);
  return joined.replace(/\/+$/, "");
};

export interface E2eGuess {
  /** The patterns for `test.exclude`. */
  exclude: string[];
  /** Where each came from, for the sources `init` prints. */
  sources: string[];
}

export function guessE2e(project: ProjectFiles, dirs: readonly string[]): E2eGuess {
  const exclude: string[] = [];
  const sources: string[] = [];
  for (const dir of [".", ...dirs]) {
    for (const name of PLAYWRIGHT) {
      const file = dir === "." ? name : `${dir}/${name}`;
      const text = project.read(file);
      if (text === undefined) continue;
      const m = TEST_DIR.exec(text);
      const rel = m?.[1] ? join(dir, m[1]) : "";
      if (rel && rel !== "." && rel !== dir) {
        exclude.push(`${rel}/**`);
        sources.push(`${file}#testDir`);
      }
      break;
    }
    for (const name of CYPRESS) {
      const file = dir === "." ? name : `${dir}/${name}`;
      if (!project.exists(file)) continue;
      exclude.push(`${join(dir, "cypress")}/**`);
      sources.push(file);
      break;
    }
  }
  return { exclude: [...new Set(exclude)], sources };
}
