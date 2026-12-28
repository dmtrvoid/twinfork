// The review of one branch: every item the person has seen (or must see), what they decided,
// and the conversation with the agent about it. Lives as `.twinfork/state.json` in the branch;
// between returns, the pair keeper keeps a draft in the main checkout.
// Pure data, shared by the pair keeper, the portal and the CLI (`twinfork reply`).
import type { Anchor } from "../compare/anchor.js";
import type { Entry } from "../compare/list.js";
import type { ValuePair } from "../data/types.js";
import type { Cannot } from "../reasons/cannot.js";
import type { TaskPage, TaskSource, TaskTarget } from "../tasks/types.js";
import type { Blind } from "../text/uncompared-words.js";
import type { FileWaits } from "./counting.js";

/**
 * Version 2 — one change of format: an element's item is one per change in the code, its pages inside (`ElementEntry.on`); an
 * off-page item's `page` is a path (the page its action was on), never the name of a group; a word on one change inside
 * an item carries `part` (the marks on the lens's rows). A file of version 1 is read as version 2 (review/migrate.ts).
 *
 * Version 3 — the items are the branch's edits (`EditSubject`), a difference says which it comes from (`ReviewItem.edits`). A
 * file of version 2 reads as it is: its edits come with the first map of the diff, and take over what the person said of the
 * differences (review/settle.ts).
 */
export const REVIEW_VERSION = 3;

export interface ReviewFile {
  version: typeof REVIEW_VERSION;
  branch: string;
  /** Each round compares one commit of the branch with base; the last one is going on. */
  rounds: Round[];
  items: ReviewItem[];
  /**
   * The last merge into main stopped on a conflict: the main branch (`main`, `master`), its commit
   * then and the files both changed.
   * `feedback.md` tells the agent; a new round (new code) clears it.
   */
  conflict?: { at: string; main: string; sha: string; files: string[] };
  /**
   * Comments on no item of the list — on the whole branch, or on a change of a branch told as reasons (`BranchNote.reason`) —
   * written with `say(BRANCH_UID, remark)`, told to the agent in `feedback.md` each with the command that answers it by its id
   * (one ending in «?» is a question). Each with the round it was made in and the agent's answers (review/notes.ts).
   * Absent — none.
   */
  branchNotes?: BranchNote[];
  /**
   * The person's last word on each change of a branch told as reasons, and on each part of one (review/changes.ts). A change is
   * no item of the list: its comments are among `branchNotes`. Absent — none was accepted.
   */
  changes?: ChangeWord[];
  /**
   * What the person has read of what cannot be shown — an edit's uid, or the key of a change of the telling —, one mark a key: the
   * last (review/piles.ts). Absent — nothing.
   */
  reads?: ReadMark[];
  /**
   * The life of the versions' databases its session-action items were found in: when they last got
   * their data anew (`filledAt` of the pair). Absent — before any, or saved before the mark.
   */
  filledAt?: number;
  /**
   * «Start over»: when the person took back every accept and comment of this review (`ReviewStore.startOver`). What a
   * copy of the review (the branch's file of an earlier return, the agent's answer to a cleared remark) says
   * from then or before is not read back in (`mergeReviews`). Absent — never.
   */
  startedOverAt?: string;
  /**
   * Version 2: items that turned out to be one change in the code with another and were joined into it —
   * their id → the id they live on as (review/join.ts). A copy that still has such an item (the branch's file of an
   * earlier return, the agent's reply to its old id) is read into the item it joined. Absent — none.
   */
  joined?: Record<string, string>;
}

export interface Round {
  /** 1, 2, … */
  n: number;
  base: string;
  branch: string;
  /** ISO time the round started (the pair was created or moved to a new commit). */
  at: string;
  /**
   * ISO time the pair was first up on this round's commit: from then on the person reviews it. The
   * last such round is the commit a merge takes.
   */
  readyAt?: string;
  /**
   * ISO time the person last returned the branch to the agent in this round: what was said before it went out. Stamped by the
   * keeper once the commit of the return is in the branch (`ReviewStore.returned`), so the committed copy never has its own.
   */
  returnedAt?: string;
  /**
   * ISO time the branch map of the round's commits was first computed and
   * gave the review its files — the comparison computed the round. The keeper's own: a copy from the branch never
   * brings it (review/checked.ts).
   */
  comparedAt?: string;
  /**
   * ISO time a portal tab first compared the round's page on screen and said so under the
   * portal's token (`SeenUpdate.opened`) — the person opened the round's compare screen. The keeper's own, as above.
   */
  openedAt?: string;
}

// Where a changed line stands, read from the
// code by branchmap/edit-place.ts (the keeper's side), kept on a file subject as `place`, said by review/place-words.ts.
// Here, with the subjects: branchmap reads review, and the portal and `feedback.md` read both.
/** What runs the code an edit is in, as far as the file says. */
export type Where =
  /** Not told: not JS or TS, not parsed, deleted. */
  | { kind: "unknown" }
  /** The top level of the module. */
  | { kind: "module" }
  /** The body of a component or of a top-level function, with what runs along with it (`.map`, `useMemo`, a helper it calls). */
  | { kind: "function"; name: string | null }
  /** Right after the body, without an action: `useEffect`, a `ref`, `DOMContentLoaded`. */
  | { kind: "effect"; of: string }
  /** A function inside; what calls it is not told. `of` — the call it was given to («transaction»). */
  | { kind: "inner"; of: string | null }
  /** After an action: an `onX` prop, a listener. `event` — «onClick», «submit». */
  | { kind: "handler"; event: string }
  /** After a delay: `setTimeout`, `setInterval`. */
  | { kind: "timer"; of: string }
  /** The handler of a server's route: «POST», «/login» as the file writes it (a mount's prefix is another file's). */
  | { kind: "route"; method: string; path: string | null }
  /** A server's action: `"use server"`, a route module's `action`. */
  | { kind: "action"; name: string | null };

