// What adapters get from the core (src/adapters/types.ts), on top of the same calls as the CLI:
// the pair keeper is started when needed, the review is read from its draft or the branch.
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../config/load.js";
import { ensureDaemon, keeperOf, keeperOrigin } from "../daemon.js";
import { whereOpen } from "../git/branches.js";
import {
  branchTip,
  commitsAhead,
  fullMainRef,
  isAncestor,
  localName,
  mainRef,
  notLocalBranch,
  type RepoInfo,
  repoInfo,
  worktrees,
} from "../git/index.js";
import { SNAPSHOT_FAILED, snapshotFailed, snapshotOf } from "../git/snapshot.js";
import { branchReviewNow, stateAtTip } from "../review/branch-review.js";
import { mergeReviews } from "../review/join.js";
import { conflictRefusal } from "../review/merge.js";
import { holdWord, readiness } from "../review/readiness.js";
import { reviewedCodeRefusal } from "../review/reviewed-code.js";
import { ReviewStore } from "../review/store.js";
import { branchCommentsOwed, unansweredKinds } from "../review/thread.js";
import type { Readiness, ReviewFile } from "../review/types.js";
import {
  branchHash,
  configPath,
  ensureTwinforkDir,
  loadPairs,
  readDaemon,
  stateDir,
} from "../state.js";
import { NOT_IN_A_REPOSITORY } from "../text/entry-words.js";
import { MERGE_HOLD } from "../text/review-words.js";
import { OWN_FILES } from "../twinfork-files.js";
import { AGENTS_BLOCK } from "./agents-block.js";
import {
  type AdapterContext,
  ReviewLimitError,
  type ReviewLink,
  ReviewSnapshotError,
  type ReviewStatus,
} from "./types.js";

/** The review's own say: ready, or — everything accepted — the word of what holds it («not compared yet», «2 not checked»). */
function outlookOf(r: Readiness): Pick<ReviewStatus, "ready" | "held"> {
  const held = holdWord(r);
  return held ? { ready: r.ready, held } : { ready: r.ready };
}

/**
 * What a merge of `branch` would answer, as a status says it: «ready to merge» only when the review
 * is (`ready`: every item accepted, the round checked) and its code is what a merge takes; else the word of the refusal
 * — «merged», «commit first», «stopped». A review not ready asks git only whether the branch is in main already: the
 * status line is read often.
 */
async function mergeOutlook(
  root: string,
  branch: string,
  review: ReviewFile,
): Promise<Pick<ReviewStatus, "ready" | "held">> {
  const own = outlookOf(readiness(review));
  const { ready } = own;
  const tip = await branchTip(root, branch).catch(() => undefined);
  if (!tip) return { ...own, ready: false };
  const main = await mainRef(root).catch(() => undefined);
  if (!ready) {
    // Only a tip in main is worth the full answer here: merged, or set back to main (not «merged» then).
    const inMain = main !== undefined && (await isAncestor(root, tip, main).catch(() => false));
    if (!inMain) return own;
  }
  const pair = loadPairs(root).find((p) => p.branch === branch);
  const no =
    (await reviewedCodeRefusal(root, branch, review.rounds, tip, pair).catch(() => null)) ??
    // A ready review whose merge would conflict with main says so — the merge's own rule.
    (ready && main ? await conflictRefusal(root, main, tip, OWN_FILES) : null);
  if (!no) return own;
  const held = MERGE_HOLD[no.code];
  return held ? { ready: false, held } : { ready: false };
}

/** The branch of `cwd`, when it is not main and the repository is reviewed in Twinfork. */
async function agentBranch(cwd: string) {
  const info = await repoInfo(cwd);
  const branch = info.currentBranch;
  if (!branch || !existsSync(configPath(info.mainRoot))) return null;
  const main = await mainRef(info.mainRoot);
  if (branch === localName(main)) return null;
  return { info, branch, main };
}

