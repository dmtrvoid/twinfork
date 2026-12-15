// The reviews of all pairs, kept by the pair keeper: one store per branch (its draft in the main
// checkout), what goes back to the agent («Send back to agent»: feedback.md, state.json and the
// person's scenarios, one commit into the branch), and the branch's end — Merge or Discard.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { archiveBranchState } from "../branch-state.js";
import { fileAtTip, localName, mainRef, resolveSha, worktrees } from "../git/index.js";
import { HttpError } from "../http-error.js";
import type { ScenarioDirs } from "../scenarios/dirs.js";
import { ScenarioStore } from "../scenarios/store.js";
import { type SummaryPreview, summarize, summaryPreview } from "../summary/summary.js";
import { unviewedList } from "../text/hold-words.js";
import {
  BRANCH_NOTES,
  DISCARD_WORD,
  EARLIER,
  MERGE_REFUSAL,
  NOT_COMPARED,
  OBJECTION,
  QUIET,
  RECHECK,
  REFACTORING,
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
import { type CommitFiles, commitToBranch } from "./commit.js";
import { feedbackSubject, mergeSubject, resultSubject } from "./commit-words.js";
import { codeChangesOf, notCheckedOf } from "./counting.js";
import { type FeedbackContext, renderFeedback, TASKS } from "./feedback.js";
import { mainChangesOf } from "./main-changes.js";
import {
  type DiscardResult,
  deleteBranch,
  discardRefusal,
  type MergeRefused,
  type MergeResult,
  mergeBranch,
  mergeRefusal,
  refuse,
  restoreBranch,
} from "./merge.js";
import { readiness } from "./readiness.js";
import { takeBackByItself } from "./refactoring.js";
import { reviewedCodeRefusal } from "./reviewed-code.js";
import { ReviewStore } from "./store.js";
import { isTask } from "./subject.js";
import type { Readiness } from "./types.js";

export interface ReviewsDeps {
  /** Main checkout of the reviewed repo. */
  root: string;
  scenarioDirs(pair: Pair): ScenarioDirs;
  /** Remove the pair (processes, data, worktrees) after a discard. */
  removePair(hash: string): Promise<void>;
}

/**
 * Why a merge is refused: what is not accepted, the open objections to Effects and the accepted items the
 * going round `round` has not seen.
 */
export function notReady(r: Readiness, round: number): string {
  const { total, accepted, earlier, recheck } = r.decisions;
  const left = total - accepted;
  const toLook = r.files.byWait["cannot-see"];
  const notChecked = notCheckedOf(r.files.byWait);
  // The files of «Code changed» and those seen by their route whose edit may not have run.
  // The files with lines no item shows are said by their lines, as the head says them.
  const code = codeChangesOf(r.files.byWait) - r.files.byWait.unshown;
  const lines = r.files.unshownLines;
  const parts = [
    ...(left ? [`${left} of ${total} not accepted`] : []),
    ...(earlier ? [EARLIER.count(earlier)] : []),
    ...(code ? [REFACTORING.head(code)] : []),
    ...(lines ? [UNSHOWN.head(lines)] : []),
    ...(r.files.partPages ? [QUIET.pagesToLook(r.files.partPages)] : []),
    ...(toLook ? [QUIET.toLook(toLook)] : []),
    ...(notChecked ? [QUIET.notChecked(notChecked)] : []),
    ...(r.objections || (!left && !recheck && !r.notes && !r.unviewed.length)
      ? [OBJECTION.count(r.objections)]
      : []),
    ...(recheck ? [RECHECK.refusal(recheck, round)] : []),
    // A comment on the whole branch this round waits for the agent's commit.
    ...(r.notes ? [BRANCH_NOTES.held(r.notes)] : []),
    ...(r.unviewed.length ? [`${unviewedList(r.unviewed.length)} ${r.unviewed.join(", ")}`] : []),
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

/** A refusal of the review's own rules as the route answers it: a 409, its code next to the words. */
const refused = (no: MergeRefused) => new HttpError(409, no.reason, no.code);

export class Reviews {
  private stores = new Map<string, Promise<ReviewStore>>();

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
    const { tip, copy } = await branchReviewNow(this.deps.root, branch, checkout);
    for (const theirs of [tip, copy]) if (theirs) store.absorb(theirs);
  }

  /** `.twinfork/intent.md` of the branch, else of the main checkout (not the template an older `init` left there). */
  private async intent(pair: Pair): Promise<string | null> {
    const file = join(this.deps.root, INTENT_PATH);
    return (await fileAtTip(this.deps.root, pair.branch, INTENT_PATH)) ?? mainIntent(file);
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
  async returnWork(pair: Pair, opts: { updateFromMain?: boolean } = {}): Promise<{ sha: string }> {
    await this.absorbAgent(pair);
    const store = await this.storeOf(pair);
    const scenarioStore = new ScenarioStore(this.deps.scenarioDirs(pair));
    const { scenarios, files } = scenarioStore.forBranch();
    const intent = await this.intent(pair);
    const round = store.round();
    const ctx: FeedbackContext = {
      intent,
      base: pair.sides.base.sha,
      branch: pair.sides.branch.sha,
      scenarios,
    };
    const update = opts.updateFromMain ? { update: await this.mainNow(pair) } : {};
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
        const mine = current === null ? null : readBranchReview(current, pair.branch);
        if (mine?.kind === "mine") store.absorb(mine.review);
        return `${JSON.stringify(store.get(), null, 2)}\n`;
      },
      [FEEDBACK_PATH]: () =>
        renderFeedback(store.get(), {
          ...ctx,
          ...update,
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
    const r = readiness(store.get());
    const done = await commitToBranch(
      this.deps.root,
      pair.branch,
      out,
      feedbackSubject(round, r.decisions),
    );
    // The branch has the recordings now and is their only source: the local copies go,
    // and only after the commit — a failed one leaves them where they were.
    store.returned(said.round, said.at);
    scenarioStore.releaseSent(files);
    return { sha: done.sha };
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
  ): Promise<void> {
    const no = await reviewedCodeRefusal(
      this.deps.root,
      pair.branch,
      store.get().rounds,
      rev,
      pair,
      seen,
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
   * Every refusal carries a code and its next step, and every one is known before the final
   * review is committed into the branch — a refused merge leaves nothing behind: not in the branch, not in main.
   */
  async merge(
    pair: Pair,
    force: boolean,
    where: string | null,
    seen?: string,
    fromPage = false,
    checked: readonly string[] = [],
  ): Promise<MergeResult> {
    await this.absorbAgent(pair);
    const store = await this.storeOf(pair);
    const root = this.deps.root;
    let rev = await resolveSha(root, `refs/heads/${pair.branch}`);
    // A dialog of the page that did not know the commit it stood on (no pair yet) cannot say what was seen: not let
    // through silently — the usual way on, close it and open it again (`seen` is known then). The command line has no screen.
    if (fromPage && seen === undefined) {
      throw refused(refuse("new-commit", MERGE_REFUSAL.newCommit(rev.slice(0, 7))));
    }
    await this.mustBeReviewedCode(store, pair, rev, seen);
    // «I checked these N myself» of the dialog: each such file is accepted with the note «checked by the person» before
    // anything else is read — the final review committed below says it. Only files that wait on such places.
    if (checked.length) {
      const waiting = new Set(readiness(store.get()).unproven.map((f) => f.id));
      for (const id of checked) if (waiting.has(id)) store.say(id, checkedAccept());
    }
    const r = readiness(store.get());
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
    if (store.get().items.length) {
      rev = (
        await commitToBranch(
          root,
          pair.branch,
          { [STATE_PATH]: `${JSON.stringify(store.get(), null, 2)}\n` },
          resultSubject(r.decisions),
        )
      ).sha;
    }
    // The final review was committed on top of whatever the tip was then: check it once more.
    await this.mustBeReviewedCode(store, pair, rev, seen);
    const result = await mergeBranch(root, pair.branch, {
      message: mergeSubject(pair.branch, r.decisions),
      drop: OWN_FILES,
      rev,
    });
    if (!result.ok) return this.refusedMerge(store, result);
    // The review is done with: the draft is archived under the commit that was merged, and the
    // branch (it lives on) is read from its own file, the final review.
    await store.archive(rev);
    return result;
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
    return archiveReview(this.deps.root, pair.branch, tip);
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
