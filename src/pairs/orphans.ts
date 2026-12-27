// Leftovers of pairs the state no longer knows: a pair folder whose state file is gone (a removal
// that died halfway, a keeper killed between the folder and the state). `clean --all` sweeps them.
import { existsSync, readdirSync, rmdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pg, postmasterDataDirs } from "../db/postgres.js";
import { removeWorktree } from "../git/index.js";
import { pathsReadable } from "../lockfile.js";
import {
  alive,
  folderForms,
  inFolder,
  type ProcessRow,
  processStart,
  processTable,
  sameStart,
  workingDirs,
} from "../proc.js";
import { repoCacheDir, sidePaths, stateDir } from "../state.js";
import { SIDES } from "../types.js";

/** The repository's own folder in the cache: `<cache>/<repo>-<id>/` (its pairs' worktrees, Postgres data, logs). */
export const repoCache = repoCacheDir;

/** How long a process left in the folder is given after SIGTERM. */
const STRAY_GRACE_MS = 5_000;

/** No controlling terminal: «??» (macOS) or «?» (Linux) in `ps -o tty`. */
const noTerminal = (tty: string) => /^\?+$/.test(tty);

/**
 * What is left running in the repository's cache folder once its keepers are
 * gone — a service a second keeper started over the same pairs, a step's command a keeper killed hard left, the rest of
 * a group whose leader exited. Each is ended, and only what all of this says is the repository's: it works in that
 * folder (its current directory); it has no terminal — Twinfork starts every command and service in a session of its
 * own, while a person's shell, editor or `npm run dev` there has one; its parent is gone (launchd or init took it,
 * ppid 1), works in the folder too, or is this very process — a tool a living IDE or agent outside the folder started
 * there is the IDE's; its process group is the folder's too — its leader is gone or works there as well. Never this
 * process nor those that run it. A postmaster of a data folder there is stopped as Postgres is (`pg.stop`), its
 * helpers with it. Each signal only while the pid is still the process the table showed (its start). Returns how many
 * processes were told to go, the data folders whose Postgres was stopped, and `unread` — the processes or their
 * folders could not be read as they are: nothing ended.
 */
export const endStrays = (mainRoot: string, repoName: string): Promise<EndedStrays> =>
  endStraysIn(repoCache(mainRoot, repoName));

export interface EndedStrays {
  ended: number;
  postgres: string[];
  unread?: true;
}

/** `endStrays` of one folder of the cache: a pair's own (`init --check` ends what is left in its folder alone). */
export async function endStraysIn(folder: string): Promise<EndedStrays> {
  if (!existsSync(folder)) return { ended: 0, postgres: [] };
  if (!pathsReadable(folder)) return { ended: 0, postgres: [], unread: true };
  const forms = folderForms(folder);
  const rows = processTable();
  if (rows === null) return { ended: 0, postgres: [], unread: true };
  const parent = new Map(rows.map((r) => [r.pid, r.ppid]));
  const self = new Set<number>();
  for (let p = process.pid; p > 1 && !self.has(p); p = parent.get(p) ?? 1) self.add(p);

  // A postmaster is never signalled by the sweep — the folder's goes by `pg.stop`, anyone else's is left — nor are
  // its helpers.
  const postmasters = new Set<number>();
  const ours = new Set<string>();
  for (const r of rows) {
    const dirs = postmasterDataDirs(r.command);
    if (!dirs.length) continue;
    postmasters.add(r.pid);
    const dir = dirs.find((d) => inFolder(d, forms));
    if (dir) ours.add(dir);
  }
  for (const dir of ours) await pg.stop(dir, () => {}).catch(() => {});

  const dirs = await workingDirs();
  if (dirs === null) return { ended: 0, postgres: [...ours], unread: true };
  const here = (pid: number) => {
    const d = dirs.get(pid);
    return d !== undefined && inFolder(d, forms);
  };
  const strays = rows.filter(
    (r) =>
      !self.has(r.pid) &&
      !postmasters.has(r.pid) &&
      !postmasters.has(r.ppid) &&
      noTerminal(r.tty) &&
      here(r.pid) &&
      (r.ppid === 1 || r.ppid === process.pid || here(r.ppid)) &&
      (!parent.has(r.pgid) || here(r.pgid)),
  );
  // Still the very process the table showed: a pid is handed out again.
  const still = (r: ProcessRow) => sameStart(processStart(r.pid), r.start);
  const told: ProcessRow[] = [];
  for (const r of strays) {
    if (!still(r)) continue;
    try {
      process.kill(r.pid, "SIGTERM");
      told.push(r);
    } catch {
      // gone meanwhile
    }
  }
  // The wait asks only «is the pid there» (`kill -0`); who it is — `ps` — once more, before SIGKILL.
  const there = () => told.filter(({ pid }) => alive(pid));
  const deadline = Date.now() + STRAY_GRACE_MS;
  while (there().length && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
  for (const r of there()) {
    if (!still(r)) continue;
    try {
      process.kill(r.pid, "SIGKILL");
    } catch {
      // gone at the last moment
    }
  }
  return { ended: told.length, postgres: [...ours] };
}

const HASH = /^[0-9a-f]{8}$/;

/** Hashes of every pair the state mentions, readable or not: those are never orphans. */
function knownHashes(mainRoot: string): Set<string> {
  try {
    return new Set(
      readdirSync(stateDir(mainRoot))
        .map((f) => /^([0-9a-f]{8})\.json$/.exec(f)?.[1])
        .filter((h): h is string => !!h),
    );
  } catch {
    return new Set();
  }
}

/**
 * Remove the pair folders of this repository (`~/.cache/twinfork/<repo>-<id>/<hash>`) that no
 * pair of this repository owns: Postgres stopped and deleted, worktrees dropped from git, the
 * folder deleted. Only this repository's own cache folder is looked at — never another repo
 * of the same name — and a folder of a pair whose state file merely does not parse stays
 * (its worktree may hold the person's changes). Returns the folders removed. Processes of
 * the services that ran there are `endStrays`'s, before this.
 */
export async function sweepOrphans(mainRoot: string, repoName: string): Promise<string[]> {
  const cache = repoCache(mainRoot, repoName);
  if (!existsSync(cache)) return [];
  const known = knownHashes(mainRoot);
  const removed: string[] = [];
  for (const hash of readdirSync(cache)) {
    if (!HASH.test(hash) || known.has(hash)) continue;
    const folder = join(cache, hash);
    for (const side of SIDES) {
      const paths = sidePaths(folder, repoName, side);
      if (existsSync(paths.pgdata)) await pg.remove(paths.pgdata, () => {}).catch(() => {});
      await removeWorktree(mainRoot, paths.app).catch(() => {});
    }
    rmSync(folder, { recursive: true, force: true });
    removed.push(folder);
  }
  try {
    rmdirSync(cache); // the repo folder, once nothing is left in it
  } catch {
    // something stays
  }
  return removed;
}
