// The compare screen's state and actions — the contract between the controller (main
// session: iframes, agents, diff) and the components around it (toolbar, list, lens, banners).
// Components read state through useCompare() and change it only through the actions.

import { useSyncExternalStore } from "react";
import type { WakeState } from "../../../adapters/types.js";
import type { BaseTestsReply, TestsMode } from "../../../basetests/types.js";
import type { BranchMap } from "../../../branchmap/types.js";
import type { Anchor } from "../../../compare/anchor.js";
import {
  type Answering,
  NOT_ANSWERING,
  neitherAnswers,
  type Unavailable,
} from "../../../compare/answering.js";
import type { ChangesTold } from "../../../compare/change-numbers.js";
import type { PointedGroup } from "../../../compare/highlight.js";
import type { PartsAsked } from "../../../compare/parts-here.js";
import type { DecisionKey } from "../../../compare/protocol.js";
import type { PlayItem } from "../../../compare/replay.js";
import { wordsGoTo } from "../../../compare/rows.js";
import { initialSessionState, type SessionState } from "../../../compare/session.js";
import type { Step } from "../../../compare/steps.js";
import type { UncoverAsk } from "../../../compare/uncover.js";
import type { PairView, WaitingService } from "../../../compare/view.js";
import type { NoisyField, NoisyFields } from "../../../data/types.js";
import type { PressStep } from "../../../places/press.js";
import type { PlacesReply } from "../../../places/types.js";
import type { DocumentAnswer } from "../../../proxy/types.js";
import type { ReasonFile } from "../../../review/change-code.js";
import type { CodeFile } from "../../../review/code.js";
import { verdictOf } from "../../../review/thread.js";
import type {
  DiscardResult,
  EffectAddress,
  KeptFolder,
  MergeAsk,
  MergeResult,
  SayInput,
  Switched,
  UncommittedWork,
} from "../../../review/types.js";
import type { RoundKind } from "../../../round/slice.js";
import type { BranchCommits, DbPoint, Pair, Returned, Side } from "../../../types.js";
import type { AgentHere, ReviewState, StartResult } from "../../keeper";
import { createStore } from "../store";
import type { OldData, Preparing } from "./fresh-play";
import type { HandSigningIn } from "./hand-sign-in";
import { clearRefusal, endsRefusal, itemLeft } from "./review/refusal";

/** The open change whose code stands under the site. */
export interface ChangeCodeOf {
  /** The reason's key. */
  id: string;
  files: readonly ReasonFile[];
  /** What of it to keep in sight above the strip; null — it is not on screen, or is on its way there. */
  place: Anchor | null;
}

