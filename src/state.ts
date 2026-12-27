// Where things live. In the reviewed repo: only .twinfork/ (config, intent, state/).
// Worktrees, Postgres data and logs: ~/.cache/twinfork/<repo>-<id>/<hash>/<side>/ —
// not $TMPDIR, which macOS purges after a few days while a pair may live longer.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { writeAtomic } from "./fs-atomic.js";
import { runGitSync } from "./git/runner.js";
import { type KeeperRecord, keeperFile, readKeeper } from "./keeper-identity.js";
import { IGNORE_PATH, LOCAL_IGNORE } from "./twinfork-files.js";
import { type Pair, SIDES, type Side } from "./types.js";

const sha1 = (s: string) => createHash("sha1").update(s).digest("hex");

/** Short hash of the branch name: names pairs, Postgres clusters and folders. */
export const branchHash = (branch: string) => sha1(branch).slice(0, 8);

export const twinforkDir = (mainRoot: string) => join(mainRoot, ".twinfork");
export const configPath = (mainRoot: string) => join(twinforkDir(mainRoot), "config.yml");

/**
 * The folders of `.twinfork/state/` that hold the person's work, each with what `clean --all` calls
 * it when it tells what stays. A new folder of the person's work is added
 * here, and `clean` names it; the pairs' own files (`<hash>.json`, `daemon.*`) are not work.
 */
export const STATE_AREAS = {
  reviews: { kept: "review drafts" },
  scenarios: { kept: "recorded scenarios" },
  branchmap: { kept: "branch ↔ pages map" },
  adapters: { kept: "agent adapters' state" },
  reasons: { kept: "the branches told as reasons" },
  starts: { kept: "where branches began" },
  // The repository's own settings of the review — never the project's code,
  // never `.twinfork/config.yml` of a branch.
  settings: { kept: "repository settings" },
} as const;
export type StateArea = keyof typeof STATE_AREAS;

/** `<root>/.twinfork/state`, or one of its areas: the one place that spells the path. */
export const stateDir = (mainRoot: string, area?: StateArea): string =>
  area ? join(twinforkDir(mainRoot), "state", area) : join(twinforkDir(mainRoot), "state");

/** A file of the keeper at the top of the state folder (`daemon.json`, `daemon.log`, `daemon.start`, `daemon.leaving`). */
/** Where an agent's adapter keeps its sessions: its hooks read there what a command wrote (`askedInChat`). */
export function adapterStateDir(mainRoot: string, agent: string): string {
  // The first file of the state folder may be the adapter's: .gitignore keeps it out of commits.
  ensureTwinforkDir(mainRoot);
  return join(stateDir(mainRoot, "adapters"), agent);
}

export const stateFile = (mainRoot: string, name: string): string => join(stateDir(mainRoot), name);

/** The line of a .gitignore that ignores the folder `state` (either spelling). */
const IGNORES_STATE = /^\/?state\/?$/;

/** `text` of a .gitignore with `state/` ignored by its last word: the portal's token is in there (state/daemon.json). */
const withState = (text: string): string =>
  text.split(/\r?\n/).some((line) => IGNORES_STATE.test(line.trim()))
    ? text
    : `${text}${text === "" || text.endsWith("\n") ? "" : "\n"}state/\n`;

const ignoreFile = (folder: string) => join(folder, IGNORE_PATH);
const ignoreText = (folder: string): string | null => {
  try {
    return readFileSync(ignoreFile(folder), "utf8");
  } catch {
    return null;
  }
};

/**
 * `.twinfork/` of `folder` (a checkout) is local, but for the review's files: its .gitignore says so. Lines that were there
 * stay, after ours — the person's word holds over it.
 */
export function ignoreLocalFiles(folder: string): void {
  const text = ignoreText(folder) ?? "";
  if (text.includes(LOCAL_IGNORE)) return;
  // The file of an older build held this one line: ours, and said by `/*` now.
  const own = text.trim() === "" || IGNORES_STATE.test(text.trim());
  mkdirSync(twinforkDir(folder), { recursive: true });
  writeFileSync(ignoreFile(folder), own ? LOCAL_IGNORE : `${LOCAL_IGNORE}${withState(text)}`);
}

/** Folders whose ignore file is in git: asked once, the state is written often. */
const shared = new Set<string>();
function isShared(mainRoot: string): boolean {
  if (shared.has(mainRoot)) return true;
  try {
    runGitSync(mainRoot, ["ls-files", "--error-unmatch", "--", IGNORE_PATH]);
  } catch {
    return false; // not in git, or no repository
  }
  shared.add(mainRoot);
  return true;
}

/**
 * `.twinfork/` with its .gitignore: of what is there only the review's files go into the person's and the agent's commits
 * (`ignoreLocalFiles`). A file git tracks — a team shares it — gets no more than the `state/` it may lack: rewritten, it
 * would leave main with a change nobody made.
 */
export function ensureTwinforkDir(mainRoot: string): boolean {
  // Never the repository's own folder: one moved or deleted while its keeper lives is not made anew.
  if (!existsSync(mainRoot)) return false;
  mkdirSync(stateDir(mainRoot), { recursive: true });
  const text = ignoreText(mainRoot);
  if (text?.includes(LOCAL_IGNORE)) return true;
  if (text === null || !isShared(mainRoot)) ignoreLocalFiles(mainRoot);
  else if (withState(text) !== text) writeFileSync(ignoreFile(mainRoot), withState(text));
  return true;
}