/**
 * A condition: `if` and its `else`, `catch` (a promise's too), `case` and `default`, `a && …`, `a ? … : …`, and a `fallback`
 * (`a ?? …`, `a || …`). `text` — as it is said: «if (onlyInStock)», «paid ? … :», «case "x"».
 */
export interface Condition {
  kind: "if" | "catch" | "case" | "and" | "ternary" | "fallback";
  text: string;
}

/**
 * Where a file's edit stands, as data — the keeper
 * reads it (branchmap/edit-place.ts, `editAtOf` of branchmap/edit-at.ts), the portal and `feedback.md` say it. The first changed line that asks
 * for a press, else the first: `line` of the branch's file, what runs it, the condition it is under or in, the early return
 * above it. `asks` — that place may not have run as the page opened (`askPlace`): the file waits for «✓ Looked, accept»
 * until an item shows the edit (./counting.ts). Absent — the edit is in no place the parse could tell.
 */
export interface EditAt {
  line: number;
  where: Where;
  fn: string | null;
  under: Condition | null;
  test: Condition | null;
  exit: string | null;
  asks: boolean;
}

/**
 * A run of changed lines of a file credited to the items of
 * its page that no item shows (branchmap/unshown.ts) — one card of «CODE · N lines no item shows». `line`..`end` — lines of the
 * branch's file; `minus` / `plus` — the removed and added lines there, trimmed (a removed line is numbered by the branch line it
 * stood before); `param` — the address parameter the lines read («page»: «Open /?page=… in both»), absent — none known.
 */
export interface Unshown {
  line: number;
  end: number;
  minus: string[];
  plus: string[];
  param?: string;
  /**
   * Of a server file, the lines that took a field out of an answer (`field`, of the request `at`, «GET
   * /api/items») that a file of the web code still reads (`file`, `line`: «apps/desk/src/pages/ItemPage.tsx», 42) — the other
   * client of the endpoint that would break (branchmap/still-read.ts). Absent — none known.
   */
  reads?: StillRead;
  /** What the review's screen cannot prove of these lines (branchmap/beyond.ts); absent — nothing known. */
  beyond?: Beyond;
  /**
   * A stylesheet's line an item's colour or font came from, that changes more than that (`lookRest`, branchmap/unshown.ts): the
   * properties no item says — `["border-radius"]`. Absent — no item shows anything of these lines.
   */
  partly?: string[];
}

/**
 * Lines the preview cannot prove: they depend on an environment a desktop Chromium is not (`on` — «touch», «Safari», «the
 * on-screen keyboard», in the order they are said), or run after a timer, racing the person's clicks.
 */
export type Beyond = { kind: "device"; on: string[] } | { kind: "timer" };

/** A field an answer lost, and the first file of the web code that still reads it. */
export interface StillRead {
  field: string;
  at: string;
  file: string;
  line: number;
}

/** A changed file of the branch as a review item (the «Branch» tab). */
export interface FileSubject {
  kind: "file";
  /** `file␟<path>` (`fileUid`, ./uid.ts). */
  uid: string;
  /** The file name; `detail` — «+12 −3». */
  label: string;
  detail: string;
  /** Repo-relative path. */
  path: string;
  added: number;
  removed: number;
  /** A hash of its changed lines against base: an accept holds while it is the same. */
  digest?: string;
  /** What the file is (the branch map's layer): `feedback.md` says how to make it visible. */
  layer?: "web" | "backend" | "schema" | "other";
  /**
   * Where the branch map puts it now. A file that was seen, or a backend file an API, schema or
   * data item points to, is judged through those items; the rest wait for a verdict of their own.
   */
  group: "unseen" | "behind-action" | "seen" | "backend" | "unlinked";
  /** Behind an action: whether the compared pages drew the component (`FileGroup.drawn`); absent — not known. */
  drawn?: boolean;
  /** Behind an action: a module of functions or data (`FileGroup.module`) — it waits for the page where it differs. */
  module?: true;
  /** Behind an action: drawn only in passing states, a hover (`FileGroup.passing`) — it waits for the person. */
  passing?: true;
  /** Behind an action: what its changed lines touch (`FileGroup.touches`); absent — kept before the map read them. */
  touches?: "nothing" | "masked" | "style" | "text" | "code";
  /** The pages it is on that were compared in part (`FileGroup.inPart`): it waits for the person. */
  inPart?: string[];
  /** The `api-shape` items whose endpoint its changed lines call (`MapFile.adapts`). */
  adapts?: string[];
  /**
   * Where its edit stands (`FileGroup.place`) — behind an action, or seen by its route with no item of its
   * own. `place.asks`: it waits for «✓ Looked, accept» (counting.ts `fileWait`).
   */
  place?: EditAt;
  /**
   * Seen through the items of its page, the runs of its changed lines no item shows
   * (`FileGroup.unshown`): it waits for «✓ Looked, accept» (counting.ts `fileWait`, `unshown`). Absent — every line is shown.
   */
  unshown?: Unshown[];
  /**
   * Of a file that waits by its place (not checked, behind an action, may not have run), the runs of its changed lines the
   * screen cannot prove (`MapFile.beyond`): «N not provable here» counts them. Absent — none known.
   */
  beyond?: Unshown[];
}

/**
 * A task the person set in an external tool and imported into the branch (the bridge). Its person's
 * remark (round 0) is the task text, so `twinfork reply`, the second round and `feedback.md` work as for any item.
 */
export interface TaskSubject {
  kind: "task";
  /** `task␟<source>␟<sourceId>` (`taskUid`): the same task imported again is the same item. */
  uid: string;
  /** The target's label («Submit button»); `detail` — the task text, clipped. */
  label: string;
  detail: string;
  source: TaskSource;
  sourceId: string;
  page: TaskPage;
  target: TaskTarget;
  screenshot?: string;
  /** Set by the comparison screen (phase 2): where the target is on base and what changed there. */
  link?: TaskLink;
}