/** The session's state (src/compare/session.ts) plus what only the screen knows. */
export type CompareState = SessionState & {
  /**
   * "not-ready": the pair is still starting or failed — the screen links to its status. "waiting":
   * the pair is up, no web app has answered «/» yet (`appWait` says which and since when).
   */
  status: "loading" | "ready" | "not-ready" | "waiting" | "error";
  error: string | null;
  view: PairView | null;
  /**
   * Status "waiting": the services
   * the screen waits for, since when it asks for the view (every 2 s), and whether it gave up — past
   * the limit the person asks again («Try again», `waitAgain`); null — not waiting.
   */
  appWait: { services: WaitingService[]; since: number; over: boolean } | null;
  /** Selected app (service name) when the project has several web apps. */
  app: string | null;
  /** The item panel is expanded (L); collapsed it is a strip or a bar. */
  panelOpen: boolean;
  /** The branch's review as the pair keeper has it (both tabs see the same). */
  review: ReviewState | null;
  /** Changed files of the branch and where they show («Branch»). */
  branchmap: BranchMap | null;
  /** The dialog of a decision about the branch over the screen (Summary, Send back, merge, discard). */
  sheet: Sheet | null;
  /**
   * The composer: the pending «open the comment box on this» — `comment` /
   * `object`. `n` counts the requests, so the same item twice is two: the box unfolds and takes the focus each time.
   * The box answers a request once and takes it (`takeComposer`): null — none waiting, so a box drawn anew (the panel
   * folded and unfolded, moved) is not opened again. Whether the box is open is the folds' (`composer`), not this.
   */
  composer: ComposerAsk | null;
  /** What the keeper did not give the screen: said in a banner with «Retry». */
  failed: LoadPart[];
  /** Do both versions answer on the pair as it is now: a scenario run is played only then. */
  answering: Answering;
  /**
   * Counts the frames' loads: they load anew on each — a view's load, the pair up again (on a new
   * commit, or by hand), «Reload».
   */
  frameLoads: number;
  /** The load (`frameLoads`) that opens the versions as on a first visit, on the page `at`: the browser lets go of all they keep there. */
  firstVisit: { load: number; at: string } | null;
  /**
   * Why each version does not answer now (null — it answers); while any does not, the
   * session's `paused` lists it and the list holds still.
   */
  unavailable: Record<Side, Unavailable | null>;
  /**
   * What the proxy last gave a silent version's page (its app's service), asked once the
   * version went silent — the likely reason (`silentReason`); null — the proxy gave none.
   */
  answers: Partial<Record<Side, DocumentAnswer | null>>;
  /**
   * The pair as the keeper last said it (its events) — where each version's restart is,
   * for the banner «Versions restarting»; null — no event yet.
   */
  pair: Pair | null;
  /**
   * The keeper removed the pair — the frames are let go (`about:blank`: the next pair
   * may get its ports one day) and a banner says so, until a view of the pair loads again (the
   * branch reviewed anew: the same hash).
   */
  removed: boolean;
  /** It was removed by «Discard branch»: the branch is deleted, there is nothing to start again. */
  discarded: boolean;
  /**
   * A or C was pressed in a site's frame: the screen points at the «✓ Accept» / «✎ Comment» of what they are of — `item`, the
   * selected item's uid, or on a branch told as reasons the key of its open change or part — a dashed outline, no focus (the page never moves the focus to a decision
   * button). The decision is the person's click, or a key the portal hears itself. Gone with a decision, another item or change,
   * the composer opening, or after `POINT_MS`; `n` counts the requests (the timer of an older one clears nothing).
   */
  decisionPoint: { kind: DecisionKey; item: string; n: number } | null;
  /**
   * The project's noisy fields — marked by the
   * person (`.twinfork/noise.json`) and found by base's second asks; null — not read yet.
   */
  noise: NoisyFields | null;
  /**
   * What the keeper says of the tests of base on the branch's code — the state of its run (a line of state: running,
   * failed, passed; the items are the list's). null — not read yet; `on: false` — the project did not ask for them.
   */
  baseTests: BaseTestsReply | null;
  /** Card B: the uid of the test item whose whole failure and diff are over the canvas; null — closed. */
  testCard: string | null;
  /** The data item whose band «Data» is open over the canvas; null — none. */
  dataBand: string | null;
  /**
   * The repo-relative path of the branch file whose lines are open in the
   * strip over the canvas; null — none. A file is a subject of the screen like an item, and one at a time: opening it
   * clears the selection and the lens, selecting an item or opening a lens closes it (`simpleStore`'s `set`).
   */
  openFile: string | null;
  /**
   * A branch told as reasons: the open change, its code in the strip under the site (ChangeCode.tsx); null — closed. A
   * subject of the screen like `openFile`, by the same rule.
   */
  changeCode: ChangeCodeOf | null;
  /** How many times the agent's reasons changed with the pair where it is: the panel reads them again by it. */
  reasonsRev: number;
  /** The files whose lines were opened in the strip, each in the round it was opened in (`fileOpened`). */
  openedFiles: readonly string[];
  /**
   * Where each edit shows — its places, the records known, what the search for them found (src/places/); null — not read yet.
   * Found by the search is not shown: «shown» is the person's screen only (`EditPlace.shownOn`).
   */
  places: PlacesReply | null;
  /** Can an agent take a remark of this branch, and how to connect one; null — not asked yet. */
  agent: AgentHere | null;
  /** A way is about to be played (fresh-play.ts); `back` — both databases go back for it first. */
  preparing: Preparing | null;
  /** The person signs in to the versions in a window of its own (hand-sign-in.ts); null — nobody does. */
  handSignIn: HandSigningIn | null;
  /** They did, here or on a page before this one: a sign-in page they asked for themselves is no closed door. */
  signedByHand: boolean;
  /** Grows as they did: what is open is shown anew, on the pages that were closed. */
  handSigned: number;
  /** The ways last played on other data than the review began with, by their names. */
  oldData: Readonly<Record<string, OldData>>;
};