/** `~/.cache/twinfork` (or under `$XDG_CACHE_HOME`): pairs' folders and the machine's port reservations. */
export function cacheRoot(): string {
  return join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "twinfork");
}

/** The repository's own folder in the cache: `<cache>/<repo>-<id>/` (its pairs' worktrees, Postgres data, logs, notes). */
export const repoCacheDir = (mainRoot: string, repoName: string): string =>
  join(cacheRoot(), `${repoName}-${sha1(mainRoot).slice(0, 6)}`);

export function pairDir(mainRoot: string, repoName: string, hash: string): string {
  return join(repoCacheDir(mainRoot, repoName), hash);
}

/** Short name of the pair among all of the machine's: the hash alone names only the branch, its folder the repository too. */
export const pairKey = (pair: Pick<Pair, "dir">): string => sha1(pair.dir).slice(0, 8);

export interface SidePaths {
  root: string;
  /** Worktree; named like the repo so tools that use the folder name behave the same. */
  app: string;
  pgdata: string;
  logs: string;
}

export function sidePaths(pairRoot: string, repoName: string, side: Side): SidePaths {
  const root = join(pairRoot, side);
  return {
    root,
    app: join(root, repoName),
    pgdata: join(root, "pgdata"),
    logs: join(root, "logs"),
  };
}

/**
 * What a pair's state file must hold for the keeper to take it: `{}`, `null`, a pair without its
 * versions — another version's file, a hand edit — used to take the keeper down at its start, and with it every command.
 */
function isPair(x: unknown): x is Pair {
  const p = x as Partial<Pair> | null;
  if (typeof p !== "object" || p === null) return false;
  if (typeof p.hash !== "string" || typeof p.createdAt !== "number" || typeof p.dir !== "string")
    return false;
  return SIDES.every((s) => {
    const st = p.sides?.[s];
    return (
      typeof st === "object" &&
      st !== null &&
      typeof st.dir === "string" &&
      Array.isArray(st.steps) &&
      typeof st.ports === "object" &&
      st.ports !== null
    );
  });
}

/** A pair's state file as the keeper takes it; null — it does not read as JSON, or not as a pair. */
function readPair(file: string): Pair | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
    return isPair(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function loadPairs(mainRoot: string): Pair[] {
  const dir = stateDir(mainRoot);
  if (!existsSync(dir)) return [];
  const pairs: Pair[] = [];
  for (const f of readdirSync(dir)) {
    if (!/^[0-9a-f]{8}\.json$/.test(f)) continue;
    // half-written or foreign file: skipped here, named by `clean --all` (cleanLeftovers)
    const pair = readPair(join(dir, f));
    if (pair) pairs.push(pair);
  }
  return pairs.sort((a, b) => b.createdAt - a.createdAt);
}

/** What the person's work looks like inside .twinfork/state, by folder. */
const KEPT_BY_CLEAN = Object.entries(STATE_AREAS).map(
  ([name, { kept }]) => [name as StateArea, kept] as const,
);

export interface CleanLeftovers {
  /** Work `clean` never deletes: `<what> (<path>)`. */
  kept: string[];
  /** Pair state files that do not read as a pair (not JSON, or JSON of another form): their worktrees and data stay in the cache. */
  unreadable: string[];
}

/** What is still there after every pair is removed: the truth `clean --all` owes the person. */
export function cleanLeftovers(mainRoot: string): CleanLeftovers {
  const dir = stateDir(mainRoot);
  const kept = KEPT_BY_CLEAN.filter(([name]) => {
    try {
      // `archive/` is what `clean` moved there: kept, but not «left in place» — the next review does not read it
      return readdirSync(stateDir(mainRoot, name)).some((f) => f !== "archive");
    } catch {
      return false;
    }
  }).map(([name, what]) => `${what} (${stateDir(mainRoot, name)})`);
  const unreadable: string[] = [];
  try {
    for (const f of readdirSync(dir)) {
      if (!/^[0-9a-f]{8}\.json$/.test(f)) continue;
      if (!readPair(join(dir, f))) unreadable.push(join(dir, f));
    }
  } catch {
    // no state folder: nothing left
  }
  return { kept, unreadable };
}

export function savePair(mainRoot: string, pair: Pair) {
  if (!ensureTwinforkDir(mainRoot)) return; // the repository is gone: nothing to write it into
  writeAtomic(join(stateDir(mainRoot), `${pair.hash}.json`), `${JSON.stringify(pair, null, 2)}\n`);
}

export function deletePairState(mainRoot: string, hash: string) {
  rmSync(join(stateDir(mainRoot), `${hash}.json`), { force: true });
}

/** daemon.json: its form and its reading are the leaf src/keeper-identity.ts, which e2e/ reads too. */
export type DaemonInfo = KeeperRecord;

const daemonPath = keeperFile;

export const readDaemon = readKeeper;

export function writeDaemon(mainRoot: string, info: DaemonInfo) {
  if (!ensureTwinforkDir(mainRoot)) return;
  writeAtomic(daemonPath(mainRoot), JSON.stringify(info), 0o600);
}

export function clearDaemon(mainRoot: string) {
  rmSync(daemonPath(mainRoot), { force: true });
}
