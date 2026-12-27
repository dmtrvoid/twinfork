// Merge and Discard of a reviewed branch. Merge happens in the checkout where main is open: a no-ff merge
// without a commit, the review's own files taken back out of the result, then the commit. Main open in no
// folder is moved by itself (merge-ref.ts): the merge never checks anything out. Every refusal is a sentence for the person with
// its next step and a code, and every one the state of git can give is known
// before anything is touched (`mergeRefusal`): such a merge leaves no trace.
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { startOf } from "../branch-start.js";
import { whereOpen } from "../git/branches.js";
import { busyOn, operationIn } from "../git/busy.js";
import {
  GitError,
  git,
  gitAtLeast,
  isAncestor,
  localName,
  mainRef,
  mergeConflicts,
  resolveSha,
} from "../git/index.js";
import { shellQuote } from "../shell.js";
import {
  DISCARD_WORD,
  FOLDER,
  MERGE_REFUSAL,
  type MergeRefusalWords,
} from "../text/review-words.js";
import { INTENT_PATH, INTENT_TEMPLATE_V1, isKeeperFile } from "../twinfork-files.js";
import { COMMIT_ARGS, identityArgs } from "./commit.js";
import { mergeIntoRef } from "./merge-ref.js";
import type { DiscardResult, KeptFolder, MergeRefusal, MergeResult, Switched } from "./types.js";

export type { DiscardResult, MergeResult };

/** A merge refused: its code, its sentence, the conflicting files. */
export type MergeRefused = Extract<MergeResult, { ok: false }>;
type DiscardRefused = Extract<DiscardResult, { ok: false }>;

export interface MergeOptions {
  message: string;
  /**
   * Repo paths (files or folders) that must not reach main: Twinfork's own folder. Main keeps them
   * as it has them; a conflict in them alone is no conflict.
   */
  drop: readonly string[];
  /** The commit to merge — the reviewed one with the final review; the branch's tip by default. */
  rev?: string;
  /** What a refusal says; by default that nothing changed. */
  words?: MergeRefusalWords;
}

export const refuse = (code: MergeRefusal, reason: string, conflicts?: string[]): MergeRefused => ({
  ok: false,
  code,
  reason,
  ...(conflicts ? { conflicts } : {}),
});

const lines = (out: string) => out.split("\n").filter(Boolean);
/** The same of a `-z` answer. */
const listed = (out: string) => out.split("\0").filter(Boolean);

const under = (path: string, drop: readonly string[]) =>
  drop.some((d) => path === d || path.startsWith(`${d}/`));

/**
 * Put `path` (a file or a folder) back as main's HEAD has it, in the index and the folder — the
 * merge's version, a conflict's stages and files the branch added there all go.
 */
async function keepMain(dir: string, path: string): Promise<void> {
  // `-z`: without it git quotes a name that is not ASCII, and the file would stay in the folder.
  const head = listed(await git(dir, ["ls-tree", "-r", "-z", "--name-only", "HEAD", "--", path]));
  const merged = listed(await git(dir, ["ls-files", "-z", "--", path]));
  await git(dir, ["rm", "-r", "-q", "--cached", "--ignore-unmatch", "--", path]);
  if (head.length) await git(dir, ["checkout", "HEAD", "--", path]);
  for (const f of merged) if (!head.includes(f)) rmSync(join(dir, f), { force: true });
}

/** How many paths one `ls-files` is asked about: a command line has a limit. */
const PATHS_AT_ONCE = 200;

/**
 * Files `rev` adds that the folder `dir` (main's checkout) holds outside git: git refuses a merge that would overwrite an
 * untracked one, with a message nobody can act on, and overwrites an ignored one without a word — the keeper's live draft
 * of another review (`.twinfork/state/`), a project's `.env`. Untracked
 * (`loose`) and ignored (`ignored`) apart: the next step differs. Asked before anything is touched.
 */
async function inTheWay(dir: string, rev: string): Promise<{ loose: string[]; ignored: string[] }> {
  const added = listed(
    await git(dir, ["diff", "--name-only", "-z", "--no-renames", "--diff-filter=A", "HEAD", rev]),
  );
  const all: string[] = [];
  const ignored: string[] = [];
  for (let i = 0; i < added.length; i += PATHS_AT_ONCE) {
    const some = added.slice(i, i + PATHS_AT_ONCE).map((p) => `:(literal)${p}`);
    all.push(...listed(await git(dir, ["ls-files", "-z", "--others", "--", ...some])));
    const ask = ["ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--", ...some];
    ignored.push(...listed(await git(dir, ask)));
  }
  return { loose: all.filter((f) => !ignored.includes(f)), ignored };
}