const openedKey = (s: Pick<CompareState, "review">, path: string): string =>
  `${s.review?.review.rounds.at(-1)?.n ?? 0}␟${path}`;

/** The person opened the lines of `path` in the going round: an accept of it is a look, not «without viewing». */
export const fileOpened = (
  s: Pick<CompareState, "review" | "openedFiles">,
  path: string,
): boolean => s.openedFiles.includes(openedKey(s, path));

/** What the screen loads from the pair keeper besides the view. */
/**
 * Whether the review takes a decision now — not while the branch version is on an older commit (`Pair.older`):
 * decisions belong to the latest one. The one rule every write to the review reads: the buttons and keys that decide
 * (`useSay`, `pressKey`), «Send back» and «Merge», and the controller's writes themselves (`say`, `returnWork`, `merge`,
 * the list's `seen`), which refuse without asking the keeper.
 */
export const canDecide = (state: Pick<CompareState, "pair">): boolean => !state.pair?.older;

/**
 * Whether the review takes an «Accept» now — a decision (`canDecide`) and a comparison
 * that is not paused (`neitherAnswers`: nothing compared, so nothing to accept). Every input that accepts reads this one rule:
 * the buttons (`useCanAccept`), A (`pressKey`), a group's «Accept all», the lens and the site's frame, and the controller's
 * `say` itself. Comments, questions, send back stay.
 */
export const canAccept = (state: Pick<CompareState, "pair" | "unavailable">): boolean =>
  canDecide(state) && !neitherAnswers(state.unavailable);

export type LoadPart = "review" | "branchmap" | "schema";

/**
 * What the composer speaks about: a remark or a question on an item, or an objection to an Effect of the
 * Root cause `item` — written in the box, or, once written, its thread there.
 */
export type ComposerTarget =
  | { item: string; mode: "comment" | "question"; row?: ComposerRow }
  | { item: string; mode: "objection"; effect: EffectAddress };

export type ComposerAsk = ComposerTarget & { n: number };

/**
 * A comment or a question asked from a row of the lens — still the
 * item's (no new addressee), the row its chip: its number in the lens and its words.
 */
export interface ComposerRow {
  n: number;
  change: string;
}

/**
 * The state patch of `comment` / `object`: the panel open (the box lives in it, a collapsed bar or rail has none), a new
 * request for the composer, and no pointer at a decision button any more — the person is deciding.
 */
export function askComposer(
  state: Pick<CompareState, "composer">,
  target: ComposerTarget,
): Pick<CompareState, "panelOpen" | "composer" | "decisionPoint"> {
  return {
    panelOpen: true,
    composer: { ...target, n: (state.composer?.n ?? 0) + 1 },
    decisionPoint: null,
  };
}

/**
 * `comment`, `object` and `takeComposer` over a store's `set` / `get`: the one reading of «open the box on this»
 * for the controller and the fixtures (the scenarios' page has no box, its actions do nothing).
 */
export function composerActions(
  set: (patch: Partial<CompareState>) => void,
  get: () => CompareState,
): Pick<CompareActions, "comment" | "object" | "takeComposer"> {
  return {
    comment: (item, opts) =>
      set(
        askComposer(
          get(),
          commentTarget(wordsGoTo(get().review?.review, get().selection, item), opts),
        ),
      ),
    object: (item, effect) => set(askComposer(get(), { item, mode: "objection", effect })),
    takeComposer: (n) => {
      if (get().composer?.n === n) set({ composer: null });
    },
  };
}

/** What `comment` takes besides the item: a question, and the lens's row it is about. */
export interface CommentOpts {
  question?: boolean;
  row?: ComposerRow;
}

/** The target `comment(item, opts)` asks for. */
export const commentTarget = (item: string, opts?: CommentOpts): ComposerTarget => ({
  item,
  mode: opts?.question ? "question" : "comment",
  ...(opts?.row ? { row: opts.row } : {}),
});

export type Sheet =
  /** «Send back to agent»: what goes to the agent; `updateFromMain` — asked to take main in too. */
  | { kind: "return"; updateFromMain?: boolean }
  /** Merge or discard the branch. `seen` — the branch commit the screen stood on when the dialog opened. */
  | { kind: "merge"; seen?: string }
  | { kind: "discard" }
  /** «Start over…»: take back every accept and comment of the review. */
  | { kind: "start-over" }
  /** «Summary» of the branch. */
  | { kind: "summary" };

