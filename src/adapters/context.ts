// What adapters get from the core (src/adapters/types.ts), on top of the same calls as the CLI:
// the pair keeper is started when needed, the review is read from its draft or the branch.

import { existsSync, mkdirSync, realpathSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { startOf } from "../branch-start.js";
import { folderNow, shownSince } from "../chat-work.js";
import { atSignIn } from "../compare/answering.js";
import { loadConfig, projectReasonsOn } from "../config/load.js";
import { reasonsOn } from "../config/schema.js";
import { ensureDaemon, keeperOf, keeperOrigin, keeperToTell } from "../daemon.js";
import { whereOpen } from "../git/branches.js";
import {
  branchTip,
  codeMoved,
  commitsAhead,
  commitsBetween,
  fileAt,
  fullMainRef,
  isAncestor,
  localName,
  mainRef,
  notLocalBranch,
  type RepoInfo,
  repoInfo,
  worktrees,
} from "../git/index.js";
import { mainRootByFiles } from "../git/main-root.js";
import { SNAPSHOT_FAILED, snapshotFailed, snapshotOf } from "../git/snapshot.js";
import { earlierWork } from "../new-branch.js";
import { readAgentReasons } from "../reasons/agent.js";
import { fragmentsOf } from "../reasons/fragments.js";
import { toldOf } from "../reasons/telling.js";
import { workDiff } from "../reasons/work.js";
import { branchReviewNow, stateAtTip } from "../review/branch-review.js";
import type { Told } from "../review/changes.js";
import { conflictRefusal, earlierRefusal } from "../review/merge.js";
import { readMergeNews } from "../review/merge-news.js";
import { holdWord, readiness } from "../review/readiness.js";
import { reviewedCodeRefusal } from "../review/reviewed-code.js";
import { ReviewStore } from "../review/store.js";
import { branchCommentsOwed, unansweredKinds } from "../review/thread.js";
import type { Readiness, ReviewFile } from "../review/types.js";
import { adapterStateDir, branchHash, configPath, loadPairs, readDaemon } from "../state.js";
import { NO_COMMITS } from "../text/entry-words.js";
import { reviewAddress } from "../text/review-address.js";
import { MERGE_HOLD } from "../text/review-words.js";
import { AGENT_REASONS, OWN_FILES } from "../twinfork-files.js";
import { opensRounds } from "../types.js";
import { agentsBlock } from "./agents-block.js";
import { sessionProcess } from "./session-process.js";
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
  told: Told | null,
): Promise<Pick<ReviewStatus, "ready" | "held">> {
  const own = outlookOf(readiness(review, told));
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
    // A ready review whose branch stands on another one, or whose merge would conflict with main, says so — the merge's own rules.
    (ready && main
      ? ((await earlierRefusal(root, branch, tip, main)) ??
        (await conflictRefusal(root, main, tip, OWN_FILES)))
      : null);
  if (!no) return own;
  const held = MERGE_HOLD[no.code];
  return held ? { ready: false, held } : { ready: false };
}

