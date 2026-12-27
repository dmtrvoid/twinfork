// The reviews of all pairs, kept by the pair keeper: one store per branch (its draft in the main
// checkout), what goes back to the agent («Send back to agent»: feedback.md, state.json and the
// person's scenarios, one commit into the branch), and the branch's end — Merge or Discard.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { agentRev } from "../agent-files.js";
import { archiveBranchState } from "../branch-state.js";
import { codeChanges, fileAt, localName, mainRef, resolveSha, worktrees } from "../git/index.js";
import { HttpError } from "../http-error.js";
import type { ScenarioDirs } from "../scenarios/dirs.js";
import { ScenarioStore } from "../scenarios/store.js";
import { type SummaryPreview, summarize, summaryPreview } from "../summary/summary.js";
import { untoldPieces } from "../text/hold-words.js";
import { READ } from "../text/pile-words.js";
import {
  BRANCH_NOTES,
  COMMIT_WORK,
  DISCARD_WORD,
  EARLIER,
  MERGE_REFUSAL,
  type MergeRefusalWords,
  mergeRefusals,
  NOT_COMPARED,
  OBJECTION,
  OWN_LIST,
  QUIET,
  RECHECK,
  REFACTORING,
  resultCommitted,
  SUMMARY_WORD,
} from "../text/review-words.js";
import { UNSHOWN } from "../text/unshown-words.js";
import {
  FEEDBACK_PATH,
  INTENT_PATH,
  INTENT_TEMPLATE_V1,
  OWN_FILES,
  STATE_PATH,
} from "../twinfork-files.js";
import { type ArchivedReview, archiveReview } from "./archive.js";

/** The main folder's intent note; null when there is none or it is the empty template an older `init` left. */
function mainIntent(file: string): string | null {
  if (!existsSync(file)) return null;
  const text = readFileSync(file, "utf8");
  return text === INTENT_TEMPLATE_V1 ? null : text;
}

import { dbDownTimes, dbLife, type Pair } from "../types.js";
import { branchReviewNow, readBranchReview, stateAtTip } from "./branch-review.js";
import { checkedAccept } from "./by-eye.js";
import type { Told } from "./changes.js";
import { type CommitFiles, commitToBranch } from "./commit.js";
import {
  feedbackSubject,
  leftWords,
  mergeSubject,
  resultSubject,
  workMessage,
} from "./commit-words.js";
import { commitWork, leftOut } from "./commit-work.js";
import { codeChangesOf, notCheckedOf } from "./counting.js";
import { type FeedbackContext, renderFeedback, TASKS } from "./feedback.js";
import { mainChangesOf } from "./main-changes.js";
import {
  type DiscardResult,
  deleteBranch,
  discardRefusal,
  earlierRefusal,
  type MergeRefused,
  type MergeResult,
  mergeBranch,
  mergeRefusal,
  refuse,
  restoreBranch,
} from "./merge.js";
import { writeMergeNews } from "./merge-news.js";
import { toBranch } from "./notes.js";
import { heldNames, readiness } from "./readiness.js";
import { takeBackByItself } from "./refactoring.js";
import { reviewedCodeRefusal } from "./reviewed-code.js";
import { ReviewStore } from "./store.js";
import { isTask } from "./subject.js";
import { branchCommentsOwed, unanswered } from "./thread.js";
import type { DecisionCount, Readiness, ReviewFile, UncommittedWork } from "./types.js";
import { checkedByTick } from "./unshown-rows.js";

/** What «Send back to agent» asks for besides the comments: main taken into the branch, the reviewed work committed. */
export interface ReturnAsk {
  updateFromMain?: boolean;
  commit?: boolean;
}

export interface ReviewsDeps {
  /** Main checkout of the reviewed repo. */
  root: string;
  scenarioDirs(pair: Pair): ScenarioDirs;
  /** What the branch is told as now (reasons/telling.ts); null — nobody told it. */
  told(pair: Pair): Told | null;
  /** Does a session of the agent wait on the branch right now: a merge reaches it. Not given — nobody is known to. */
  agentWaits?(pair: Pair): boolean;
  /** Remove the pair (processes, data, worktrees) after a discard. */
  removePair(hash: string): Promise<void>;
}

