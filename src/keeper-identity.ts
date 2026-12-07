// Who the pair keeper of a repository is, as its daemon.json says, and whether this build may take
// it, replace it, or must leave it running: only a
// keeper of an older build of this very folder is replaced; one of another folder's build, or a
// newer one of ours, is another installation's — two installations would otherwise take turns
// killing each other's keeper.
//
// The CLI (src/daemon.ts, `clean --all` in src/commands.ts) and the demo stand (e2e/lib/stand.ts,
// e2e/lib/keeper.ts) read the keeper through this one module. A leaf: nothing of src/ is imported,
// only `node:*` — so the tutorial and the playground read it with Node, without a build, like
// src/lockfile.ts (scripts/import-graph.test.ts keeps it so). Whether the keeper is alive and
// answers is not here: that is the caller's (`healthy` in src/daemon.ts).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** What daemon.json says of the keeper (written by `keeperInfo`, src/daemon.ts). */
export interface KeeperRecord {
  pid: number;
  /**
   * When the keeper's process started (`processStart`, src/lockfile.ts): the pid is the keeper only
   * while it is that process. Absent in files written before it was kept: alive means ours.
   */
  started?: string;
  /** The repository the keeper serves; its portal answers it on /api/health (ports are shared). */
  root?: string;
  port: number;
  /** Newest file time of the build the daemon runs (see `buildStamp`); a daemon from before the last rebuild is stale. */
  build?: number;
  /** The folder of that build: another checkout's keeper is not replaced by ours. */
  buildDir?: string;
  /** What a changing request to the portal carries (src/portal/guard.ts); only the owner reads the file. */
  token?: string;
}

/** daemon.json of the repository at `mainRoot` (src/state.ts keeps its state folder there). */
export const keeperFile = (mainRoot: string) => join(mainRoot, ".twinfork", "state", "daemon.json");

/** What daemon.json says; undefined — there is none, or it does not read as JSON. */
export function readKeeper(mainRoot: string): KeeperRecord | undefined {
  try {
    return JSON.parse(readFileSync(keeperFile(mainRoot), "utf8")) as KeeperRecord;
  } catch {
    return undefined;
  }
}

/**
 * Newest file time under a build's folder. The keeper outlives terminals, but the agent script is
 * read from disk on every request: after a rebuild a long-lived daemon would hand new pages a
 * configuration its old code never filled in.
 */
export function buildStamp(dir: string): number {
  let newest = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    newest = Math.max(newest, entry.isDirectory() ? buildStamp(path) : statSync(path).mtimeMs);
  }
  return newest;
}

/** A build of Twinfork: the folder its code is read from (dist/ of a checkout) and its stamp. */
export interface Build {
  dir: string;
  stamp: number;
}

export const buildAt = (dir: string): Build => ({ dir, stamp: buildStamp(dir) });

/**
 * How the keeper's build stands to ours: `same` — taken as it is; `older` — of our folder, replaced;
 * `newer` (of our folder) and `other-folder` — another installation's, left running.
 */
export type KeeperBuild = "same" | "older" | "newer" | "other-folder";

export interface KeeperIdentity {
  info: KeeperRecord;
  build: KeeperBuild;
  /** Ours to take or to replace; false — another installation's, not ours to stop. */
  ours: boolean;
}

/**
 * Who the keeper is to the build `ours`. A record from before `buildDir` was written is taken as
 * one of our folder.
 */
export function keeperIdentity(info: KeeperRecord, ours: Build): KeeperIdentity {
  const build: KeeperBuild =
    info.buildDir !== undefined && info.buildDir !== ours.dir
      ? "other-folder"
      : info.build === ours.stamp
        ? "same"
        : (info.build ?? 0) > ours.stamp
          ? "newer"
          : "older";
  return { info, build, ours: build === "same" || build === "older" };
}

/** Whose build a keeper not ours runs, in words: «the build in <folder>» or «a newer build …». */
export const whoseBuild = (id: KeeperIdentity, ours: Build): string =>
  id.build === "other-folder"
    ? `the build in ${id.info.buildDir}`
    : `a newer build of this installation (${ours.dir})`;