/** The main folder's `intent.md` is the template an older `init` left there, untouched: no one's note. */
const isOldTemplate = (dir: string, path: string): boolean => {
  if (path !== INTENT_PATH) return false;
  try {
    return readFileSync(join(dir, path), "utf8") === INTENT_TEMPLATE_V1;
  } catch {
    return false;
  }
};

/** The refusal for files of the main folder outside git that the merge would overwrite; null — none. */
function blockedBy(
  way: { loose: string[]; ignored: string[] },
  words: MergeRefusalWords,
): string | null {
  const keepers = [...way.loose, ...way.ignored].filter(isKeeperFile);
  if (keepers.length) return words.keeperInTheWay(keepers);
  if (way.ignored.length) return words.ignoredInTheWay(way.ignored);
  return way.loose.length ? blocked(way.loose) : null;
}

const blocked = (files: string[]): string =>
  files.length === 1
    ? `${files[0]} in the main folder is not in git and blocks the merge — commit it or remove it`
    : `${files.join(", ")} in the main folder are not in git and block the merge — commit them or remove them`;

/** Where the merge goes: main's name and the folder it is checked out in (null — none) — or why there is nowhere. */
type Target = { ok: true; main: string; dir: string | null; template: string[] } | MergeRefused;

/** The branch began on another one's work main does not have (`startOf`): a merge would bring that too, looked at or not. */
export async function earlierRefusal(
  root: string,
  branch: string,
  rev: string,
  main: string,
  words = MERGE_REFUSAL,
): Promise<MergeRefused | null> {
  const start = await startOf(root, branch, await resolveSha(root, rev), main);
  return start
    ? refuse("earlier", words.earlier(branch, shellQuote(branch), start.from, localName(main)))
    : null;
}

/**
 * Whether `rev` of `branch` can be merged into main now, every refusal of the state of git read before anything is
 * touched: main there, its checkout (if it has one) not in the middle of an operation (an interrupted merge) and
 * clean, the branch not in main yet, no untracked review file in the way, no conflict (`git merge-tree`, the review's own
 * files left out as the merge leaves them).
 */
async function target(
  root: string,
  branch: string,
  rev: string,
  drop: readonly string[],
  words: MergeRefusalWords,
): Promise<Target> {
  let main: string;
  try {
    main = await mainRef(root);
  } catch (e) {
    return refuse("no-main", words.noMain((e as Error).message));
  }
  if (main.startsWith("origin/")) {
    return refuse("no-local-main", words.noLocalMain(main, localName(main)));
  }
  const open = await whereOpen(root, main);
  if (!open) return openNowhere(root, main, branch, rev, drop, words);
  const dir = open.path;
  const busy = await operationIn(dir);
  if (busy) return refuse("main-busy", words.mainBusy(shellQuote(dir), main, busy));
  const tracked = await git(dir, ["status", "--porcelain", "--untracked-files=no"]);
  if (tracked) {
    return refuse("main-dirty", words.mainDirty(dir, main, tracked.split("\n").length));
  }
  if (await isAncestor(root, rev, main)) return refuse("merged", words.merged(branch, main));
  const first = await earlierRefusal(root, branch, rev, main, words);
  if (first) return first;
  // A template that an older `init` left in main is not a file anyone wrote: it does not stop the merge, the merge takes
  // it away (`mergeBranch`) — the person is not asked to remove what Twinfork itself put there.
  const way = await inTheWay(dir, rev);
  const template = way.loose.filter((f) => isOldTemplate(dir, f));
  const stuck = blockedBy({ ...way, loose: way.loose.filter((f) => !template.includes(f)) }, words);
  if (stuck) return refuse("untracked", stuck);
  const conflict = await conflictRefusal(root, main, rev, drop, words);
  if (conflict) return conflict;
  return { ok: true, main, dir, template };
}

/**
 * The same questions with main checked out nowhere: there is no folder to be dirty or in the way. A rebase of main going on
 * in a folder would put its own result over the merge; git older than 2.38 cannot work a merge out without a checkout.
 */
