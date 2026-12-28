// The snapshot of work in progress: what is not committed in a checkout, as a
// commit with no branch on top of its HEAD — the version a review runs when the agent has not
// committed. A temporary index, so the checkout's branch, index and files stay as they are; only
// objects go into the repository, as `merge-tree --write-tree` does.
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdtempSync,
  rmSync,
  statSync,
  utimesSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HttpError } from "../http-error.js";
import { AGENT_FILES } from "../twinfork-files.js";
import { git } from "./index.js";

export interface Snapshot {
  /** The snapshot commit: its parent is `tip`, its tree is the checkout as it is. */
  sha: string;
  /** The checkout's HEAD the snapshot is taken on. */
  tip: string;
  /** Files that differ from `tip`. */
  files: number;
}

/** Twinfork's own files stay as committed: the agent's answers are not work to review. */
const OWN = ".twinfork";
/** What counts as work: the folder, Twinfork's own files left out — the same for the snapshot and the look at the folder. */
const WORK = [".", `:(exclude)${OWN}`];
/**
 * What `git add` is told to take as the work. Where the project ignores the whole of `.twinfork`, git leaves it out itself —
 * and refuses to be told of it: any path given to `git add` that is ignored is an error, one to leave out too.
 */
async function workToAdd(dir: string): Promise<string[]> {
  const ignored = await git(dir, ["check-ignore", "--no-index", "--", OWN]).catch(() => "");
  return ignored ? ["."] : WORK;
}
export const SNAPSHOT_MESSAGE = "Twinfork snapshot of work not committed yet";
const SNAPSHOT_EMAIL = "snapshot@twinfork.local";

/** Is the commit `sha` a snapshot `snapshotOf` made — work that was not committed when the review looked at it? */
export async function isSnapshot(root: string, sha: string): Promise<boolean> {
  const said = await git(root, ["log", "-1", "--format=%ae%x1f%s", sha]).catch(() => "");
  return said === `${SNAPSHOT_EMAIL}\x1f${SNAPSHOT_MESSAGE}`;
}

/**
 * The start of a review when the snapshot of `dir` was not taken: the reason, and the way on —
 * the work is not in the review otherwise. Committed, it needs no snapshot.
 */
export const snapshotFailed = (dir: string, reason: string): string =>
  `could not take the snapshot: ${reason} — the work not committed in ${dir} would not be in the review. Fix that and start the review again, or commit the work`;

/** The code a start's refusal carries when the snapshot was not taken (`SnapshotFailedError`, in the keeper's reply). */
export const SNAPSHOT_FAILED = "snapshot-failed";

/**
 * A start refused because the snapshot of uncommitted work was not taken: its own class and code, so that what listens
 * (the Stop hook of an agent) tells it from every other failure without reading the message.
 */
export class SnapshotFailedError extends HttpError {
  constructor(dir: string, reason: string) {
    super(500, snapshotFailed(dir, reason), SNAPSHOT_FAILED);
    this.name = "SnapshotFailedError";
  }
}

/**
 * The snapshot of `dir` (a checkout of a branch), or undefined when nothing outside `.twinfork/`
 * differs from its HEAD. The same files give the same commit: author, committer and date are fixed
 * (the date is the tip's), so a snapshot taken twice of unchanged work is no new round.
 */
