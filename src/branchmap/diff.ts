// What the branch changed, file by file: `git diff base branch` (base is already the merge-base
// commit), without what a person does not review on screen — tests, docs, lockfiles, Twinfork's own files.
import { namedBy, pinnedDiff } from "../git/diff-text.js";
import { git, runGit } from "../git/index.js";
import { pagesFolder } from "../static-site/index.js";
import { CODE_PATHSPEC, isTwinforkOwn } from "../twinfork-files.js";
import { MAX_TEXT } from "./edit-touches.js";
import { LOADS_TEXT, TEXT_FILE, textsLoadedBy } from "./loaded-texts.js";
import { textsAt } from "./runs-as.js";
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
 * The folders of the project's services (`.twinfork/config.yml`, `pagesFolder`) as `reviewable` reads them: no `./`, no
 * trailing `/`; a service at the project's root (`.`) says nothing about any folder, so it is left out.
 */
export function serviceDirs(services: Record<string, { cwd: string; static?: string }>): string[] {
  const dirs = new Set<string>();
  for (const svc of Object.values(services)) {
    const dir = pagesFolder(svc)
      .replace(/\\/g, "/")
      .replace(/^(\.\/)+/, "")
      .replace(/\/+$/, "");
    if (dir && dir !== ".") dirs.add(dir);
  }
  return [...dirs];
}

/**
 * A file the person reviews on screen: not a test, a doc, a lockfile or Twinfork's own (all of `.twinfork/`, the config
 * too — src/twinfork-files.ts).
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
 * or a doc. `null` — a file of code, a lockfile (told on its own) or Twinfork's own. By its path alone: a text the app
 * loads (`loadedTexts`) is a doc here.
 */
export function unshownKind(path: string, services: readonly string[]): "test" | "doc" | null {
  const parts = path.split("/");
  const name = parts[parts.length - 1] ?? "";
  if (isTwinforkOwn(path) || LOCKFILES.has(name)) return null;
  if (TEXT_FILE.test(name)) return "doc";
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
const packageRoots = (tree: readonly string[]): string[] =>
  tree
    .filter((p) => p.endsWith("/package.json") && !p.includes("node_modules/"))
    .map((p) => p.slice(0, -"/package.json".length));

/** Every file of a commit. */
const treeOf = async (root: string, sha: string): Promise<string[]> =>
  (await git(root, ["ls-tree", "-r", "--name-only", "-z", sha])).split("\0");

/** The code that may load a text file (`loaded-texts.ts`). */
const LOADERS = ["ts", "tsx", "mts", "cts", "js", "jsx", "mjs", "cjs", "vue", "svelte", "astro"];

/**
 * The changed text files that are the app's, not documentation: its code loads them in either version (an import, a
 * glob). Read from the commits, once for all of them; what a test or a doc loads is not the app's.
 */
async function loadedTexts(
  root: string,
  versions: readonly string[],
  texts: readonly Numstat[],
  roots: readonly string[],
): Promise<Set<string>> {
  const loaded = new Set<string>();
  for (const sha of texts.length ? versions : []) {
    const grep = ["grep", "-l", "-z", "-i", "-E", "--no-color", "-e", LOADS_TEXT, sha, "--"];
    // Exit code 1 — no file has it.
    const found = await runGit(root, [...grep, ...LOADERS.map((e) => `*.${e}`)], { okCodes: [1] });
    const names = found.stdout
      .split("\0")
      .filter((name) => name && unshownKind(name.slice(sha.length + 1), roots) === null);
    const sources = await textsAt(root, names, false);
    const all = new Set((await treeOf(root, sha)).filter((p) => TEXT_FILE.test(p)));
    for (const [i, name] of names.entries())
      for (const p of textsLoadedBy(name.slice(sha.length + 1), sources[i] ?? "", () => all))
        loaded.add(p);
  }
  return new Set(
    texts.filter((f) => loaded.has(f.path) || (f.from && loaded.has(f.from))).map((f) => f.path),
  );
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
 * `loaded` — the text files among `files` that the app loads: no documentation, whatever their names say.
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
  loaded: ReadonlySet<string>;
}> {
  // Of the project's code alone: a file moved into Twinfork's folder is one the code no longer has, not a rename.
  const of = [base, branch, "--", ...CODE_PATHSPEC];
  const numstat = await git(root, pinnedDiff("--numstat", "-z", "-M", ...of));
  const all = parseNumstat(numstat);
  const roots = [...services, ...packageRoots(await treeOf(root, branch))];
  const loaded = await loadedTexts(
    root,
    [base, branch],
    all.filter((f) => TEXT_FILE.test(f.path) && unshownKind(f.path, roots) === "doc"),
    roots,
  );
  // Nothing but documentation changed: that is the branch's whole edit, and a site may draw it as its pages (e.g.
  // `design/*.md` through `import.meta.glob`). Reviewed, not left out — an empty map said «ready to merge» over an edit
  // nobody saw: these files hold the merge as any file not checked.
  const docsOnly = !all.some((f) => reviewable(f.path, roots));
  const kept = all.filter((f) => loaded.has(f.path) || reviewable(f.path, roots, docsOnly));
  const patch = await git(root, pinnedDiff("-U0", "-M", ...of));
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
  return { files, lockfiles, unshown, roots, loaded };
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
    // Past the first `@@` a line is of the file, whatever it looks like: a removed `-- note` is written `--- note`.
    const header = !cur.hunks.length;
    if (line.startsWith("new file mode")) cur.status = "added";
    else if (line.startsWith("deleted file mode")) cur.status = "deleted";
    else if (header && line.startsWith("--- ")) oldPath = namedBy(line) ?? "";
    else if (header && line.startsWith("+++ ")) out.set(namedBy(line) ?? oldPath, cur);
    else if (line.startsWith("@@")) {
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
