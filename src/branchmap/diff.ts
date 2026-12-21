// What the branch changed, file by file: `git diff base branch` (base is already the merge-base
// commit), without what a person does not review on screen — tests, docs, lockfiles, Twinfork's own files.
import { git } from "../git/index.js";
import { isTwinforkOwn } from "../twinfork-files.js";
import { MAX_TEXT } from "./edit-touches.js";
import type { DiffFile } from "./types.js";

export type { DiffFile };

const LOCKFILES = new Set([
  "package-lock.json",
  "npm-shrinkwrap.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lockb",
  "bun.lock",
  "Cargo.lock",
  "go.sum",
  "poetry.lock",
  "uv.lock",
  "Pipfile.lock",
  "Gemfile.lock",
  "composer.lock",
]);

/**
 * The folders of the project's services (`.twinfork/config.yml`, `services.*.cwd`) as `reviewable` reads them: no `./`, no
 * trailing `/`; a service at the project's root (`.`) says nothing about any folder, so it is left out.
 */
export function serviceDirs(services: Record<string, { cwd: string }>): string[] {
  const dirs = new Set<string>();
  for (const { cwd } of Object.values(services)) {
    const dir = cwd
      .replace(/\\/g, "/")
      .replace(/^(\.\/)+/, "")
      .replace(/\/+$/, "");
    if (dir && dir !== ".") dirs.add(dir);
  }
  return [...dirs];
}

/**
 * A file the person reviews on screen: not a test, a doc, a lockfile or Twinfork's own (the review's files, the keeper's
 * — src/twinfork-files.ts). `.twinfork/config.yml` and other files there are the project's: reviewed like any file.
 *
 * A folder named `docs` (or `test`, …) is not documentation when a service of the project runs in it —
 * a site that is wholly `docs/` has a service with `cwd: docs`. The folder names are read only below the service's
 * own folder: `docs/src/x.svelte` is the service's code, `docs/src/test/x.ts` is still a test, and a `docs/` of a project
 * whose service stands at the root, or beside it, is still documentation.
 */
export function reviewable(path: string, services: readonly string[] = [], docs = false): boolean {
  if (isTwinforkOwn(path) || LOCKFILES.has(path.split("/").pop() ?? "")) return false;
  const kind = unshownKind(path, services);
  return kind === null || (docs && kind === "doc");
}

/** A test or a doc the branch changed — not reviewed on screen, but counted and named where it is not shown. */
export interface UnshownChange {
  path: string;
  kind: "test" | "doc";
  added: number;
  removed: number;
  /** The branch deleted it. */
  gone?: true;
}

/**
 * What kind of file `reviewable` leaves out that the screen still counts and names («3 tests, 1 doc not shown»): a test
 * or a doc. `null` — a file of code, a lockfile (told on its own) or Twinfork's own.
 */
export function unshownKind(path: string, services: readonly string[]): "test" | "doc" | null {
  const parts = path.split("/");
  const name = parts[parts.length - 1] ?? "";
  if (isTwinforkOwn(path) || LOCKFILES.has(name)) return null;
  if (/\.(md|mdx|markdown|rst|txt|adoc)$/i.test(name)) return "doc";
  if (/\.(test|spec|e2e|stories)\.[cm]?[jt]sx?$/.test(name)) return "test";
  if (/(^|_)test\.(go|py)$|^test_.*\.py$/.test(name)) return "test";
  let dirs = parts.slice(0, -1);
  // The longest service folder the path lies under: its own segments are the service's address, not a kind of file.
  const at = services
    .map((d) => d.split("/"))
    .filter((d) => d.length <= dirs.length && d.every((seg, i) => seg === dirs[i]))
    .reduce((n, d) => Math.max(n, d.length), 0);
  dirs = dirs.slice(at);
  if (dirs.some((d) => d === "docs" || d === "doc")) return "doc";
  const tests = ["__tests__", "__mocks__", "test", "tests", "e2e", "spec", "cypress"];
  return dirs.some((d) => tests.includes(d)) ? "test" : null;
}