export async function snapshotOf(dir: string): Promise<Snapshot | undefined> {
  const tip = await git(dir, ["rev-parse", "--verify", "HEAD^{commit}"]);
  // Nothing to take, nothing to fail on: a clean folder needs no temporary index (a full or locked temporary folder
  // fails only a snapshot there is work for).
  if (!(await git(dir, ["status", "--porcelain", "--", ...WORK]))) return undefined;
  const own = await git(dir, ["rev-parse", "--path-format=absolute", "--git-path", "index"]);
  const tmp = mkdtempSync(join(tmpdir(), "twinfork-snapshot-"));
  try {
    const env = { GIT_INDEX_FILE: join(tmp, "index") };
    // The checkout's own index carries its stat cache: unchanged files are not hashed again.
    if (existsSync(own)) {
      copyFileSync(own, env.GIT_INDEX_FILE);
      // With its own time: git tells an edit made in the second of the last commit by the index being no newer than it.
      const { atime, mtime } = statSync(own);
      utimesSync(env.GIT_INDEX_FILE, atime, mtime);
    } else await git(dir, ["read-tree", tip], { env });
    await git(dir, ["add", "-A", "--", ...(await workToAdd(dir))], { env });
    await git(dir, ["rm", "-r", "-q", "--cached", "--ignore-unmatch", "--", OWN], { env });
    const committed = await git(dir, ["ls-tree", "-r", "-z", tip, "--", OWN]);
    for (const entry of committed.split("\0").filter(Boolean)) {
      const [meta = "", path = ""] = entry.split("\t");
      const [mode, , sha] = meta.split(" ");
      await git(dir, ["update-index", "--add", "--cacheinfo", `${mode},${sha},${path}`], { env });
    }
    const tree = await git(dir, ["write-tree"], { env });
    if (tree === (await git(dir, ["rev-parse", `${tip}^{tree}`]))) return undefined;
    const files = (await git(dir, ["diff-tree", "-r", "--name-only", "-z", tip, tree]))
      .split("\0")
      .filter(Boolean).length;
    const date = await git(dir, ["log", "-1", "--format=%cI", tip]);
    const who = {
      GIT_AUTHOR_NAME: "Twinfork",
      GIT_AUTHOR_EMAIL: SNAPSHOT_EMAIL,
      GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_NAME: "Twinfork",
      GIT_COMMITTER_EMAIL: SNAPSHOT_EMAIL,
      GIT_COMMITTER_DATE: date,
    };
    const sha = await git(dir, ["commit-tree", tree, "-p", tip, "-m", SNAPSHOT_MESSAGE], {
      env: who,
    });
    return { sha, tip, files };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** The agent's own files git knows or would take in `dir`: not the ones the project ignores. */
export async function agentPathsIn(dir: string): Promise<string[]> {
  const listed = ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--"];
  return [...new Set((await git(dir, [...listed, ...AGENT_FILES])).split("\0").filter(Boolean))];
}

/**
 * What the agent says of its work in `dir` — `intent.md`, `reasons.json`, its scenarios — as a tree of their own, or
 * undefined when the folder has them as its HEAD does. Not in the snapshot: they are no work to review, yet an agent that has
 * not committed has told its work already, and the review of that work reads it (agent-files.ts).
 */
export async function agentTreeOf(dir: string): Promise<string | undefined> {
  if (!(await git(dir, ["status", "--porcelain", "--untracked-files=all", "--", ...AGENT_FILES])))
    return undefined;
  const tmp = mkdtempSync(join(tmpdir(), "twinfork-agent-files-"));
  try {
    const env = { GIT_INDEX_FILE: join(tmp, "index") };
    const there = (await agentPathsIn(dir)).filter((p) => existsSync(join(dir, p)));
    if (there.length) await git(dir, ["add", "-A", "--", ...there], { env });
    else await git(dir, ["read-tree", "--empty"], { env });
    return await git(dir, ["write-tree"], { env });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * The work not committed in a checkout, as one `git status` sees it — what the keeper looks at every few seconds to say
 * «Not committed: … changed» on a review that does not show it. Reads only: no index is written
 * (`git()` runs with `GIT_OPTIONAL_LOCKS=0`), no object is made.
 */
export interface FolderWork {
  /** The checkout's HEAD the work is measured from. */
  tip: string;
  /** The paths not committed outside `.twinfork/`, as `git status` names them (a rename — its new name). */
  files: string[];
  /**
   * Changes whenever the work does: each path's status, size and modification time. The same files edited again give
   * another one; a file saved with the same bytes does too (the snapshot of it is then the same commit — no new round).
   * The commit under it is not in it: only what differs from it is the work.
   */
  sig: string;
  /** The newest modification time among the paths that are there (ms); missing — every one of them is deleted. */
  newest?: number;
}

/** How many of the paths the look times by their files (`lstat`, synchronous). */
const STATTED = 200;

/** The text of a `git status --porcelain=v2` entry after its first `n` fields (a path may hold spaces). */
const after = (entry: string, n: number): string => {
  let at = 0;
  for (let i = 0; i < n; i++) at = entry.indexOf(" ", at) + 1;
  return entry.slice(at);
};

/** The work not committed in `dir` (a checkout of a branch); undefined — nothing outside `.twinfork/` differs from HEAD. */
export async function workOf(dir: string): Promise<FolderWork | undefined> {
  const out = await git(dir, [
    "status",
    "--porcelain=v2",
    "-z",
    "--branch",
    "--untracked-files=all",
    "--",
    ...WORK,
  ]);
  const tokens = out.split("\0");
  let tip = "";
  const files: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const entry = tokens[i] ?? "";
    if (entry.startsWith("# branch.oid ")) tip = entry.slice("# branch.oid ".length);
    else if (entry.startsWith("1 ")) files.push(after(entry, 8));
    else if (entry.startsWith("2 ")) {
      files.push(after(entry, 9));
      i++; // the name it had: the next token
    } else if (entry.startsWith("u ")) files.push(after(entry, 10));
    else if (entry.startsWith("? ")) files.push(entry.slice(2));
  }
  if (!files.length || !/^[0-9a-f]{40,64}$/.test(tip)) return undefined;
  const hash = createHash("sha1").update(
    tokens.filter((t) => !t.startsWith("# branch.")).join("\0"),
  );
  let newest: number | undefined;
  // A folder with thousands of untracked files (a build not ignored): the first ones are timed, the rest change the
  // signature through `git status` itself — the look stays cheap on the keeper's loop.
  for (const path of files.slice(0, STATTED)) {
    try {
      const st = lstatSync(join(dir, path));
      hash.update(`\0${st.size}:${st.mtimeMs}`);
      newest = Math.max(newest ?? 0, Math.floor(st.mtimeMs));
    } catch {
      hash.update("\0-");
    }
  }
  return { tip, files, sig: hash.digest("hex"), ...(newest === undefined ? {} : { newest }) };
}