/**
 * Why a merge is refused: what is not accepted — to show, or the block to accept —, the open objections to Effects, the accepted
 * items the going round `round` has not seen, what cannot be shown and is not read.
 */
export function notReady(r: Readiness, round: number): string {
  const { total, accepted, earlier, recheck, toShow, toAccept, toRead } = r.decisions;
  const left = total - accepted;
  // The person's comment on what is only read: no decision of the count, and it holds the merge all the same.
  const reads = new Set(r.reads.map((x) => x.id));
  const said = r.told
    ? r.told.commented.filter((x) => x.pile === "read").length
    : r.open.filter((id) => reads.has(id)).length;
  const toLook = r.files.byWait["cannot-see"];
  const notChecked = notCheckedOf(r.files.byWait);
  // The files of «Code changed» and those seen by their route whose edit may not have run.
  // The files with lines no item shows are said by their lines, as the head says them.
  const code = codeChangesOf(r.files.byWait) - r.files.byWait.unshown;
  const lines = r.files.unshownLines;
  const parts = [
    ...(left ? [`${left} of ${total} not accepted`] : []),
    ...leftWords({ toShow, toAccept }),
    ...(earlier ? [EARLIER.count(earlier)] : []),
    ...(code ? [REFACTORING.head(code)] : []),
    ...(lines ? [UNSHOWN.head(lines)] : []),
    ...(r.files.partPages ? [QUIET.pagesToLook(r.files.partPages)] : []),
    ...(toLook ? [QUIET.toLook(toLook)] : []),
    ...(notChecked ? [QUIET.notChecked(notChecked)] : []),
    ...(r.objections || (!r.told && !left && !recheck && !r.notes && !toRead && !said)
      ? [OBJECTION.count(r.objections)]
      : []),
    ...(recheck ? [RECHECK.refusal(recheck, round)] : []),
    // A comment on the whole branch this round waits for the agent's commit.
    ...(r.notes ? [BRANCH_NOTES.held(r.notes, r.onChanges)] : []),
    // A word of the person's on Twinfork's own list, under the changes.
    ...(r.told && r.open.length ? [OWN_LIST.held(r.open.length)] : []),
    ...(r.told?.untold.length
      ? [`${untoldPieces(r.told.untold.length)}: ${r.told.untold.join(", ")}`]
      : []),
    ...(said && !r.notes ? [READ.waits(said)] : []),
    ...(toRead ? [`${leftWords({ toRead })}: ${heldNames(r, "unread").join(", ")}`] : []),
  ];
  return left ? parts.join(" · ") : `Not ready: ${parts.join(" · ")}`;
}

/** The refusal of places the screen cannot prove: why, then each place a line — «  src/a.ts · line 52 · Not provable here · touch in Safari». */
export function unprovenRefusal(r: Pick<Readiness, "unproven">, where: string | null): string {
  const places = r.unproven.flatMap((f) =>
    f.rows.map(
      (row) =>
        `  ${UNSHOWN.place(f.path, row.line, row.end)}${row.beyond ? ` · ${UNSHOWN.beyondTag(row.beyond)}` : ""}`,
    ),
  );
  return [UNSHOWN.refusal(places.length, where), ...places].join("\n");
}

/** The branch's review file about to be written over, if it is this branch's; one that does not read is kept as a copy first. */
function overwritten(store: ReviewStore, branch: string, text: string | null): ReviewFile | null {
  if (text === null) return null;
  const read = readBranchReview(text, branch);
  if (read.kind === "broken") store.keepUnread(text);
  return read.kind === "mine" ? read.review : null;
}

/** A refusal of the review's own rules as the route answers it: a 409, its code next to the words. */
const refused = (no: MergeRefused) => new HttpError(409, no.reason, no.code);

export class Reviews {
  private stores = new Map<string, Promise<ReviewStore>>();
  /** By branch, the files the agent was last asked to commit: others left out are another question. */
  private askedToCommit = new Map<string, string>();

