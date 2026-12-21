// The review of one branch, kept by the pair keeper. Between returns it lives as a draft in
// the main checkout (`.twinfork/state/reviews/<folder of the branch>.json`, written on every change); the
// branch's own `.twinfork/state.json` is where the agent's replies arrive and where the keeper
// puts the draft when the branch goes back to work. `absorb` joins the two.
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import {
  adoptLegacyDraft,
  archiveDraft,
  draftLost,
  draftPath,
  noteDraft,
} from "../branch-state.js";
import { portable } from "../compare/list.js";
import { writeAtomic } from "../fs-atomic.js";
import { ensureTwinforkDir } from "../state.js";
import { readBranchReview } from "./branch-review.js";
import { fromBranch } from "./checked.js";
import { isLeft } from "./counting.js";
import { joinInto, lift, mergeReviews } from "./join.js";
import { sayTo } from "./say.js";
import { carried, settled } from "./settle.js";
import { resultsHold, signatureOf, valuesOf } from "./signature.js";
import { startedOver, startedOverNow } from "./start-over.js";
import { isEdit, isEntry, isSessionAction, isTask } from "./subject.js";
import {
  type Message,
  type ObjectionInput,
  REVIEW_VERSION,
  type ReviewFile,
  type ReviewItem,
  type Round,
  type SayInput,
  type SeenUpdate,
  type Subject,
} from "./types.js";

export type { ObjectionInput, SayInput, SeenUpdate };

export interface ReviewStoreOptions {
  /** Main checkout of the reviewed repo. */
  root: string;
  branch: string;
  /** Contents of `.twinfork/state.json` at the branch tip; null — the branch has none. */
  readBranchFile(): Promise<string | null>;
  now?: () => Date;
}

const emptyReview = (branch: string): ReviewFile => ({
  version: REVIEW_VERSION,
  branch,
  rounds: [],
  items: [],
});

/** A list entry is stored as it was last seen, not live: «live» only means something in a tab. */
const stored = (subject: Subject): Subject => {
  // A data item's focus and marks are node indexes of one tab's snapshots.
  const s = isEntry(subject) ? portable(subject) : subject;
  return "live" in s && s.live ? { ...s, live: false } : s;
};

/**
 * The round each page of an element of several pages was seen in. The page on screen
 * (`seen`) — the going round; another — the round the stored item has for it (a page without one — the item's round
 * then); a new item's pages — the going round. Of one page — as it is: the item's own round says it. A page the
 * stored item did not have in `on` (it was of one page) takes the item's round before this
 * update — being found on another page does not open it.
 */
function pagesSeen(
  subject: Subject,
  have: ReviewItem | undefined,
  seen: string | undefined,
  round: number,
): Subject {
  if (!("on" in subject) || !subject.on || subject.on.length < 2) return subject;
  const before = have && "on" in have.subject ? have.subject.on : undefined;
  const on = subject.on.map((p) => {
    const was = before?.find((q) => q.page === p.page);
    const seenIn = p.page === seen || !have ? round : (was?.seenIn ?? have.seenIn);
    return { ...p, seenIn };
  });
  return { ...subject, on };
}

export class ReviewStore {
  /** Why the draft or the branch file was not used; the review started from what was readable. */
  loadError: string | undefined;
  /**
   * The draft was there and not usable (broken, or of another branch): the person's accepts in it
   * are lost. Told to the agent in `feedback.md`; goes with `loadError`, at the first save.
   */
  draftUnreadable = false;
  /**
   * This branch had a draft (`branch-state.ts`, the note in `.git`) and it is not on disk — `.twinfork/state` was
   * removed while no keeper held the review (`git clean -fdx`). The decisions are gone; the screen says so. Goes with
   * the person's first word, as `draftUnreadable` does.
   */
  lost = false;
  /**
   * The draft is known to be on disk: read at `load`, or written. False from the branch's end (`archive`) until the
   * next write — a draft that went to the archive on purpose is never written back (`restoreIfGone`).
   */
  private onDisk = false;
  private review: ReviewFile;
  /** The review as it was before the change in progress: what a change whose write failed goes back to. */
  private checkpoint: ReviewFile;
  private readonly listeners = new Set<() => void>();
  private readonly now: () => Date;
  /** Inside `unsaved`: changes are not written. */
  private holding = false;

  constructor(private readonly opts: ReviewStoreOptions) {
    this.review = emptyReview(opts.branch);
    this.checkpoint = this.review;
    this.now = opts.now ?? (() => new Date());
  }

  /** `<root>/.twinfork/state/reviews/<folder of the branch>.json`. */
  get draftPath(): string {
    return draftPath(this.opts.root, this.opts.branch);
  }