/** The review of a branch cannot start, and why — in a sentence that names the next step. */
interface Unreviewable {
  no: string;
  /** The sentence is the snapshot failing (`snapshotFailed`), not a branch with nothing to review: the hook says it. */
  snapshotFailed?: true;
}
/** The branch to review, with its repository. */
interface Reviewable {
  info: RepoInfo;
  branch: string;
  /** The folder the branch is open in, for its snapshot and its session; undefined — it is open nowhere. */
  dir?: string;
}

/**
 * The branch worth reviewing: `given`, else the one checked out in `cwd`; not main, with commits ahead of main or work not
 * committed where it is open (its snapshot is the branch's version) — or the sentence that says why not.
 * Each reason is its own sentence with its own next step (one «Nothing to compare» stood for no config, no main
 * and not a repository alike).
 */
async function reviewVerdict(cwd: string, given?: string): Promise<Reviewable | Unreviewable> {
  const info = await repoInfo(cwd).catch((e: Error) => e);
  if (info instanceof Error) {
    return {
      no: /not a git repository/i.test(info.message) ? NOT_IN_A_REPOSITORY : info.message,
    };
  }
  if (!existsSync(configPath(info.mainRoot))) {
    return {
      no: `${info.name} has no ${configPath(info.mainRoot)} — Twinfork has not been set up for it; the first run of \`npx twinfork\` writes it`,
    };
  }
  const main = await mainRef(info.mainRoot).catch((e: Error) => e);
  if (main instanceof Error) {
    return {
      no: `${main.message} — the base of a review is the merge-base with the main branch; create it (git branch main <commit>) or fetch origin`,
    };
  }
  const branch = given ?? info.currentBranch;
  if (!branch) {
    return {
      no: "detached HEAD — no branch to review; check a branch out or pass it: twinfork review --url <branch>",
    };
  }
  if (!(await branchTip(info.mainRoot, branch))) {
    return { no: await notLocalBranch(info.mainRoot, branch) };
  }
  if (branch === localName(main)) {
    return {
      no: `“${branch}” is the main branch — there is nothing to compare it with; work on a branch of it, or pass one: twinfork review --url <branch>`,
    };
  }
  const open = branch === info.currentBranch ? cwd : (await whereOpen(info.mainRoot, branch))?.path;
  const ahead = await commitsAhead(info.mainRoot, await fullMainRef(info.mainRoot), branch);
  // No commits ahead: the snapshot is the whole review. Failing, it is not «nothing to compare» — the work is there.
  const snap = ahead || !open ? undefined : await snapshotOf(open).catch((e: Error) => e);
  if (snap instanceof Error)
    return { no: snapshotFailed(open ?? cwd, snap.message), snapshotFailed: true };
  if (!ahead && !snap) {
    return {
      no: `“${branch}” has no commits over ${main} and no uncommitted work — commit something on it first, the review compares what the branch changed`,
    };
  }
  return { info, branch, dir: open };
}

/** Why `ensureReview` gave nothing for this folder (and branch): a sentence with the next step. */
export async function nothingToCompare(cwd: string, branch?: string): Promise<string> {
  const verdict = await reviewVerdict(cwd, branch);
  return "no" in verdict ? verdict.no : `there is a review to start for “${verdict.branch}”`;
}

/**
 * The counters of a review for a status line or `twinfork status`. The two numbers are the decisions' — what the
 * head of the panel, the sidebar and a refusal of a merge say; the comments and objections are the agent's debt, by item.
 * `outlook` — what a merge would answer (`mergeOutlook`: ready, or the word of its refusal); without it, the review's own
 * readiness alone. The words are status-text.ts's.
 */
export function reviewStatus(
  branch: string,
  review: ReviewFile,
  outlook?: Pick<ReviewStatus, "ready" | "held">,
): ReviewStatus {
  const r = readiness(review);
  const kinds = review.items.map(unansweredKinds);
  const comments = kinds.reduce((n, k) => n + k.remarks, 0) + branchCommentsOwed(review);
  const objections = kinds.reduce((n, k) => n + k.objections, 0);
  return {
    branch,
    accepted: r.decisions.accepted,
    total: r.decisions.total,
    ...(r.decisions.unseen ? { unseen: r.decisions.unseen } : {}),
    waiting: comments + objections,
    comments,
    objections,
    recheck: r.decisions.recheck,
    ...(outlook ?? outlookOf(r)),
  };
}