  constructor(private deps: ReviewsDeps) {}

  /**
   * The store of the pair's branch, loaded once — with the agent's answers that came while no
   * keeper was there to take them. A review opened late catches up with the pair: the round of its
   * commit, stamped if the pair is up. From then on rounds move only by the round's commands
   * (`startRound`, `markUp`; src/round/round.ts decides when).
   */
  storeOf(pair: Pair): Promise<ReviewStore> {
    return this.checked(pair, this.open(pair, false));
  }

  /**
   * The store for a read (a GET of the portal): the same store, but if this read is what opens it, the catch-up is not
   * written — it is saved with the review's next change (a GET without the token writes no draft).
   */
  look(pair: Pair): Promise<ReviewStore> {
    return this.checked(pair, this.open(pair, true));
  }

  /**
   * A store handed out is first made sure of its draft on disk (`ReviewStore.restoreIfGone`) — if it is still the
   * one the keeper holds: a store `clean` or `discard` let go of while this waited is not written back.
   */
  private async checked(pair: Pair, opened: Promise<ReviewStore>): Promise<ReviewStore> {
    const store = await opened;
    if (this.stores.get(pair.branch) === opened) store.restoreIfGone();
    return store;
  }

  /**
   * The keeper's look at its reviews' drafts — one that was on disk and is gone (`git clean -fdx` while the keeper
   * lives) is written back from memory. A store `clean` or `discard` has let go of is not looked at: the end the person
   * chose is not undone.
   */
  async restoreGone(): Promise<void> {
    for (const [branch, p] of [...this.stores]) {
      const store = await p.catch(() => undefined);
      if (store && this.stores.get(branch) === p) store.restoreIfGone();
    }
  }

  private open(pair: Pair, quiet: boolean): Promise<ReviewStore> {
    let p = this.stores.get(pair.branch);
    if (!p) {
      p = (async () => {
        const store = new ReviewStore({
          root: this.deps.root,
          branch: pair.branch,
          readBranchFile: () => stateAtTip(this.deps.root, pair.branch),
        });
        await store.load();
        const catchUp = async () => {
          await this.absorbInto(store, pair.branch);
          // No setting accepts code by itself — what one did goes back.
          takeBackByItself(store);
          store.startRound(pair.sides.base.sha, pair.sides.branch.sha);
          if (pair.status === "ready") store.markUp(pair.sides.branch.sha);
          store.dbFilled(dbLife(pair));
          store.dbRevived(dbDownTimes(pair));
        };
        await (quiet ? store.unsaved(catchUp) : catchUp());
        return store;
      })();
      this.stores.set(pair.branch, p);
      // A load that failed is no review: the next ask tries again, not the same refusal until the
      // keeper restarts.
      const failed = p;
      p.catch(() => {
        if (this.stores.get(pair.branch) === failed) this.stores.delete(pair.branch);
      });
    }
    return p;
  }

  /** The store of the pair's branch if a review of it was opened; a review nobody opened has no rounds. */
  private opened(pair: Pair): Promise<ReviewStore> | undefined {
    return this.stores.get(pair.branch);
  }

  /** The pair is on a new commit: the review goes to a round of it. */
  async startRound(pair: Pair): Promise<void> {
    (await this.opened(pair))?.startRound(pair.sides.base.sha, pair.sides.branch.sha);
  }

  /**
   * The pair came up on its commit: the round of that commit is what the person reviews and what
   * a merge may take — once it is checked (review/checked.ts). A pair nobody has opened gets no round.
   */
  async markUp(pair: Pair): Promise<void> {
    (await this.opened(pair))?.markUp(pair.sides.branch.sha);
  }

  /** The pair changed: if its databases got their data anew, the old clicks' items go. */
  async dbFilled(pair: Pair): Promise<void> {
    (await this.opened(pair))?.dbFilled(dbLife(pair));
  }

  /**
   * The pair changed — a version's Postgres that was down is up again: what the screen found while it
   * was down goes (`ReviewStore.dbRevived`). A review nobody opened has nothing found; it applies this when it opens.
   */
  async dbRevived(pair: Pair): Promise<void> {
    (await this.opened(pair))?.dbRevived(dbDownTimes(pair));
  }