  /** The draft if there is one, else the branch's file, else an empty review. */
  async load(): Promise<ReviewFile> {
    this.loadError = undefined;
    this.draftUnreadable = false;
    const errors: string[] = [];
    // A draft of an earlier version (named by the branch name alone, which two names can share)
    // moves to this branch's name only if the review in it is of this branch.
    adoptLegacyDraft(
      this.opts.root,
      this.opts.branch,
      (text) => readBranchReview(text, this.opts.branch).kind === "mine",
    );
    const draft = this.readDraft(errors);
    this.onDisk = draft !== undefined;
    this.lost = draft === undefined && draftLost(this.opts.root, this.opts.branch);
    if (draft) {
      this.review = draft;
      noteDraft(this.opts.root, this.opts.branch);
    } else {
      this.review = emptyReview(this.opts.branch);
      const text = await this.opts.readBranchFile().catch(() => null);
      if (text !== null) {
        // A file of another branch (the branch was cut from it) is none; it is not this one's.
        const read = readBranchReview(text, this.opts.branch);
        // What the branch's file says of a checked round is not this keeper's word (checked.ts).
        if (read.kind === "mine")
          this.review = { ...read.review, rounds: read.review.rounds.map(fromBranch) };
        else if (read.kind === "broken") errors.push(`branch file: ${read.error}`);
      }
    }
    if (errors.length) this.loadError = errors.join("; ");
    this.checkpoint = this.review;
    return this.review;
  }

  private readDraft(errors: string[]): ReviewFile | undefined {
    if (!existsSync(this.draftPath)) return undefined;
    const read = readBranchReview(readFileSync(this.draftPath, "utf8"), this.opts.branch);
    if (read.kind === "mine") return read.review;
    // Keep the file that was not used: the next save would overwrite it.
    const bad = `${this.draftPath}.bad`;
    copyFileSync(this.draftPath, bad);
    const why =
      read.kind === "broken"
        ? `draft: ${read.error}`
        : `draft is the review of branch “${read.branch}”, not of “${this.opts.branch}”`;
    errors.push(`${why} (a copy is kept as ${bad})`);
    this.draftUnreadable = true;
    return undefined;
  }

  /**
   * The branch's end: the draft goes to `reviews/archive/<folder>-<tip sha7>.json` (nothing said is
   * lost, a branch made again under the name starts from nothing), and the review is read anew —
   * from the branch's file, there being no draft. The store stays: the screen's listeners are on it.
   */
  async archive(tip: string): Promise<void> {
    archiveDraft(this.opts.root, this.opts.branch, tip);
    const before = JSON.stringify(this.review);
    await this.load();
    if (JSON.stringify(this.review) !== before) for (const fn of [...this.listeners]) fn();
  }

  get(): ReviewFile {
    return this.review;
  }

  /** The going round's number; 0 before the first. */
  round(): number {
    return this.review.rounds.at(-1)?.n ?? 0;
  }

  /** A new round when there is none or the branch has moved on; says whether it added one. */
  startRound(base: string, branch: string): boolean {
    const last = this.review.rounds.at(-1);
    if (last && last.branch === branch) return false;
    // New code: whatever conflict the last merge met is the agent's to have solved, or not.
    const { conflict: _settled, ...rest } = this.review;
    this.review = {
      ...rest,
      rounds: [
        ...this.review.rounds,
        { n: (last?.n ?? 0) + 1, base, branch, at: this.now().toISOString() },
      ],
    };
    this.commit();
    return true;
  }

  /** The pair is up on `branch`: the going round, if it is of that commit, is what gets reviewed. */
  markUp(branch: string): void {
    this.stampRound("readyAt", (r) => r.branch === branch);
  }

  /**
   * The branch map of `base`…`branch` was computed and gave the review its
   * files — the going round, if it is of those commits, was compared (review/checked.ts).
   */
  compared(base: string, branch: string): void {
    this.stampRound("comparedAt", (r) => r.base === base && r.branch === branch);
  }

  /** The going round gets `key` stamped now, once, if it `fits`; another round's commit stamps nothing. */
  private stampRound(key: Stamp, fits: (r: Round) => boolean): void {
    const stamped = withStamp(this.review, key, fits, this.now());
    if (stamped === this.review) return;
    this.review = stamped;
    this.commit();
  }

  /**
   * The changes `fn` makes stay in memory: the next change saves the review whole. Opening a review for a read writes
   * nothing (a GET is no change, whoever sends it).
   */
  async unsaved(fn: () => Promise<void> | void): Promise<void> {
    this.holding = true;
    try {
      await fn();
    } finally {
      this.holding = false;
    }
  }