export function adapterContext(): AdapterContext {
  return {
    async ensureReview(cwd, session, branchGiven): Promise<ReviewLink | null> {
      const target = await reviewVerdict(cwd, branchGiven).catch(() => null);
      if (target && "no" in target && target.snapshotFailed)
        throw new ReviewSnapshotError(target.no);
      if (!target || "no" in target) return null;
      const { info, branch } = target;
      loadConfig(info.mainRoot);
      const daemon = await ensureDaemon(info.mainRoot);
      const origin = keeperOrigin(daemon);
      const keeper = keeperOf(daemon);
      const started = await keeper.pairs
        .create({ branch, mode: "reuse" })
        .catch((e: Error & { code?: string }) => {
          // The keeper's refusal carries a code (`SnapshotFailedError`): the one reason a hook says out loud.
          throw e.code === SNAPSHOT_FAILED ? new ReviewSnapshotError(e.message) : e;
        });
      // The limit is the person's question, asked in the portal; an agent's hook never stops pairs.
      if (started.state === "limit") {
        throw new ReviewLimitError(
          `${started.error} Branches: ${origin}/`,
          started.live,
          started.oldest.branch,
          `${origin}/`,
        );
      }
      const { pair } = started;
      if (session) {
        await keeper.sessions.put({ ...session, dir: target.dir ?? info.currentRoot, branch });
      }
      const query = session ? `?session=${encodeURIComponent(session.id)}` : "";
      return {
        branch,
        tip: pair.sides.branch.sha,
        url: `${origin}/review/${encodeURIComponent(branch)}${query}`,
        portal: `${origin}/pair/${branchHash(branch)}/compare`,
      };
    },

    async status(cwd, branchGiven): Promise<ReviewStatus | null> {
      const info = await repoInfo(cwd).catch(() => null);
      const branch = branchGiven ?? info?.currentBranch;
      if (!info || !branch) return null;
      const store = new ReviewStore({
        root: info.mainRoot,
        branch,
        readBranchFile: () => stateAtTip(info.mainRoot, branch),
      });
      // The review as the person has it (draft, else the branch's file), with what the agent has
      // answered since, the copy in the checkout included — joined here, not saved: a status
      // writes nothing.
      let review = await store.load();
      const checkout = (await worktrees(info.mainRoot)).find((w) => w.branch === branch);
      const { tip, copy } = await branchReviewNow(info.mainRoot, branch, checkout);
      for (const theirs of [tip, copy]) if (theirs) review = mergeReviews(review, theirs);
      if (!review.rounds.length && !review.items.length) return null;
      // «ready to merge» only for a round compared and opened — what a merge asks too;
      // And only of the code a merge would take — else the word of its refusal.
      return reviewStatus(branch, review, await mergeOutlook(info.mainRoot, branch, review));
    },

    async root(cwd) {
      return (await repoInfo(cwd)).currentRoot;
    },

    async stateDir(cwd, agent) {
      const info = await repoInfo(cwd);
      // The first file of the state folder may be the adapter's: .gitignore keeps it out of commits.
      ensureTwinforkDir(info.mainRoot);
      const dir = join(stateDir(info.mainRoot, "adapters"), agent);
      mkdirSync(dir, { recursive: true });
      return dir;
    },

    async connect(cwd, session) {
      const at = await agentBranch(cwd).catch(() => null);
      if (!at) return;
      const daemon = await ensureDaemon(at.info.mainRoot);
      await keeperOf(daemon).sessions.put({
        ...session,
        dir: at.info.currentRoot,
        branch: at.branch,
      });
    },

    async disconnect(cwd, sessionId) {
      const info = await repoInfo(cwd).catch(() => null);
      const daemon = info && readDaemon(info.mainRoot);
      if (daemon) await keeperOf(daemon).sessions.end(sessionId);
    },

    async guide(cwd) {
      const info = await repoInfo(cwd).catch(() => null);
      return info && existsSync(configPath(info.mainRoot)) ? AGENTS_BLOCK : null;
    },
  };
}
