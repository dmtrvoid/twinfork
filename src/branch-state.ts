// What a branch keeps in `.twinfork/state/` of the main checkout, said once: the folder name of a
// branch, the path of each area kept per branch (the review draft and its archive, the person's
// recordings, the branch map), the move from the naming of an earlier version, and the archive of
// a draft at the branch's end. A change of the naming scheme is one edit here.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { writeAtomic } from "./fs-atomic.js";
import { runGitSync } from "./git/index.js";
import { branchHash, repoCacheDir, stateDir } from "./state.js";

/** The branch name with every character a folder name should not have turned into `_`. */
const safeName = (branch: string): string =>
  branch.replace(/\//g, "__").replace(/[^\p{L}\p{N}._@+=-]/gu, "_");

/**
 * `feature/x` → `feature__x-45239254`: the safe name, then the pair's hash of the real name
 * (`branchHash`). The name alone is no identity — `feature/x` and `feature__x` fold to one — and
 * the review, the person's scenarios and the branch map are kept per branch.
 */
export const branchFolder = (branch: string): string => `${safeName(branch)}-${branchHash(branch)}`;

/** The folder name before the hash was added (existing folders of that name are migrated). */
export const legacyBranchFolder = safeName;

/** The areas of the state kept per branch. */
type BranchArea = "reviews" | "scenarios" | "branchmap";

const pathIn = (root: string, area: BranchArea, folder: string, ext: string): string =>
  join(stateDir(root, area), `${folder}${ext}`);

/**
 * The branch's path in `area`, after moving there what an earlier version kept under the name
 * without the hash — once, only when the new path is free and `owns(old)` says the old one is this
 * branch's. A move that fails leaves the old one where it was; the branch starts with none.
 */
function adoptLegacy(
  root: string,
  area: BranchArea,
  branch: string,
  ext: string,
  owns: (old: string) => boolean,
): string {
  const path = pathIn(root, area, branchFolder(branch), ext);
  const old = pathIn(root, area, legacyBranchFolder(branch), ext);
  if (!existsSync(path) && existsSync(old) && owns(old)) {
    try {
      renameSync(old, path);
    } catch {
      // not moved: the branch starts with none, the old one stays where it was
    }
  }
  return path;
}

/** Whether `branch` is the only local branch whose name folds to `legacyBranchFolder(branch)`. */
function onlyOfItsOldName(root: string, branch: string): boolean {
  try {
    const { stdout: out } = runGitSync(root, ["for-each-ref", "--format=%(refname)", "refs/heads"]);
    const old = legacyBranchFolder(branch);
    return !out
      .split("\n")
      .map((ref) => ref.replace(/^refs\/heads\//, ""))
      .some((name) => name && name !== branch && legacyBranchFolder(name) === old);
  } catch {
    return false;
  }
}

/**
 * `<root>/.twinfork/state/<area>/<folder><ext>` of a branch. Whose a folder of the old name was is
 * not known from it: it moves only when no other local branch folds to the old name.
 */
export const branchStatePath = (
  root: string,
  area: "scenarios" | "branchmap",
  branch: string,
  ext = "",
): string => adoptLegacy(root, area, branch, ext, () => onlyOfItsOldName(root, branch));

/** The review draft of a branch: `<root>/.twinfork/state/reviews/<folder>.json`. */
export const draftPath = (root: string, branch: string): string =>
  pathIn(root, "reviews", branchFolder(branch), ".json");

/**
 * Where the branch's own review file (`.twinfork/state.json`, the agent's) is kept when it does not read and the keeper has to
 * write over it: beside the draft, never in the agent's folder. `n` — from 1: one file kept before is not written over.
 */
export const unreadCopyPath = (root: string, branch: string, n: number): string =>
  pathIn(root, "reviews", branchFolder(branch), `.branch${n > 1 ? `-${n}` : ""}.json.bad`);

/**
 * The «Decide» journal of a branch's review, next to its draft (src/compare/decide-log.ts):
 * `<root>/.twinfork/state/reviews/<folder>.decide.jsonl`, a line per change of «Decide» with no word of the person's.
 */
export const decideLogPath = (root: string, branch: string): string =>
  pathIn(root, "reviews", branchFolder(branch), ".decide.jsonl");

/**
 * The draft of an earlier version, named by the branch name alone, moves to this branch's name
 * when `mine` says the review in it is of this branch; one of another branch stays where it is.
 */
export const adoptLegacyDraft = (
  root: string,
  branch: string,
  mine: (text: string) => boolean,
): string =>
  adoptLegacy(root, "reviews", branch, ".json", (old) => {
    try {
      return mine(readFileSync(old, "utf8"));
    } catch {
      return false;
    }
  });

/**
 * The note that a branch had a draft, kept where `git clean -fdx` does not go and
 * where the project is not written to: Twinfork's own folder of the repository in the cache,
 * `<repo cache>/drafts/<folder>`. Not a copy of anything: the branch and the identity of the clone that wrote the
 * draft. A keeper that finds the note, the same clone and no draft knows the decisions are gone from disk; a review
 * that never had a draft has no note, and a new clone on the same path (rm -rf and git clone: another `.git`) is not
 * the clone of the note, so it is never told it lost something. The draft's archive (`discard`, `clean` of the
 * draft, a merge) takes the note away: that end is the person's, not a loss. Best effort at every step — no cache, no
 * `.git` folder (a test directory; a `.git` file of a linked worktree or a submodule, whose identity is not the
 * clone's) — no note, and a loss is silent, as before; never a reason to fail the person's save.
 */
const noteFile = (root: string, branch: string): string =>
  join(repoCacheDir(root, basename(root)), "drafts", branchFolder(branch));

/** The clone's identity: its `.git` folder's inode and birth time. Undefined when `.git` is not a folder. */
function cloneId(root: string): string | undefined {
  try {
    const git = statSync(join(root, ".git"));
    return git.isDirectory() ? `${git.ino}-${Math.round(git.birthtimeMs)}` : undefined;
  } catch {
    return undefined;
  }
}

const readNote = (root: string, branch: string): { clone?: string } | undefined => {
  try {
    return JSON.parse(readFileSync(noteFile(root, branch), "utf8")) as { clone?: string };
  } catch {
    return undefined;
  }
};

/** The branch has a draft: write the note, once for this clone (the note of another clone is replaced). */
export function noteDraft(root: string, branch: string): void {
  try {
    const clone = cloneId(root);
    if (clone === undefined || readNote(root, branch)?.clone === clone) return;
    writeAtomic(noteFile(root, branch), `${JSON.stringify({ branch, clone })}\n`);
  } catch {
    // no note: a loss would be silent, as before — not a reason to fail the person's save
  }
}

/** The branch's draft was archived (its end): the note goes with it. */
export function forgetDraftNote(root: string, branch: string): void {
  try {
    rmSync(noteFile(root, branch), { force: true });
  } catch {
    // a note that stays says «lost» of a draft that was archived: rare, and only words
  }
}

/** This clone wrote a draft (the note says so) and the draft is not on disk: something took it from there. */
export const draftLost = (root: string, branch: string): boolean => {
  const clone = cloneId(root);
  return (
    clone !== undefined &&
    readNote(root, branch)?.clone === clone &&
    !existsSync(draftPath(root, branch))
  );
};

/** What `archiveBranchState` moved: a path per area that had something (the draft, the recordings, the map). */
export interface ArchivedState {
  draft?: string;
  scenarios?: string;
  branchmap?: string;
}

/** Where each area's archive of the branch lies for `stem`; the area's own `archive/` is beside the branch's entry. */
const archiveTarget = (current: string, stem: string, ext: string): string =>
  join(dirname(current), "archive", `${stem}${ext}`);

/**
 * Move what the branch has in `areas` to `<area>/archive/<folder>-<tip sha7><ext>` — one label for
 * all the areas, so the draft, the recordings and the map of one end lie together under one name.
 * An archive of the same name is kept: the next one gets `-2`, `-3`… (the first number free in every
 * area moved). Areas with nothing to move are left alone, no `archive/` is made for them.
 */
function archiveAreas(
  branch: string,
  tip: string,
  areas: ReadonlyArray<{ key: keyof ArchivedState; current: string; ext: string }>,
): ArchivedState {
  const present = areas.filter((a) => existsSync(a.current));
  const base = `${branchFolder(branch)}-${tip.slice(0, 7)}`;
  let stem = base;
  for (let n = 2; present.some((a) => existsSync(archiveTarget(a.current, stem, a.ext))); n++)
    stem = `${base}-${n}`;
  const moved: ArchivedState = {};
  for (const a of present) {
    const target = archiveTarget(a.current, stem, a.ext);
    mkdirSync(dirname(target), { recursive: true });
    renameSync(a.current, target);
    moved[a.key] = target;
  }
  return moved;
}

/**
 * Move the branch's draft, if any, to `reviews/archive/<folder>-<tip sha7>.json`; `tip` is the
 * branch's commit at its end. An archive of the same name is kept: the next one gets `-2`, `-3`…
 * Returns where the draft went; null — there was no draft.
 */
export function archiveDraft(root: string, branch: string, tip: string): string | null {
  const { draft } = archiveAreas(branch, tip, [
    { key: "draft", current: draftPath(root, branch), ext: ".json" },
  ]);
  forgetDraftNote(root, branch);
  return draft ?? null;
}

/**
 * The branch is deleted (`discard`): its draft, the person's recordings and the branch map all go to
 * their areas' `archive/` under one label `<folder>-<tip sha7>` — nothing is lost, and a branch
 * made again under the name starts from nothing (the records and the map are
 * archived with the draft, not left in place).
 */
export function archiveBranchState(root: string, branch: string, tip: string): ArchivedState {
  const moved = archiveAreas(branch, tip, [
    { key: "draft", current: draftPath(root, branch), ext: ".json" },
    { key: "scenarios", current: branchStatePath(root, "scenarios", branch), ext: "" },
    {
      key: "branchmap",
      current: branchStatePath(root, "branchmap", branch, ".json"),
      ext: ".json",
    },
  ]);
  forgetDraftNote(root, branch);
  return moved;
}