  /**
   * The agent's answers: `.twinfork/state.json` at the branch tip and, where the branch is
   * checked out, the uncommitted copy too (`twinfork reply` writes it before the commit).
   */
  async absorbAgent(pair: Pair): Promise<void> {
    await this.absorbInto(await this.storeOf(pair), pair.branch);
  }

  private async absorbInto(store: ReviewStore, branch: string): Promise<void> {
    const checkout = (await worktrees(this.deps.root)).find((w) => w.branch === branch);
    const { tip, copy, unreadable } = await branchReviewNow(this.deps.root, branch, checkout);
    store.absorb(...[tip, copy].filter((c) => c !== null));
    store.noteAgentFile(unreadable);
  }

  /** `.twinfork/intent.md` of the branch, else of the main checkout (not the template an older `init` left there). */
  private async intent(pair: Pair): Promise<string | null> {
    const file = join(this.deps.root, INTENT_PATH);
    const at = agentRev(this.deps.root, pair, INTENT_PATH);
    return (await fileAt(this.deps.root, at, INTENT_PATH)) ?? mainIntent(file);
  }

  /** What «Summary» would send, without sending it (nothing leaves the machine here, nothing is written). */
  async summaryPreview(pair: Pair): Promise<SummaryPreview> {
    const store = await this.look(pair);
    return summaryPreview(await this.intent(pair), store.get());
  }

  /**
   * «Summary» over what the review saw (src/summary). `shown` is the hash of the text the person
   * looked at: the text is built once more, and if the review moved on since, nothing is sent (409).
   */
  async summary(pair: Pair, shown: string): Promise<{ text: string }> {
    const store = await this.storeOf(pair);
    const intent = await this.intent(pair);
    const preview = summaryPreview(intent, store.get());
    if (preview.hash !== shown) {
      throw new HttpError(409, SUMMARY_WORD.changed);
    }
    try {
      return { text: await summarize(preview.text) };
    } catch (e) {
      throw new HttpError(503, `Summary unavailable: ${(e as Error).message}`);
    }
  }

  /**
   * «Send back to agent»: one commit into the branch with what the agent needs; `updateFromMain` —
   * «Ask the agent to update from main»: `feedback.md` asks it to take main in.
   */
  async returnWork(pair: Pair, opts: ReturnAsk = {}): Promise<{ sha: string }> {
    await this.absorbAgent(pair);
    const store = await this.storeOf(pair);
    const scenarioStore = new ScenarioStore(this.deps.scenarioDirs(pair));
    const { scenarios, files } = scenarioStore.forBranch();
    const intent = await this.intent(pair);
    const round = store.round();
    const told = this.deps.told(pair);
    const ctx: FeedbackContext = {
      intent,
      base: pair.sides.base.sha,
      ...(pair.start ? { begunOn: pair.start.from } : {}),
      branch: pair.sides.branch.sha,
      scenarios,
      told,
    };
    const update = opts.updateFromMain ? { update: await this.mainNow(pair) } : {};
    const left = opts.commit ? (await this.leftOut(pair)).files : [];
    // A conflict the last merge met says what main changed in those files since the base.
    const conflict = store.get().conflict;
    const mainChanges = conflict
      ? await mainChangesOf(this.deps.root, ctx.base, conflict.sha, conflict.files)
      : undefined;
    // The agent may have answered since `absorbAgent`: the state file is written as it is on disk
    // at that moment, joined with the review, and the files that say what is open are rendered
    // from the review after that (keys run in order, the state first).
    let said = { round, at: store.clock() };
    const out: CommitFiles = {
      [STATE_PATH]: (current) => {
        said = { round: store.round(), at: store.clock() };
        const theirs = overwritten(store, pair.branch, current);
        if (theirs) store.absorb(theirs);
        return `${JSON.stringify(toBranch(store.get(), said), null, 2)}\n`;
      },
      [FEEDBACK_PATH]: () =>
        renderFeedback(store.get(), {
          ...ctx,
          ...update,
          ...(left.length ? { commit: left } : {}),
          ...(mainChanges ? { mainChanges } : {}),
          acceptsUnreadable: store.draftUnreadable,
        }),
      ...files,
    };
    // The imported tasks as they stand now — `tasks.md` is not left
    // listing what the agent has done since the import.
    if (store.get().items.some((i) => isTask(i.subject))) {
      out[TASKS.path] = () => renderFeedback(store.get(), ctx, TASKS);
    }
    const r = readiness(store.get(), told);
    const done = await commitToBranch(
      this.deps.root,
      pair.branch,
      out,
      feedbackSubject(round, r.decisions),
    );
    // The branch has the recordings now and is their only source: the local copies go,
    // and only after the commit — a failed one leaves them where they were.
    // Only the commit was asked for: no comment went out, and the commit of what was seen opens no round to answer them in.
    const now = store.get();
    const owes = now.items.some((i) => unanswered(i) > 0) || branchCommentsOwed(now) > 0;
    if (!left.length || owes) store.returned(said.round, said.at);
    if (left.length) this.askedToCommit.set(pair.branch, left.join("\0"));
    scenarioStore.releaseSent(files);
    return { sha: done.sha };
  }