/** A task resolved on the base version of a review and tied to the list entries at its element. */
export interface TaskLink {
  /** The round the link was made in. */
  round: number;
  /** The target on base; null — neither the selector nor the text fallback found it. */
  anchor: Anchor | null;
  /** How the target was found. */
  fit: "css" | "text" | "none";
  /** List entries (uids) of the change at the target; empty — no change in the markup there. */
  entries: string[];
  /**
   * How the page was compared this round. "rewritten" — not element by element (rewritten and not
   * shown in full, or new): `entries` say nothing. Absent — element by element (links stored before it read so).
   */
  compared?: "rewritten";
}

// What an edit is called and known by — read from the code by branchmap/edit-name.ts and edit-again.ts (the keeper's side),
// kept on its subject: here for the reason `EditAt` is.
/**
 * action — what a click or a form does; look — size, place, colour; text — the element that says these words; number — how
 * one is counted; data — what the server answers; database; library; rewritten — other code meant to do the same; code —
 * only where it is is known.
 */
export type EditKind =
  | "action"
  | "look"
  | "text"
  | "number"
  | "data"
  | "database"
  | "library"
  | "rewritten"
  | "code";

export interface EditName {
  kind: EditKind;
  /** The nearest words of the screen; absent — none is near. */
  near?: string;
  /** What a style without a class is on: `links`, `buttons`. */
  on?: string;
}

/** What an edit is known by: kept with the review. */
export interface EditMark {
  /** A digest of its lines, came and went, wherever they stand: the same — the same edit, done the same way. */
  content: string;
  /** Its places in base: `path:12` a line that went, `path:12+` lines put after it. */
  at: string[];
  /** Digests of the lines it brought; at most `LINES`. */
  came: string[];
}

/**
 * An edit of the branch — one cause in its code (branchmap/edits.ts): the item a person decides on. It is in the review
 * from the round's diff, before any page is opened; the differences the screen finds are what it is seen by
 * (`ReviewItem.edits` ties each to its edit), never items of their own.
 */
/** How an edit runs nowhere, and how much of the app's code says so (edit-places.ts `nowhereOf`). */
export interface Nowhere {
  how: "code" | "style";
  files: number;
}

export interface EditSubject {
  kind: "edit";
  /** Given as the edit is first met, kept while the rounds know it again (branchmap/edit-again.ts `namedAgain`). */
  uid: string;
  /** Its name in one line, in words of the screen (text/edit-name-words.ts): «Save → Save preferences». */
  label: string;
  /** The line under it: what kind of change and where. */
  detail: string;
  /** Of `detail`, what it changed on the page it was first seen on: «$3,924.24 → $3,444.24»; absent — the line says none. */
  change?: string;
  /** `label` came as «was → text»: the part struck through, and the rest. */
  title: { was?: string; text: string };
  name: EditName;
  /**
   * `nothing` — it runs nowhere: no element takes the style, nobody calls the function. `basket` — it cannot change what the
   * app does (a test, a comment, a type): kept so the review is the whole branch, never an item.
   */
  tier: "item" | "nothing" | "basket";
  /**
   * Of `nothing`: where Twinfork looked — the app's code, `files` of it — and what it did not find there: `code` — anything that
   * calls it, `style` — an element given it. Absent — an older review, said in the old words.
   */
  nowhere?: Nowhere;
  /** What it is known by in the next round, and the base commit its places are of. */
  mark: EditMark;
  base: string;
  /** Its lines, by file: for the agent and the code panel, never in the words of the item. */
  parts: Array<{ file: string; start: number; end: number; oldStart: number; oldEnd: number }>;
  /** The pages it is on, as templates of addresses; `everywhere` — above every page. */
  places: string[];
  everywhere?: true;
  /** An address that would show it; absent — none is known, or it was shown. */
  open?: string;
  /** The differences on screen that come from it: it was shown. */
  shown: EditEvidence[];
  /**
   * Of an edit whose lines draw an element: its differences no page draws — what the server answers, what the database keeps.
   * They are its own, and say nothing of it being seen: the element may stand in a dialog nobody opened. An edit of the server
   * alone has them in `shown`: there is nothing more of it to see.
   */
  answered?: AnsweredBy[];
  /**
   * Nothing of it is on record now, and it was shown all the same: a hint of a hover, gone with the pointer. Kept while its own
   * lines stay as they were.
   */
  been?: true;
  /** The agent's scenarios written for it that ended the same in both versions: its check found nothing on screen. */
  checks?: string[];
  /**
   * Its check was played and its code is known not to have run in it (no page of it opened, its component not drawn): the
   * scenario did not reach the change, and proves nothing of it.
   */
  notReached?: true;
  /** Nothing differs by it, and not for want of looking: its components drew the pages compared. */
  drawn?: true;
  /**
   * It was on screen where only the branch can be — past something it added —, so there is nothing in base to compare: the lines
   * of the branch whose elements show it. No difference of it is known (`shown` is empty).
   */
  alone?: CodeLines[];
  /**
   * The person was led to it by the app's buttons, and what the page showed then base does not: no difference and no element
   * says it is of this edit, this does.
   */
  led?: LedBy;
  /**
   * The tests that reach its files give the same in both versions, test by test (basetests/proof.ts): a refactoring the tests
   * confirmed. «Reach» is by imports — the tests of the file, not of the function.
   */
  tested?: string[];
  /** A test that reaches its files gives another result in the branch, or a new one fails on base: it changes behaviour. */
  testsDiffer?: string[];
  /** A test that reaches its files is red on base's code, and whether a test failed there or none could run is not known. */
  testsUnclear?: string[];
  /** The tests of base run now: what they say of it is not known yet. */
  testsRunning?: true;
  /** The pages its code is on that were open in both versions, while none of its differences was found: where it was looked for. */
  looked?: string[];
  /** Twinfork looked for it everywhere it could on this commit — its pages, their records, their buttons — and nothing of it showed. */
  sought?: true;
  /**
   * Of the pages it is on that were open, those the comparison does not read whole (a canvas, a value it masks): nothing of it
   * was found there, and that says nothing — the agent is asked for the steps to it, and the person looks where they end.
   */
  unread?: string[];
  /** Of `unread`, the pages with something the comparison reads nothing of, and what it is: a canvas, a frame. */
  blind?: Array<{ page: string; has: Array<keyof Blind> }>;
  /** Differences (uids) that come from it or from another edit, and which is not known: it was not shown by them. */
  maybe: string[];
  /**
   * Of `shown`, those it is said to make because the branch has no other edit: nothing in its code speaks of them, and a list in
   * another order would be one too. They count as its; the place of a change is not looked for by them (`madeBy`).
   */
  byDefault?: string[];
  /** All it was seen by, now or before (`been`), is `byDefault`: the pages of it. «Shown» stands till they say its code did not run. */
  guessedOn?: Array<{ page: string; app?: string }>;
  /**
   * Of the reworked elements among them, by uid: which of the element's lines (`lineKey`) this edit made, and which it or
   * another did; `apart` — lines that take two elements for one, this edit's and another's. Absent — none is reworked, or kept before lines were told apart.
   */
  lines?: Record<string, { own: string[]; maybe: string[]; apart?: string[] }>;
  /** Runs of its lines with a warning: the screen cannot prove them (`beyond`), or other code still reads what they took out. */
  notes?: Array<Unshown & { file: string }>;
  /** Its migrations that change rows already in the database: both versions migrate an empty one, so no screen shows how. */
  rows?: Array<{ file: string; counts: Array<{ word: string; n: number; more?: true }> }>;
  /**
   * The agent says it is a refactoring, and why (`.twinfork/intent.md`, branchmap/refactoring-note.ts). A word, not a proof:
   * with something in `shown` it did not hold.
   */
  refactoring?: string;
}

