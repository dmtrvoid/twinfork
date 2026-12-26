// Where an app can live. Besides the conventional folders, any top-level folder with its own
// manifest or .env is one: a second web app next to the first (`play/`, `admin/`) is as real as
// `apps/web`.
import type { ProjectFiles } from "./types.js";

/** Folders that hold no app of the project's own, however many manifests they have. */
const NOT_APPS = new Set([
  "docs",
  "doc",
  "test",
  "tests",
  "e2e",
  "scripts",
  "tools",
  "examples",
  "example",
  "benchmarks",
  "dist",
  "build",
  "coverage",
  "vendor",
  "node_modules",
]);

const MANIFESTS = [
  "package.json",
  "go.mod",
  "pyproject.toml",
  "requirements.txt",
  "Gemfile",
  "composer.json",
  "manage.py",
  ".env",
  ".env.example",
  ".env.local",
];

/** Top-level folders (not dot-folders) that look like an app: they carry a manifest or a .env. */
export function topLevelApps(project: ProjectFiles): string[] {
  return project
    .list(".")
    .filter((name) => !name.startsWith(".") && !NOT_APPS.has(name))
    .filter((name) => MANIFESTS.some((f) => project.read(`${name}/${f}`) !== undefined));
}

const NAMED_DIRS = ["backend", "frontend", "web", "api", "server", "client"];
const WILDCARD_PARENTS = ["apps", "packages", "services"];

/** Directories to search: root, named app dirs, and one level of apps/*, packages/*, services/*. */
export function candidateDirs(project: ProjectFiles): string[] {
  const dirs = ["."];
  for (const name of NAMED_DIRS) {
    if (project.exists(name)) dirs.push(name);
  }
  for (const parent of WILDCARD_PARENTS) {
    for (const child of project.list(parent)) {
      dirs.push(`${parent}/${child}`);
    }
  }
  for (const app of topLevelApps(project)) {
    if (!dirs.includes(app)) dirs.push(app);
  }
  return dirs;
}