  /** The files of the snapshot on screen the branch does not have (commit-work.ts); none — the review shows a commit. */
  private async leftOut(pair: Pair): Promise<{ tip: string; files: string[] }> {
    const tip = await resolveSha(this.deps.root, `refs/heads/${pair.branch}`);
    const at = pair.sides.branch.sha;
    return { tip, files: pair.snapshot ? await leftOut(this.deps.root, at, tip) : [] };
  }

  /** What stands between the review and its merge when its work is not committed; null — nothing of it is left out. */
  async uncommitted(pair: Pair): Promise<UncommittedWork | null> {
    const { tip, files } = await this.leftOut(pair);
    if (!files.length) return null;
    const own = await codeChanges(this.deps.root, pair.sides.base.sha, tip);
    const askedFor = this.askedToCommit.get(pair.branch)?.split("\0");
    const ofAsked = askedFor !== undefined && files.every((f) => askedFor.includes(f));
    const asked = ofAsked && askedFor.length === files.length;
    return {
      of: pair.sides.branch.sha,
      tip,
      files,
      rest: own.length > 0,
      message: workMessage(pair.branch, this.deps.told(pair), await this.intent(pair)),
      ...(asked ? { asked } : ofAsked ? { leftOut: true as const } : {}),
    };
  }

  /**
   * «Commit it myself»: the work the review shows goes into the branch as one commit. `of` — the snapshot the person's dialog
   * named; the review on another one by now — refused, nothing is committed.
   */
  async commitWork(pair: Pair, of: string, message: string): Promise<{ sha: string }> {
    if (!pair.snapshot || pair.sides.branch.sha !== of)
      throw new HttpError(409, COMMIT_WORK.movedOn, "new-commit");
    return { sha: await commitWork(this.deps.root, pair.branch, of, message) };
  }

  /** Main as it is now, with what the keeper last found it holds that the branch does not. */
  private async mainNow(pair: Pair): Promise<NonNullable<FeedbackContext["update"]>> {
    const main = await mainRef(this.deps.root);
    const sha = await resolveSha(this.deps.root, main);
    const seen = pair.behind?.main;
    const known = seen?.tip === sha ? { count: seen.count, conflicts: seen.conflicts } : {};
    // Main moved before the review started — no count of the review's, but the conflict is known.
    const conflict =
      !seen && pair.behind?.conflict
        ? { conflicts: pair.behind.conflict.files, before: true as const }
        : {};
    return { main: localName(main), sha, ...conflict, ...known };
  }

  /**
   * Refuse a merge of anything but what was reviewed (review/reviewed-code.ts): a 409 with the refusal's code, so the
   * portal decides by the code, not by the words.
   */
  private async mustBeReviewedCode(
    store: ReviewStore,
    pair: Pair,
    rev: string,
    seen?: string,
    words?: MergeRefusalWords,
    without?: readonly string[],
  ): Promise<void> {
    const no = await reviewedCodeRefusal(
      this.deps.root,
      pair.branch,
      store.get().rounds,
      rev,
      pair,
      seen,
      words,
      without,
    );
    if (no) throw refused(no);
  }

