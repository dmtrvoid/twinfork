// Bounded walk over the project's source files, shared by the text-scanning detectors, and the
// package folder a file belongs to.
import type { ProjectFiles } from "../types.js";

const SOURCE_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".py",
  ".rb",
  ".go",
  ".php",
  ".java",
  ".kt",
  ".cs",
  ".rs",
]);

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "vendor", ".next", "coverage"]);
const SKIP_TEST_DIRS = new Set(["test", "tests", "e2e"]);

const MAX_FILES = 5000;
const MAX_FILE_SIZE = 512 * 1024;

/**
 * A test runner's own config or setup file: `playwright.config.ts`, `playwright.smoke.config.ts`, `cypress.e2e.config.js`,
 * `vitest.workspace.ts`, `jest.setup.ts`, `karma.conf.js`, `wdio.conf.ts`, `codecept.conf.js`. It names the address of the app it
 * tests, not one the app falls back to: no code of the project. `vite.config.ts` and `config.ts` are the app's.
 */
const TEST_RUNNER_FILE =
  /^(?:playwright|cypress|vitest|jest|karma|wdio|codecept|nightwatch|testcafe|puppeteer)(?:\.[\w-]+)*\.(?:config|conf|setup|workspace)\.[^.]+$/;

const isTestFile = (name: string) =>
  /\.test\.[^.]+$/.test(name) || /_test\.[^.]+$/.test(name) || TEST_RUNNER_FILE.test(name);

function extname(name: string): string {
  const i = name.lastIndexOf(".");
  return i === -1 ? "" : name.slice(i);
}

const join = (dir: string, name: string) => (dir === "." ? name : `${dir}/${name}`);

/** Calls `visit` for each non-test source file up to the size and count limits. */
export function walkSources(
  project: ProjectFiles,
  visit: (rel: string, content: string) => void,
): void {
  let fileCount = 0;
  function walk(dir: string): void {
    for (const name of project.list(dir)) {
      if (fileCount >= MAX_FILES) return;
      // Dot-dirs cover .git, editor/tool config and — critically — Claude Code's own
      // .claude/worktrees/**, which nests a full duplicate source tree.
      if (name.startsWith(".") || SKIP_DIRS.has(name) || SKIP_TEST_DIRS.has(name)) continue;
      const rel = join(dir, name);
      if (SOURCE_EXTENSIONS.has(extname(name))) {
        if (isTestFile(name)) continue;
        const content = project.read(rel);
        if (content === undefined) {
          walk(rel); // a directory named like a file
          continue;
        }
        fileCount++;
        if (content.length <= MAX_FILE_SIZE) visit(rel, content);
        continue;
      }
      walk(rel);
    }
  }
  walk(".");
}

/** Nearest folder with a package manifest, so the variable is tied to its app. */
export function packageDir(project: { exists(rel: string): boolean }, rel: string): string {
  const parts = rel.split("/").slice(0, -1);
  while (parts.length) {
    const dir = parts.join("/");
    if (
      ["package.json", "go.mod", "pyproject.toml", "Gemfile", "composer.json"].some((f) =>
        project.exists(`${dir}/${f}`),
      )
    ) {
      return dir;
    }
    parts.pop();
  }
  return ".";
}