export interface CompareActions {
  setTop(side: Side): void;
  toggleTop(): void;
  /** The site in use (no frames, clicks are its own), or back at the changes. */
  toggleHighlight(): void;
  /** Every change of the page framed, or the one in hand alone. */
  toggleOverview(on?: boolean): void;
  /** Back to the change in hand, from the overview or the site in use. */
  oneChange(): void;
  /** Select an item (null — none); an edit not on screen is gone to. `back` — a step back along the way (K). */
  select(id: string | null, back?: boolean): void;
  /** Select what a show has brought to: it is not lit on the page again (session.selectShown). */
  selectShown(id: string): void;
  /** Select a task (null — none); the entry selection goes (SessionState.selection). */
  selectTask(uid: string | null): void;
  next(): void;
  prev(): void;
  setPanelOpen(open: boolean): void;
  openLens(id: string | null): void;
  /** The lens shows what the chosen edit made of its element (`state.part`), or the whole element. */
  setLensPart(on: boolean): void;
  /** The lens of a group (its key; null — close the lens), shown by its kind (`compare/group-lens.ts`). */
  openGroupLens(key: string | null): void;
  /** The member of the group in the lens shown large. */
  pickInGroupLens(uid: string): void;
  /** The frames resized: the agents measure the lens's element again; its rects stay until they answer. */
  measureLens(): void;
  /** The window's px above the lens (null — the whole): the element in the lens is centred there (session.setLensRoom). */
  setLensRoom(room: Record<Side, number | null>): void;
  /** The lens's switch: its element as in the state `key` in both versions; null — «Now». */
  chooseLensState(key: string | null): void;
  /**
   * Show another app of the pair; the list starts anew at `path` (none — the view's first route). «Open / in
   * play» of a file of another app.
   */
  setApp(service: string, path?: string): void;
  setShowAll(on: boolean): void;
  retryLogin(): void;
  /**
   * Open the versions signed in with the test user (true) or anonymous; reloads both. The
   * screen calls it when its address changes — elsewhere switch the address (setLoginInAddress).
   */
  setLogin(on: boolean): Promise<void>;
  toggleMirror(): void;
  setMode(mode: "overlay" | "split"): void;
  toggleMode(): void;
  /** «Stay here» under a stopped route. */
  dismissRoute(uid: string): void;
  /** «Drop» / «Drop all» under «Earlier states»: entries of states the person left go. */
  dropLeft(uids: readonly string[]): void;
  /** The pointer on the block of values base says differently on another open: their elements framed. */
  pointNoise(on: boolean): void;
  /** The group the panel points at (`compare/highlight.ts`); null — none. */
  pointGroup(point: PointedGroup | null): void;
  /** The member of the pointed group whose chip the pointer is on; null — none. */
  pointMember(uid: string | null): void;
  /** The entries the panel's tab does not list: not drawn on the page (the selected one is); [] — the tab lists all. */
  /** `round` — under the «Round N» tab, what the round brought to each listed item: said on the page. */
  hideOffTab(uids: readonly string[], round?: Readonly<Record<string, RoundKind>>): void;
  stopRun(): void;
  /** Scenarios one after another; verdicts and the summary come in state.scenarios. */
  /** `auto` — the screen starts them by itself (the agent's scenarios on opening), not the person. */
  playScenarios(items: PlayItem[], mode: "all" | "step", auto?: boolean): void;
  /**
   * A way played from the data the review began with: if only plays wrote since, both databases are put back first. `putBack` —
   * whoever wrote: the person said so. Resolves with whether it was played — another play, or «Stop», may have taken its place.
   */
  playAfresh(items: PlayItem[], mode: "all" | "step", putBack?: boolean): Promise<boolean>;
  /** The versions were opened logged out for a change only a guest sees (`PairView.login.guest`): signed in again. */
  signInAgain(): Promise<void>;
  /** The person signs in themselves, in a window that opens; again — they closed or lost it. */
  signInMyself(): void;
  cancelSignIn(): void;
  /** The window goes out round the place a show brought to, in each version that has it, and comes back (compare/showing.ts). */
  showPlace(place: Anchor): void;
  /** What is inside the open change of a branch told as reasons, to be found on the site (compare/parts-here.ts); null — none. */
  placeParts(asked: PartsAsked | null): void;
  /**
   * The changes of a branch told as reasons (null — it is not), and which of them is open: the numbers on the site are theirs, and
   * the open one stands out there.
   */
  tellChanges(told: ChangesTold | null): void;
  /** The person is on one of them (null — on none): shown on the site, or — `lens` — in the lens. */
  choosePart(part: number | null, lens?: boolean): void;
  /** «Skip» of the slow show: the rest plays at once. */
  skipShow(): void;
  /** The person did something of their own during a show: the window is back at once. */
  liftShow(): void;
  /** Step mode: the next step, or the rest without pausing. */
  nextStep(rest?: boolean): void;
  /** Step mode: play on through the run's step `target` (0 is the start page), pause after it. */
  stepTo(target: number): void;
  startRecording(): void;
  stopRecording(): RecordedScenario | null;
  /** A verdict or a remark on a review item. */
  say(item: string, input: SayInput): Promise<void>;
  /** A change of a branch told as reasons accepted by its keys and its parts', or that taken back. */
  acceptChanges(keys: readonly string[], on: boolean): Promise<void>;
  /** The one accept of «Nothing differs», or that taken back: the rows as they were drawn (`Readiness.same`). */
  acceptSame(ids: readonly string[], on: boolean): Promise<void>;
  /** What cannot be shown marked read, or not read, by its rows (`Readiness.reads`): it is never accepted. */
  markRead(ids: readonly string[], on: boolean): Promise<void>;
  /** «Start over»: every accept and comment of the person is taken back (the keeper clears them, the screen follows its event). */
  startOver(): Promise<void>;
  /** «Accept»: accept the item, then select the next one nobody has decided on (main-act.ts `nextToDecide`). */
  accept(item: string): Promise<void>;
  /**
   * «Send back to agent»: commits feedback.md and the rest into the branch; `updateFromMain` — it
   * also asks the agent to take main in, `commit` — to commit the reviewed work.
   */
  returnWork(opts?: { updateFromMain?: boolean; commit?: boolean }): Promise<Returned>;
  /** Who would pick up «Send back to agent»: an agent session that listens, or nobody. */
  wakeState(): Promise<WakeState>;
  /** «↩ Chat»: a session of the branch has a chat to go back to. */
  hasChat(): Promise<boolean>;
  /** Open that chat in the agent's app; throws when it could not. */
  openChat(): Promise<void>;
  /** The edit of these files from git — the panel of code of «Refactoring». */
  codeOf(paths: readonly string[]): Promise<CodeFile[]>;
  /** `how.seen` — by default the commit the screen stood on as the dialog opened. */
  merge(force: boolean, how?: MergeAsk): Promise<MergeResult>;
  /** The reviewed work that is not committed; null — nothing of it is left out. */
  uncommittedWork(): Promise<UncommittedWork | null>;
  /** «Commit it myself»: that work (`of` — the snapshot the dialog named) as one commit of the branch. */
  commitWork(of: string, message: string): Promise<{ sha: string }>;
  /** The project's folder a merge would leave on its branch (main open nowhere); null — main is open in a folder. */
  folderKept(): Promise<KeptFolder | null>;
  /** That folder goes to main: the button of «Merged into main». */
  switchToMain(): Promise<Switched>;
  discard(): Promise<DiscardResult>;
  /** Open an address in both versions (the branch map's «Open»). */
  open(path: string): void;
  /** Look for records of a place of an edit (`EditPlace.key`) out of sight, a portion more («Look further»). */
  searchPlace(key: string): void;
  /** «Stop»: the search ends; what it found stays known. */
  stopSearch(): void;
  /** Press the app's buttons to the edit `uid` in both versions, from the address `path` (`PressedWay`). */
  walkTo(uid: string, path: string, steps: readonly PressStep[]): void;
  /**
   * Press the page's tab `tab` in both versions on `path` (opened first when the
   * screen is elsewhere) — «Open Website → Summary» of the card `uid` of a component not drawn.
   */
  openTab(uid: string, path: string, tab: string): void;
  setSheet(sheet: Sheet | null): void;
  /**
   * Open the comment box on an item (the remark, or with `question` a question): the composer at the foot of the
   * review panel unfolds on it and takes the focus (review/Composer.tsx). The one way to it from the panel's rows and keys.
   */
  comment(item: string, opts?: CommentOpts): void;
  /** «Shouldn't change» on `effect` of the Root cause `item`: the composer as an objection, or the objection's thread. */
  object(item: string, effect: EffectAddress): void;
  /** The box has answered request `n` (state.composer): the request is gone; a newer one stays. */
  takeComposer(n: number): void;
  /** The server's answers over the pages are put away. */
  dropTexts(): void;
  /**
   * A or C pressed in a site's frame: point at the «Accept» / «Comment» of what is decided now, the selected item or the open
   * change — an outline, no focus, nothing opened (state.decisionPoint); null — the pointer gone. Decides nothing. `item` — the
   * selected item's own mark was pressed: at that item's button, whatever is decided by the keys.
   */
  pointDecision(kind: DecisionKey | null, item?: string): void;
  /** Load again what failed to load (state.failed). */
  reload(): void;
  /** «Run again» on the tests of base's line of state: the keeper runs them anew on the pair's commits. */
  runBaseTestsAgain(): void;
  /** «■ Stop» the run; the repository's mode (All / Affected); the pair's «Run on every commit». */
  stopBaseTests(): void;
  setTestsMode(mode: TestsMode): void;
  setTestsAuto(on: boolean): void;
  /** «Full output · full diff ›» / Z: card B over the canvas on the test item `uid`; null closes it. */
  openTestCard(uid: string | null): void;
  /** The band «Data» of the data item `uid` over the canvas; null — closed. */
  openData(uid: string | null): void;
  /**
   * The lines of the branch file `path` in the strip over the canvas; null — closed. The one subject:
   * the selection and the lens are let go.
   */
  openFile(path: string | null): void;
  /** The code of the open change in the strip under the site, or of another one once it opens; null — closed. */
  openCode(of: ChangeCodeOf | null): void;
  /** The strip stands over the lower part of the sites: the place each page is to keep in sight above it; null — it is gone. */
  uncover(ask: UncoverAsk | null): void;
  /** «Reload»: both frames anew on the page the screen is on. */
  reloadFrames(): void;
  /** The versions diverged (state.diverged): «Align: click in …» on — the person's next click in the idle one is theirs alone. */
  alignDiverged(on: boolean): void;
  /** «Try again» past the wait for a web app (state.appWait): the view is asked for the limit again. */
  waitAgain(): void;
  /**
   * «Restart» / «Start»: the pair's start, as on the status screen (both
   * versions, from the start of services); «limit» — the person decides on the status screen.
   */
  restart(): Promise<StartResult>;
  /**
   * «Show latest» / «Start on the new tip» / «Try now»: both versions restart on
   * the branch tip (the start of `twinfork review`); «limit» — as `restart`.
   */
  reviewTip(opts?: { committed?: boolean }): Promise<StartResult>;
  /** The branch's commits, newest first, for the commit pill (`CommitPicker.tsx`). */
  commits(): Promise<BranchCommits>;
  /**
   * The branch version goes to an older commit of the branch and holds it — the review read only; null — back
   * to the tip. «limit» — as `restart`; the pair's events reload the frames.
   */
  hold(sha: string | null): Promise<StartResult>;
  /**
   * «+ Save point now…»: both databases saved as a point (`name`, or «point N»). The
   * versions restart for the copy; the pair's events bring the frames back, as after `restart`.
   */
  savePoint(name?: string): Promise<DbPoint>;
  /** A point in «↺ Reset DBs ▾»: both databases reset to it, the versions restarted on them. */
  resetTo(id: string): Promise<DbPoint>;
  /** The project's noisy fields read anew into `state.noise` (the list «Noisy fields»). */
  loadNoise(): void;
  /**
   * «Always differs — don't compare» / «Unmark»: the field marked for the project (`on`)
   * or not; the page's requests are read again, so the item goes (or comes back) at once.
   */
  markNoise(field: NoisyField, on: boolean): Promise<void>;
}