  /**
   * Merge into main; not ready — only with `force`. Only the commit the review was done on goes,
   * with the final review on top: a commit of new code after the check is refused, forced or not.
   * Without `force` nothing may hold it (`Readiness.holds`, review/readiness.ts). `where` — the address of its compare screen, the refusal's next step; null — the
   * merge was asked from the review's own page, which is that screen: the refusal does not send the person to it.
   * `seen` — the branch commit the person's screen stood on when the dialog opened; code that came
   * after it is a new commit (refused, forced or not, whether the pair has come up on it or not). Both checks read the
   * commit that is merged, so a commit that comes in between them does not go either. No `seen` (the command line,
   * which has no screen) — the round that was reviewed, as before; `fromPage` — asked from the page: no `seen` is refused.
   * `without` — files of the reviewed work not committed: «Merge without them» takes the branch's commit as it is, and only
   * while exactly those are left out.
   * Every refusal carries a code and its next step, and every one the state of git can give is known before the final
   * review is committed into the branch — such a merge leaves nothing behind. What fails only after it (git could not make
   * the merge commit, a commit came in between) leaves main as it was and the review's commit in the branch: its words say so.
   */
  async merge(
    pair: Pair,
    force: boolean,
    where: string | null,
    seen?: string,
    fromPage = false,
    checked: readonly string[] = [],
    without: readonly string[] = [],
  ): Promise<MergeResult> {
    await this.absorbAgent(pair);
    const store = await this.storeOf(pair);
    const root = this.deps.root;
    const told = this.deps.told(pair);
    let rev = await resolveSha(root, `refs/heads/${pair.branch}`);
    // A dialog of the page that did not know the commit it stood on (no pair yet) cannot say what was seen: not let
    // through silently — the usual way on, close it and open it again (`seen` is known then). The command line has no screen.
    if (fromPage && seen === undefined) {
      throw refused(refuse("new-commit", MERGE_REFUSAL.newCommit(rev.slice(0, 7))));
    }
    await this.mustBeReviewedCode(store, pair, rev, seen, undefined, without);
    // The branch it began on goes first, and nothing decided here changes that: said before what is left to decide, so that no
    // `--force` is offered which would not pass.
    if (pair.start) {
      const first = await earlierRefusal(root, pair.branch, rev, await mainRef(root));
      if (first) return first;
    }
    // «I checked these N myself» of the dialog: each such file is accepted with the note «checked by the person» before
    // anything else is read — the final review committed below says it. Only files that wait on such places, and never one
    // the person has an open comment on: that is their last word on it.
    if (checked.length) {
      const { unproven } = readiness(store.get(), told);
      const waiting = new Set(
        checkedByTick(unproven, store.get().items, store.round()).map((f) => f.id),
      );
      for (const id of checked) if (waiting.has(id)) store.say(id, checkedAccept());
    }
    const r = readiness(store.get(), told);
    if (!force && r.holds.includes("not-compared")) {
      throw refused(
        refuse("not-compared", where === null ? NOT_COMPARED.here : NOT_COMPARED.refusal(where)),
      );
    }
    if (!force && r.holds.includes("unproven")) {
      throw refused(refuse("unproven", unprovenRefusal(r, where)));
    }
    if (!r.ready && !force) {
      throw refused(refuse("not-ready", MERGE_REFUSAL.notReady(notReady(r, store.round()), where)));
    }
    // Before the final review is committed to the branch: a merge that cannot happen touches nothing. The branch's
    // checkout in the middle of a merge or a rebase is `commitToBranch`'s own refusal, before it writes.
    const stuck = await mergeRefusal(root, pair.branch, OWN_FILES, rev);
    if (stuck) return this.refusedMerge(store, stuck);
    /** The commit of the final review; undefined — none was made (no items, or the branch has it already). */
    let resultCommit: string | undefined;
    if (store.get().items.length) {
      const { sha } = await commitToBranch(
        root,
        pair.branch,
        {
          [STATE_PATH]: (current) => {
            overwritten(store, pair.branch, current);
            return `${JSON.stringify(toBranch(store.get()), null, 2)}\n`;
          },
        },
        resultSubject(r.decisions),
      );
      if (sha !== rev) resultCommit = sha;
      rev = sha;
    }
    // From here on a refusal no longer means that nothing changed.
    const words = resultCommit
      ? mergeRefusals(resultCommitted(pair.branch, resultCommit))
      : MERGE_REFUSAL;
    // The final review was committed on top of whatever the tip was then: check it once more.
    await this.mustBeReviewedCode(store, pair, rev, seen, words, without);
    const result = await mergeBranch(root, pair.branch, {
      message: mergeSubject(pair.branch, r.decisions),
      drop: OWN_FILES,
      rev,
      words,
    });
    if (!result.ok)
      return this.refusedMerge(store, { ...result, ...(resultCommit ? { resultCommit } : {}) });
    const agentTold = await this.tellMerged(pair, result.sha, r.decisions);
    // The review is done with: the draft is archived under the commit that was merged, and the
    // branch (it lives on) is read from its own file, the final review.
    await store.archive(rev);
    return agentTold ? { ...result, agentTold } : result;
  }