  see(update: SeenUpdate): void {
    const before = JSON.stringify(this.review);
    const round = this.round();
    // Items the list found to be one change in the code with another join it first (nothing said is
    // lost); the upserts below then bring the joined item as the list has it now.
    for (const [from, into] of Object.entries(update.moved ?? {}))
      this.review = joinInto(this.review, from, into);
    const items = new Map(this.review.items.map((i) => [i.id, i]));
    // The review becomes one of edits: what it has of an earlier time is taken over once (settle.ts).
    const first =
      !this.review.items.some((i) => isEdit(i.subject)) && !!update.upsert?.some(isEdit);
    const had = first && this.review.items.length > 0;

    for (const subject of update.upsert ?? []) {
      const id = subject.uid;
      const have = items.get(id);
      // A task comes from the import; a tab only finds where it is — it brings the link, nothing else.
      if (isTask(subject)) {
        if (have && isTask(have.subject)) {
          items.set(id, {
            ...have,
            subject: { ...have.subject, link: subject.link },
            seenIn: round,
          });
        }
        continue;
      }
      const fresh = pagesSeen(stored(subject), have, update.seenOn?.[id], round);
      if (have) {
        const { gone: _gone, ...rest } = have;
        // An entry the person left is not seen by being left — it keeps the round it was seen in.
        const seenIn = isLeft(fresh) ? have.seenIn : round;
        // The round its look last changed in — what the «Round N» tab calls changed on screen.
        const changed =
          signatureOf(have.subject) !== signatureOf(fresh) ||
          // The same lines of an edit with another result where it was seen.
          (fresh.kind === "edit" && !resultsHold(valuesOf(have.subject) ?? [], fresh.shown));
        const changedIn = changed ? round : have.changedIn;
        items.set(id, {
          ...rest,
          subject: fresh,
          seenIn,
          ...(changedIn === undefined ? {} : { changedIn }),
        });
      } else {
        items.set(id, {
          id,
          subject: fresh,
          files: [],
          seenIn: round,
          // An edit the review had before as its differences is not what the round brought.
          ...(startedOverNow(this.review) || (had && isEdit(fresh)) ? {} : { firstIn: round }),
          // A finding of the screen: when it was found (a file of the branch is none).
          ...(isEntry(fresh) ? { foundAt: this.now().getTime() } : {}),
          thread: [],
        });
      }
    }
    for (const [id, files] of Object.entries(update.files ?? {})) {
      const have = items.get(id);
      if (have) items.set(id, { ...have, files: [...files] });
    }
    for (const [id, edits] of Object.entries(update.edits ?? {})) {
      const have = items.get(id);
      if (have) items.set(id, { ...have, edits: [...edits] });
    }
    for (const id of update.gone ?? []) {
      const have = items.get(id);
      if (!have) continue;
      if (have.thread.length) items.set(id, { ...have, gone: round });
      else items.delete(id);
    }
    for (const id of update.drop ?? []) {
      if (items.get(id)?.thread.length === 0) items.delete(id);
    }

    // An id that joined another and is found again as an item of its own (its facts told other code) leads to
    // itself now — `joined` never leads a live id elsewhere.
    const found = (update.upsert ?? []).filter((s) => !isTask(s) && items.has(s.uid));
    this.review = lift(
      { ...this.review, items: [...items.values()] },
      found.map((s) => s.uid),
    );
    if (first) this.review = carried(this.review, round);
    this.review = settled(this.review);
    // The tab compared the page of `opened` — with what its list found, in this one update.
    const opened = update.opened;
    if (opened !== undefined)
      this.review = withStamp(this.review, "openedAt", (r) => r.branch === opened, this.now());
    if (JSON.stringify(this.review) !== before) this.commit();
  }

  /**
   * The versions' databases got their data anew at `at` (the pair's `filledAt`; undefined — never):
   * what the person's actions found in an earlier life of them goes, unless it has a record.
   */
  dbFilled(at: number | undefined): void {
    if (at === undefined || this.review.filledAt === at) return;
    const items = this.review.items.filter((i) => i.thread.length || !isSessionAction(i.subject));
    this.review = { ...this.review, items, filledAt: at };
    this.commit();
  }

  /**
   * A version's Postgres was down from `since` until it came back at `until`
   * (`SideState.dbDown`). What the screen found first in that time — the version's API answering 500, its pages showing
   * an error — is the dead database's, not the branch's: those items go. An item found before it stays, whatever the
   * screen saw of it meanwhile (it is seen again on the next look), and so does one the person said something on.
   * A file or a task is no finding of the screen. The same windows again drop nothing more.
   */
  dbRevived(windows: ReadonlyArray<{ since: number; until: number }>): void {
    const dead = (i: ReviewItem) =>
      i.thread.length === 0 &&
      isEntry(i.subject) &&
      i.foundAt !== undefined &&
      windows.some((w) => i.foundAt !== undefined && i.foundAt >= w.since && i.foundAt < w.until);
    if (!this.review.items.some(dead)) return;
    this.review = { ...this.review, items: this.review.items.filter((i) => !dead(i)) };
    this.commit();
  }