/** What a recording produced; the scenario layer names and saves it. */
export type RecordedScenario = { start: string; steps: Step[]; unstable: string[] };

export interface CompareStore {
  get(): CompareState;
  subscribe(fn: () => void): () => void;
  actions: CompareActions;
  /** Start / stop listening to the frames; the screen calls them on mount and unmount. */
  attach?(): void;
  dispose?(): void;
}

/** How long the panel points at a decision button after the site's A or C. */
export const POINT_MS = 4000;

/** What a decision key is of: its uid or key, and whether it is accepted. */
export interface Decided {
  id: string;
  accepted: boolean;
}

/** The selected item, as a decision key is of it. */
function selectedItem(state: Pick<CompareState, "selection" | "review">): Decided | null {
  const id = state.selection?.uid;
  if (!id) return null;
  const it = state.review?.review.items.find((i) => i.id === id);
  return { id, accepted: !!it && verdictOf(it) === "accepted" };
}

/**
 * The state patch of `pointDecision`: the pointer at the button of `of` — the open change of a branch told as reasons (null — it
 * has none to decide), else the selected item —, or none: nothing is to decide, null, or A on
 * what is already accepted (its button is «Undo accept»: a page's A never points at taking an accept back), or the comparison paused.
 */
export function pointAt(
  state: Pick<CompareState, "decisionPoint" | "selection" | "review" | "pair" | "unavailable">,
  kind: DecisionKey | null,
  of: Decided | null = selectedItem(state),
): Pick<CompareState, "decisionPoint"> {
  if (!kind || !of) return { decisionPoint: null };
  // A page's A points at nothing while neither version answers — «Accept» is off.
  if (kind === "accept" && !canAccept(state)) return { decisionPoint: null };
  if (kind === "accept" && of.accepted) return { decisionPoint: null };
  return { decisionPoint: { kind, item: of.id, n: (state.decisionPoint?.n ?? 0) + 1 } };
}