  /**
   * The merge left as news for the sessions of the branch (merge-news.ts); true — one of them waits and hears it now. Asked
   * before the news is there: the session that hears it stops waiting. The merge is done: what fails here only goes unsaid.
   */
  private async tellMerged(pair: Pair, sha: string, d: DecisionCount): Promise<boolean> {
    try {
      const { accepted, total, toShow, toAccept, toRead } = d;
      const main = localName(await mainRef(this.deps.root));
      const waits = this.deps.agentWaits?.(pair) ?? false;
      const at = Date.now();
      writeMergeNews(this.deps.root, {
        ...{ branch: pair.branch, main, sha, at, accepted, total },
        ...{ toShow, toAccept, toRead },
      });
      return waits;
    } catch (e) {
      console.error(
        `twinfork: ${pair.branch}: the agent is not told of the merge: ${(e as Error).message}`,
      );
      return false;
    }
  }

  /** A merge refused by git: a conflict is remembered — the next «Send back to agent» says what to solve. */
  private async refusedMerge(store: ReviewStore, result: MergeRefused): Promise<MergeRefused> {
    if (result.conflicts?.length) {
      const main = await mainRef(this.deps.root);
      const sha = await resolveSha(this.deps.root, main);
      store.noteConflict({ main: localName(main), sha }, result.conflicts);
    }
    return result;
  }

  /**
   * `clean` of the branch: the pair is gone — its review goes to the archive and the keeper forgets
   * the store it held, so a review of the branch started again reads nothing of this one. Null — there was nothing to archive.
   */
  archive(pair: Pair, tip: string): ArchivedReview | null {
    this.stores.delete(pair.branch);
    return archiveReview(this.deps.root, pair.branch, tip, this.deps.told(pair));
  }

  /**
   * Delete the branch and the pair; refused while the branch is open in an agent's worktree. Nothing is left half done:
   * the branch goes first — a git refusal there leaves the pair and the review
   * as they were — then the pair; a pair that could not be removed (a step of it still runs) gets its branch back at the
   * same commit, and «again» works. The draft, the person's recordings and the branch map are archived under the
   * branch's last commit: a branch made again under the same name starts from nothing.
   */
  async discard(pair: Pair): Promise<DiscardResult> {
    const root = this.deps.root;
    const no = await discardRefusal(root, pair.branch);
    if (no) return no;
    const r = await deleteBranch(root, pair.branch);
    if (!r.ok) return r;
    try {
      await this.deps.removePair(pair.hash);
    } catch (e) {
      await restoreBranch(root, pair.branch, r.sha);
      return { ok: false, code: "pair-busy", reason: DISCARD_WORD.pairBusy((e as Error).message) };
    }
    archiveBranchState(root, pair.branch, r.sha);
    this.stores.delete(pair.branch);
    return r;
  }
}