  /** The clock every word of the review is stamped by. */
  clock(): string {
    return this.now().toISOString();
  }

  say(itemId: string, input: SayInput): Message {
    const round = this.round();
    const stamp = {
      id: `p-${round}-${randomBytes(4).toString("hex")}`,
      at: this.now().toISOString(),
    };
    const said = sayTo(this.review, itemId, input, stamp, round);
    this.review = said.review;
    // The person's first word into the draft: the draft is theirs again, the banner about the old
    // one is done with. Not the keeper's own writes (opening a round, the screen's list): those
    // come at once after the load and would take the banner away before anyone saw it.
    this.loadError = undefined;
    this.draftUnreadable = false;
    this.lost = false;
    this.commit();
    return said.message;
  }

  /**
   * «Start over»: every accept and every remark the person made is taken back, on the items and on the whole branch — the
   * review reads as if nothing was marked — and everything the screen found goes: what the pages show as they open is found
   * again, what the person's clicks led to is not (`startedOver`). The rounds, the changed files and the tasks stay.
   * The time is kept (`startedOverAt`): a copy of the review that still has the old words — the branch's file of an
   * earlier return — does not bring them back (`mergeReviews`). Like a first word, it is the person's own: the banners
   * about a draft that was not used are done with.
   */
  startOver(): void {
    this.review = startedOver(this.review, this.now().toISOString());
    this.loadError = undefined;
    this.draftUnreadable = false;
    this.lost = false;
    this.commit();
  }

  /** Join the branch's file (the agent's replies, an earlier return) into this review. */
  absorb(theirs: ReviewFile): void {
    // An answer of the agent's to a comment it knows on a difference: the comment is the edit's now.
    const merged = settled(mergeReviews(this.review, theirs));
    if (JSON.stringify(merged) === JSON.stringify(this.review)) return;
    this.review = merged;
    this.commit();
  }

  /**
   * The branch went back to the agent: what was said until `at` is out (`Round.returnedAt`). Called once the return is
   * committed — a failed commit stamps nothing —, `at` is when the committed files were made: a word said meanwhile is not out.
   */
  returned(round: number, at: string): void {
    const rounds = this.review.rounds.map((r) => (r.n === round ? { ...r, returnedAt: at } : r));
    this.review = { ...this.review, rounds };
    this.commit();
  }

  /** A merge into the main branch (`main` at `sha`) stopped on a conflict in these files. */
  noteConflict(main: { main: string; sha: string }, files: string[]): void {
    this.review = {
      ...this.review,
      conflict: { at: this.now().toISOString(), ...main, files },
    };
    this.commit();
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /**
   * Save the draft (not while `unsaved`), then tell the listeners. A write that fails (a full disk) takes
   * the change back: the review in memory is the one on disk, so a repeat is one change, not two, and nothing the person
   * was told had failed is written later by itself.
   */
  private commit(): void {
    if (!this.holding) {
      try {
        this.save();
      } catch (e) {
        this.review = this.checkpoint;
        throw e;
      }
    }
    this.checkpoint = this.review;
    for (const fn of [...this.listeners]) fn();
  }

  private save(): void {
    ensureTwinforkDir(this.opts.root);
    writeAtomic(this.draftPath, `${JSON.stringify(this.review, null, 2)}\n`);
    this.onDisk = true;
    noteDraft(this.opts.root, this.opts.branch);
  }

  /**
   * The draft was on disk and is not — `.twinfork/state` went while the keeper
   * lives (`git clean -fdx`, a hand `rm -rf`). The review in memory is written back, as the keeper writes back its
   * daemon.json (`keepState`). Never a draft the keeper archived itself (`discard`, `clean`, a merge: `onDisk` is false
   * then), never into a repository folder that is gone, never while changes are held unsaved. True — written.
   */
  restoreIfGone(): boolean {
    if (!this.onDisk || this.holding || existsSync(this.draftPath)) return false;
    if (!existsSync(this.opts.root)) return false;
    try {
      this.save();
      return true;
    } catch {
      return false;
    }
  }
}

/** What a round is stamped with as the keeper finds it: up, compared, opened (review/checked.ts). */
type Stamp = "readyAt" | "comparedAt" | "openedAt";

/** `review` with its going round stamped `key` at `at`, if the round `fits` and has none; else `review` itself. */
function withStamp(
  review: ReviewFile,
  key: Stamp,
  fits: (r: Round) => boolean,
  at: Date,
): ReviewFile {
  const last = review.rounds.at(-1);
  if (!last || !fits(last) || last[key]) return review;
  const rounds = [...review.rounds.slice(0, -1), { ...last, [key]: at.toISOString() }];
  return { ...review, rounds };
}
