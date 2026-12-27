// What a chat changed that a person could see on a screen: the folder as the chat began (`folderNow`) against the folder now.
// Asked at the end of a turn, before the one question about Twinfork — so it starts nothing and writes nothing: `git status`,
// the names of what was committed since, and the text of the few files that may draw a page.
import { lstatSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { hunksOf } from "./branchmap/edit-piece.js";
import { mayDraw, showsOnScreen } from "./branchmap/on-screen.js";
import { codeChanges, fileAt, git, mainRef, mergeBase, resolveSha } from "./git/index.js";
import { workOf } from "./git/snapshot.js";

/** A folder at a moment: where it stood, and the files not committed there. */
export interface FolderState {
  dir: string;
  head: string;
  /** Path → size and time of the file. */
  files: Record<string, string>;
}

/** Files stamped: a folder with thousands not committed (a build not ignored) is not a chat's edit. */
const STAMPED = 500;
/** Files read at the end of one turn, two git commands each: past these (a merge of main, a mass rename) the chat is not asked. */
const READ = 40;
/** Files named in the question: enough to say what it is about. */
const NAMED = 3;

function stamp(dir: string, path: string): string {
  try {
    const { size, mtimeMs } = lstatSync(join(dir, path));
    return `${size}:${mtimeMs}`;
  } catch {
    return "gone";
  }
}

export async function folderNow(dir: string): Promise<FolderState> {
  const [head, work] = await Promise.all([resolveSha(dir, "HEAD"), workOf(dir)]);
  const files = (work?.files ?? []).slice(0, STAMPED);
  return { dir, head, files: Object.fromEntries(files.map((p) => [p, stamp(dir, p)])) };
}

/**
 * The files changed in the folder `now` since `start` that change what a screen shows, the first few; empty — nothing to show. What was
 * not committed as the chat began and was not touched since is not its work. A chat that went on in another folder (a worktree
 * of its own) is compared with where that folder's branch left main.
 */
export async function shownSince(start: FolderState, now: FolderState): Promise<string[]> {
  const { dir } = now;
  const same = start.dir === dir;
  const from = same ? start.head : await mergeBase(dir, await mainRef(dir), now.head);
  const before = same ? start.files : {};
  const committed = from === now.head ? [] : await codeChanges(dir, from, now.head);
  const paths = [...new Set([...committed, ...Object.keys(now.files)])]
    .filter((p) => mayDraw(p) && before[p] !== stamp(dir, p))
    .slice(0, READ);
  const shown: string[] = [];
  for (const path of paths) {
    const [base, branch] = await Promise.all([
      fileAt(dir, from, path),
      readFile(join(dir, path), "utf8").catch(() => null),
    ]);
    if (base === branch) continue;
    if (showsOnScreen({ path, base, branch, hunks: await hunks(dir, from, path, base, branch) }))
      shown.push(path);
    if (shown.length === NAMED) break;
  }
  return shown;
}

async function hunks(
  dir: string,
  from: string,
  path: string,
  base: string | null,
  branch: string | null,
) {
  // Git's diff with the folder does not know a file it does not track.
  if (base === null) return [{ oldStart: 1, oldEnd: 0, start: 1, end: lineCount(branch) }];
  return hunksOf(await git(dir, ["diff", "--no-ext-diff", "--no-color", "-U0", from, "--", path]));
}

const lineCount = (text: string | null) => text?.split("\n").length ?? 0;