/**
 * `words` — new words of its lines came on screen, of a component that reads its file; `ran` — its code ran at the last button,
 * and what the page shows after it base does not show.
 */
export type LedBy = { how: "words"; words: string[] } | { how: "ran" };

/** Lines of a version's file: both ends in. */
export interface CodeLines {
  file: string;
  from: number;
  to: number;
}

/** What the tests of both versions say of an edit (src/basetests/proof.ts). */
export type { TestsProof } from "../basetests/types.js";

/** A difference of an edit that no page draws (`EditSubject.answered`). */
export interface AnsweredBy {
  /** The review item of it. */
  uid: string;
  /** It comes from this edit or from another, and which is not known. */
  unsure?: true;
}

/** What says the versions do not differ by a change; `names` — test files, the agent's checks, pages; of `no-effect` — none. */
export interface SameBy {
  how: "tests" | "check" | "ran" | "no-effect";
  names: string[];
}

/** Why a change is read, not looked at. */
export type ReadWhy =
  /** The agent's word. `testHolds` — Twinfork's own run saw the test it names tell the versions apart. */
  | { is: "cannot"; cannot: Cannot; testHolds?: true }
  /** It runs nowhere, as far as the code says. */
  | { is: "nowhere"; nowhere?: Nowhere }
  /** The agent's check was played: its code did not run there; or whether it ran is not known. */
  | { is: "missed" | "reach-unknown"; scenario: string }
  /** Nothing differs on screen, and the tests give another result in the branch. */
  | { is: "tests-differ"; tests: string[] }
  /**
   * It is left to its tests, and there is no result of them from both versions: not run, or not able to run on base. `red` — the
   * test files that are red on base while nothing names a test that failed there.
   */
  | { is: "tests-silent"; red?: string[] }
  /** An edit: it was looked for everywhere (`EditSubject.sought`). */
  | { is: "no-way" }
  /** A change of the telling: no steps to it, and no word why. */
  | { is: "no-steps" };

/** Where a change stands by what is known of it: one rule for the keeper and the portal (review/piles.ts). */
export type Pile =
  | { pile: "shown" }
  | { pile: "to-show" }
  | { pile: "same"; by: SameBy[] }
  | { pile: "read"; why: ReadWhy };

/** A row of «Nothing differs». `id` — an edit's uid, or the key of a change of the telling; `n` — that change's number. */
export interface SameRow {
  id: string;
  n?: number;
  name: string;
  by: SameBy[];
  accepted: boolean;
}

/** A row of «Cannot be shown»: `id`, `n` as above. */
export interface ReadRow {
  id: string;
  n?: number;
  name: string;
  why: ReadWhy;
  read: boolean;
  /** The agent was asked to show or explain it and owes the answer; `sent` — it went with «Send back to agent». */
  asked?: { at: string; sent: boolean };
}

/** The person read a change that cannot be shown (`on`), or took that back. */
export interface ReadMark {
  key: string;
  /** Digest of the code and of the agent's word why it cannot be shown: of another, the mark says nothing. */
  of: string;
  at: string;
  on: boolean;
}

/** A difference an edit was seen by. */
export interface EditEvidence {
  /** The review item of it. */
  uid: string;
  /** What it showed (signature.ts): an accept of the edit stands on it. */
  content: string;
  /** It is another edit's too: its result may change by that one, so no accept stands on it. */
  shared?: true;
  /** Its value is another one each time, whatever the branch does: no accept stands on it. */
  itself?: true;
  /** An element on several pages: a page with another result opens the accept at once, as it opens an element's own. */
  pages?: true;
}

export type Subject = Entry | FileSubject | TaskSubject | EditSubject;