/**
 * The folders of the branch's tree that hold a package of their own (`docs/package.json`): their segments are the
 * package's address, not a kind of file — a site may be the workspace package `docs/`, run from the root with
 * `pnpm -F docs` (otherwise all its files would be dropped as documentation).
 */
async function packageRoots(root: string, branch: string): Promise<string[]> {
  const out = await git(root, ["ls-tree", "-r", "--name-only", "-z", branch]);
  return out
    .split("\0")
    .filter((p) => p.endsWith("/package.json") && !p.includes("node_modules/"))
    .map((p) => p.slice(0, -"/package.json".length));
}

/** A lockfile the branch changed — not reviewed on screen, but told, with its size, where it is not shown. */
export interface LockfileChange {
  path: string;
  added: number;
  removed: number;
}

/** A dependency lockfile (and not Twinfork's own file): `reviewable` leaves it out. */
export function isLockfile(path: string): boolean {
  const name = path.split("/").pop() ?? "";
  return !isTwinforkOwn(path) && LOCKFILES.has(name);
}

/**
 * The lines of a lockfile say nothing but `"version": "…"`, as many removed as added: the project's own version moved
 * — a dependency changing brings its `resolved` and `integrity` with it. Lines cut at `MAX_TEXT` are not all read.
 */
function versionsOnly(f: Pick<DiffFile, "plus" | "minus"> | undefined): boolean {
  if (!f?.plus.length || f.plus.length !== f.minus.length) return false;
  if (f.plus.length >= MAX_TEXT || f.minus.length >= MAX_TEXT) return false;
  return [...f.plus, ...f.minus].every((l) => /^"version":\s*"[^"]*",?$/.test(l));
}

export async function changedFiles(
  root: string,
  base: string,
  branch: string,
  services: readonly string[] = [],
): Promise<DiffFile[]> {
  return (await readDiff(root, base, branch, services)).files;
}

/**
 * What the branch changed against `base`: the files to review, and the lockfiles that are left out of them. `roots` — the
 * folders of the services and the packages: what kind a file is was read below them, and is to be by whoever asks again.
 */
export async function readDiff(
  root: string,
  base: string,
  branch: string,
  services: readonly string[] = [],
): Promise<{
  files: DiffFile[];
  lockfiles: LockfileChange[];
  unshown: UnshownChange[];
  roots: string[];
}> {
  const numstat = await git(root, ["diff", "--numstat", "-z", "-M", base, branch]);
  const all = parseNumstat(numstat);
  const roots = [...services, ...(await packageRoots(root, branch))];
  // Nothing but documentation changed: that is the branch's whole edit, and a site may draw it as its pages (e.g.
  // `design/*.md` through `import.meta.glob`). Reviewed, not left out — an empty map said «ready to merge» over an edit
  // nobody saw: these files hold the merge as any file not checked.
  const docsOnly = !all.some((f) => reviewable(f.path, roots));
  const kept = all.filter((f) => reviewable(f.path, roots, docsOnly));
  const patch = await git(root, ["diff", "-U0", "--no-color", "--no-ext-diff", "-M", base, branch]);
  const hunks = parseHunks(patch);
  const unshown = all.flatMap((f) => {
    const kind = kept.includes(f) ? null : unshownKind(f.path, roots);
    if (!kind) return [];
    const gone = hunks.get(f.path)?.status === "deleted" ? { gone: true as const } : {};
    return [{ path: f.path, kind, added: f.added, removed: f.removed, ...gone }];
  });
  // A lockfile whose lines only change versions (the project's own, bumped by a release) is the package's housekeeping: not told.
  const lockfiles = all
    .filter((f) => isLockfile(f.path) && !versionsOnly(hunks.get(f.path)))
    .map(({ path, added, removed }) => ({ path, added, removed }));
  const files = kept.map((f) => {
    const h = hunks.get(f.path);
    return {
      ...f,
      status: f.status === "renamed" ? f.status : (h?.status ?? f.status),
      hunks: h?.hunks ?? [],
      plus: h?.plus ?? [],
      minus: h?.minus ?? [],
      addedLines: h?.addedLines ?? [],
      removedLines: h?.removedLines ?? [],
    };
  });
  return { files, lockfiles, unshown, roots };
}