/** The branch of `cwd`, main or not, when the repository is reviewed in Twinfork. */
async function reviewedBranch(cwd: string) {
  const info = await repoInfo(cwd);
  const branch = info.currentBranch;
  if (!branch || !existsSync(configPath(info.mainRoot))) return null;
  const main = await mainRef(info.mainRoot);
  return { info, branch, onMain: branch === localName(main) };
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
  if (info instanceof Error) return { no: info.message };
  if (!existsSync(configPath(info.mainRoot))) {
    return {
      no: `${info.name} has no ${configPath(info.mainRoot)} — Twinfork has not been set up for it; the first run of \`npx twinfork\` writes it`,
    };
  }
  const main = await mainRef(info.mainRoot).catch((e: Error) => e);
  if (main instanceof Error) {
    if (main.message === NO_COMMITS) return { no: NO_COMMITS };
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
  const fullMain = await fullMainRef(info.mainRoot);
  const start = await startOf(info.mainRoot, branch, `refs/heads/${branch}`, fullMain);
  // Begun on another branch's work, its first commit may be Twinfork's own (`beginBranch`): code alone is something to compare.
  const ahead = start
    ? (await commitsBetween(info.mainRoot, `refs/heads/${branch}`, [start.sha], 1)).count
    : await commitsAhead(info.mainRoot, fullMain, branch);
  // No commits ahead: the snapshot is the whole review. Failing, it is not «nothing to compare» — the work is there.
  const snap = ahead || !open ? undefined : await snapshotOf(open).catch((e: Error) => e);
  if (snap instanceof Error)
    return { no: snapshotFailed(open ?? cwd, snap.message), snapshotFailed: true };
  if (!ahead && !snap) {
    return {
      no: `“${branch}” has no commits over ${start?.from ?? main} and no uncommitted work — commit something on it first, the review compares what the branch changed`,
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
 * readiness alone. `told` — what the branch is told as: the decisions are its changes then. The words are status-text.ts's.
 */
export function reviewStatus(
  branch: string,
  review: ReviewFile,
  outlook?: Pick<ReviewStatus, "ready" | "held">,
  told: Told | null = null,
): ReviewStatus {
  const r = readiness(review, told);
  const kinds = review.items.map(unansweredKinds);
  const comments = kinds.reduce((n, k) => n + k.remarks, 0) + branchCommentsOwed(review);
  const objections = kinds.reduce((n, k) => n + k.objections, 0);
  const { accepted, total, toShow, toAccept, toRead } = r.decisions;
  return {
    branch,
    ...{ accepted, total, toShow, toAccept, toRead },
    waiting: comments + objections,
    comments,
    objections,
    recheck: r.decisions.recheck,
    ...(outlook ?? outlookOf(r)),
  };
}

/** The branch has a review, and the person has not stopped it: only such a one do the hooks go on with. */
const reviewGoesOn = (mainRoot: string, branch: string | null | undefined): boolean =>
  loadPairs(mainRoot).some((p) => p.branch === branch && opensRounds(p));

export function adapterContext(): AdapterContext {
  return {
    async ensureReview(cwd, session, branchGiven): Promise<ReviewLink | null> {
      const target = await reviewVerdict(cwd, branchGiven).catch(() => null);
      if (target && "no" in target && target.snapshotFailed)
        throw new ReviewSnapshotError(target.no);
      if (!target || "no" in target) return null;
      const { info, branch } = target;
      const config = loadConfig(info.mainRoot);
      const daemon = await ensureDaemon(info.mainRoot);
      const origin = keeperOrigin(daemon);
      const keeper = keeperOf(daemon);
      const started = await keeper.pairs
        // A stop and the address asked for are no word of the person: what they look at is not taken from under them.
        .create({ branch, mode: "reuse", keep: true })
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
      const { pair, waiting } = started;
      if (session) {
        await keeper.sessions.put({ ...session, dir: target.dir ?? info.currentRoot, branch });
      }
      const query = session ? `?session=${encodeURIComponent(session.id)}` : "";
      return {
        branch,
        tip: waiting ?? pair.sides.branch.sha,
        ...(waiting ? { waiting: true } : {}),
        url: `${reviewAddress(origin, branch)}${query}`,
        portal: `${origin}/pair/${branchHash(branch)}/compare`,
        reasons: reasonsOn(config),
        signIn: atSignIn(pair, config.login),
      };
    },

    async followReview(cwd, session) {
      const { mainRoot, currentBranch } = await repoInfo(cwd);
      return reviewGoesOn(mainRoot, currentBranch) ? await this.ensureReview(cwd, session) : null;
    },

    async reviewOpen(cwd, branches) {
      const root = mainRootByFiles(cwd) ?? (await repoInfo(cwd)).mainRoot;
      const open = loadPairs(root).filter((p) => branches.includes(p.branch) && opensRounds(p));
      if (open.some((p) => p.liveness !== "merged" && p.liveness !== "branch-gone")) return true;
      if (!open.length) return false;
      const { currentBranch } = await repoInfo(cwd);
      return open.some((p) => p.branch === currentBranch);
    },

    async branch(cwd) {
      return (await repoInfo(cwd)).currentBranch ?? null;
    },

    async folder(cwd) {
      return await folderNow((await repoInfo(cwd)).currentRoot);
    },

    async showable(cwd, start) {
      const now = await folderNow((await repoInfo(cwd)).currentRoot);
      const files = await shownSince(start, now);
      const at = files.length ? await reviewedBranch(cwd) : null;
      return { files: at ? files : [], now, ...(at?.onMain ? { onMain: at.branch } : {}) };
    },

    async earlierWork(cwd) {
      const at = await reviewedBranch(cwd);
      if (!at || at.onMain) return null;
      const work = await earlierWork(at.info.mainRoot, at.branch, at.info.currentRoot);
      if (!work) return null;
      const counts = await this.status(cwd).catch(() => null);
      return counts
        ? { ...work, accepted: { accepted: counts.accepted, total: counts.total } }
        : work;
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
      await store.load();
      const checkout = (await worktrees(info.mainRoot)).find((w) => w.branch === branch);
      const { tip, copy, unreadable } = await branchReviewNow(info.mainRoot, branch, checkout);
      const review = store.withCopies([tip, copy].filter((c) => c !== null));
      if (!review.rounds.length && !review.items.length) return null;
      // «ready to merge» only for a round compared and opened — what a merge asks too;
      // And only of the code a merge would take — else the word of its refusal.
      const pair = loadPairs(info.mainRoot).find((p) => p.branch === branch);
      const told = pair ? toldOf(info.mainRoot, pair) : null;
      const outlook = await mergeOutlook(info.mainRoot, branch, review, told);
      return {
        ...reviewStatus(branch, review, outlook, told),
        ...(unreadable ? { agentFileUnreadable: unreadable } : {}),
      };
    },

    async root(cwd) {
      return (await repoInfo(cwd)).currentRoot;
    },

    async merges(cwd) {
      const { mainRoot, currentRoot } = await repoInfo(cwd);
      return {
        last: (branch) => readMergeNews(mainRoot, branch),
        folderBranch: () =>
          repoInfo(currentRoot).then(
            (now) => now.currentBranch ?? null,
            () => null,
          ),
      };
    },

    async codeMoved(cwd, from, to) {
      return codeMoved((await repoInfo(cwd)).mainRoot, from, to);
    },

    async partsWithoutWay(cwd) {
      const { mainRoot, currentRoot, currentBranch: branch } = await repoInfo(cwd);
      if (!branch || !projectReasonsOn(mainRoot)) return [];
      const text = await readFile(join(currentRoot, AGENT_REASONS), "utf8").catch(() => "");
      if (!text) return [];
      // The review's own reading, from the commit it compares with: the check the agent is sent to says the same.
      const base = loadPairs(mainRoot).find((p) => p.branch === branch)?.sides.base?.sha;
      if (!base) return [];
      const { diff, head } = await workDiff(currentRoot, base);
      const before = await fileAt(currentRoot, base, AGENT_REASONS);
      const read = readAgentReasons(text, fragmentsOf(diff), { branch, base, head }, before);
      return read.ok ? read.unled : [];
    },

    async stateDir(cwd, agent) {
      // Asked by every hook of every chat: the files of git say it without running git.
      const found = mainRootByFiles(cwd);
      const root = found ? realpathSync(found) : (await repoInfo(cwd)).mainRoot;
      if (!existsSync(configPath(root)))
        throw new Error(`Twinfork is not set up in ${root}: run \`npx twinfork\` there`);
      const dir = adapterStateDir(root, agent);
      mkdirSync(dir, { recursive: true });
      return dir;
    },

    async connect(cwd, session) {
      const at = await reviewedBranch(cwd).catch(() => null);
      if (!at || at.onMain || !reviewGoesOn(at.info.mainRoot, at.branch)) return;
      const daemon = await ensureDaemon(at.info.mainRoot);
      await keeperOf(daemon).sessions.put({
        ...session,
        dir: at.info.currentRoot,
        branch: at.branch,
      });
    },

    async turn(cwd, session, state, waits = false) {
      // When it was so is when this process began: the hooks of a turn's two ends may reach the keeper out of order.
      const at = Date.now() - process.uptime() * 1000;
      try {
        const root = mainRootByFiles(cwd);
        const daemon = root && existsSync(configPath(root)) ? readDaemon(root) : undefined;
        if (!daemon) return;
        const { sessions } = keeperToTell(daemon);
        if (state === "ended")
          return void (await sessions.turn(session.id, state, at, null, waits));
        if (state === "goes-on")
          return void (await sessions.turn(session.id, state, at, sessionProcess()));
        const here = await reviewedBranch(cwd);
        // On main, or on no branch, the session works on no review: a turn it left on one is over. It has not stopped, though:
        // it works from here, and may do so on its branch, in another folder.
        if (!here || here.onMain)
          return void (await sessions.turn(session.id, "ended", at, sessionProcess(), true));
        // The keeper may not know it: started anew since, or the session changed branches.
        await sessions.put({ ...session, dir: here.info.currentRoot, branch: here.branch });
        await sessions.turn(session.id, state, at, sessionProcess());
      } catch {
        // a keeper gone, or one that does not answer: the turn goes unsaid
      }
    },

    async disconnect(cwd, sessionId) {
      const info = await repoInfo(cwd).catch(() => null);
      const daemon = info && readDaemon(info.mainRoot);
      if (daemon) await keeperOf(daemon).sessions.end(sessionId);
    },

    async guide(cwd) {
      const info = await repoInfo(cwd).catch(() => null);
      if (!info || !existsSync(configPath(info.mainRoot))) return null;
      return agentsBlock({ reasons: projectReasonsOn(info.mainRoot) });
    },
  };
}