export function initialState(): CompareState {
  return {
    ...initialSessionState(),
    status: "loading",
    error: null,
    view: null,
    appWait: null,
    app: null,
    panelOpen: true,
    review: null,
    branchmap: null,
    sheet: null,
    composer: null,
    failed: [],
    answering: NOT_ANSWERING,
    frameLoads: 0,
    firstVisit: null,
    unavailable: { base: null, branch: null },
    answers: {},
    pair: null,
    removed: false,
    discarded: false,
    decisionPoint: null,
    noise: null,
    baseTests: null,
    testCard: null,
    dataBand: null,
    openFile: null,
    changeCode: null,
    reasonsRev: 0,
    openedFiles: [],
    places: null,
    agent: null,
    preparing: null,
    handSignIn: null,
    signedByHand: false,
    handSigned: 0,
    oldData: {},
  };
}

/**
 * One subject at a time: what a patch of the state does to the lines open under the site — a file's (`openFile`) or a change's
 * (`changeCode`) — besides what it says. An item selected, a lens opened, the band «Data» or card B opened — each takes the
 * screen's place from them; a patch that names one of the two itself decides it. Opening one lets the others go (selection and
 * lens by the actions `openFile` and `openCode`, which ask the session).
 */
function oneSubject(
  prev: Pick<CompareState, "openFile" | "changeCode" | "selection" | "lensSubject">,
  patch: Partial<CompareState>,
): Partial<CompareState> {
  if (patch.openFile) return { dataBand: null, testCard: null, changeCode: null, ...patch };
  if (patch.changeCode) return { dataBand: null, testCard: null, openFile: null, ...patch };
  if (!(prev.openFile || prev.changeCode) || "openFile" in patch || "changeCode" in patch)
    return patch;
  const was = prev.selection;
  const sel = patch.selection;
  const lens = patch.lensSubject;
  const taken =
    (!!sel && (sel.uid !== was?.uid || sel.kind !== was?.kind)) ||
    (!!lens && JSON.stringify(lens) !== JSON.stringify(prev.lensSubject)) ||
    !!patch.dataBand ||
    !!patch.testCard;
  return taken ? { ...patch, openFile: null, changeCode: null } : patch;
}