async function openNowhere(
  root: string,
  main: string,
  branch: string,
  rev: string,
  drop: readonly string[],
  words: MergeRefusalWords,
): Promise<Target> {
  if (!(await gitAtLeast(2, 38)))
    return refuse("main-not-open", words.mainNotOpen(main, shellQuote(root)));
  const busy = await busyOn(root, main);
  if (busy) return refuse("main-busy", words.mainBusy(shellQuote(busy.path), main, busy.operation));
  if (await isAncestor(root, rev, main)) return refuse("merged", words.merged(branch, main));
  const first = await earlierRefusal(root, branch, rev, main, words);
  if (first) return first;
  const conflict = await conflictRefusal(root, main, rev, drop, words);
  return conflict ?? { ok: true, main, dir: null, template: [] };
}

/**
 * The project's folder a merge leaves on its branch, main being open nowhere; null — main is open in a folder (the merge goes
 * there), or there is no local main. `branch` — null: the folder is on no branch.
 */
export async function folderKept(root: string): Promise<KeptFolder | null> {
  const main = await mainRef(root).catch(() => null);
  if (!main || main.startsWith("origin/") || (await whereOpen(root, main))) return null;
  const head = await git(root, ["symbolic-ref", "-q", "HEAD"]).catch(() => "");
  return { main, path: root, branch: head.replace(/^refs\/heads\//, "") || null };
}

/**
 * The project's folder goes to main — the person's own press after the merge, never a part of it. Git's own rules hold: a file
 * edited here that main has otherwise stops it, and so does an ignored one main would overwrite. The project stays set up:
 * its config is out of git (`untrackLocalFiles`, asked before the merge), and a switch does not touch it.
 */
export async function switchToMain(root: string): Promise<Switched> {
  const main = await mainRef(root);
  try {
    await git(root, ["switch", "-q", "--no-guess", "--no-overwrite-ignore", main]);
  } catch (e) {
    // The project's `post-checkout` hook may fail after the folder has gone over: where it stands is the answer.
    const head = await git(root, ["symbolic-ref", "-q", "HEAD"]).catch(() => "");
    if (head !== `refs/heads/${main}`) {
      const said = e instanceof GitError ? e.stderr : "";
      const why = (said || (e as Error).message).trim().replace(/^(error|fatal): /, "");
      return { ok: false, reason: FOLDER.notSwitched(why) };
    }
  }
  return { ok: true, main };
}

/**
 * Why a merge of `rev` into main would be refused by the state of git; null — it would go. For a caller that must not
 * touch the branch (the final review's commit) before the merge is known to be possible.
 */
export async function mergeRefusal(
  root: string,
  branch: string,
  drop: readonly string[],
  rev = branch,
): Promise<MergeRefused | null> {
  const t = await target(root, branch, rev, drop, MERGE_REFUSAL);
  return t.ok ? null : t;
}

export async function mergeBranch(
  root: string,
  branch: string,
  opts: MergeOptions,
): Promise<MergeResult> {
  const rev = opts.rev ?? branch;
  const words = opts.words ?? MERGE_REFUSAL;
  const t = await target(root, branch, rev, opts.drop, words);
  if (!t.ok) return t;
  const { main, dir, template } = t;
  if (dir === null) return mergeOpenNowhere(root, main, rev, opts, words);
  for (const f of template) rmSync(join(dir, f), { force: true });

  try {
    await git(dir, ["merge", "--no-ff", "--no-commit", rev]);
  } catch (e) {
    const conflicts = lines(
      await git(dir, ["diff", "--name-only", "--diff-filter=U"]).catch(() => ""),
    );
    // The review's own files conflict when the branch is merged a second time (main dropped them,
    // the branch changed them): they are put back as main has them below, like on any merge.
    const code = conflicts.filter((p) => !under(p, opts.drop));
    if (!conflicts.length || code.length) {
      await git(dir, ["merge", "--abort"]).catch(() => undefined);
      return code.length
        ? refuse("conflict", words.conflict(code.length, main), code)
        : refuse("failed", words.failed((e as Error).message));
    }
  }

  try {
    for (const path of opts.drop) await keepMain(dir, path);
    const id = await identityArgs(dir);
    await git(dir, [...id, ...COMMIT_ARGS, "-m", opts.message]);
    return { ok: true, sha: await git(dir, ["rev-parse", "HEAD"]) };
  } catch (e) {
    await git(dir, ["merge", "--abort"]).catch(() => undefined);
    return refuse("failed", words.commitFailed((e as Error).message));
  }
}

async function mergeOpenNowhere(
  root: string,
  main: string,
  rev: string,
  { message, drop }: MergeOptions,
  words: MergeRefusalWords,
): Promise<MergeResult> {
  // Read first: a failure to say where the folder stands must not follow a merge that is done.
  const stays = await folderKept(root);
  try {
    const r = await mergeIntoRef(root, main, rev, message, drop, (p) => under(p, drop));
    return "sha" in r
      ? { ok: true, sha: r.sha, ...(stays ? { stays } : {}) }
      : refuse("conflict", words.conflict(r.conflicts.length, main), r.conflicts);
  } catch (e) {
    return refuse("failed", words.failed((e as Error).message));
  }
}

/**
 * The merge's refusal for a conflict of `rev` with `main` (the review's own files left out), or null — one rule for the
 * merge and for the readers that must not promise it (`twinfork status`). git older than 2.38 has no
 * `merge-tree --write-tree`: null, the merge itself finds the conflict then.
 */
export async function conflictRefusal(
  root: string,
  main: string,
  rev: string,
  drop: readonly string[],
  words = MERGE_REFUSAL,
): Promise<MergeRefused | null> {
  const conflicts = await wouldConflict(root, main, rev, drop).catch(() => []);
  return conflicts.length
    ? refuse("conflict", words.conflict(conflicts.length, localName(main)), conflicts)
    : null;
}

/**
 * The files a merge of `rev` into `main` would conflict in now, counted as `mergeBranch`
 * counts them — a conflict in the review's own files (`drop`) is none. No folder is touched.
 */
export async function wouldConflict(
  root: string,
  main: string,
  rev: string,
  drop: readonly string[],
): Promise<string[]> {
  return (await mergeConflicts(root, main, rev)).filter((p) => !under(p, drop));
}

/**
 * Why `branch` may not be deleted: it is main, it is open in a folder (an agent's worktree, the main one) — git will
 * not delete it there — or there is no such branch; null — it may. Asked before anything is touched (the pair is
 * removed only after it).
 */
export async function discardRefusal(root: string, branch: string): Promise<DiscardRefused | null> {
  const main = await mainRef(root).catch(() => undefined);
  if (main === branch)
    return { ok: false, code: "main", reason: `${branch} is the main branch, not deleting it` };
  const checkout = await whereOpen(root, branch);
  if (checkout?.kind === "worktree") {
    return {
      ok: false,
      code: "checked-out",
      reason: `Branch ${branch} is checked out in ${checkout.path}: git will not delete it. Free the folder and retry`,
      command: `git worktree remove ${shellQuote(checkout.path)}`,
    };
  }
  if (checkout) {
    // The command must work as written in every layout: main free — switch the main checkout
    // to it; main open in another folder (git refuses a branch checked out twice) or there is no local main — detach the
    // main checkout where it stands, nothing in it changes. The same question the merge asks: where is main open.
    const local = main && !main.startsWith("origin/") ? main : undefined;
    const freeMain = local !== undefined && !(await whereOpen(root, local));
    return {
      ok: false,
      code: "checked-out",
      reason: `Branch ${branch} is checked out in the main checkout: git will not delete it. Switch it to another branch and retry`,
      command: `git -C ${shellQuote(checkout.path)} switch ${freeMain ? local : "--detach"}`,
    };
  }
  try {
    await resolveSha(root, `refs/heads/${branch}`);
  } catch (e) {
    return { ok: false, code: "failed", reason: DISCARD_WORD.failed((e as Error).message) };
  }
  return null;
}

/** Delete the branch, its tip returned (`git branch <name> <sha>` restores it). */
export async function deleteBranch(root: string, branch: string): Promise<DiscardResult> {
  try {
    const sha = await resolveSha(root, `refs/heads/${branch}`);
    await git(root, ["branch", "-D", branch]);
    return { ok: true, sha };
  } catch (e) {
    return { ok: false, code: "failed", reason: DISCARD_WORD.failed((e as Error).message) };
  }
}

/** Put a branch `deleteBranch` took back at its commit — what a Discard that could not finish does. */
export async function restoreBranch(root: string, branch: string, sha: string): Promise<void> {
  await git(root, ["branch", branch, sha]);
}