export interface ReviewItem {
  /** Stable across sessions and rounds: the list entry's uid, or `fileUid(path)`. */
  id: string;
  /** What it is, as last seen. A list entry is stored not live. */
  subject: Subject;
  /** Where to look in the code: changed files of the branch the item's page loaded. */
  files: string[];
  /**
   * The edits (uids) a difference on screen comes from: it is decided with them. [] — the keeper looked and no edit explains
   * it. Absent — not looked yet, or the review is of a time before edits, or the item is no difference.
   */
  edits?: string[];
  /** The last round the item was seen in. */
  seenIn: number;
  /** Its state was visited again in this round and it no longer differs. */
  gone?: number;
  /**
   * The «Round N» tab: the round the item was first seen in. Absent — seen before the
   * mark (a review saved earlier): of no round the tab shows, never «new».
   */
  firstIn?: number;
  /**
   * The last round its look changed in — the signature of what is seen (`signatureOf`, the one an accept
   * stands on) became another. Absent — never changed since it was first seen, or saved before the mark.
   */
  changedIn?: number;
  /**
   * When the keeper first had the item (ms, this machine's clock) — a finding of a time a version's
   * Postgres was down goes once it is up (`ReviewStore.dbRevived`). Absent — had before the mark, or not a finding of
   * the screen (a file, a task).
   */
  foundAt?: number;
  /** The history of the item: what was asked and answered, oldest first. Append only. */
  thread: Message[];
}

interface MessageBase {
  /** Unique within the review; merging two copies is a union by id. */
  id: string;
  /** ISO time. */
  at: string;
  round: number;
}

/**
 * Version 2: the change inside the item an accept is about — an opaque id
 * of one of its changes inside (the rows of the lens): `<kind>␟<anchorKey>` (compare/one-change.ts `withParts`), not a
 * diff item's `id` as it is (`DiffItem.id` is `nodeKey#n`, which is not stable between rounds nor between the pages of
 * one item). Absent — the item as a whole. The marks on the lens's rows are `accept` /
 * `unaccept` with `part`; an element is accepted once each of its changes inside is (thread.ts `decided`, `partMark`).
 * A comment or a question about a row is the item's (remarks have no `part`.
 */
interface OnPart {
  part?: string;
}

/**
 * The remark is an exception to a group's rule — the group of items one change in
 * the code made (compare/groups.ts), the rule the person says for the whole of it. Every exception of one group carries the
 * same rule; `feedback.md` says the rule once and lists the exceptions under it. The group is a view, not an item: only
 * the remarks hold it, so a group the list no longer draws is still said right.
 */
export interface RemarkGroup {
  /** The group's key (`Group.key`). */
  key: string;
  /** How the group is named for the agent: «Actions · App», the cause step's words. */
  label: string;
  /** How many items the group had when the person spoke. */
  size: number;
  /** What the person says is right for the whole group. */
  rule: string;
}

export interface PersonRemark extends MessageBase {
  from: "person";
  type: "remark";
  /** What is wrong and what to do — or the question. */
  text: string;
  /** A question: the agent answers in words and does not touch the code. */
  question?: true;
  /**
   * A fix whatever its last character: «Make it a fix» on a comment that ends in «?». The agent changes
   * code for it; it is no question (`isQuestion`).
   */
  fix?: true;
  /** The agent is asked to show the change, or to say why it cannot be shown. */
  ask?: "proof";
  /** An exception to a group's rule. */
  group?: RemarkGroup;
  /**
   * What the item was when the person spoke, in one line (`describeSubject(…).acceptedAs`, as an accept keeps it): the
   * fixed item's «round N → round N+1» shows it struck out over what it is now. Absent — said before 2026-12-04, or of
   * the whole branch.
   */
  was?: string;
}

/** Lines of a file, by their numbers in one version. */
export interface LinesAt {
  file: string;
  /** Whose file is numbered: the branch's lines, or base's (removed ones). */
  side: "base" | "branch";
  from: number;
  to: number;
}

/** Lines of the change a comment is about. */
export interface NoteLines extends LinesAt {
  /** The first of them, clipped: said when the lines are no longer there. */
  first: string;
  /** A digest of them all: the next round finds them by it, wherever they moved (review/note-lines.ts). */
  digest: string;
}

/** A decision of the agent as a comment on it keeps it: the next telling may have it no more. */
export interface NoteDecision {
  what: string;
  /** Its places, file by file, as `NoteChange.code`; empty — the agent named none. */
  code: string[];
}

/**
 * The change a comment is on, as it was told when the person spoke — the numbers are of that round's commit, the one the agent
 * gets the comment on.
 */
export interface NoteChange {
  /** Its number in the list, its name; the part's name when the comment is on a part. */
  n: number;
  name: string;
  part?: string;
  /** Its places, file by file: «src/a.ts:1-3, 24». */
  code: string[];
  /** The lines the comment is about; absent — the whole of it. */
  lines?: NoteLines;
  /** The agent's decision the comment is about, in the agent's own words and its places; absent — the whole of it, or lines. */
  decision?: NoteDecision;
  /** Places of other changes in the files the comment is about. */
  others: number;
  /** The other changes that are told by some of the same lines. */
  also?: string[];
}

/**
 * The person's last word on a change of the branch, by the key of its code (reasons/key.ts): another telling of the same code
 * keeps it. One taken back stays with its time, so that an older copy of the review does not bring the accept back.
 */
export interface ChangeWord {
  key: string;
  type: "accept" | "unaccept";
  at: string;
  /** An accept an earlier Twinfork took without seeing the change: worth «read», none is written now. */
  unseen?: true;
  /** Accepted with «Nothing differs»: what said so. */
  proof?: SameBy[];
}

/** A change of a branch told as changes, as the counts name it. */
export interface ToldRow {
  /** Its number in the list, from 1. */
  n: number;
  name: string;
  /** Of one not accepted whole, the names of its parts that are. */
  parts?: string[];
  /** Absent — not told apart by piles. */
  pile?: Pile["pile"];
}

/** Where the person stands on a branch told as changes (review/told.ts): each change is in one of the three lists. */
export interface ToldStanding {
  accepted: ToldRow[];
  /** A comment on it waits for the agent: nothing for the person to do, and it is not accepted. */
  commented: ToldRow[];
  /** Still the person's to decide. */
  open: ToldRow[];
  /** Read, not accepted: they cannot be shown. Absent — not told apart from the others. */
  read?: ToldRow[];
  /** The places of the diff no change names: «package-lock.json:33-35». */
  untold: string[];
  /** Comments that hold the merge on changes the branch has no more: in none of the lists, so they are said apart. */
  strays: number;
}