const lensGone = (
  get: () => CompareState,
  a: Pick<CompareActions, "openLens" | "openGroupLens">,
) => {
  if (!get().lensSubject) return;
  a.openLens(null);
  a.openGroupLens(null);
};

/** `openCode` over a store: the lens and whatever is selected are let go, as by `openFile`. */
export function openCodeAction(
  set: (patch: Partial<CompareState>) => void,
  get: () => CompareState,
  actions: () => Pick<CompareActions, "select" | "selectTask" | "openLens" | "openGroupLens">,
): CompareActions["openCode"] {
  return (of) => {
    if (of) {
      const a = actions();
      lensGone(get, a);
      const { selection } = get();
      if (selection?.kind === "task") a.selectTask(null);
      else if (selection) a.select(null);
    }
    set({ changeCode: of });
  };
}

/**
 * `openFile` over a store: a file opened is the one subject — the lens and the selection (an item's or a task's) are let go
 * through the store's own actions (the session decides what that does to the page), then the file is set. Null closes it.
 * The change these lines are of stays selected: its code is read to decide on it, and a comment meanwhile is the change's.
 */
export function openFileAction(
  set: (patch: Partial<CompareState>) => void,
  get: () => CompareState,
  actions: () => Pick<CompareActions, "select" | "selectTask" | "openLens" | "openGroupLens">,
): CompareActions["openFile"] {
  return (path) => {
    if (path === null) return set({ openFile: null });
    const a = actions();
    lensGone(get, a);
    const { selection, review } = get();
    const of = review?.review.items.find((i) => i.id === selection?.uid)?.subject;
    const own = of?.kind === "edit" && of.parts.some((p) => p.file === path);
    if (selection?.kind === "task") a.selectTask(null);
    else if (selection && !own) a.select(null);
    const opened = openedKey(get(), path);
    const { openedFiles } = get();
    set({
      openFile: path,
      ...(openedFiles.includes(opened) ? {} : { openedFiles: [...openedFiles, opened] }),
    });
  };
}