type Numstat = Pick<DiffFile, "path" | "status" | "from" | "added" | "removed">;

/** `git diff --numstat -z -M`: «a\tr\tpath\0», a rename «a\tr\t\0from\0to\0»; binary «-\t-». */
export function parseNumstat(out: string): Numstat[] {
  const tokens = out.split("\0");
  const files: Numstat[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!t) continue;
    const m = /^(-|\d+)\t(-|\d+)\t(.*)$/s.exec(t);
    if (!m) continue;
    const added = m[1] === "-" ? 0 : Number(m[1]);
    const removed = m[2] === "-" ? 0 : Number(m[2]);
    if (m[3]) {
      files.push({ path: m[3], status: "modified", added, removed });
      continue;
    }
    const from = tokens[++i] ?? "";
    const to = tokens[++i] ?? "";
    files.push({ path: to, from, status: "renamed", added, removed });
  }
  return files;
}

/** Hunks and changed text per file of a `git diff -U0` patch; statuses added/deleted come from here. */
type Parsed = Pick<DiffFile, "hunks" | "plus" | "minus" | "addedLines" | "removedLines"> & {
  status?: DiffFile["status"];
};

export function parseHunks(patch: string): Map<string, Parsed> {
  const out = new Map<string, Parsed>();
  let cur: Parsed | null = null;
  let oldPath = "";
  /** The branch file's number of the next added line. */
  let next = 0;
  for (const line of patch.split("\n")) {
    if (line.startsWith("diff --git ")) {
      cur = { hunks: [], plus: [], minus: [], addedLines: [], removedLines: [] };
      oldPath = "";
      continue;
    }
    if (!cur) continue;
    if (line.startsWith("new file mode")) cur.status = "added";
    else if (line.startsWith("deleted file mode")) cur.status = "deleted";
    else if (line.startsWith("--- ")) oldPath = unquote(line.slice(4)).replace(/^a\//, "");
    else if (line.startsWith("+++ ")) {
      const p = unquote(line.slice(4));
      out.set(p === "/dev/null" ? oldPath : p.replace(/^b\//, ""), cur);
    } else if (line.startsWith("@@")) {
      const m = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
      if (m) cur.hunks.push({ start: Number(m[1]), lines: m[2] === undefined ? 1 : Number(m[2]) });
      // `+8,0`: nothing added, and what went stood after line 8.
      next = m ? Number(m[1]) + (m[2] === "0" ? 1 : 0) : next;
    } else if (line.startsWith("+") || line.startsWith("-")) {
      const text = line.slice(1).trim();
      const side = line[0] === "+" ? cur.plus : cur.minus;
      if (text && side.length < MAX_TEXT) side.push(text);
      const numbered = line[0] === "+" ? cur.addedLines : cur.removedLines;
      if (text && (numbered?.length ?? 0) < MAX_TEXT) numbered?.push({ line: next, text });
      if (line[0] === "+") next++;
    }
  }
  return out;
}

/** Git quotes paths with unusual characters: «"a\303\251.ts"». */
function unquote(p: string): string {
  if (!p.startsWith('"')) return p;
  const bytes: number[] = [];
  const body = p.slice(1, -1);
  for (let i = 0; i < body.length; i++) {
    const c = body[i] ?? "";
    if (c !== "\\") {
      bytes.push(...Buffer.from(c));
      continue;
    }
    const next = body[++i] ?? "";
    if (/[0-7]/.test(next)) {
      bytes.push(Number.parseInt(body.slice(i, i + 3), 8));
      i += 2;
    } else
      bytes.push(
        ({ n: 10, t: 9, '"': 34, "\\": 92 } as Record<string, number>)[next] ?? next.charCodeAt(0),
      );
  }
  return Buffer.from(bytes).toString("utf8");
}