/** A comment of no item: on the whole branch, or on a change of it. */
export interface BranchNote extends PersonRemark {
  /** The round it was written in, whose code its lines are of. Which round it goes back with — `noteRound` (notes.ts). */
  round: number;
  /**
   * The round it went back to the agent with, as the branch's file says it (`toBranch`, notes.ts): the file does not bring the
   * stamps of the rounds. Absent — `noteRound` reads it off the stamps.
   */
  sentIn?: number;
  /**
   * The reason of the branch it is about, or a part of one, by its key (reasons/key.ts); its code is another since — by the key
   * it has now, from the next word on it (review/changes.ts `followed`). Absent — the branch as a whole.
   */
  reason?: string;
  /** That change in words and lines. Absent — of the whole branch, or said before 2026-12-23 (its words name the change). */
  change?: NoteChange;
  /** «Take it out» was pressed: the change is to be put back as in base. Its words start the text. */
  take?: true;
  /** What the agent answered, oldest first. Absent — nothing. */
  answers?: AgentReply[];
  /**
   * The person took it back at this ISO time: it stays, struck out, and holds nothing.
   * `sent` — the agent had it by then: the next return tells it withdrawn (`withdrawalsToTell`).
   */
  withdrawn?: { at: string; sent: boolean };
  /** The person accepted the change after it (`settleNotes`): it holds nothing. `sent` — the agent had it, and owes an answer. */
  accepted?: { at: string; sent: boolean };
}

export interface PersonVerdict extends MessageBase, OnPart {
  from: "person";
  /** `unaccept` takes an accept back (the item is unseen again). */
  type: "accept" | "unaccept";
  /** «refactoring, nothing on screen» for a file accepted without looking. */
  note?: string;
  /** An accept: the signature of what was accepted (signature.ts) — it holds while that is the same. */
  sig?: string;
  /** An accept of a data item: each value it showed, signed apart (`valuesOf`) — dropping one keeps the accept. */
  vals?: string[];
  /** An accept: what was accepted, in one line («Expenses → Website»), for the history. */
  was?: string;
  /**
   * An accept of an edit: whether anything of it had been on screen by then (pile-rule.ts `pileOf`). The keeper's word, read off
   * the review as the accept is written — no button says it. Absent — of another item, or written before edits kept it.
   */
  seen?: boolean;
  /** An accept given with the others of «Nothing differs»: what said so. It is taken back once that is contradicted. */
  proof?: SameBy[];
}

export interface AgentReply extends MessageBase {
  from: "agent";
  /** taken — working on it; done — changed the code (text: what); answered — words only. */
  type: "taken" | "done" | "answered";
  /** What is answered: id of a PersonRemark or a PersonObjection of the same item, or of the BranchNote that holds it. */
  re: string;
  text?: string;
  /** It cannot be shown, and why. As the agent wrote it: read by `readCannot` (reasons/cannot.ts). */
  cannot?: Cannot;
}

/**
 * One Effect of a Root cause, as the person saw it when objecting. An echo on screen is
 * found again by its page and anchor keys (its label when it has no keys); a folded item of parts
 * 2–3 by its review item id.
 */
export interface EffectRef {
  /** Page (path + search) it was seen on. */
  page: string;
  /** «VAT», «Cell “Net”». */
  label: string;
  /** The element's anchor keys «side␟anchor key» (`effectKey`, compare/anchor.ts; EchoRef.keys); empty — not on screen then. */
  keys: string[];
  /** What the screen showed in each version (an echo on screen). */
  value?: ValuePair;
  /** A folded item under the root: its review item id. */
  item?: string;
}

/**
 * «this element should not have changed» about one Effect of a Root cause, in the root's
 * thread. The root's accept does not cover it: it holds the branch «not ready» until withdrawn.
 */
export interface PersonObjection extends MessageBase {
  from: "person";
  type: "objection";
  effect: EffectRef;
  /** What should have happened instead; empty — the objection says it all. */
  text?: string;
}

/** The person takes an objection back (the agent answered, or it was a mistake). */
export interface PersonWithdraw extends MessageBase {
  from: "person";
  type: "withdraw";
  /** The objection withdrawn: id of a PersonObjection of the same item. */
  re: string;
}

export type Message = PersonRemark | PersonVerdict | PersonObjection | PersonWithdraw | AgentReply;

/**
 * What the person decided, from the thread: the last of remark / accept / unaccept wins. `changed` —
 * accepted, but seen in a later round as something else: open again, like `unseen`. `fixed` — the person's last word
 * is a remark and the agent's latest answer to it is «done»: the comment is the person's again, the
 * item is open — to accept or to comment again. Nothing goes back to the agent for it until the person speaks.
 */
export type Verdict = "unseen" | "accepted" | "remark" | "changed" | "fixed";

/** Where the last remark stands with the agent; null — there is no remark. */
export type AgentState = "waiting" | "taken" | "done" | "answered";

/** An objection with where it stands. `open` — not withdrawn: it holds readiness. */
export interface ObjectionState {
  objection: PersonObjection;
  agent: AgentState;
  open: boolean;
}

/**
 * The review counted in DECISIONS — the unit the head of the panel says: a group
 * of changes (src/compare/groups.ts) is one, a step that stands under its element is decided with it, every other item,
 * file, test of base is one. Every place that says «N of M accepted» reads this and no other count (review/decisions.ts).
 */
export interface DecisionCount {
  total: number;
  accepted: number;
  /** Decisions that keep the branch from being ready: one of their items is not accepted or holds an open objection. */
  open: number;
  /** Accepted decisions with an item accepted in an earlier round that this round has not seen. */
  recheck: number;
  /** Of `open`, those with an item under «Earlier states» nobody has said a word on. */
  earlier: number;
  /** Cards not accepted: to be shown, and shown but not decided. */
  toShow: number;
  /** «Nothing differs» waits for its one accept. */
  toAccept: 0 | 1;
  /** Of what cannot be shown, how many are not read. No part of `total`. */
  toRead: number;
}