/** A store over plain state; the controller and the fixtures both build on it. */
export function simpleStore(
  init: CompareState,
  make: (set: (patch: Partial<CompareState>) => void, get: () => CompareState) => CompareActions,
): CompareStore & { set(patch: Partial<CompareState>): void } {
  // The screen of another review starts with no line of the last one's.
  clearRefusal();
  const store = createStore(init);
  const set = (patch: Partial<CompareState>) => {
    const item = store.get().selection?.uid;
    store.set(oneSubject(store.get(), patch));
    // The person went on to another item: what was refused was about the last one.
    if (store.get().selection?.uid !== item) itemLeft();
  };
  return {
    get: store.get,
    subscribe: store.subscribe,
    set,
    actions: endingRefusals(make(set, store.get)),
  };
}

/**
 * The ways a decision is written — by a button, a key, a row of the lens, «Earlier» or the composer: one the
 * review takes ends the line of an earlier refusal, whatever entry made either (review/refusal.ts).
 */
const endingRefusals = (actions: CompareActions): CompareActions => ({
  ...actions,
  say: endsRefusal(actions.say),
  accept: endsRefusal(actions.accept),
  acceptChanges: endsRefusal(actions.acceptChanges),
  acceptSame: endsRefusal(actions.acceptSame),
  markRead: endsRefusal(actions.markRead),
});

/**
 * A store whose module comes later (the fixtures, a separate chunk): until it has, the screen is
 * loading; actions called meanwhile (the screen's first effects) are done once it has come.
 */
export function lazyStore(load: () => Promise<CompareStore>): CompareStore {
  let real: CompareStore | null = null;
  const subs = new Set<() => void>();
  const notify = () => {
    for (const fn of subs) fn();
  };
  const waiting = initialState();
  const early: Array<[keyof CompareActions, unknown[]]> = [];
  const call = (store: CompareStore, key: keyof CompareActions, args: unknown[]) =>
    (store.actions[key] as (...a: unknown[]) => unknown)(...args);
  void load().then((store) => {
    real = store;
    store.subscribe(notify);
    for (const [key, args] of early.splice(0)) call(store, key, args);
    notify();
  });
  const actions = new Proxy({} as CompareActions, {
    get:
      (_, key) =>
      (...args: unknown[]) => {
        const k = key as keyof CompareActions;
        if (real) return call(real, k, args);
        early.push([k, args]);
      },
  });
  return {
    get: () => real?.get() ?? waiting,
    subscribe: (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    actions,
  };
}

let current: CompareStore | null = null;
export function provideCompareStore(store: CompareStore) {
  current = store;
}

export function useCompare(): { state: CompareState; actions: CompareActions } {
  const store = current;
  if (!store) throw new Error("compare store not provided");
  const state = useSyncExternalStore(store.subscribe, store.get);
  return { state, actions: store.actions };
}

/** Whether an «Accept» is taken now (`canAccept`): the accept buttons are off while the comparison is paused. */
export function useCanAccept(): boolean {
  return canAccept(useCompare().state);
}

/** Whether the review takes a decision now (`canDecide`): the buttons that decide are drawn only then. */
export function useCanDecide(): boolean {
  return canDecide(useCompare().state);
}