/** A file of `Readiness.unproven`: its item and its runs the screen cannot prove (each with its `beyond`). */
export interface UnprovenFile {
  /** The review item of the file (`file␟<path>`). */
  id: string;
  path: string;
  rows: Unshown[];
}

/**
 * What holds a merge without --force, in the order a refusal says it: the going round was not compared on screen; something
 * is not decided (an item, an objection, one to recheck, a comment on the whole branch); places the screen cannot prove that
 * the person has not said they checked (`Readiness.unproven`); code of the branch that no change it is told as names
 * (`ToldStanding.untold`); what cannot be shown and is not read.
 */
export type MergeHold = "not-compared" | "undecided" | "unproven" | "untold" | "unread";

/** Why a review file does not read: the text is no JSON, or it is no review this Twinfork knows. */
export type Unreadable = "not-json" | "shape";

/** The agent's copy of the review in the branch does not read: its answers are not taken. */
export interface AgentFileUnreadable {
  why: Unreadable;
  /** The keeper had the review itself; false — what the person said was in that file alone, and is not read either. */
  kept: boolean;
}

/** Every open item and whether the branch is ready to merge (review/readiness.ts). */
export interface Readiness {
  /**
   * The branch is told as changes: they are what the person decides, and `decisions` counts them. Twinfork's own list is a check
   * then — an item of it holds the merge only once the person spoke on it (`open`). Absent — the list is what is decided.
   */
  told?: ToldStanding;
  /** Nothing holds it (`holds` is empty): the one «ready to merge» — a merge without --force goes exactly then. */
  ready: boolean;
  holds: MergeHold[];
  /**
   * The files not decided with runs the screen cannot prove (branchmap/beyond.ts: «Not provable here», «Not seen by eye»),
   * cut to those runs (review/unshown-rows.ts `openBeyond`). Each holds the merge until the person says they checked it
   * themselves — an accept with `CHECKED_NOTE` (review/by-eye.ts); [] — none.
   */
  unproven: UnprovenFile[];
  /** «Nothing differs», list order: both blocks are drawn from here, not counted anew (review/piles.ts). */
  same: SameRow[];
  /** «Cannot be shown», list order. */
  reads: ReadRow[];
  accepted: number;
  total: number;
  /** Items that keep it from being ready, list order. */
  open: string[];
  /** Open objections to Effects: each holds the branch not ready, accepted root or not. */
  objections: number;
  /**
   * Accepted items this round has not seen — accepted in an earlier one, their page not opened since: still
   * accepted, but they hold the branch not ready. List order; not in `open`.
   */
  recheck: string[];
  /**
   * The comments on the whole branch and on its changes made this round that hold it (`holdingNotes`), questions
   * aside (answered in words, they hold nothing). Each holds the branch not ready, as a comment on an item does, until the
   * agent's next commit opens a new round.
   */
  notes: number;
  /** Of `notes`, those on a change of the branch, not on the branch as a whole. */
  onChanges: number;
  /**
   * Of `total` and `accepted`, the files: while the count holds files only, the head says
   * «Nothing to accept · N files not checked». `byWait` — those not accepted, by why they wait
   * (`fileWait`): `cannot-see` is «N files to look at», `in-part` goes by `partPages`, those pages, each once: «N pages to
   * look at», and the other two are «not checked» (`notCheckedOf`).
   */
  files: {
    total: number;
    accepted: number;
    byWait: FileWaits;
    partPages: number;
    /** The lines of the files that wait on `unshown` — «N lines to look at» (review/unshown-rows.ts). */
    unshownLines: number;
  };
  /** Of `open`, the items under «Earlier states» nobody has said a word on (`leftWithoutVerdict`). */
  earlier: number;
  /**
   * The same review in decisions, not items (`DecisionCount`): what every counter on a screen, in the CLI, in a refusal and in a
   * commit message says. `accepted`, `total`, `open`, `recheck` and `earlier` above stay the items' — they say what holds the
   * merge, item by item, and what `feedback.md` lists.
   */
  decisions: DecisionCount;
}

/** What the list tells the review after a visit (see `see`). */
export interface SeenUpdate {
  upsert?: Subject[];
  /** Item id → changed files of the branch it leads to. */
  files?: Record<string, string[]>;
  /** Item id → the edits it comes from (`ReviewItem.edits`): the keeper's own word, no tab says it. */
  edits?: Record<string, string[]>;
  /** Items whose state was visited and no longer differs. */
  gone?: string[];
  /** Items that left the list for good (a stale guess): removed only if nobody wrote about them. */
  drop?: string[];
  /**
   * Items the list found to be another's change on another page (one change in the code — `from` → `into`):
   * `from` joins `into` with its pages and its thread (review/join.ts); nothing said is lost.
   */
  moved?: Record<string, string>;
  /**
   * An upserted element of several pages → the page it is on screen on now. The
   * keeper stamps that page with the going round (`PageResult.seenIn`); the item's other pages keep the round they were
   * seen in — «to recheck» goes once each of them is seen.
   */
  seenOn?: Record<string, string>;
  /**
   * The branch commit whose page this tab compared on screen — its frames
   * on that commit, the page's list done. The going round of that commit is opened by the person (`Round.openedAt`);
   * another round's commit opens nothing. Taken only from the portal's routes, under its token.
   */
  opened?: string;
}

/**
 * What the person says on an item: a remark or a question, a verdict — or, on a Root cause, an
 * objection to one of its Effects and its withdrawal. One input for the store, the
 * routes and the screen.
 */
export type SayInput =
  | {
      type: "remark";
      text: string;
      question?: boolean;
      /** A fix, though it ends in «?». With `re` — the person's saved remark of that id is changed to a fix in place. */
      fix?: boolean;
      re?: string;
      ask?: "proof";
      group?: RemarkGroup;
      /**
       * On the whole branch: the change it is about, by its key and by the names it is told by (two may have one key, and the
       * code may be another by now); `lines` — those of it alone, `decision` — that decision of the agent in it, by its words
       * (one of the two). What the comment keeps of them (`BranchNote.change`) is read
       * from the branch, not taken from here.
       */
      reason?: string;
      change?: { name: string; part?: string };
      lines?: LinesAt;
      decision?: string;
      /** «Take it out» was pressed, and its words are still there. */
      take?: boolean;
    }
  | {
      type: "accept" | "unaccept";
      note?: string;
      part?: string;
      /** Sent with others («Accept N», A on a group) — a critical test item refuses it; never written down. */
      batch?: boolean;
    }
  | ObjectionInput;

/**
 * An Effect as the screen names it — an echo on screen by its page and anchor keys (its
 * label when it has none), or a folded item by its review item id.
 */
export interface EffectAddress {
  page?: string;
  keys?: string[];
  label?: string;
  item?: string;
}

/**
 * An objection to an Effect of a Root cause, or its withdrawal. The effect is addressed
 * as an echo on screen (its page and anchor keys, or its label when it has none) or as a folded
 * item (`item`); the store writes down the effect as the root has it.
 */
export type ObjectionInput =
  | { type: "objection"; effect: EffectAddress; text?: string }
  | { type: "withdraw"; re: string };

/**
 * Why a merge is refused, as a code: the portal decides by it — «Merge anyway» for a round not
 * compared or items not accepted — never by the words, which may change. The table of every refusal, the state it comes
 * from and its next step — src/review/refusals.test.ts.
 */
export const MERGE_REFUSALS = [
  /** The branch is already in main. */
  "merged",
  /** The branch's tip is in main, the commit the review looked at is not: it was set back to main. */
  "reset",
  /** The pair never came up on the branch's commit: nothing was checked. */
  "not-reviewed",
  /** The branch took main in after the check. */
  "base-moved",
  /** The review looked at a snapshot of uncommitted work. */
  "uncommitted",
  /** New code after the check and the review is stopped: no round comes by itself. */
  "stopped",
  /** New code after the check; the review comes up on it by itself. */
  "new-commit",
  /** The going round was not compared on screen — «Merge anyway» goes past it. */
  "not-compared",
  /** Places the screen cannot prove, not checked by the person — the command line's --force goes past them. */
  "unproven",
  /** Items not accepted — «Merge anyway» goes past them. */
  "not-ready",
  /** The checkout of the branch is in the middle of a merge or a rebase: nothing is written into it. */
  "agent-busy",
  /** No main branch, or only a remote one. */
  "no-main",
  "no-local-main",
  /** Main is checked out in no folder, and this git cannot merge without one (older than 2.38). */
  "main-not-open",
  /** The main checkout is in the middle of a merge or a rebase (an interrupted merge, say). */
  "main-busy",
  /** The main checkout has uncommitted changes. */
  "main-dirty",
  /** An untracked review file of main is in the way. */
  "untracked",
  /** The branch began on another one's work that main does not have: that one goes first. */
  "earlier",
  /** The branch and main changed the same places (`conflicts`). */
  "conflict",
  /** git itself failed; nothing changed. */
  "failed",
] as const;
export type MergeRefusal = (typeof MERGE_REFUSALS)[number];

/**
 * Merge into main: done, or why not (conflicting files listed). `resultCommit` — the commit with the final review that the
 * branch got before the merge failed; absent — nothing changed anywhere. `stays` — main was open in no folder and moved by
 * itself: the project's folder is where it was. `agentTold` — a session of the branch was waiting and hears of the merge.
 */
export type MergeResult =
  | { ok: true; sha: string; stays?: KeptFolder; agentTold?: true }
  | {
      ok: false;
      code: MergeRefusal;
      reason: string;
      conflicts?: string[];
      resultCommit?: string;
    };

/** What the merge dialog says with its press. */
export interface MergeAsk {
  /** The branch commit the dialog opened on; a newer one is refused as «new commit». */
  seen?: string;
  /** The files of `Readiness.unproven` the person ticked «I checked these N myself» for. */
  checked?: readonly string[];
  /** «Merge without them»: the files not committed that stay out of the merge. */
  without?: readonly string[];
}

/** The work of the review that is not committed, as the merge dialog asks for it (`Reviews.uncommitted`). */
export interface UncommittedWork {
  /** The snapshot the review shows: what a commit by Twinfork takes. */
  of: string;
  /** The branch commit the files are counted against: the one a merge without them takes. */
  tip: string;
  /** Every file of it the branch's commits do not have. */
  files: string[];
  /** The branch has code of its own without them: it can be merged as it is, the files left out. */
  rest: boolean;
  /** A commit message to start from. */
  message: string;
  /** The agent was asked to commit exactly these files. */
  asked?: true;
  /** The agent was asked for more and committed the rest: these are what it left out. */
  leftOut?: true;
}

/** The project's folder a merge leaves as it is: the branch it is on (null — on none) and main, which it can go to. */
export interface KeptFolder {
  main: string;
  path: string;
  branch: string | null;
}

/** «Switch folder to main»: done, or git's reason against it — the folder is as it was. */
export type Switched = { ok: true; main: string } | { ok: false; reason: string };

/** A refusal's code from an answer of the keeper (the body of a 409, a thrown error): an unknown one is `failed`. */
export const mergeRefusalOf = (code: unknown): MergeRefusal =>
  (MERGE_REFUSALS as readonly unknown[]).includes(code) ? (code as MergeRefusal) : "failed";

/** Why a discard is refused. */
export type DiscardRefusal =
  /** The branch is main. */
  | "main"
  /** The branch is checked out in a folder: `command` frees it. */
  | "checked-out"
  /** The pair could not be removed (a step of it still runs): nothing was deleted, the branch is there. */
  | "pair-busy"
  /** git could not delete the branch. */
  | "failed";

/** Discard: done — `sha` is the tip of the branch deleted (`git branch <name> <sha>` restores it) — or why not. */
export type DiscardResult =
  | { ok: true; sha: string }
  | { ok: false; code: DiscardRefusal; reason: string; command?: string };
