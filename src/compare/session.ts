// One compare session: everything between the two agents and the person, without the DOM.
// Agent messages and the person's actions go in; commands to each version and the visible
// state come out. The portal's controller only carries messages and timers — every decision
// (which snapshot is fresh, where the other version scrolls, what to draw, what to focus)
// is made here, so it is tested here.

import type { ActionFindings, DataWriter, RequestWindows, SchemaChange } from "../backend/types.js";
import type { BaseTestsReply } from "../basetests/types.js";
import type { ScreenLink, ScreenTab } from "../branchmap/templates.js";
import type { BranchMap, MapFile } from "../branchmap/types.js";
import {
  compareVersions,
  type Found,
  type RequestLeaves,
  requestLeaves,
  requestSays,
  valueItems,
} from "../data/analyze.js";
import type { NodePair } from "../data/echo.js";
import type { ApiElsewhere, FactStore } from "../data/facts.js";
import { fileFound } from "../data/file-root.js";
import { Locator, type PageApp } from "../data/locate.js";
import { movedAmongNeighbours, orderOfNetwork } from "../data/order-noise.js";
import { RequestReading } from "../data/reading.js";
import type { NoisyField, RequestFact } from "../data/types.js";
import { versionDocument } from "../document.js";
import { isSafeMethod } from "../http-shape/pairing.js";
import { isQuestion } from "../review/notes.js";
import { isEdit } from "../review/subject.js";
import {
  agentStateOf,
  isOpenVerdict,
  lastRemark,
  openObjectionStates,
  verdictOf,
} from "../review/thread.js";
import type { ObjectionState, ReviewItem, SeenUpdate } from "../review/types.js";
import { type RoundKind, roundLook } from "../round/slice.js";
import { fragmentOf, isOwnPath, ownAddress, pathname, samePage } from "../text/address.js";
import { EDIT_WORDS } from "../text/edit-words.js";
import { ITEM_NOTE } from "../text/group-words.js";
import { HIDDEN } from "../text/hidden-words.js";
import { CHECKING_MAX_MS, PAGE_LOAD_MAX_MS } from "../text/rules.js";
import type { SheetsHeld } from "../text/sheets-fence.js";
import { otherSide as other, SIDES, type Side } from "../types.js";
import { type Alone, aloneOn, NOT_ALONE } from "./alone.js";
import { type Anchor, anchorKey, anchorName, effectKey, resolveAnchor } from "./anchor.js";
import { Apart } from "./apart.js";
import { baseTestEntries } from "./basetests.js";
import { Catchup, type Waiting } from "./catchup.js";
import {
  type ChangesTold,
  type CodeOf,
  changesOfRows,
  madeBy,
  type ToldChangeMark,
} from "./change-numbers.js";
import { type ConsequencesView, stepStanding } from "./consequences.js";
import type { DataDeps } from "./data-look.js";
import { emptyDiff } from "./diff.js";
import { apartAsWhole, differsThere, whoseIs } from "./differs-there.js";
import { checkOf, DivergedVersions, type DivergedView, type ExpectedView } from "./diverged.js";
import { type DrawnReport, howDrawn } from "./drawn-how.js";
import { changesOf, type EditPart, editPart, isInside, type PartView } from "./edit-part.js";
import { type EditIndex, editIndex, isWaiting, leadOf, linesOf } from "./edit-rows.js";
import { type Command, navigate } from "./engine.js";
import { ghostMarks, selfBoxes } from "./ghost.js";
import {
  exemplarOf,
  type GroupLensView,
  groupFrames,
  groupLensShape,
  liveMembers,
  patternLines,
  unionOf,
} from "./group-lens.js";
import { groupByKey, groupTitle } from "./groups.js";
import {
  dressMarks,
  frameRepeats,
  type InHand,
  keepInHand,
  lensPaint,
  markOpen,
  type PointedGroup,
  subjectNote,
  subjectOf,
} from "./highlight.js";
import { HoverRepeats } from "./hover-repeats.js";
import { startInputs } from "./inputs.js";
import { Journal, trailOf } from "./journal.js";
import { nodeKey, nodeLabel } from "./labels.js";
import type { LensShift } from "./lens-shift.js";
import { type LensSubject, liveElement, sameSubject, showsLive } from "./lens-subject.js";
import {
  type DataEntry,
  diffListed,
  type ElementEntry,
  type Entry,
  EntryList,
  explainOf,
  isBackendEntry,
  isChecking,
  isElement,
  isLive,
  isUnder,
  onScreen,
  stepUidOf,
  whereOf,
} from "./list.js";
import { loneSide, type ScreenSaid } from "./lone.js";
import { type ByCode, isByCode, type Place } from "./look-entry.js";
import { besideOf, dataMarks, dataNodes, marksFor, nodesOf } from "./marks.js";
import type { MirrorSample } from "./mirror-timing.js";
import { type Mirrored, Mirroring, type MirrorQueue, type StepReport } from "./mirroring.js";
import { NoEffectProof, screenMark } from "./no-effect.js";
import { type Effect, type LogsAsk, Observation, schemaEntries } from "./observation.js";
import { codeOfElement, type ElementCode, routeOfPage } from "./one-change.js";
import { componentNames, ownCodeNodes } from "./own-code.js";
import { isOwnMove, isPress, type Press } from "./own-move.js";
import {
  type At,
  differsIn,
  drawnAt,
  isDrawn,
  type Mates,
  type Nodes,
  type PartsAsked,
  type PartsView,
  partAt,
  partMarks,
  partOf,
  partsHere,
  partUid,
  type Resolve,
  type Seat,
  seatOf,
} from "./parts-here.js";
import { isPressState, type PressScopes, pressScope } from "./press-state.js";
import {
  type AgentMessage,
  type Clicks,
  isGeometryKind,
  type LoginState,
  type Mark,
  type Rect,
  type Seam,
  type SnapNode,
  type Snapshot,
} from "./protocol.js";
import {
  IDLE_QUEUE,
  type PlayItem,
  type QueueView,
  Replay,
  type RunView,
  showsSlowly,
} from "./replay.js";
import { Resting } from "./resting.js";
import { revealPath, revealSteps, revealWords } from "./reveal.js";
import { ReviewSync } from "./review-sync.js";
import { explainDetail } from "./rework-words.js";
import {
  asEdit,
  asEntry,
  asTask,
  numberedIn,
  numbersOf,
  pickedEdit,
  pickedEntry,
  pickedTask,
  type Row,
  rowSelection,
  rowUid,
  type Selection,
  sameSelection,
  screenRows,
  selectionOf,
  waitingRow,
} from "./rows.js";
import { Screen, withItems } from "./screen.js";
import { holdsWords, SCROLLED, scrolledApart } from "./scrolled.js";
import { type LookFrame, type PageNoise, SecondLook } from "./second-look.js";
import { SelfChange } from "./self-change.js";
import type { PairLogs } from "./service-log.js";
import { Showing, type ShowingView, type Shown } from "./showing.js";
import { type Aim, type Aims, Sighting } from "./sight.js";
import { asksToSignIn, signInGate, signInPage } from "./sign-in.js";
import { SigningIn } from "./signing-in.js";
import { type LensStateOption, lensStatesOf, stateOf, stateRequestOf } from "./state-variants.js";
import {
  type AskedAgain,
  describeStep,
  gotoStep,
  isInput,
  isKeeperStep,
  isPointed,
  type Route,
  STEP_KINDS,
  type Step,
  stepSubject,
  type TrailStep,
  targetOf,
} from "./steps.js";
import { type LiveEntry, TaskBinder, type TaskView } from "./tasks.js";
import { type TextMarks, textMarks } from "./text-mark.js";
import type { DiffItem, PageDiff } from "./types.js";
import { type UncoverAsk, type Uncovered, Uncovering } from "./uncover.js";
import { NO_WALK, onPage, stepOn, type Walk, type WalkOnPage, walkTo } from "./walk.js";

export interface SessionState {
  /** The version on top, the one the person sees and clicks. */
  top: Side;
  /** The review's frames are on the page and a click there is Twinfork's; false — the person uses the site: nothing over it. */
  highlight: boolean;
  /**
   * Every change of the page is framed, not the one in hand alone: `count` — how many (null — the versions are being compared), `back` — the number of the one in hand, to
   * go back to (null — it has none). Null — one frame.
   */
  overview: { count: number | null; back: number | null } | null;
  /** Whose a plain click in the site is: Twinfork's, with one change framed or all of them; null — the site's. */
  clicks: Clicks | null;
  /** Right after a switch: marks hidden until the controller's timer calls showMarks(). */
  autoHidden: boolean;
  /** Diff of the current state: what is on screen now. */
  diff: PageDiff;
  /**
   * The page `diff` compares, when it compares one: both versions' snapshots of one path, neither still drawing its
   * document, the diff not waiting for one of them. Null — it compares no one page (a version's snapshot missing, the
   * frames on two addresses or still on their way). A verdict on the page in front («Nothing differs», the canvas's
   * «Nothing changed on this page») stands only where this is `path` (the address changed, the frames still showed
   * the page before).
   */
  compared: string | null;
  /** Everything found in every visited state, current or not (src/compare/list.ts). */
  entries: Entry[];
  /** Path of the top version. */
  path: string;
  /** The fragment of the top version's address, `#…` as it is (no part of the route; the address bar shows it); "" — none. */
  hash: string;
  /**
   * The selected row: an entry or a task — one field, never both. An entry's selection is the list's: it
   * moves to the root its element went under, and goes with its entry.
   */
  selection: Selection | null;
  /** The way the person goes through the branch's edits (compare/walk.ts), and how it stood as the page on screen opened. */
  walk: { way: Walk; on: WalkOnPage };
  /**
   * The element the lens shows live (`liveElement` of `lensSubject`): an element's, or a group's member shown
   * large. Derived, kept for the screen's many readers of the element in the lens (its rows, crops, numbers).
   */
  lens: string | null;
  /** The group in the lens (`compare/group-lens.ts`); null — none (the lens holds an item, or nothing). */
  lensGroup: GroupLensView | null;
  /** What is in the lens (`compare/lens-subject.ts`) — `lens` and `lensGroup` are its views for the screen. */
  lensSubject: LensSubject | null;
  /** "rewritten" page: the person asked to see the list anyway. */
  showAll: boolean;
  login: Record<Side, LoginState>;
  /** Of a version whose auto login «failed»: its form was sent, and the site asks for something more (the agent's `sent`). */
  loginSent: Record<Side, boolean>;
  /** The colour of each version's status bar on a device (the agent's `tint`); null — not heard yet. */
  tint: Record<Side, { color: string; dark: boolean } | null>;
  /** Both versions show a sign-in page now (`signInPage` of their snapshots); the screen says so when the config has no login. */
  signIn: boolean;
  /** Both ask to sign in, with a password or without one (`asksToSignIn`): the person may do it themselves. */
  signInAsked: boolean;
  /** A version's page is laid out for a desktop's width too (`Snapshot.wide`): no phone is chosen for it. */
  wide: boolean;
  /** Where the agents put the lens element, in each frame's viewport. */
  lensRects: Record<Side, Rect | null>;
  /**
   * Where the selected element ended up in each version's window once centred (the agent's `focused` to the selection's
   * focus), CSS px: the view zoomed past its cell moves to it (view-zoom.ts). Null — not focused there.
   */
  selRects: Record<Side, Rect | null>;
  /** The versions that do not have the lens's element: their rect is the place it has in the other one (`Screen.placeOf`). */
  lensPlace: Record<Side, boolean>;
  /**
   * Where each change inside the lens's element is
   * in it, in each version — a change's id (`DiffItem.id`, the lens's row) → its rect less the element's top left, both
   * from the snapshot (`SnapNode.rect`): the crop lights the selected row's element there. A change the version has no
   * node of — not there. The agent's protocol is as it was.
   */
  lensKids: Record<Side, Record<string, Rect>>;
  /**
   * Where the changed words of the lens's text item are in each
   * version, from the element's top left, as its agent measured them (`focus.text`); a caret — width 0. None — not a text
   * item, or the words were not found: the crop rings the element alone.
   */
  lensWords: Record<Side, Rect[]>;
  /**
   * The lens's element when it is itself resized or shifted — where it
   * stood in base and stands in the branch, from the branch element's top left, and the corner of the holder its place is
   * measured from (`selfBoxes`); the branch crop draws its dimension lines. None — another kind of item, or not measured in both versions.
   */
  lensSelf: { was: Rect; now: Rect; origin: { x: number; y: number } } | null;
  /** The neighbours the lens's added or removed element moved (lens-shift.ts); null — none, or another kind of item. */
  lensShift: LensShift | null;
  /**
   * The element itself inside its `lensRects`, from that rect's top left: with a neighbour that moved, the rect takes in
   * where it stands too. Null — the rect is the element's.
   */
  lensOwn: Record<Side, Rect | null>;
  /** What of the selected reworked element the chosen edit made (edit-part.ts); null — the element whole, or not told by edits. */
  part: PartView | null;
  /** The lens shows that part, not the whole element: its rects, its changes inside and its place are the part's. */
  lensPart: boolean;
  /** Actions in the leading version are repeated in the other one. */
  mirror: boolean;
  /** A route or scenario playing in both versions; done/stopped stay until the next run. */
  run: RunView | null;
  /** The scenarios of the current or last queue: verdicts so far and the summary at its end. */
  scenarios: QueueView;
  /** What the window has gone out round — a step of the slow show, the place a show brought to; null — the window is clear. */
  showing: ShowingView | null;
  /** The portal stands over the lower part of the windows: where the place it keeps in sight is; null — nothing stands there. */
  uncovered: Uncovered | null;
  /**
   * The place of the open change of a branch told as reasons (`ChangesTold.open`): `here` — the branch's page has it, and its agent
   * says where it stands; `none` — it does not. Null — no change is open, or the versions have not been compared since it was.
   */
  stand: "here" | "none" | null;
  /** Recording a scenario: since when and how many steps so far. */
  recording: { since: number; steps: number } | null;
  /** The versions on top of each other (switch) or side by side with the ghost cursor. */
  mode: "overlay" | "split";
  /** Split view: the version with the real cursor; its actions are mirrored. */
  leader: Side;
  /**
   * The data requests of the page on screen are being read, or read and its roots looked
   * for; null — no React facts of the page or no list on it, nothing to wait for. Until "read",
   * the page's data items may still come.
   */
  requests: "reading" | "read" | null;
  /**
   * React on the page is a production build (`FrontFacts.react`), which is why no element has a line of code; false — a
   * development build, no React, or its facts have not come: nothing is said of the build.
   */
  prod: boolean;
  /**
   * The page asked an API on another port — past the proxies, so its answers are
   * not seen and its data items cannot say «front»; null — it did not.
   */
  apiElsewhere: ApiElsewhere | null;
  /**
   * Requests to the person's real Google Sheets that did not go out since the review was opened, by kind — the larger count
   * of the two versions: a step repeated in the other is one save of the person's; null — none.
   */
  sheetsHeld: Record<SheetsHeld, number> | null;
  /**
   * How many observed actions of the person's (not page loads) had their database queries
   * and writes left unmeasured (the counters were there, the action's window could not be read by
   * them); 0 — none. A row over the
   * items says it; not an item. Cleared with the list.
   */
  unmeasured: number;
  /**
   * The requests («GET /api/report») whose answers' shapes were not
   * compared because a version's answer was too large to read — a page load's too. A row over the items says it; not an
   * item. Cleared with the list.
   */
  tooLarge: string[];
  /**
   * The pages (without their query) whose data requests all had their answers' shapes compared
   * in both versions. Only of these does an element's card say the page's answers keep their shape. Cleared with the list.
   */
  shapesCompared: string[];
  /**
   * The versions that do not answer now (the keeper says a service is down, the proxy's
   * page says 502, the agent is silent). While any is listed the comparison is paused: the list
   * keeps its entries as they were — none goes «gone», none joins — and no marks are drawn.
   */
  paused: Side[];
  /**
   * A version has not caught up — it is repeating a step, its page is ahead of the
   * steps it reported, or it is still drawing its document — or waiting for its data
   * (`Snapshot.unanswered`) — (Catchup): the list holds as when paused.
   */
  held: boolean;
  /**
   * What the list waits for while `held` (null — it does not): the panel's row
   * «Comparing…» says it; the site is not painted, the page banners keep silent.
   */
  waiting: Waiting | null;
  /**
   * The own-origin links each version's page shows now, in the order of the page — where
   * the cards of files nobody has seen take addresses for their route (branchmap/templates.ts).
   */
  links: Record<Side, ScreenLink[]>;
  /**
   * The visible tabs (`role="tab"`) each version's page shows now — the other
   * states of the page a component not drawn may be in (branchmap/templates.ts `otherState`).
   */
  tabs: Record<Side, ScreenTab[]>;
  /**
   * The own links seen on this screen's pages of its app, in the order first seen, each address once
   * with its first words — but a page's links to its own path (its states, «Expenses»). What names a page when the
   * person is on it («Website», from «/»: `pageName` of src/data/head.ts).
   */
  seen: ScreenLink[];
  /**
   * The pages whose values this screen compared, in that order — a page «Seen on»
   * guessed and opened since is no guess any more, whether the item was found there or not. Cleared with the list.
   */
  checked: string[];
  /**
   * The address the app took the leading version away from with no step of the person's
   * between (a redirect, the auto-login leaving the login page, a goto of a run that got there
   * and was sent on); null — it did not.
   */
  left: { from: string; to: string } | null;
  /**
   * The addresses (path, query, `#…`) both versions' snapshots showed together, in that order — what the person
   * has looked at, empty pages too (no file, no module, nothing in the branch map). Kept over a reset: the review's.
   */
  visited: string[];
  /**
   * Every address an app took the versions away from with no step of the person's (a redirect: «/» to «/en/app»):
   * `from` was shown as `to`. `left` says it for the moment, this keeps it.
   */
  redirects: { from: string; to: string }[];
  /** The review's tasks and where each stands this round (src/compare/tasks.ts). */
  tasks: TaskView[];
  /** What the mirror still waits for, and when it last took a message up. */
  mirrorQueue: MirrorQueue;
  /**
   * The versions show different states since a mirrored click did something in one only (src/compare/diverged.ts):
   * what the list found since is held back — not in `entries`, not counted, not sent to the review. Null — they
   * show the same.
   */
  diverged: DivergedView | null;
  /**
   * A click on an element the branch added (`Diverged.expected`): not a parting — nothing is held back, the pages go on being
   * compared and what differs after the click is found as usual, its effect. Null — no such click.
   */
  expected: ExpectedView | null;
  /** The edits the page shows that base has nothing to set beside, with the branch's elements that show each (alone.ts). */
  alone: Alone;
  /** The version whose page the other one has not (`loneSide`): it is shown alone. Null — both have the page. */
  lone: Side | null;
  /** The edit the app's buttons led the person to, while the page stands where they ended; null — none, or the person went on. */
  landed: string | null;
  /**
   * Items on screen whose element is hidden in both versions, uid → the clicks that open it in
   * words; "" — nothing known opens it. Picking such an item plays those clicks (`select`).
   */
  hidden: Record<string, string>;
  /**
   * Items on screen whose change only another state of the element shows, uid → that state in
   * words («as when enabled»). Picking such an item opens the lens on that state (the portal).
   */
  inState: Record<string, string>;
  /**
   * The element of each item on screen as each version's snapshot measured it, the site's CSS px rounded; null — no such element
   * in that version, a box of 0 — the page does not draw it there. What the lens that opens by itself sees «small» and «nothing to
   * show» by (the portal's `src/portal/app/compare/auto-lens.ts`).
   */
  boxes: Record<string, ElementBoxes>;
  /** What is inside the open change of a branch told as reasons, on this screen (parts-here.ts); null — not asked for. */
  parts: PartsView | null;
  /**
   * What the lens's switch shows: the key of a state (`LensStateOption.key`) the element is shown in,
   * in both versions; null — «Now», as it is. The page itself is never repainted.
   */
  lensState: string | null;
  /** The states the lens's element can be shown in: «Now», its own, «All states» (`lensStatesOf`). None — no lens. */
  lensStates: LensStateOption[];
  /**
   * What steps of a different outcome hold back — undecided or sent back —
   * by step. A step decided «✓ Intended» holds nothing: its consequences are `entries`, `afterStep` it.
   */
  consequences: ConsequencesView[];
  /** Base's page opened once more out of sight, now; null — it is not. */
  look: LookFrame | null;
  /** What of the page on screen base says differently on another open: no item, shown as it is. */
  pageNoise: PageNoise[];
  /** Values of the page on screen the server made anew (src/data/server-made.ts): no item, shown as they are. */
  serverMade: ServerMade[];
}

/** A value the server made anew, as the quiet block says it: the request, the field, the two values, its elements. */
export interface ServerMade {
  /** The root's key (`DataRoot.key`). */
  key: string;
  request: string;
  field: string;
  base: string;
  branch: string;
  nodes: { base?: number; branch?: number };
}

/** The quiet block's rows of the roots found: the values the server made anew. */
const serverMadeOf = (found: readonly Found[]): ServerMade[] =>
  found.flatMap(({ root, at }) => {
    const n = root.noise;
    if (!n?.minted) return [];
    const [v] = root.values;
    return [
      {
        key: root.key,
        request: n.request,
        field: n.field,
        base: v?.base ?? "",
        branch: v?.branch ?? "",
        nodes: {
          ...(at?.base !== undefined ? { base: at.base } : {}),
          ...(at?.branch !== undefined ? { branch: at.branch } : {}),
        },
      },
    ];
  });

const NO_RECTS: Record<Side, Rect | null> = { base: null, branch: null };
const NO_KIDS: Record<Side, Record<string, Rect>> = { base: {}, branch: {} };
const NO_WORDS: Record<Side, Rect[]> = { base: [], branch: [] };

/** What the agents measured of the lens's element, as none: a lens closed or holding something else. */
const NO_PLACES: Record<Side, boolean> = { base: false, branch: false };
const LENS_CLEARED = {
  lensRects: NO_RECTS,
  selRects: NO_RECTS,
  lensPlace: NO_PLACES,
  lensKids: NO_KIDS,
  lensWords: NO_WORDS,
  lensSelf: null,
  lensShift: null,
  lensOwn: NO_RECTS,
  lensState: null,
  lensStates: [] as LensStateOption[],
} as const;

/** `now`, or `was` when it says the same (a store keeps the object, a screen does not redraw). */
/** An element's size in each version's snapshot, the site's CSS px; null — not in that version (`SessionState.boxes`). */
export type ElementBoxes = Record<Side, { w: number; h: number } | null>;

function kept(was: Record<string, string>, now: Record<string, string>): Record<string, string> {
  const same =
    Object.keys(now).length === Object.keys(was).length &&
    Object.entries(now).every(([k, v]) => was[k] === v);
  return same ? was : now;
}

/** A changed text's words for the lens to ring (`textMarks`): of the item's own text change only; none — no such change. */
function textMarksOf(item: DiffItem): TextMarks | null {
  if (item.kind !== "changed") return null;
  const t = item.changes.find((c) => c.field === "text");
  return t ? textMarks(t.before ?? "", t.after ?? "") : null;
}

/** Each change inside `item` that snapshot `nodes` has, at its rect less the element's (node `at`). */
function kidsIn(
  item: DiffItem,
  side: Side,
  nodes: readonly SnapNode[],
  /** The element's node, or a box to measure from; `only` — of these changes alone. */
  at: number | Rect,
  only?: ReadonlySet<string>,
) {
  const box = typeof at === "number" ? nodes[at]?.rect : at;
  const out: Record<string, Rect> = {};
  if (!box) return out;
  for (const c of item.children ?? []) {
    if (only && !only.has(c.id)) continue;
    const i = c[side];
    const r = i === undefined ? undefined : nodes[i]?.rect;
    if (r) out[c.id] = { x: r.x - box.x, y: r.y - box.y, w: r.w, h: r.h };
  }
  return out;
}
const NO_LINKS: Record<Side, ScreenLink[]> = { base: [], branch: [] };
const NO_TABS: Record<Side, ScreenTab[]> = { base: [], branch: [] };

/** A colour as the agent normalizes it (a canvas's `fillStyle`): `#rrggbb` or `rgba(…)` of numbers. */
const PLAIN_COLOR = /^(#[0-9a-f]{6}|rgba?\([\d.,\s]+\))$/i;

export function initialSessionState(path = "/"): SessionState {
  return {
    top: "branch",
    highlight: true,
    overview: null,
    clicks: null,
    autoHidden: false,
    diff: emptyDiff(),
    compared: null,
    entries: [],
    path,
    hash: "",
    selection: null,
    walk: NO_WALK,
    lens: null,
    lensGroup: null,
    lensSubject: null,
    showAll: false,
    login: { base: "none", branch: "none" },
    loginSent: { base: false, branch: false },
    tint: { base: null, branch: null },
    signIn: false,
    signInAsked: false,
    wide: false,
    ...LENS_CLEARED,
    part: null,
    lensPart: false,
    mirror: true,
    run: null,
    scenarios: IDLE_QUEUE,
    showing: null,
    uncovered: null,
    stand: null,
    recording: null,
    // Side by side from the first screen; the narrow window falls back to overlay.
    mode: "split",
    leader: "branch",
    requests: null,
    prod: false,
    apiElsewhere: null,
    sheetsHeld: null,
    unmeasured: 0,
    tooLarge: [],
    shapesCompared: [],
    paused: [],
    held: false,
    waiting: null,
    links: NO_LINKS,
    tabs: NO_TABS,
    seen: [],
    checked: [],
    left: null,
    visited: [],
    redirects: [],
    tasks: [],
    mirrorQueue: { waiting: 0, at: null },
    diverged: null,
    expected: null,
    alone: NOT_ALONE,
    lone: null,
    landed: null,
    hidden: {},
    inState: {},
    boxes: {},
    parts: null,
    consequences: [],
    look: null,
    pageNoise: [],
    serverMade: [],
  };
}

/** A root's place in the code while the branch map has not come yet: not a verdict. */
export const LOCATING = "looking for the code location…";

/** The ghost goes; the hand did not move for it, unless it left the page — then what a `hover` step holds goes too. */
const ghostOff = (side: Side, resting = true): Command => ({
  side,
  msg: { type: "ghost-off", release: true, ...(resting ? { resting } : {}) },
});
const caretOff = (side: Side): Command => ({ side, msg: { type: "caret-off" } });

/**
 * Why the list holds — takes no new items, buries none — and the site is not painted (not on snapshots
 * that did not meet): `paused` — a version does not answer; `catchup` — a version has not caught up with
 * the person's mirrored step or is still drawing;
 * `replay` — a replay's step is out and not every version has done it (`Replay.stepping`): its runner waits for both itself, no row is shown.
 */
type Hold = "paused" | "catchup" | "replay";

/** A typed password — the one step the other version never repeats (`Failure("secret")` of the performer). */
const isSecretStep = (s: Step): boolean => s.type === "input" && s.secret === true;

/** The same group pointed at the same way: the panel may say it again on every render. */
const samePoint = (a: PointedGroup | null, b: PointedGroup | null): boolean =>
  a === b ||
  (!!a &&
    !!b &&
    a.chosen === b.chosen &&
    a.label === b.label &&
    a.uids.length === b.uids.length &&
    a.uids.every((u, k) => u === b.uids[k]));

export class CompareSession {
  /** What both versions show now: snapshots, the diff, carrying elements across. */
  private screen = new Screen();
  /**
   * The lens stands over the window's lower part (the screen's «lens under the site»): the px of the window left
   * above it, the element centred there. Null — the whole window.
   */
  private lensRoom: Record<Side, number | null> = { base: null, branch: null };
  /** Everything the versions went through: routes and recordings are cut from it. */
  private readonly journal: Journal;
  /** Walks without the person: to an entry along its route, or through scenarios. */
  private replay: Replay;
  private act = 0;
  /** The keeper is asked what the way to this entry came to (`Replay.answered`), as this observation. */
  private askedAgain: { act: number; uid: string } | null = null;
  /** The person's actions, repeated in the other version. */
  private mirroring: Mirroring;
  /** Whether the versions did the same steps — until then the list holds. */
  private catchup = new Catchup();
  /**
   * The versions diverged at a mirrored click: what the list finds since is held back: kept under the step until it
   * is decided — its own item's verdict (src/compare/consequences.ts).
   */
  private diverged = new DivergedVersions((step) => stepStanding(this.verdicts.get(step)));
  /** A click of no effect in one version is said only when the screen after it differs from before (src/compare/no-effect.ts). */
  private noEffect = new NoEffectProof();
  /** What each version changes on its page by itself — an animation, a timer: no item (src/compare/self-change.ts). */
  private itself = new SelfChange();
  /**
   * The arrival (`Journal.arrival`) the person scrolled at: from then on the page is no more as it opened, and what it
   * draws from its scroll (a contents link marked active as its part comes into view) is no other start.
   */
  private scrolledAt: object | undefined;
  /** Whether the other version was brought to what the person's pointer and focus show. */
  private repeats = new HoverRepeats();
  /** Base's page opened once more out of sight, and what that said of the values on screen. */
  private look: SecondLook;
  /** The pair's keeper can tell such an open's requests from the page's (`PairView.secondLook`). */
  private looks = false;
  /** The list was last told that something of the page waits for its second open (`syncWaiting`). */
  private lookWaited = false;
  /**
   * What the branch's probe found, per state (`DataTarget.key`): the elements that move with a data file the branch
   * changed. The list puts their items under the file; a state not probed says nothing.
   */
  private dataDeps = new Map<string, DataDeps>();
  /** The person's pointer is on the block that shows what such an open moved. */
  private noisePointed = false;
  /** The group the panel points at, and the member whose chip the pointer is on (`compare/highlight.ts`). */
  private groupPointed: PointedGroup | null = null;
  private memberLit: string | null = null;
  /**
   * The entries the panel's tab does not list (accepted ones under «Decide», all but the remarks under
   * «Comments»; none under «All») — not drawn on the page. The selected one is drawn whatever the tab: it is the subject.
   */
  private offTab: ReadonlySet<string> = new Set();
  /** Under the «Round N» tab, what the round brought to each item it lists (`Mark.round`); empty — another tab. */
  private roundTags: ReadonlyMap<string, RoundKind> = new Map();
  /** The values the page's requests say (`requestLeaves`), as of a revision of what is known of them. */
  private leaves: { revision: number; page: string; of: RequestLeaves } | null = null;
  /** The versions on different addresses with nothing on its way between them. */
  private apart = new Apart();
  /** The version sent along after Back or Forward (`traversed`), until it stands there. */
  private along: { side: Side; path: string; at: number } | null = null;
  /** The version sent over to the leader's address (`syncApart`), until its next document says it is there: a dev server compiles that
   * page for many seconds, and till then it stands on the old one. */
  private ferried: { side: Side; at: number } | null = null;
  /** The last press of the run on a page both versions stood on (own-move.ts). */
  private press: Press | null = null;
  /**
   * Base is left where it stayed: the open change (`n`) is the move itself. As long as that card is open and both stand there,
   * nothing is compared, repeated or listed. `strolled` — the person did something on one of the pages meanwhile.
   */
  private stays: { at: Record<Side, string>; n: number | null; strolled: boolean } | null = null;
  /** That is over: base goes where the branch stands, and nothing is said of it. `anew` — the branch loads its page again too. */
  private stayed: { anew: boolean } | null = null;
  /** Where a version still signing in goes once it is done (`arrived`). */
  private afterSignIn: { side: Side; path: string } | null = null;
  /**
   * The hold (`hold()`) the screen was last drawn under — the list, the tasks and the frames together (`recompute`):
   * once the hold is another, they are drawn again (`holdMoved`).
   */
  private drawn: Hold | null = null;
  /** The entries, the selection and the lens. */
  private list: EntryList;
  /**
   * Backend observation: time spans of actions, effects for the controller, API entries; an action
   * both versions performed borders the data windows.
   */
  private observation = new Observation((at) => this.facts.acted(at));
  /** The versions still to sign in: a run waits for them. */
  private signing = new SigningIn();
  /** Whether each version's page stands still: a run's next step waits for it. */
  private resting = new Resting();
  /**
   * Reading the page's data requests from the pair keeper (ask, answer, fail, retry) and
   * the facts it reads into.
   */
  private readonly reading = new RequestReading(() => this.now());
  /** The branch map's files: hunks, added lines, layers, for a root's place in the code. */
  private files: MapFile[] | null = null;
  /** The branch map's web apps → their folders: which app a file is code of. */
  private appFolders: Record<string, string> | null = null;
  private filesRevision = 0;
  /** The web app the frames show (its config service); null — not known yet. */
  private app: string | null = null;
  /**
   * The roots of the page on screen were looked for since its document or page changed: until then
   * its data items may still come, whatever the requests.
   */
  private analyzedHere = false;
  /**
   * Since when the numbers of the page on screen wait for their data item
   * (`syncWaiting`); null — none waits. Past CHECKING_MAX_MS they wait no more (`waitedOut`) until the next page.
   */
  /** The version the person had on top before `lendTop` put the other one there; null — nothing is lent. */
  private lentFrom: Side | null = null;
  /** Where base stood as the branch went on from something it added (`beyond`). */
  private stayedAt: string | null = null;
  /** The page shown alone, and the view the person had before it (`showLone`); `was` null — they took another one since. */
  private lonePage: { path: string; was: { mode: "overlay" | "split"; top: Side } | null } | null =
    null;
  private waitingSince: number | null = null;
  private waitedOut = false;
  /** The actions whose database work was not measured (SessionState.unmeasured counts them). */
  private readonly unmeasuredActs = new Set<number>();
  /** The clock of the page base has open is moved (a `date` step). */
  private dated = false;
  /** The acts of observed page loads (`observeLoad`, `observeWalked`): no one's action, not counted in `unmeasuredActs`. */
  private readonly loadActs = new Set<number>();
  /** The last analysis and what it was made of. */
  private analyzed: { input: string; found: Found[]; network: Set<string> } | null = null;
  private review = new ReviewSync();
  /** The review as the keeper last sent it: a reset puts its entries back in the cleared list. */
  private reviewItems: ReviewItem[] = [];
  /** Its going round: an entry it last saw in an earlier one is sent again once on screen. */
  private reviewRound = 0;
  /**
   * The branch version is on an older commit (`Pair.older`). The review's entries are the latest commit's — they
   * do not join the list then: it is what this commit's screens differ in.
   */
  private older = false;
  /** The review's tasks, found on base and linked to the entries at their elements. */
  private tasks = new TaskBinder(this.screen);
  /** The edits of the branch the review is made of, and which of them each difference comes from; null — not made of edits. */
  private edits: EditIndex | null = null;
  /** The keys of the roots whose value base itself says differently on each open (`saidOtherwise`). */
  private readonly movesItself = new Set<string>();
  /** The edit the person chose: of a difference two edits share, the one they look at. */
  private edit: string | null = null;
  /** The screen asked for the lens on the edit's part (`setLensPart`). */
  private partWanted = false;
  /** The choice being made is a step back (K): along the way, or in front of it. */
  private backwards = false;
  /** The person's verdict per entry, from the review: drawn at the elements and in the callout. */
  private verdicts = new Map<string, Pick<Mark, "verdict" | "question" | "agent">>();
  /** A Root cause's open objections to its Effects, by root id: drawn at those elements. */
  private objections = new Map<string, ObjectionState[]>();

  /**
   * What the scenario playing asked the servers by its steps: acts not told of yet, whether answers differ, and `unread` — an
   * answer that never came is not compared.
   */
  private answers: {
    play: PlayItem | null;
    differ: boolean;
    untold: Set<number>;
    unread?: true;
  } | null = null;

  private recorded: { start: string; since: number; mark: number } | null = null;
  /** The links seen per web app (`SessionState.seen` is the screen's app's); a reset keeps them. */
  private readonly seenBy = new Map<string, ScreenLink[]>();
  /**
   * The node each version was last asked to centre for the lens. Only its `focused`
   * places the crop — an answer about the element the lens held before (J / K, clicks one after another) is late and
   * dropped, else the crop stands for a moment where the old element is, under the new one's marks.
   */
  private lensAsked: Record<Side, number | null> = { base: null, branch: null };
  /** What of the snapshots the lens was last drawn by (`lensLayout`); "" — no element in it. */
  private lensTaken = "";
  /** The node the selection's focus asked each version to centre: its `focused` answers to that node only. */
  private selAsked: Record<Side, number | null> = { base: null, branch: null };

  state: SessionState;

  constructor(
    path = "/",
    private now: () => number = Date.now,
  ) {
    this.state = initialSessionState(path);
    this.look = new SecondLook(() => this.now());
    this.screen.hearNoise((base, items) => {
      const leaves = this.requestLeaves(base.path);
      // What changes by itself on the page is said so, not as what another open says: one block for an element.
      const itself = this.itself.noisy(base.path, items);
      const opened = this.look.noisy(
        base,
        items.filter((it) => !this.itself.covers(base.path, it)),
        (it) => requestSays(it, leaves),
      );
      return [...opened, ...itself];
    });
    this.journal = new Journal(path, now());
    this.list = new EntryList(this.screen, this.journal, () => this.now());
    this.list.keys = { codeOf: (item) => this.codeOf(item), routeOf: (page) => this.routeOf(page) };
    this.mirroring = new Mirroring(
      this.screen,
      this.journal,
      this.observation,
      () => ++this.act,
      () => this.now(),
    );
    this.replay = new Replay({
      snap: (side) => this.screen.get(side),
      signingIn: () => this.signing.sides,
      restless: () => SIDES.filter((s) => this.resting.restless(s, this.screen.get(s), this.now())),
      anchorFor: (side, s) => this.screen.targetIn(side, s),
      nextAct: () => ++this.act,
      goes: (s) => {
        this.observation.walkedOn(this.now());
        this.presses(s);
      },
      // A step of a route or scenario is part of the way here, like the person's own.
      walked: (s, navTo, began, rested) => {
        this.journal.walk(s, navTo, this.now());
        if (began) this.observeWalked(s, began, rested);
        // As when the person presses what the branch added: what comes of it is the branch's own.
        if (s.alone) this.beyond(s.step);
        // Both were taken to an address: where the branch had gone alone is left, whether a document loaded for it or not.
        else if (s.step.type === "goto" && this.diverged.expectation) this.endDiverged();
        // The journal moved on: the snapshots on hand may now belong to its trail. The list alone looks now — the next
        // step may go out at once and hold it again; the frames and tasks follow when the run's hold is over
        // (`afterReplay` → `holdMoved`: the screen was drawn under `replay`).
        this.refreshList();
      },
      // Each version performed it by its own act: one action of the run borders the data windows.
      acted: (at) => this.facts.acted(at),
      asks: (s, acts) => {
        const here = { ...s, urlAfter: this.journal.address() };
        const { route } = trailOf([...this.journal.trail().steps, here]);
        this.observation.asks(acts, this.now(), route);
        this.asking().untold.add(acts.branch);
      },
      entry: (uid) => {
        const e = this.list.get(uid);
        // A data item on screen is there like an element; a page's own item (rewritten, new) too.
        return e && { live: isLive(e), kind: e.kind, route: e.route };
      },
      uids: () => this.list.entries.map((e) => e.uid),
      held: () => this.state.held,
      askAgain: (uid, since) => {
        this.askedAgain = { act: ++this.act, uid };
        this.observation.look(this.act, since, this.now());
      },
      readLogs: (n, since) => {
        this.logsAsk = { n, since };
      },
      landed: (uid) => (this.list.selected === uid ? this.focus(uid, "selection") : []),
      // What is on screen differs — the list has an item of it live; told only for both
      // versions there, on the page the steps led to (until then the list has not seen it).
      differs: () => {
        const branch = this.screen.get("branch");
        if (this.state.paused.length || !this.screen.get("base") || !branch) return null;
        if (this.journal.address() !== branch.path) return null;
        // What the scenario asked the servers itself is on no page: the difference may be the answer's alone.
        const { play, differ, untold, unread } = this.answers ?? {};
        if (play && play === this.replay.queueView.current) {
          if (differ) return true;
          if (untold?.size || unread || this.facts.unread()) return null;
        }
        return this.list.entries.some(isLive);
      },
      lone: () => this.screen.lone,
      leftBehind: () => this.stays !== null,
      drawn: (look) => isDrawn(look, this.nodesShown(), this.resolveIn),
      differsAt: (look, code, late) => this.differsAt(look, code, late),
      madeBy: (code, late, look) => this.madeBy(code, late, look),
      bring: (look, anew) => this.sighting.begin(this.aimsAt(look), this.now(), anew),
      sight: () => this.sighting.result(this.now()),
      ended: (item, same) => {
        this.list.noChange(item.name, this.journal.address(), same);
        this.syncList();
      },
      now: () => this.now(),
    });
  }

  /**
   * The code that draws a diff item's element — the project's component above it in
   * React's tree as the facts of the very snapshot it is of say (the version that has it, the branch first), the one
   * the branch changed first; null — none (a production build, no React, no component of the
   * project above it); undefined — those facts, or the branch map that says what the branch changed, have not come yet.
   */
  private codeOf(item: DiffItem): ElementCode | null | undefined {
    const side: Side = item.branch !== undefined ? "branch" : "base";
    const node = item[side];
    const snapshot = this.screen.get(side);
    const front = this.facts.get(side).front;
    if (node === undefined || !snapshot || !front || front.seq !== snapshot.seq) return undefined;
    if (front.react !== "dev") return null;
    if (this.files === null) return undefined;
    const locator = new Locator(this.files, this.pageApp());
    const of = (at: Side) => {
      const s = this.screen.get(at);
      const known = this.facts.get(at).front;
      return s && known?.seq === s.seq ? { front: known, nodes: s.nodes } : null;
    };
    return codeOfElement(
      item,
      { base: of("base"), branch: of("branch") },
      (served) => locator.fileAt(served) !== undefined,
    );
  }

  /**
   * Tell the comparison which elements the branch's own code draws in each version (`own-code.ts`) — by where a component's
   * code is, or, in a build that names no file, by its name; true — that moved the diff.
   */
  private syncOwnCode(): boolean {
    const files = this.files;
    if (files === null) return this.screen.setOwnCode("", () => undefined);
    // Which snapshot of each version has its facts to read: the key of the set, checked before any of it is built.
    const read = SIDES.map((side) => {
      const s = this.screen.get(side);
      const front = this.facts.get(side).front;
      return s && front && front.seq === s.seq && front.react !== "none"
        ? { seq: s.seq, front }
        : null;
    });
    const key = [this.filesRevision, ...read.map((r) => r?.seq ?? "-")].join("|");
    return this.screen.setOwnCode(key, () => {
      const locator = new Locator(files, this.pageApp());
      // A build that names no file: a component by its name, to the file it is named after.
      const named = new Map(
        files.flatMap((f) =>
          componentNames(f.path, "place" in f.at ? f.at.place?.fn : null).map(
            (n) => [n, f.path] as const,
          ),
        ),
      );
      const changed = (c: { name: string; src: { file: string } | null }) =>
        (c.src ? locator.fileAt(c.src.file)?.path : named.get(c.name)) ?? null;
      const [base, branch] = read.map((r) =>
        r ? { seq: r.seq, nodes: ownCodeNodes(r.front, changed) } : null,
      );
      return { base: base ?? null, branch: branch ?? null };
    });
  }

  /** The web app on screen and every web app's folder; null — not known (no app said, no map yet). */
  private pageApp(): PageApp | null {
    return this.app && this.appFolders ? { service: this.app, folders: this.appFolders } : null;
  }

  /**
   * The route template a page fits (`/projects/:id`), as the branch map's files know the app's routes; null
   * — none known (no map yet, no route of a changed file fits): an element without code is an item of its page.
   */
  private routeOf(page: string): string | null {
    return routeOfPage(page, this.files ?? []);
  }

  /** What each version showed (React facts) and fetched (data requests), per version. */
  private get facts(): FactStore {
    return this.reading.facts;
  }

  /** The version the person drives: the one on top, or in split view the one under the cursor. */
  private leader(): Side {
    return this.state.mode === "split" ? this.state.leader : this.state.top;
  }

  private patch(p: Partial<SessionState>) {
    const was = this.state;
    this.state = { ...was, ...p };
    if (was.path !== this.state.path || was.selection !== this.state.selection) this.walked(was);
  }

  /** The edit in hand, and the way to it: whichever input chose it — a card, a key, a click on the page —, all come here. */
  private walked(was: SessionState) {
    const inHand = pickedEdit(this.state.selection);
    const { walk } = this.state;
    const way =
      inHand === null || !this.edits
        ? walk.way
        : walkTo(walk.way, inHand, this.undecided(), this.backwards);
    const on = was.path === this.state.path ? walk.on : onPage(way, inHand);
    if (way !== walk.way || on !== walk.on) this.state = { ...this.state, walk: { way, on } };
  }

  /** The edits nobody has decided on. */
  private undecided(): string[] {
    return (this.edits?.edits ?? []).filter((i) => isOpenVerdict(verdictOf(i))).map((i) => i.id);
  }

  // ---------- agents ----------

  private readonly sheetsHeld: Record<Side, Record<SheetsHeld, number>> = {
    base: { table: 0, script: 0, form: 0 },
    branch: { table: 0, script: 0, form: 0 },
  };

  onAgent(side: Side, m: AgentMessage): Command[] {
    const out = this.handle(side, m);
    out.push(...this.clickTag());
    this.syncMirrorQueue();
    out.push(...this.holdMoved());
    this.syncRequests();
    this.syncApiElsewhere();
    // A run listens to every message (snapshots finish a goto, replies finish a step).
    out.push(...this.replay.onAgent(side, m));
    return [
      ...out,
      ...this.afterReplay(this.replay.update()),
      ...this.syncApart(),
      ...this.syncLook(),
    ];
  }

  /** Whether the branch was told its click is the one on an element it added (`click-tag`). */
  private clickTagged = false;

  /** The branch's label at the click, as long as `expected` stands: said when it starts and when it ends, not between. */
  private clickTag(): Command[] {
    const on = this.diverged.expectation !== null;
    if (on === this.clickTagged) return [];
    this.clickTagged = on;
    return [{ side: "branch", msg: { type: "click-tag", on } }];
  }

  // ---------- the branch's probe ----------

  /**
   * Where the branch's probe goes now, if the branch's page on screen is at rest: the address the state's way starts at, the
   * steps from there (the branch's own targets), the key of the state, and the snapshot it is judged against. Null — not now:
   * a page drawing, a hover, a run walking, a page the versions part on.
   */
  dataTarget(): DataTarget | null {
    const r = this.screen.get("branch");
    if (!r || r.hovered || r.loading || r.unanswered || this.replay.walking) return null;
    if (this.screen.whole.state !== "normal") return null;
    const trail = this.journal.trail();
    const { steps, jump } = trail.route;
    const first = steps[0]?.step;
    const start = jump ? jump.path : first?.type === "goto" ? first.path : r.path;
    const walk = steps.slice(jump ? jump.from : 1).map(({ step, targets }) => {
      const own = targets?.branch;
      return own && targetOf(step) ? ({ ...step, target: own } as Step) : step;
    });
    return { key: dataKey(r.path, trail.signature), start, steps: walk, normal: r };
  }

  /** What the branch's probe found of a state (`dataTarget().key`); read by the list. */
  heardData(key: string, deps: DataDeps): Command[] {
    this.dataDeps.set(key, deps);
    return this.recompute();
  }

  /** The versions loaded anew (a new round, a restart): what the probe found was of the old ones; it judges again. */
  forgetData(): Command[] {
    if (!this.dataDeps.size) return [];
    this.dataDeps.clear();
    return this.recompute();
  }

  /** What the probe found of the state of `page` and `signature`; undefined — it has not looked there. */
  dataOf(page: string, signature: string): DataDeps | undefined {
    return this.dataDeps.get(dataKey(page, signature));
  }

  // ---------- base's second open ----------

  /** The keeper can tell the requests of base's second open from the page's: the session asks for one where it helps. */
  secondLook(on: boolean) {
    this.looks = on;
  }

  /** What base's second open says it shows; only its frame is heard saying this (the controller). */
  heardLook(m: Extract<AgentMessage, { type: "look" }>): Command[] {
    this.look.heard(m.snapshot, m.wrote === true);
    return this.syncLook();
  }

  /** The page stands as its address opened it: nothing was done on it, in either version. */
  asLoaded(): boolean {
    return this.journal.trail().byAddress;
  }

  /**
   * The page on screen is one an address opens: only then does another open say anything of it. A state steps led to, no
   * open reaches.
   */
  private asOpened(): boolean {
    const [b, r] = [this.screen.get("base"), this.screen.get("branch")];
    return (
      this.looks &&
      !!b &&
      !!r &&
      b.path === r.path &&
      !this.facts.oneVersion() &&
      this.journal.address() === b.path &&
      this.asLoaded()
    );
  }

  /** The values the page's requests say: no open is needed of them (`requestSays`). Read once per what is known of them. */
  private requestLeaves(page: string): RequestLeaves {
    const { revision } = this.facts;
    const had = this.leaves;
    if (had?.revision === revision && had.page === page) return had.of;
    const of = requestLeaves(
      { base: this.facts.get("base"), branch: this.facts.get("branch") },
      page,
    );
    this.leaves = { revision, page, of };
    return of;
  }

  /**
   * What of the page on screen an open of base may yet judge; null — nothing. `asked` — with what differs because the
   * versions asked the server otherwise: the requests cannot say whether base asks the same each time (a random number, a
   * time in the address), another open can. Such an item is an item meanwhile: nothing waits for it.
   */
  private lookOpen(asked = false): DiffItem[] | null {
    const [b, r] = [this.screen.get("base"), this.screen.get("branch")];
    // A hover or a focus is the person's; a run walks on.
    if (!b || !this.asOpened() || b.hovered || r?.hovered || this.replay.walking) return null;
    if (this.screen.whole.state !== "normal") return null;
    const leaves = this.requestLeaves(b.path);
    const inputs = new Set(
      asked
        ? (this.analyzed?.found ?? []).flatMap((f) => (f.root.verdict === "input" ? f.items : []))
        : [],
    );
    const open = this.look.undecided(
      b,
      this.screen.whole.items.filter((it) => inputs.has(it.id) || !requestSays(it, leaves)),
    );
    return open.length ? open : null;
  }

  /** What of the page on screen waits for base's second open: no item yet, and no root of one; null — nothing. */
  private lookWaits(): DiffItem[] | null {
    const open = this.lookOpen();
    const b = this.screen.get("base");
    return open && b && this.look.waits(b.path) ? open : null;
  }

  /** `diff` without what waits for base's second open. */
  private notWaiting(diff: PageDiff): PageDiff {
    const waits = this.lookWaits();
    if (!waits) return diff;
    const held = new Set(waits.map((i) => i.id));
    return withItems(
      diff,
      diff.items.filter((i) => !held.has(i.id)),
    );
  }

  /**
   * The clock of the second open: it goes out while nothing holds the list, and is called off once the person went on or
   * the versions left; a page drawing or waiting for its data on the way does not stop it. What it said is read anew.
   */
  private syncLook(): Command[] {
    if (!this.looks) return [];
    const b = this.screen.get("base");
    const out = this.look.frame;
    if (out && (!this.asOpened() || out.page !== b?.path)) this.look.abort();
    // What waited for it goes on either way: an item, or none.
    const said = this.look.tick(this.screen.whole.items);
    if (said) this.screen.renoise();
    // Once the page's answers are read, they may say all of it. Not once its roots were looked for: on a page that ticks
    // the snapshots of the two versions seldom meet with their facts.
    const read = this.requestsNow() !== "reading" || this.reading.read;
    const held = this.hold() !== null;
    if (b && held) this.look.held(b.path);
    const open = !this.look.frame && !held && read ? this.lookOpen(true) : null;
    if (b && open) this.goLook(b, open);
    const frame = this.look.frame;
    if (frame?.n !== this.state.look?.n) this.patch({ look: frame });
    // No open after all, or none in time: what waits for one in the list waits no longer, with nothing said.
    const stopped = this.lookWaited && !this.lookWaits();
    return said || stopped ? this.recompute() : [];
  }

  /**
   * Base's page goes out once more, if nothing the page does on opening would be done twice: a page that wrote as it
   * opened is not opened again. Its React facts tell (no React too): until they came, what waits for this waits.
   */
  private goLook(b: Snapshot, items: readonly DiffItem[]) {
    const facts = this.facts.get("base");
    if (!facts.front) return;
    // What another page of the same document wrote as it opened — a visit counted, a sign-in — is not this page's.
    const since = Math.max(facts.actions?.at(-1) ?? 0, this.look.openedAfter());
    // A page that used only safe methods on opening can be opened again.
    const wrote = facts.front.requests.some(
      (o) => o.t >= since && !o.beacon && !isSafeMethod(o.method),
    );
    // Base opened again would have the real clock: what differs then is the date a scenario set, no noise.
    if (wrote || this.dated) this.look.noLook(b.path);
    else this.look.start(b, items);
  }

  private handle(side: Side, m: AgentMessage): Command[] {
    switch (m.type) {
      case "hello": {
        // Runs of typing are numbered anew in the new document.
        if (this.echoRun?.side === side) this.echoRun = null;
        // A new document in this frame: its snapshots and indexes start over. It began when its
        // proxy served it; a page no proxy stamped — when its hello is heard.
        if (side === "base") {
          this.look.saw(null);
          this.dated = m.dated === true;
        }
        this.screen.set(side, null);
        this.signing.said(side, m.signsIn === true);
        this.resting.hello(side);
        this.itself.hello(side);
        this.catchup.hello(side);
        this.screen.drawingNow(this.catchup.undrawn(this.now()));
        this.mirroring.hello(side);
        this.sayProven(this.noEffect.release());
        this.repeats.hello(side, side === this.leader());
        this.screen.compareHovers(this.repeats.ready);
        // The document the person's pointer and focus were on is gone; what the other version was told of them, too.
        const released =
          side === this.leader() ? [ghostOff(other(side)), caretOff(other(side))] : [];
        // Both versions loaded anew: the in-memory states they parted in are gone.
        if (this.diverged.hello(side)) this.endDiverged();
        // One value, each part its own moment of it (src/document.ts): the data requests from the
        // epoch, the observed load from when the page was asked for.
        const doc = versionDocument(m, this.now());
        this.reading.hello(side, doc);
        this.lookAnew();
        const { path } = doc;
        this.observation.document(side, doc, this.now(), m.posted === true);
        let went: Command[] = [];
        if (path && m.traversed && this.followsHistory()) {
          went = this.traversed(side, path, doc.loadFrom ?? undefined, fragmentOf(m.href));
        } else if (path && this.isAlong(side, path)) {
          // Its load is observed already, from the document that moved first.
          this.along = null;
        } else if (
          path &&
          side === this.leader() &&
          (!this.replay.walking || this.replay.awaitsOpened)
        ) {
          // A load nobody's step caused: the trail starts here, on the same address too (a fresh load starts its state anew).
          const fresh = this.journal.nothingSince(doc.loadFrom);
          if (m.posted) this.journal.posted(path, this.now());
          else if (this.journal.onPosted())
            this.journal.got(path + fragmentOf(m.href), this.now(), fresh);
          else this.journal.arrive(path + fragmentOf(m.href), this.now(), fresh);
          // A page load is observed like an action: its requests and queries are compared.
          const way = m.posted ? this.journal.trail().route : undefined;
          this.observeLoad(path, doc.loadFrom ?? undefined, way);
        } else if (path && side === this.leader() && this.replay.opening) {
          // The run that opens a page (the address bar): the load is the person's, the trail is the run's own.
          this.observeLoad(path, doc.loadFrom ?? undefined);
        } else if (path && m.posted && side === this.leader()) {
          this.journal.posted(path, this.now(), true);
        }
        // A new document needs the mode (and, once it settles, its own cursor map) again.
        const mode: Command[] =
          this.state.mode === "split" ? [{ side, msg: { type: "mode", split: true } }] : [];
        const shown = this.showing.hello(side);
        this.sighting.hello(side);
        if (this.ferried?.side === side) this.ferried = null;
        const room = this.uncovering.hello(side);
        this.syncUncovered();
        return [...mode, ...room, ...released, ...went, ...shown, ...this.recompute()];
      }
      case "snapshot": {
        if (this.isAlong(side, m.snapshot.path)) this.along = null;
        if (side === "base") this.look.saw(m.snapshot);
        // What the version changed by itself since its last snapshot is known before the screen compares this one.
        const itself = this.itself.saw(side, m.snapshot, this.screen.whole.items.length > 0);
        this.catchup.snapshot(side, m.snapshot, this.now());
        this.screen.drawingNow(this.catchup.undrawn(this.now()));
        this.screen.set(side, m.snapshot);
        if (itself) this.dropItself(m.snapshot.path);
        this.noEffect.snapshot(side);
        this.sayProven(
          this.noEffect.decide((r) => this.screenMark(r.diverged?.step.step), this.now()),
        );
        this.observation.snapshot(this.now(), side, m.snapshot.login);
        this.signing.snapshot(side, m.snapshot);
        // The session's start path is a guess until the leading version's first page reports.
        if (side === this.leader()) {
          const asked = this.journal.started(m.snapshot.path, this.now());
          this.journal.shows(m.snapshot.path + fragmentOf(m.snapshot.href));
          if (asked !== null) this.redirected(asked, m.snapshot.path);
        }
        this.patch({
          login: { ...this.state.login, [side]: m.snapshot.login },
          ...(side === this.state.top
            ? { path: m.snapshot.path, hash: fragmentOf(m.snapshot.href) }
            : {}),
        });
        // Facts of this very snapshot may have come before it: what the branch's own code draws is known now.
        this.syncOwnCode();
        return [...this.signedIn(side, m.snapshot.path), ...this.recompute()];
      }
      case "nav":
        // Data, either version: what its document starts from now on is the next page's.
        this.reading.left(side, m.path, m.at ?? this.now());
        // An action's or a performed step's own, told as the
        // address changed — that action or step carries the journal, the path and the other version;
        // this only bordered the page (above). The next page's requests are not read yet.
        if (m.act !== undefined) {
          if (side === this.leader()) this.reading.stale();
          return [];
        }
        if (m.traversed && this.followsHistory())
          return this.traversed(side, m.path, m.at, fragmentOf(m.href));
        // Only the version the person drives leads; the other follows. A run drives both.
        if (side !== this.leader() || this.isAlong(side, m.path)) return [];
        // A run drives both versions; only a run that opens a page has its load observed (the versions are there).
        if (this.replay.walking) {
          if (this.replay.opening) this.observeLoad(m.path, m.at);
          return [];
        }
        return this.arrived(side, m.path, m.at, fragmentOf(m.href));
      case "scroll": {
        if (side !== this.leader()) return [];
        this.scrolledAt = this.journal.arrival();
        if (showsLive(this.list.lens)) return [];
        const c = this.screen.scrollTo(side, m.seq, m.anchor);
        return c ? [c] : [];
      }
      case "cursor":
        return this.onCursor(side, m);
      case "cursor-out":
        if (side !== this.leader()) return [];
        this.repeats.pointer("off");
        return [ghostOff(other(side), m.resting === true), ...this.repeatsMoved()];
      case "caret":
        return this.onCaret(side, m);
      case "echo":
        return this.onEcho(side, m);
      case "caret-out":
        // The real focus left this version, whichever the pointer is over.
        this.repeats.focus("off");
        return [caretOff(other(side)), ...this.repeatsMoved()];
      case "repeat":
        this.repeats.settled(side, m.settled);
        return this.repeatsMoved();
      case "located":
        if (side === "base") {
          const task = pickedTask(this.state.selection);
          const had = task !== null && this.tasks.nodeOf(task, "base") !== null;
          // While the list does not compare, the element is kept and linked at the next look.
          this.tasks.located(m.seq, m.found, this.listed() ? this.liveEntries() : null);
          this.syncTasks();
          // The selected task's element was just found: its frame goes up now.
          if (task !== null && !had && this.tasks.nodeOf(task, "base") !== null) {
            return this.focusTask();
          }
        }
        return [];
      case "hotkey":
        if (m.key === "toggle-mirror") return this.toggleMirror();
        if (m.key === "toggle-side") return this.toggleTop();
        if (m.key === "toggle-highlight") return this.toggleHighlight();
        if (m.key === "close") return this.oneChange();
        if (m.key === "overview") return this.toggleOverview();
        // The item panel's keys are the portal's (the controller hands them on).
        return [];
      case "aim": {
        const n = this.state.overview && Number.isInteger(m.n) ? m.n : null;
        return SIDES.map((s): Command => ({ side: s, msg: { type: "aimed", n } }));
      }
      case "leaving":
        this.resting.leaving(side, this.now());
        return [];
      case "signs-in":
        this.signing.said(side, m.on === true);
        return [];
      case "login":
        this.signing.login(side, m.state);
        this.observation.login(
          side,
          m.state,
          this.now(),
          false,
          m.at !== undefined && m.path !== undefined ? { at: m.at, path: m.path } : undefined,
          m.visit === true,
        );
        this.patch({
          login: { ...this.state.login, [side]: m.state },
          loginSent: { ...this.state.loginSent, [side]: m.sent === true },
        });
        return this.signedIn(side, m.path);
      case "tint":
        // The page's code can post anything: only a plain colour is painted (no `url()`, nothing the portal would load).
        if (typeof m.color !== "string" || !PLAIN_COLOR.test(m.color)) return [];
        this.patch({
          tint: { ...this.state.tint, [side]: { color: m.color, dark: m.dark === true } },
        });
        return [];
      case "sheets-held": {
        const held = this.sheetsHeld[side];
        if (!Object.hasOwn(held, m.what)) return [];
        held[m.what] += 1;
        const { base, branch } = this.sheetsHeld;
        this.patch({
          sheetsHeld: {
            table: Math.max(base.table, branch.table),
            script: Math.max(base.script, branch.script),
            form: Math.max(base.form, branch.form),
          },
        });
        return [];
      }
      case "focused":
        if (!showsLive(this.list.lens) && this.selAsked[side] === m.i)
          this.patch({ selRects: { ...this.state.selRects, [side]: m.rect } });
        if (showsLive(this.list.lens) && this.lensAsked[side] === m.i)
          this.patch({
            ...this.lensRect(side, m.rect),
            lensWords: { ...this.state.lensWords, [side]: m.words ?? [] },
          });
        return [];
      case "pointed":
        this.showing.pointed(side, m, this.now());
        return [];
      case "sighted":
        this.sighting.said(side, m);
        return this.afterReplay(this.replay.update());
      case "uncovered":
        this.uncovering.said(side, m);
        this.syncUncovered();
        return [];
      case "point-over":
        return m.key === "Escape" && showsSlowly(this.state.scenarios)
          ? this.skipShow()
          : this.liftShow("page");
      case "step":
        return side === this.leader() ? this.onStep(side, m) : [];
      case "action":
        // A step that went over on its early word is closed whoever leads now: its repeat is under way.
        return side === this.leader() || this.mirroring.early(side, m.act)
          ? this.onAction(side, m)
          : [];
      case "performed":
        this.catchup.answered(m.act);
        this.itself.step();
        this.observation.answered(side, m.act, m.ok ? this.now() : null);
        // A step that led this version's document to another page, as an action does.
        if (m.ok && m.navTo) this.reading.left(side, m.navTo, m.t0);
        return this.mirrored(this.mirroring.performed(side, m));
      case "settled":
        this.mirroring.settled(side, m.act, m.t1);
        return [];
      case "unrepeated":
        // Only the person's own, and only while their actions are being carried over at all.
        if (side !== this.leader() || !this.state.mirror || this.replay.walking) return [];
        return this.mirrored({
          cmds: [],
          said: [{ kind: "unrepeated", side, what: m.what, trail: this.journal.trail() }],
        });
      case "facts": {
        // A document no observed action led to (a replay, a route) still needs its requests read;
        // so does a request that was still in flight when they were read (the reading asks).
        if (!this.reading.front(side, m.facts, this.screen.get(side)?.path)) return [];
        this.syncProd();
        // The code that draws the elements on screen is known now — their items key
        // by it (one item per change in the code, its pages inside).
        return this.recoded();
      }
      case "origin":
        // A request the document started, told before the next facts —
        // its requests are read again without waiting for a snapshot (the answer redraws the list).
        this.reading.origin(side, m.origin);
        return [];
      case "modules":
        // For the pair keeper (the branch map): the portal's controller hands it on.
        return [];
      default:
        // A type this session has no case for: the page can post any (a retired «verdict» too).
        return [];
    }
  }

  /** The leading version came to `path` with no step of the person's: the journal goes there, the other version too. */
  private arrived(side: Side, path: string, at?: number, fragment = ""): Command[] {
    this.along = null;
    this.patch({ path });
    this.journal.arrive(path + fragment, this.now(), true);
    // An in-app navigation: this page's requests are read when its load is observed.
    this.reading.stale();
    this.lookAnew();
    // From when the page navigated, not from when the portal heard of it.
    this.observeLoad(path, at);
    // A version still signing in is let finish: sent off its form, it would be on the page signed out.
    const to = other(side);
    this.afterSignIn = this.atSignIn(to) ? { side: to, path } : null;
    return this.afterSignIn ? [] : this.mirroring.follow(to, path);
  }

  /** `side` is not past its sign-in: under way, or its site asks the person for something more (a code). */
  private atSignIn(side: Side): boolean {
    const { login, loginSent } = this.state;
    return login[side] === "trying" || (login[side] === "failed" && loginSent[side]);
  }

  /** `side` is past its sign-in, or gave up: it goes where the leading version went meanwhile, unless it is there. */
  private signedIn(side: Side, at?: string): Command[] {
    const to = this.afterSignIn;
    if (to?.side !== side || this.atSignIn(side)) return [];
    this.afterSignIn = null;
    return this.state.login[side] === "failed" || at === to.path
      ? []
      : this.mirroring.follow(side, to.path);
  }

  /** Mirroring off, the versions go their own ways; a run walks them itself. */
  private followsHistory(): boolean {
    return this.state.mirror && !this.replay.walking;
  }

  private isAlong(side: Side, path: string): boolean {
    return this.along?.side === side && this.along.path === path;
  }

  /**
   * Back or Forward, seen in `side`. The browser has one history for the portal and both frames,
   * so a step of it moves the frame that navigated last, usually the follower, whichever version the person drives. It
   * is the person's move all the same: both go there, and the page's load is observed from when the frame moved. The
   * version sent along makes the same move: its own `nav` and `hello` start nothing, and it is not apart while on its way.
   */
  private traversed(side: Side, path: string, at?: number, fragment = ""): Command[] {
    const cmds = this.arrived(side, path, at, fragment);
    if (cmds.length) this.along = { side: other(side), path, at: this.now() };
    return cmds;
  }

  /**
   * The versions on different addresses with nothing on its way between them (`Apart`). Once the wait is
   * out it is said, and the other version goes where the leading one stands: the page is compared again, and the next
   * one. Mirroring off, they are apart by the person's will. Sent over and not staying there, what each shows is
   * compared as it is: `loading` would never end.
   */
  private syncApart(): Command[] {
    if (this.replay.walking) {
      this.apart.forget();
      this.screen.forgetApart();
      this.ferried = null;
      this.stays = null;
      this.stayed = null;
    }
    const now = this.now();
    if (this.ferried && now - this.ferried.at >= PAGE_LOAD_MAX_MS) this.ferried = null;
    if (this.along && (this.replay.walking || now - this.along.at >= PAGE_LOAD_MAX_MS)) {
      this.along = null;
    }
    const lead = this.leader();
    const [here, there] = [this.screen.get(lead), this.screen.get(other(lead))];
    if (this.stays) {
      if (SIDES.every((s) => this.screen.get(s)?.path === this.stays?.at[s])) return [];
      this.endStay(false);
    }
    if (here && here.path === there?.path) this.stayed = null;
    const signingIn = [here, there].some((s) => s?.login === "trying" || s?.login === "failed");
    const settled =
      this.state.mirror &&
      !this.replay.walking &&
      this.hold() === null &&
      !this.catchup.behind(now) &&
      !signingIn &&
      this.along === null &&
      this.ferried === null;
    const parting = this.apart.look(here?.path ?? null, there?.path ?? null, settled, now);
    if (!parting || !here || !there) return [];
    if (parting === "never") {
      this.screen.compareApart();
      return this.recompute();
    }
    if (this.isOwnMove()) return this.leaveBehind();
    const side = other(lead);
    const { stayed } = this;
    this.stayed = null;
    const over = stayed
      ? [
          ...this.mirroring.follow(side, here.path),
          ...(stayed.anew ? [navigate(lead, here.path)] : []),
        ]
      : this.parted(lead, here.path, there.path);
    if (over.some((c) => c.side === side && c.msg.type === "navigate"))
      this.ferried = { side, at: now };
    return over;
  }

  /** A step of the run goes out: what it presses, and where (`Press`). */
  private presses(s: TrailStep) {
    if (s.step.type === "goto") this.press = null;
    const [base, branch] = SIDES.map((side) => this.screen.get(side)?.path);
    if (!isPress(s.step) || base === undefined || branch === undefined || !samePage(base, branch))
      return;
    const target = targetOf(s.step);
    const i = target && this.resolveIn("branch", target);
    this.press = { page: base, by: i == null ? undefined : this.screen.drawnBy(i) };
  }

  /** The way being shown ended with the versions on two pages, and that is the change it is of (own-move.ts). */
  private isOwnMove(): boolean {
    const { current } = this.replay.queueView;
    const [base, branch] = [this.screen.get("base"), this.screen.get("branch")];
    // Pressed in the branch alone, what is new is the thing pressed. A base still at work may be on its way there.
    if (!current?.show || !base || !branch || this.diverged.expectation) return false;
    if (this.resting.restless("base", base, this.now())) return false;
    const i = current.place && this.resolveIn("branch", current.place);
    return isOwnMove({
      press: this.press,
      at: { base: base.path, branch: branch.path },
      code: current.code,
      screen: current.screen,
      placeBy: i == null ? undefined : this.screen.drawnBy(i),
    });
  }

  private leaveBehind(): Command[] {
    const path = (side: Side) => this.screen.get(side)?.path ?? "";
    const at = { base: path("base"), branch: path("branch") };
    this.stays = { at, n: this.changesTold?.open?.n ?? null, strolled: false };
    this.screen.leaveApart();
    return this.recompute();
  }

  private endStay(anew: boolean) {
    this.stays = null;
    this.stayed = { anew };
    this.apart.forget();
    this.screen.forgetApart();
  }

  private parted(lead: Side, to: string, stands: string): Command[] {
    // A run stopped at a redirect has not moved the journal: it stands where the person last was, before the goto.
    const run = this.state.run?.status;
    const away = run?.state === "stopped" && (run.away?.to === to || run.away?.to === stands);
    const trail = away ? trailOf([gotoStep(run.away?.from ?? to)]) : this.journal.trail();
    const after = trail.steps[trail.steps.length - 1]?.step ?? gotoStep(to).step;
    const side = other(lead);
    this.list.report(
      { kind: "address", side, to, stands, after: describeStep(after), trail },
      this.state.path,
    );
    this.syncList();
    // The leading version shows the answer to a form: the other one cannot be sent there by an address.
    if (this.journal.onPosted()) return [];
    if (this.journal.address() === to) return this.mirroring.follow(side, to);
    return this.arrived(lead, to);
  }

  // ---------- split view: the ghost cursor ----------

  /**
   * The real cursor moved in a version. Split view: it leads now, the other draws the ghost on the pair. Overlay: the
   * version on top leads; the one under it only hears where the pointer is.
   */
  private onCursor(side: Side, m: Extract<AgentMessage, { type: "cursor" }>): Command[] {
    if (this.state.mode !== "split" && side !== this.state.top) return [];
    if (this.state.mode === "split" && side !== this.state.leader) this.patch({ leader: side });
    const { command, reach } = this.screen.ghostFor(side, m, !this.state.mirror);
    this.repeats.pointer(reach);
    return [command, ...this.repeatsMoved()];
  }

  /** Focus and caret follow into the paired element. */
  private onCaret(side: Side, m: Extract<AgentMessage, { type: "caret" }>): Command[] {
    if (side !== this.leader()) return [];
    const { command, reach } = this.screen.caretFor(side, m, !this.state.mirror);
    this.repeats.focus(reach);
    return [...(command ? [command] : []), ...this.repeatsMoved()];
  }

  /**
   * The person types into a field of the leading version: its value goes to the same field of the other one, a key at a
   * time — where the typing's step would go (mirroring on, no replay, `Mirroring.echoTarget`). Only shown: what
   * counts is the step it settles into; until then the leader's page is ahead and the list waits (`Snapshot.ahead`).
   */
  private onEcho(side: Side, m: Extract<AgentMessage, { type: "echo" }>): Command[] {
    // Typing where they pressed during a show: the page is theirs, its steps are not to go on under the hand.
    if (this.hushed && this.replay.active) return this.stopRun();
    if (side !== this.leader() || !this.mirrors(side) || this.replay.active) return [];
    if (typeof m.value !== "string") return [];
    // Paired once for the run of typing: a key costs no index of the leader's newest snapshot.
    const run = this.echoRun;
    const target =
      run?.side === side && run.run === m.run
        ? run.target
        : this.mirroring.echoTarget(side, m.target, { seq: m.seq, i: m.i });
    this.echoRun = { side, run: m.run, target };
    return target ? [{ side: other(side), msg: { type: "echo", target, value: m.value } }] : [];
  }

  /** The field of the run of typing that echoes go to (`onEcho`); runs are numbered per document. */
  private echoRun: { side: Side; run: number; target: Anchor | null } | null = null;

  /** What a hover shows is compared from now, or no more: the screen is drawn anew if it shows one. */
  private repeatsMoved(): Command[] {
    return this.screen.compareHovers(this.repeats.ready) ? this.recompute() : [];
  }

  /**
   * Overlay or split view; entering split, the version on top leads. The lens stays: it lives in both views;
   * the screen asks its rects anew once the frames resized.
   */
  setMode(mode: "overlay" | "split"): Command[] {
    if (mode === this.state.mode) return [];
    if (this.lonePage) this.lonePage.was = null;
    return this.view(mode);
  }

  /**
   * A page only one version has is shown alone, that version of it; left, the view the person had is back. Decided once a page: a
   * view they take there themselves stays. While the versions have not met nothing is said of the page they are going to.
   */
  private showLone(): Command[] {
    const { diff } = this.state;
    const path = this.screen.get("branch")?.path ?? "";
    const known = this.screen.compared && diff.state !== "loading" && !this.hold();
    // Base that has moved since went along: what the branch shows there is no screen base could not follow to.
    const alone =
      this.diverged.expectation !== null && this.screen.get("base")?.path === this.stayedAt;
    const lone = known ? loneSide(diff, alone, this.screenWord?.screen) : null;
    if (lone !== this.state.lone) this.patch({ lone });
    if (this.lonePage && (this.lonePage.path !== path || (known && !lone))) {
      const { was } = this.lonePage;
      this.lonePage = null;
      if (was) {
        // The version the person drove here leads on: the other one follows it.
        const drove = this.state.top;
        if (was.top !== this.state.top) this.patch({ top: was.top });
        if (was.mode !== this.state.mode) {
          const out = this.view(was.mode);
          this.patch({ leader: drove });
          return [...out, ...this.showLone()];
        }
      }
    }
    if (!lone || this.lonePage) return [];
    this.lonePage = { path, was: { mode: this.state.mode, top: this.state.top } };
    const out = this.view("overlay");
    if (lone !== this.state.top) this.patch({ top: lone });
    return out;
  }

  private view(mode: "overlay" | "split"): Command[] {
    if (mode === this.state.mode) return [];
    this.patch({ mode, leader: this.state.top });
    this.syncList();
    const out: Command[] = SIDES.map((side) => ({
      side,
      msg: { type: "mode", split: mode === "split" },
    }));
    if (mode === "overlay") {
      this.repeats.pointer("off");
      out.push(...SIDES.map((side) => ghostOff(side)), ...this.repeatsMoved());
    }
    return [...out, ...(mode === "split" ? this.screen.cursorMaps(true) : [])];
  }

  toggleMode(): Command[] {
    return this.setMode(this.state.mode === "split" ? "overlay" : "split");
  }

  // ---------- mirrored actions ----------

  /**
   * The person did something in the leading version, told at its event —
   * repeated in the other now if nothing waits for its close (`onAction`), which records it.
   */
  private onStep(side: Side, m: Extract<AgentMessage, { type: "step" }>): Command[] {
    // The press that brought the window back was a step of the person's own: the show ends here, theirs is mirrored.
    const stopped = this.showing.resting ? this.stopRun() : [];
    // The person taking over a replay stops it at the close, as ever: nothing goes over before.
    if (this.replay.active) return [];
    // A click held for proof is decided by now; the person's next step does not wait for it.
    this.sayProven(this.noEffect.release());
    this.itself.step();
    const cmds = this.mirroring.step(side, m, this.mirrors(side));
    // The list before the step: what a parting at it knows, however late it is said.
    this.diverged.mark(m.t0, this.list.entries);
    // The screen before the step, for a click of no effect in one version or one not repeated there (src/compare/no-effect.ts).
    if (cmds.length || (this.mirrors(side) && m.step.type === "click"))
      this.noEffect.step(m.t0, this.screenMark(m.step));
    // The leader's page after the step comes after its window: the list waits for it as well.
    this.sentOver(cmds, side);
    return [...stopped, ...cmds];
  }

  /**
   * Steps sent to the other version: the list waits for their answers; `early` — the leader whose
   * window is still open. A scroll changes nothing the list compares: the list does not wait for it.
   */
  private sentOver(cmds: Command[], early?: Side) {
    for (const c of cmds) {
      if (c.msg.type === "perform" && !STEP_KINDS[c.msg.step.type].soft)
        this.catchup.sent(c.msg.act, c.side, this.now(), early);
    }
  }

  /** The person did something in the leading version: record it, repeat it in the other. */
  private onAction(side: Side, m: Extract<AgentMessage, { type: "action" }>): Command[] {
    // A click during a replay is the person taking over (a scenario's answer rules are lifted).
    const stopped = this.replay.active ? this.stopRun() : [];
    const mirror = this.mirrors(side);
    // Its page after the step is published right after this message.
    this.noEffect.closed(side);
    this.itself.step();
    if (isSecretStep(m.step) && signInPage(this.screen.get(side))) this.signing.typed(side);
    if (this.stays && !m.inspection && !STEP_KINDS[m.step.type].soft) this.stays.strolled = true;
    const r = this.mirroring.action(side, m, mirror, this.state.path);
    this.sentOver(r.cmds);
    // The leader's own window, for what a step done in it only wrote to its database.
    if (!m.inspection) {
      this.observation.lead(side, m.t0);
      if (!mirror && !STEP_KINDS[m.step.type].soft)
        this.observation.alone(side, m.t0, describeStep(m.step), ++this.act);
    }
    // The person's own click or input in the idle version did something: the versions are taken as aligned.
    if (
      this.diverged.aligning === side &&
      !m.inspection &&
      (m.step.type === "click" || isInput(m.step))
    )
      this.endDiverged();
    if (m.navTo) {
      // The click led away: what the document starts from the click on is the next page's. Its «nav»
      // bordered it already, as a rule: FactStore.left keeps the first border.
      this.reading.left(side, m.navTo, m.t0);
      this.reading.stale();
      this.lookAnew();
    }
    const rec = this.recorded;
    this.patch({
      ...(m.navTo ? { path: m.navTo } : {}),
      ...(rec
        ? { recording: { since: rec.since, steps: this.journal.since(rec.mark).length } }
        : {}),
    });
    return [...stopped, ...this.mirrored(r)];
  }

  /** The branch goes on from something it added, base stays: nothing is held back, nothing to align (`ExpectedView`). */
  private beyond(step: Step, item?: string) {
    // It leads from here: base is taken after it where an address can be opened, not the branch back to base.
    if (this.state.mode === "split") this.patch({ leader: "branch" });
    else this.lendTop("branch");
    if (!this.diverged.expectation) this.stayedAt = this.screen.get("base")?.path ?? null;
    const target = targetOf(step);
    this.diverged.expect({
      step: describeStep(step),
      name: target ? anchorName(target) : describeStep(step),
      ...(item ? { item } : {}),
    });
  }

  /** The edit a walk by buttons goes to; `mark` — where the journal stood when it got there. */
  private ledTo: { uid: string; mark: number | null } | null = null;

  /**
   * Whether the page stands where the buttons led (`SessionState.landed`): the walk is over, the versions have met, what is
   * on screen differs, and nobody has done anything since.
   */
  private syncLanded() {
    const to = this.ledTo;
    const { run } = this.state;
    if (to && run?.goal.kind === "entry" && run.goal.uid === to.uid) {
      if (run.status.state === "stopped") this.ledTo = null;
      else if (run.status.state === "done" && to.mark === null && !this.hold())
        this.ledTo = { uid: to.uid, mark: this.journal.mark() };
    }
    const at = this.ledTo;
    if (at && at.mark !== null && this.journal.since(at.mark).length) this.ledTo = null;
    const { diff, entries } = this.state;
    const differs =
      this.diverged.expectation !== null || diff.state === "rewritten" || entries.some(isLive);
    const landed = this.ledTo?.mark != null && differs ? this.ledTo.uid : null;
    if (landed !== this.state.landed) this.patch({ landed });
  }

  /** The branch shows one of these words now and base does not: what a page out of sight said of them holds on this screen. */
  showsNew(words: readonly string[]): boolean {
    const on = (side: Side) =>
      new Set(this.screen.get(side)?.nodes.flatMap((n) => (n.visible ? n.text : [])));
    const [base, branch] = [on("base"), on("branch")];
    return words.some((w) => branch.has(w) && !base.has(w));
  }

  /** Take a way of the app's buttons to an edit, in both versions as far as base can go. */
  walkTo(
    uid: string,
    path: string,
    steps: readonly Pick<TrailStep, "step" | "alone">[],
  ): Command[] {
    const route = { steps: [gotoStep(path), ...steps.map((s) => ({ ...s, urlAfter: "" }))] };
    const blur = SIDES.map((side): Command => ({ side, msg: { type: "blur" } }));
    this.ledTo = { uid, mark: null };
    return [...blur, ...this.afterReplay(this.replay.toEntry(uid, route))];
  }

  /** A document's report of what it drew, by how it was drawn there (`howDrawn`). */
  howDrawn(side: Side, report: DrawnReport) {
    return howDrawn(report, {
      side,
      diff: this.screen.whole,
      nodes: this.screen.get(side)?.nodes ?? [],
      front: this.facts.get(side).front,
      beyond:
        this.screenWord?.screen === "new" ||
        (this.diverged.expectation !== null && this.screenWord?.screen !== "changed"),
    });
  }

  /** The versions have not caught up with each other's steps: what differs between them now says nothing yet. */
  get catchingUp(): boolean {
    return this.state.held || this.state.mirrorQueue.waiting > 0;
  }

  /** The person's steps in `side` are repeated in the other version: mirroring on, and not a click that aligns them. */
  private mirrors(side: Side): boolean {
    return this.state.mirror && !this.stays && this.diverged.aligning !== side;
  }

  /** The list's entries a person works with: all but what was found while the versions diverge. */
  private shown(): Entry[] {
    return this.diverged.split(this.list.entries).shown;
  }

  /** «Align: click in …» on (or off): the person's next click in the idle version is not repeated. */
  alignDiverged(on = true): Command[] {
    this.diverged.align(on);
    // The click is in the version that did not follow: it is the one to see.
    this.lendTop(on ? this.diverged.aligning : null);
    this.syncList();
    return [];
  }

  /**
   * The versions show the same again (aligned, both reloaded, a new screen): the consequences leave the list — kept under
   * their step, when it has an item, else gone.
   */
  private endDiverged() {
    if (!this.diverged.active && !this.diverged.expectation) return;
    if (this.diverged.aligning) this.lendTop(null);
    const back = this.diverged.readBack(this.list.entries);
    this.list.drop(this.diverged.end(this.list.entries, this.reviewRound));
    this.list.readBack(back);
    this.settleConsequences();
  }

  /**
   * Each step's consequences where its decision puts them — an intended step's into the list, `afterStep` it (found
   * by the list, so no consequence of a divergence going on); the rest stay kept, those of an earlier round go.
   */
  private settleConsequences() {
    this.list.put(this.diverged.decided(this.reviewRound, (uid) => !!this.list.get(uid)));
    this.syncList();
  }

  /** The steps of the journal after `t` (this session's clock), as the screen says them: the «Decide» journal's «what led here». */
  stepsAfter(t: number): string[] {
    return this.journal.after(t);
  }

  /** How long the repeats took so far (read by browser checks; no state of the screen). */
  mirrorTimings(): readonly MirrorSample[] {
    return this.mirroring.timing.samples();
  }

  private syncMirrorQueue() {
    const q = this.mirroring.queue();
    const was = this.state.mirrorQueue;
    if (q.waiting !== was.waiting || q.at !== was.at) this.patch({ mirrorQueue: q });
  }

  /** What mirroring reported: commands go out, what it said about steps becomes list entries. */
  private mirrored(r: Mirrored): Command[] {
    // A version that does not answer cannot repeat anything: that is not a divergence.
    if (this.state.paused.length) return r.cmds;
    // A click of no effect in one version waits for the screen after it (src/compare/no-effect.ts).
    if (this.noEffect.hold(r)) {
      this.sayProven(
        this.noEffect.decide((r) => this.screenMark(r.diverged?.step.step), this.now()),
      );
      return r.cmds;
    }
    return this.said(r);
  }

  /**
   * Entries the list took of what turns out to change by itself on `path` (an earlier state's moment of an animation):
   * gone — unless the review has a record of them.
   */
  private dropItself(path: string) {
    const uids = this.list.entries.flatMap((e) =>
      isElement(e) &&
      e.page === path &&
      !this.list.keep.has(e.uid) &&
      this.itself.covers(path, e.item)
        ? [e.uid]
        : [],
    );
    this.list.drop(new Set(uids));
  }

  /** The screen's mark of the difference, for a click of no effect in one version. */
  private screenMark(step?: Step): string {
    const path = (side: Side) => this.screen.get(side)?.path ?? null;
    const scopes = step ? this.pressScopes(step) : {};
    return screenMark(this.screen.whole, { base: path("base"), branch: path("branch") }, (it) =>
      isPressState(it, scopes),
    );
  }

  /** Where a click's own state may stand in each version: the pressed control of the step's target (`press-state.ts`). */
  private pressScopes(step: Step): PressScopes {
    const target = targetOf(step);
    const out: PressScopes = {};
    for (const side of ["base", "branch"] as const) {
      const nodes = this.screen.get(side)?.nodes;
      const hit = nodes && target ? resolveAnchor(nodes, target) : null;
      if (nodes && hit) out[side] = pressScope(nodes, hit.i);
    }
    return out;
  }

  /** A held click of no effect in one version that is said after all. */
  private sayProven(r: Mirrored | undefined) {
    if (r) this.said(r);
  }

  /** What mirroring said about steps, into the list; the commands go out. */
  private said(r: Mirrored): Command[] {
    // A step done in the leading version only ends the data window.
    // What it wrote to that version's database parts the two for longer.
    // A step the other version has no element for is the leader's alone (a writes item of it).
    for (const x of r.said) {
      if (x.kind !== "step") continue;
      this.facts.actedIn(other(x.side), x.t0);
      // A step of no effect in one version was done in both — both its windows are observed already.
      if (x.noEffect) continue;
      const noElement = x.noElement ? { subject: stepSubject(x.step.step) } : undefined;
      this.observation.alone(other(x.side), x.t0, describeStep(x.step.step), ++this.act, noElement);
    }
    // The idle version's browser stopped the form on a field whose check is an item — the parting is
    // that item's: no item «did nothing» of the step either.
    const check = r.diverged ? checkOf(r.diverged, this.list.entries) : null;
    const parted = !!r.diverged && !r.diverged.expected;
    const changed = r.said
      .filter((x) => !(check && x.kind === "step" && x.noEffect))
      // The person's own sign-in — the password is not recorded, the other version cannot repeat it — is no item.
      .filter((x) => !(x.kind === "step" && isSecretStep(x.step.step)))
      // Input the other version did not take parts them: the line over the site says it, no item of the branch (N4, P6).
      .filter((x) => !(parted && x.kind === "step" && isInput(x.step.step)))
      .map((x) => (x.kind === "step" && !x.noEffect ? { ...x, within: this.within(x) } : x))
      .filter((x) => this.list.report(x, this.state.path));
    // What the list finds from here on compares two different states.
    if (r.diverged?.expected) {
      // The branch's own addition was clicked: its effect, nothing held back, nothing to align.
      const said = r.said.find(
        (x): x is Extract<StepReport, { kind: "step" | "values" }> => x.kind === "step",
      );
      const item = said ? stepUidOf(said, this.state.path) : null;
      this.beyond(r.diverged.step.step, item && this.list.get(item) ? item : undefined);
    } else if (r.diverged) {
      // The step's own item, if it has one — what is found from here on is kept under it.
      const said = check
        ? undefined
        : r.said.find(
            (x): x is Extract<StepReport, { kind: "step" | "values" }> => x.kind === "step",
          );
      const item = said ? stepUidOf(said, this.state.path) : null;
      this.diverged.start(
        r.diverged,
        this.list.entries,
        item && this.list.get(item) ? item : null,
        check ?? undefined,
        said?.t0,
      );
    }
    if (changed.length || r.diverged) this.syncList();
    return r.cmds;
  }

  /**
   * The keys of a step's target and its ancestors in the version that did it
   * (the other than `side`, which could not), nearest first, read off that version's snapshot now; [] — not found there.
   */
  private within(x: Extract<StepReport, { kind: "step" | "values" }>): string[] {
    const nodes = this.screen.get(other(x.side))?.nodes;
    const target = targetOf(x.step.step);
    const hit = nodes && target ? resolveAnchor(nodes, target) : null;
    const keys: string[] = [];
    for (let i = hit?.i ?? -1; nodes && i >= 0; i = nodes[i]?.parent ?? -1) {
      const n = nodes[i];
      if (n) keys.push(nodeKey(n));
    }
    return keys;
  }

  /**
   * A page opened by address (no click to mirror) is observed as an action of its own; `at` — when
   * the page began (Observation.navigated).
   */
  private observeLoad(path: string, at?: number, way: Route = { steps: [gotoStep(path)] }) {
    const act = ++this.act;
    this.loadActs.add(act);
    this.observation.navigated(act, path, this.now(), way, at);
  }

  /** What the scenario playing asked the servers so far: another one starts it anew. */
  private asking() {
    const play = this.replay.queueView.current;
    if (this.answers?.play !== play) this.answers = { play, differ: false, untold: new Set() };
    return this.answers;
  }

  /**
   * A scenario's step both versions did is observed as the person's own, by its status and shape. Not a request step, whose
   * window is its answer's (`asks`), nor a step that is no doing of the app. A way to an entry is no scenario: it repeats what was observed.
   * A page the scenario opens is observed as a page load: what it asks as it opens is asked nowhere else, unless the person goes there.
   */
  private observeWalked({ step }: TrailStep, began: Record<Side, number>, rested: boolean) {
    const play = this.replay.queueView.current;
    if (step.type === "request" || isKeeperStep(step) || !play) return;
    const load = step.type === "goto";
    // An address opened is played as a scenario of no steps: its load is observed as the person's (`replay.opening`).
    if (load && this.replay.opening) return;
    const act = ++this.act;
    if (load) this.loadActs.add(act);
    this.observation.walked(
      { act, t0: began, rested, load },
      this.now(),
      this.journal.trail().route,
    );
    const asking = this.asking();
    asking.untold.add(act);
    if (!rested) asking.unread = true;
  }

  /**
   * What the keeper found of an observed action: its backend differences, as list entries with the way
   * to repeat it; its database work unmeasured — counted once per action.
   */
  addFindings(
    act: number,
    { findings, unmeasured, parted, shapes, tooLarge }: ActionFindings,
  ): Command[] {
    // The pair's databases parted (or came even) — what the keeper tells next to the answers
    // read so far may be otherwise now: they are read again whole (the path of the noise marks).
    if (parted) this.reading.anew();
    if (act === this.askedAgain?.act) {
      const { uid } = this.askedAgain;
      this.askedAgain = null;
      this.replay.answered(uid, this.answerOf(uid, act, findings, shapes));
      return this.afterReplay([]);
    }
    if (this.answers?.untold.delete(act) && findings.length) this.answers.differ = true;
    // A version that does not answer answers its requests with errors: not a backend difference.
    if (this.state.paused.length) return [];
    // Only the person's actions are counted: a page load is observed as an act, but nobody did it.
    if (unmeasured && !this.loadActs.has(act) && !this.unmeasuredActs.has(act)) {
      this.unmeasuredActs.add(act);
      this.patch({ unmeasured: this.unmeasuredActs.size });
    }
    const large = (tooLarge ?? []).filter((r) => !this.state.tooLarge.includes(r));
    if (large.length) this.patch({ tooLarge: [...this.state.tooLarge, ...large] });
    this.patch({ shapesCompared: this.observation.shapesOn(act, shapes, this.state.path) });
    this.list.put(this.observation.entries(act, findings, this.state.path));
    this.syncList();
    return [];
  }

  /** What the request of the entry `uid` came to when it was asked again; null — it was, and whether it differs was not compared. */
  private answerOf(
    uid: string,
    act: number,
    findings: ActionFindings["findings"],
    shapes: ActionFindings["shapes"],
  ): AskedAgain | null {
    const entry = this.list.get(uid);
    if (!entry || !isBackendEntry(entry) || this.state.paused.length) return null;
    const request = `${entry.method} ${entry.path}`;
    const steps = entry.route?.steps.map((t) => describeStep(t.step)) ?? [];
    const page = whereOf(entry) ?? this.state.path;
    const found = this.observation.entries(act, findings, page).find((e) => e.uid === uid);
    // Each server says its answer is the one it gave before: what differed then differs now.
    const kept = this.observation.has(shapes?.unchanged ?? [], request, page);
    const now = found ?? (kept ? entry : undefined);
    if (now) {
      const alike = this.state.diff.state === "normal" && !this.list.entries.some(isLive);
      return {
        how: "differs",
        request,
        what: now.detail.replace(/^response: /, ""),
        ...(alike ? { alike: true as const } : {}),
        steps,
      };
    }
    if (this.observation.has(shapes?.compared ?? [], request, page))
      return { how: "same", request, steps };
    const sent = this.observation.has(shapes?.uncompared ?? [], request, page);
    return sent || !shapes ? null : { how: "unasked", request, steps };
  }

  /** The schema diff of the pair's databases: one entry per change, replacing the last read. */
  setSchema(changes: SchemaChange[]): Command[] {
    this.list.put(schemaEntries(changes), (e) => e.kind === "schema");
    this.syncList();
    return [];
  }

  /**
   * The tests of base on the branch's code, as the keeper last said them: one item per test file whose base version
   * fails there while the branch's passes (or is gone), replacing the last read. A run in flight or a failed one gives no
   * item — the screen says it as a line of state — and the items of the last finished run go with the commit it was about.
   */
  setBaseTests(reply: BaseTestsReply): Command[] {
    this.list.put(reply.on ? baseTestEntries(reply.state) : [], (e) => e.kind === "test");
    this.syncList();
    return [];
  }

  /**
   * The spans to ask the pair keeper for each version's data requests. `whole` — the answers read already
   * too: the project's noise marks changed, and they travel with the answers.
   */
  requestWindows(whole = false): RequestWindows {
    return this.facts.windows(this.now(), whole);
  }

  /** The requests of the documents on screen are not read yet — the spans to ask; else null. */
  drainRequestsAsk(): RequestWindows | null {
    const ask = this.reading.drain();
    this.syncRequests();
    return ask;
  }

  /** Each version's data requests from the pair keeper. */
  setRequests(requests: Record<Side, RequestFact[]>, windows: RequestWindows): Command[] {
    this.reading.answered(requests, windows);
    // An answer says it now: what left the diff as base's other open's noise is that answer's noise item.
    const out = this.screen.renoise() ? this.recompute() : this.dataChanged();
    this.syncRequests();
    return out;
  }

  /**
   * The project's noise marks changed — `requests`, the
   * page's answers read whole again (`requestWindows(true)`), carry them now. The page is seen anew: a marked field's
   * item and its Effects go at once, an unmarked one's come back with them (the list let them go while it was marked).
   */
  marksChanged(requests: Record<Side, RequestFact[]>, windows: RequestWindows): Command[] {
    this.reading.answered(requests, windows);
    const out = this.recompute();
    this.syncRequests();
    return out;
  }

  /**
   * The pair keeper did not answer `windows`: the next facts may ask again, and if
   * the page's requests are still not read, they are asked again after REQUESTS_RETRY_MS anyway.
   */
  requestsFailed(windows: RequestWindows): void {
    this.reading.failed(windows);
    this.syncRequests();
  }

  /** Whether the page's requests are being read (see SessionState.requests). */
  private syncRequests() {
    const requests = this.requestsNow();
    if (requests !== this.state.requests) this.patch({ requests });
  }

  private syncProd() {
    const prod = SIDES.some((side) => this.facts.get(side).front?.react === "prod");
    if (prod !== this.state.prod) this.patch({ prod });
  }

  private requestsNow(): SessionState["requests"] {
    const react = SIDES.some((side) => {
      const f = this.facts.get(side).front;
      return !!f && f.react !== "none";
    });
    // A page without a list (new, rewritten, behind a login) has no data items to wait for; nor has
    // one after a step done in one version only.
    if (!react || this.state.diff.state !== "normal" || this.facts.oneVersion()) return null;
    if (this.reading.read && this.analyzedHere) return "read";
    // A sign-in form is no page of the app: the agent tells no facts of it (agent.ts, by the same rule), none are to come.
    return SIDES.some((side) => signInGate(this.screen.get(side))) ? null : "reading";
  }

  /** A new document or page on screen: its roots are to be looked for, its numbers may wait for them again. */
  private lookAnew() {
    this.analyzedHere = false;
    this.waitedOut = false;
    this.waitingSince = null;
    this.list.judgeAnew();
  }

  /**
   * On a page just opened, until its roots were
   * looked for, the numbers on screen that may grow from one (`valueItems`) wait in the list as the data item to come
   * — the highlight and the item come together, and the review does not count them as items of their own for a
   * moment. At most CHECKING_MAX_MS (`poll`): then they are items of their own, read or not. Neighbours that changed
   * places wait on any page, React or not (its facts not come yet too): the requests may show the network gave that order.
   */
  private syncWaiting(): boolean {
    const [b, r] = [this.screen.get("base"), this.screen.get("branch")];
    const items = !this.waitedOut && b && r ? this.waiters(b, r) : null;
    this.waitingSince = items ? (this.waitingSince ?? this.now()) : null;
    const look = this.lookWaits();
    this.lookWaited = look !== null;
    return this.list.waitFor(items, look && new Set(look.map((i) => i.id)));
  }

  /**
   * The diff items on screen that wait to be judged: for the page's requests, or for the React facts of these very
   * snapshots — a page tells them a moment after its snapshot, and until then nobody knows what a number grows from. Null —
   * nothing they could wait for.
   */
  private waiters(b: Snapshot, r: Snapshot): Set<string> | null {
    const diff = this.screen.diff;
    const factsToCome = this.factsToCome(b, r);
    if (this.analyzedHere && !factsToCome) return null;
    if (diff.state !== "normal" || this.facts.oneVersion()) return null;
    if (factsToCome || this.requestsNow() === "reading")
      return valueItems(
        diff,
        { snapshot: b, facts: this.facts.get("base") },
        { snapshot: r, facts: this.facts.get("branch") },
      );
    const moved = movedAmongNeighbours(diff, b, r);
    return moved.length ? new Set(moved.map((i) => i.id)) : null;
  }

  /** A version's React facts are not of the snapshot on screen yet. Not of a page known to have none. */
  private factsToCome(b: Snapshot, r: Snapshot): boolean {
    return ([b, r] as const).some((s, k) => {
      const { front } = this.facts.get(k ? "branch" : "base");
      return !front || (front.react !== "none" && front.seq < s.seq);
    });
  }

  /** Whether the documents on screen asked an API on another port (SessionState.apiElsewhere). */
  private syncApiElsewhere() {
    const now = this.facts.apiElsewhere();
    const was = this.state.apiElsewhere;
    if (JSON.stringify(now) !== JSON.stringify(was)) this.patch({ apiElsewhere: now });
  }

  private logsAsk: LogsAsk | null = null;
  /** What the keeper is to read of the services' logs now; null — nothing. */
  drainLogsAsk(): LogsAsk | null {
    const ask = this.logsAsk;
    this.logsAsk = null;
    return ask;
  }
  logsTold(n: number, logs: PairLogs | null): Command[] {
    return this.afterReplay(this.replay.logsTold(n, logs));
  }

  /** Effects for the controller to carry out (backend observation). */
  drainEffects(): Effect[] {
    return this.observation.drain();
  }

  /**
   * The review as the pair keeper has it: entries found elsewhere join the list (not live),
   * entries with a verdict or a remark are kept when fixed, entries removed elsewhere go.
   */
  setReview(items: ReviewItem[], round = 0): Command[] {
    this.reviewItems = items;
    this.reviewRound = round;
    this.edits = editIndex(items, round);
    // What another tab or session proved of a value holds here too.
    for (const { subject: s } of items)
      if (s.kind === "data" && s.root.itself) this.movesItself.add(s.root.key);
    if (this.edit && !this.edits?.edits.some((i) => i.id === this.edit)) this.edit = null;
    this.restoreReview();
    this.tasks.setTasks(items, round);
    this.syncTasks();
    this.verdicts.clear();
    this.objections.clear();
    for (const i of items) {
      const open = openObjectionStates(i);
      if (open.length) this.objections.set(i.id, open);
      const verdict = verdictOf(i);
      if (verdict === "accepted" || verdict === "changed") this.verdicts.set(i.id, { verdict });
      else if (verdict === "remark") {
        const agent = agentStateOf(i) ?? undefined;
        const remark = lastRemark(i);
        // One rule for a question — marked, or ending with «?» (isQuestion).
        this.verdicts.set(i.id, { verdict, question: !!remark && isQuestion(remark), agent });
      }
    }
    // A difference is decided with its edit: the page says on it what the person said of that one — of several, all.
    for (const [uid, of] of this.edits?.of ?? []) {
      const said = of.map((e) => this.verdicts.get(e));
      const one =
        said.find((v) => v?.verdict === "remark") ?? said.find((v) => v?.verdict !== "accepted");
      const says = one ?? (said.every((v) => v?.verdict === "accepted") ? said[0] : undefined);
      if (says) this.verdicts.set(uid, says);
      else this.verdicts.delete(uid);
    }
    // A step decided — its consequences go where the decision puts them.
    this.settleConsequences();
    // A selected task the review no longer has is not selected.
    const task = pickedTask(this.state.selection);
    if (task && !this.tasks.has(task)) this.choose(null);
    return this.paint();
  }

  /**
   * The branch version went to an older commit, or back to the tip. The list starts anew as on another app (a
   * cleared list is no removal: nothing is dropped from the review), and the review's entries join only on the tip.
   * null — it was there already, nothing to do.
   */
  setOlder(older: boolean, path: string): Command[] | null {
    if (older === this.older) return null;
    this.older = older;
    return [...this.reset(path, this.app), ...this.paint()];
  }

  /** The keeper's review into the list: its entries join (not live), its removals go. */
  private restoreReview() {
    const { entries, keep, removed } = this.review.fromReview(
      this.reviewItems,
      this.list.entries,
      this.reviewRound,
    );
    this.list.forget(removed);
    this.list.restore(this.older ? [] : entries, keep);
    // What the review has a record of is a finding, not a consequence of the versions having diverged.
    this.diverged.know(this.list.entries.filter((e) => keep.has(e.uid)));
    this.syncList();
  }

  /** The keeper took what `drainSeen` gave. */
  seenSent(update: SeenUpdate) {
    this.review.sent(update);
    this.tasks.sent(update);
  }

  /** What `drainSeen` gave did not reach the keeper: it goes again with the next call. */
  seenFailed(update: SeenUpdate) {
    this.review.failed(update);
    this.tasks.failed(update);
  }

  /**
   * What the list found or lost since the last call, for the pair keeper; null — nothing. Its
   * answer goes back through `seenSent` / `seenFailed`.
   */
  drainSeen(): SeenUpdate | null {
    // Entries the list joined into another go with it — the keeper joins their items.
    const seen = this.review.take(this.state.entries, this.list.takeMoved());
    // A task whose link changed goes as its subject — the keeper stores it like an entry's.
    const tasks = this.tasks.drain();
    if (!tasks.length) return seen;
    return { ...seen, upsert: [...(seen?.upsert ?? []), ...tasks] };
  }

  /** The live element entries of the page on screen, with their diff items. */
  private liveEntries(): LiveEntry[] {
    return this.shown().flatMap((e) =>
      isElement(e) && e.live ? [{ uid: e.uid, kind: e.kind, item: e.item }] : [],
    );
  }

  /**
   * The tasks of the page on screen are linked once the list compares it (`listed()` — not held, a page
   * compared element by element): only then are its entries the page's. A page the list does not
   * compare element by element (rewritten and not shown in full, or new) gives its tasks «rewritten», not «nothing»
   * — unless held too: the versions may not show the same moment (a replay's step done by one only); a page still
   * loading or stuck at a login says nothing.
   */
  private linkTasks(): Command[] {
    const path = this.screen.get("base")?.path;
    if (!path || !this.state.tasks.length || !this.screen.compared) return [];
    const { diff } = this.state;
    let out: Command[] = [];
    if (this.listed()) out = this.tasks.see(path, this.app, this.liveEntries());
    else if (!this.hold() && (diff.state === "rewritten" || diff.state === "new-page")) {
      this.tasks.unlisted(path, this.app);
    }
    this.syncTasks();
    return out;
  }

  private syncTasks() {
    const tasks = this.tasks.views;
    if (JSON.stringify(tasks) !== JSON.stringify(this.state.tasks)) this.patch({ tasks });
  }

  /** Diff of the current snapshots; versions on different paths are not compared yet. */
  /**
   * The links and tabs of the snapshots on hand, and the links seen so far; the same ones keep the
   * same state (no redraw).
   */
  private syncLinks() {
    const links = {
      base: linksOf(this.screen.get("base")),
      branch: linksOf(this.screen.get("branch")),
    };
    if (JSON.stringify(links) !== JSON.stringify(this.state.links)) this.patch({ links });
    const tabs = {
      base: tabsOf(this.screen.get("base")),
      branch: tabsOf(this.screen.get("branch")),
    };
    if (JSON.stringify(tabs) !== JSON.stringify(this.state.tabs)) this.patch({ tabs });
    let seen = this.state.seen;
    for (const side of SIDES) {
      const page = this.screen.get(side)?.path;
      if (page) seen = noteLinks(seen, page, links[side]);
    }
    if (seen !== this.state.seen) {
      this.seenBy.set(this.app ?? "", seen);
      this.patch({ seen });
    }
  }

  /**
   * The agent's word for the screen a way of the telling ends on, and the address the branch stands on by it: it holds while the way
   * is walked and as long as the branch stays there.
   */
  private screenWord: { screen: ScreenSaid; path: string } | null = null;

  private hearScreen() {
    // Without its query: what the person types in the search the branch added leaves them on that very screen.
    const [path = ""] = (this.screen.get("branch")?.path ?? "").split("?");
    // `last`, not `current`: the steps are done and the screen they led to is still settling.
    const { active, last } = this.replay.queueView;
    const screen = last?.item.screen;
    if (active) this.screenWord = screen ? { screen, path } : null;
    else if (this.screenWord?.path !== path) this.screenWord = null;
    this.screen.hear(this.screenWord?.screen);
  }

  private recompute(): Command[] {
    const was = this.list.selected;
    this.hearScreen();
    this.patch({
      diff: this.screen.diff,
      compared: this.comparedPage(),
      pageNoise: this.screen.noisy,
      signIn: signInPage(this.screen.get("base")) && signInPage(this.screen.get("branch")),
      signInAsked: SIDES.every((s) => asksToSignIn(this.screen.get(s))),
      // Once seen wide, the app stays wide: a page with no styles of its own (an error) says nothing of the app.
      wide: this.state.wide || !!(this.screen.get("base")?.wide || this.screen.get("branch")?.wide),
    });
    // The block left under the pointer: no leave is heard of a block that is gone.
    if (!this.screen.noisy.length && !this.state.serverMade.length) this.noisePointed = false;
    this.syncLinks();
    this.noteVisited();
    this.refreshList();
    this.drawn = this.hold();
    return [
      ...this.showLone(),
      ...this.linkTasks(),
      ...this.paint(),
      ...this.refocus(was),
      ...this.retakeLens(),
      ...this.screen.cursorMaps(),
    ];
  }

  /**
   * The list is shown for a normal page, or a rewritten one the person asked to see — and not while held:
   * the site is not painted on snapshots that did not meet.
   */
  private listed(): boolean {
    const { diff, showAll } = this.state;
    return !this.hold() && diffListed(diff, showAll);
  }

  /** A step sent to a version as `act` is still waited for (`Replay.awaits`). */
  awaits(act: number): boolean {
    return this.replay.awaits(act);
  }

  /**
   * The one place that says whether, and why, the list holds now (`Hold`); null — it compares. The catchup's reason
   * is the one in the state (`refreshList` keeps it, `holdMoved` sees it change); a replay's — the run's own.
   */
  private hold(): Hold | null {
    if (this.state.paused.length) return "paused";
    if (this.state.held) return "catchup";
    if (this.replay.stepping) return "replay";
    return null;
  }

  /**
   * The hold moved since the screen was drawn — a version fell behind or caught up (a mirrored step went
   * out, its answer came, the wait ran out), the catchup's reason changed, a replay's step went out or both versions
   * did it, the run ended: the list, the tasks and the frames are drawn now, not at the next snapshot.
   */
  private holdMoved(): Command[] {
    const moved =
      this.waitingChanged(this.catchup.waiting(this.now())) || this.hold() !== this.drawn;
    return moved ? this.recompute() : [];
  }

  /** The reason the list waits (or its absence) differs from the one in the state. */
  private waitingChanged(waiting: Waiting | null): boolean {
    return JSON.stringify(waiting) !== JSON.stringify(this.state.waiting);
  }

  /**
   * The current diff into the accumulated list; the selection survives if its entry does. Held (`hold()`), the list
   * keeps its entries. A replay's step done by one version only holds it too:
   * the versions answer one after the other, and the first one's snapshot met the other's from before the step —
   * the items of the states a scenario passed through. The list looks again at `walked`, the journal already at the
   * step.
   */
  private refreshList() {
    const waiting = this.catchup.waiting(this.now());
    if (this.waitingChanged(waiting)) this.patch({ held: waiting !== null, waiting });
    if (this.hold() || this.stays) this.list.hold();
    else {
      this.lookAtStartAgain();
      this.list.see(this.listed(), this.replay.pinned, this.replay.walking);
      this.analyzeData();
      this.lookForStart();
    }
    this.syncList();
  }

  /**
   * «Different start» holds only while the inputs differ: a version taken before its script put the choice into the page (a
   * page drawn by the server, a script still on its way) opened with no other one. The page still as it opened, with no
   * step in it, and the inputs alike — it is over, before the list looks, so that the list has what differs now. After a step
   * the inputs may be on another screen: that they are not here says nothing.
   */
  private lookAtStartAgain() {
    if (!this.diverged.apartAtStart || this.journal.trail().inMemory.length || !this.listed())
      return;
    if (!startInputs(this.screen.diff).length) this.endDiverged();
  }

  /**
   * The page as it opens, before any step, with other inputs chosen in the two versions
   * (src/compare/inputs.ts) — the versions start diverged: the inputs are the items, what else differs on the page is
   * their consequence. Leaving that page ends it.
   */
  private lookForStart() {
    const branch = this.screen.get("branch");
    if (!branch || this.journal.address() !== branch.path) return;
    const page = branch.path;
    if (this.diverged.leftStart(page)) this.endDiverged();
    if (this.diverged.active || this.journal.trail().inMemory.length || !this.listed()) return;
    if (this.scrolledAt === this.journal.arrival()) return;
    const inputs = startInputs(this.screen.diff);
    if (!inputs.length) return;
    const items = new Set(inputs.map((x) => x.item));
    const keep = this.list.keep;
    this.diverged.startAt(
      page,
      inputs,
      this.list.entries.filter(
        (e) =>
          e.page !== page ||
          e.state !== null ||
          keep.has(e.uid) ||
          (isElement(e) && items.has(e.item.id)),
      ),
    );
  }

  /**
   * The versions that do not answer now (SessionState.paused). A version that stops
   * answering shows something else than its last snapshot (an error page, a page without the
   * agent): that snapshot is dropped; it gets a new one when its next document says hello.
   */
  setPaused(sides: readonly Side[]): Command[] {
    const paused = SIDES.filter((s) => sides.includes(s));
    const was = this.state.paused;
    if (paused.length === was.length && paused.every((s) => was.includes(s))) return [];
    for (const side of paused) if (!was.includes(side)) this.screen.set(side, null);
    this.patch({ paused });
    return this.recompute();
  }

  // ---------- data ----------

  /** The branch map: its files are where a root's place in the code is looked up. */
  setBranchMap(map: BranchMap | null): Command[] {
    const files = map ? map.files : null;
    const apps = map?.apps ?? null;
    if (
      JSON.stringify(files) === JSON.stringify(this.files) &&
      JSON.stringify(apps) === JSON.stringify(this.appFolders)
    )
      return [];
    this.files = files;
    this.appFolders = apps;
    this.filesRevision++;
    // What the branch changed decides the code of an element on screen (`codeOf`) — its items key by it now.
    return this.recoded();
  }

  /**
   * What keys the elements on screen came (a page's React facts, the branch map) — the list takes their
   * code, then the data data is read again; the list is told when only the code moved its items.
   */
  private recoded(): Command[] {
    // What the branch's own code draws came with these facts or this map: its small own shifts are items now.
    if (this.syncOwnCode()) return [...this.dataChanged(), ...this.recompute()];
    const coded = this.list.coded();
    const alone = this.syncAlone();
    const out = this.dataChanged();
    if (!coded && !alone) return out;
    this.syncList();
    return out.length ? out : this.paint();
  }

  private dataChanged(): Command[] {
    const was = this.list.selected;
    // Not analyzed (the requests not read yet): the page's React facts may still tell its numbers to wait.
    if (!this.analyzeData() && !this.syncWaiting()) return [];
    this.syncList();
    return [...this.paint(), ...this.refocus(was)];
  }

  /**
   * What the lens draws by the snapshots, not by the agents' answers: the element's size, its changes inside, the place it
   * has in the version without it, the neighbours it moved.
   */
  private lensLayout(uid: string, item: DiffItem): string {
    const sides = SIDES.map((side) => {
      const node = this.screen.nodeOf(item, side);
      const nodes = this.screen.get(side)?.nodes;
      if (!node?.exact || !nodes) return this.screen.placeOf(item, side);
      const box = nodes[node.i]?.rect;
      const kids = {
        ...kidsIn(item, side, nodes, node.i),
        ...this.patternIn(uid, side, nodes, node.i),
      };
      return { w: box?.w, h: box?.h, kids };
    });
    const part = this.lensPartNow();
    const at = part && SIDES.map((side) => this.partAt(part, side));
    return JSON.stringify([this.screen.shiftOf(item), sides, at]);
  }

  /**
   * The pages were taken again with the lens open (a device chosen, the window resized) and what it draws by them is not
   * what it was: the marks stood by the old layout over the new page. Drawn anew, once both versions are taken at one size.
   */
  private retakeLens(): Command[] {
    if (this.screen.resizing) return [];
    const uid = liveElement(this.list.lens);
    const item = showsLive(this.list.lens) ? this.list.liveItem(uid) : null;
    if (!uid || !item || this.lensLayout(uid, item) === this.lensTaken) return [];
    return this.lensFocus();
  }

  /** The selection moved over to a root (list.putData): the page focuses the root instead. */
  private refocus(was: string | null): Command[] {
    const now = this.list.selected;
    if (!now || now === was) return [];
    if (this.isUnlit(was)) this.unlit = now;
    return this.focus(now, liveElement(this.list.lens) ? "lens" : "selection");
  }

  /**
   * The roots of the values that differ on screen now, into the list. Only on a page both
   * versions show, with the React facts of these very snapshots and the requests of this page
   * read: a half-known page would give roots that are not there. Says whether it ran.
   */
  private analyzeData(): boolean {
    const [b, r] = [this.screen.get("base"), this.screen.get("branch")];
    // What waits for base's second open is no value of the branch's yet: no root grows from it.
    const diff = this.notWaiting(this.screen.diff);
    // Compared as it is on two addresses (`syncApart`): no two windows of one page, no roots to look for.
    if (b && r && b.path !== r.path && diff.state === "normal") this.analyzedHere = true;
    if (!b || !r || b.path !== r.path || diff.state !== "normal" || !this.facts.current) {
      return false;
    }
    const [fb, fr] = [this.facts.get("base"), this.facts.get("branch")];
    if (fb.front?.seq !== b.seq || fr.front?.seq !== r.seq) return false;
    // A step was done in one
    // version only — what the versions show and fetch since is not the same situation, and its answers
    // are not compared. No root is looked for: the items found before it stay as they were (off screen).
    if (this.facts.oneVersion()) {
      this.list.uncompared();
      if (r.path === this.state.path) this.analyzedHere = true;
      return true;
    }
    // The same comparison, facts and branch map give the same roots: only the list is told again. What waits for the
    // second open and what it called noise leave the diff with no new comparison: the items tell.
    const items = diff.items.map((i) => i.id).join("␞");
    const input = `${this.screen.revision}␟${this.facts.revision}␟${this.filesRevision}␟${this.app}␟${items}`;
    if (this.analyzed?.input !== input) {
      const app = this.pageApp();
      const [vb, vr] = [
        { snapshot: b, facts: fb },
        { snapshot: r, facts: fr },
      ];
      this.analyzed = {
        input,
        found: compareVersions(vb, vr, { page: r.path, diff, files: this.files ?? [], app }).map(
          (f) =>
            // No map yet: a root without a place is still being looked for — no verdict about it.
            this.files === null && !f.root.code
              ? { ...f, root: { ...f.root, noCode: LOCATING } }
              : f,
        ),
        network: orderOfNetwork(diff, vb, vr, r.path),
      };
    }
    const { network } = this.analyzed;
    const found = this.saidOtherwise(b, this.analyzed.found);
    const both = this.screen.anchorsOfBoth();
    const keysOf = (at: NodePair) =>
      SIDES.flatMap((side) => {
        const i = at[side];
        return i !== undefined && both ? [effectKey(side, anchorKey(both[side].anchorOf(i)))] : [];
      });
    // What the branch's probe saw move with a data file is the file's root here (items no other root holds).
    const files = fileFound(
      this.dataOf(r.path, this.journal.trail().signature),
      r.path,
      diff,
      keysOf,
      found,
    );
    const put = this.list.putData(files.length ? [...found, ...files] : found, keysOf, network);
    // Snapshots of the page the person has just left say nothing about the page they are on.
    if (put && r.path === this.state.path) {
      this.analyzedHere = true;
      const made = serverMadeOf(found);
      if (JSON.stringify(made) !== JSON.stringify(this.state.serverMade))
        this.patch({ serverMade: made });
      if (!this.state.checked.includes(r.path))
        this.patch({ checked: [...this.state.checked, r.path] });
    }
    return true;
  }

  /**
   * The roots, marked where base, opened once more, said something else at every element that grows from them: a random
   * number, a time sent with a request. Whose difference it is the branch's edits say; nobody's — it changes by itself. Known
   * of a root once, it is known on every page and visit (its element is another each time: named by the number). `judging` —
   * the other open is still to say it.
   */
  private saidOtherwise(base: Snapshot, found: readonly Found[]): Found[] {
    const items = this.screen.diff.items;
    const moved = new Set(this.look.noisy(base, items, () => false).map((n) => n.id));
    const due = new Set((this.lookOpen(true) ?? []).map((i) => i.id));
    return found.map((f) => {
      const { key, verdict } = f.root;
      if (f.items.length && f.items.every((id) => moved.has(id))) this.movesItself.add(key);
      if (this.movesItself.has(key)) return { ...f, root: { ...f.root, itself: true as const } };
      return verdict === "input" && f.items.some((id) => due.has(id))
        ? { ...f, root: { ...f.root, judging: true as const } }
        : f;
    });
  }

  /**
   * The list's entries, selection and lens into the state the screen reads. The list keeps an entry's selection (it
   * moves to a root, it goes with its entry); a task's is the state's own — the list has none while a task is picked.
   */
  private syncList() {
    this.syncParts();
    this.syncWaiting();
    this.syncAlone();
    this.syncLanded();
    // The group in the lens follows the list — its members, its pattern, their frames; gone — the lens goes.
    const lensGroup = this.groupView();
    if (this.list.lens?.kind === "group" && !lensGroup) this.list.closeLens();
    const { selected } = this.list;
    const subject = this.list.lens;
    const { shown: entries, held } = this.diverged.split(this.list.entries);
    const was = this.state.selection;
    const now = this.selectionOf(selected, was);
    const selection = sameSelection(was, now) ? was : now;
    this.patch({
      entries,
      selection,
      lens: liveElement(subject),
      diverged: this.diverged.view(held),
      expected: this.diverged.expectation,
      hidden: this.hiddenNow(entries),
      inState: this.inStateNow(entries),
      boxes: this.boxesNow(entries),
    });
    const part = this.partView();
    if (JSON.stringify(part) !== JSON.stringify(this.state.part)) this.patch({ part });
    // The steps' trees change with a step's finds or a decision, not with every word of the agents.
    const consequences = this.diverged.views(this.list.entries, this.reviewRound);
    if (JSON.stringify(consequences) !== JSON.stringify(this.state.consequences))
      this.patch({ consequences });
    // The list syncs on every word of the agents: the screen hears of the lens only when it changed (a group's view — its
    // members' frames — only while a group is in the lens).
    const lensPatch: Partial<SessionState> = {};
    if (!sameSubject(subject, this.state.lensSubject)) lensPatch.lensSubject = subject;
    if (
      (lensGroup || this.state.lensGroup) &&
      JSON.stringify(lensGroup) !== JSON.stringify(this.state.lensGroup)
    )
      lensPatch.lensGroup = lensGroup;
    if (Object.keys(lensPatch).length) this.patch(lensPatch);
  }

  /**
   * The edits the branch shows with nothing in base to compare: told by the React facts of its snapshot, none while the
   * versions catch up. True — they are others now.
   */
  private syncAlone(): boolean {
    const s = this.screen.get("branch");
    const { front } = this.facts.get("branch");
    // The facts of the page as it is now are on their way: what it showed stands until they come.
    if (s && front && front.seq !== s.seq && !this.hold()) return false;
    const any = this.edits?.edits.some((i) => i.subject.kind === "edit" && i.subject.alone);
    if (!any && this.state.alone === NOT_ALONE) return false;
    const files = this.files;
    const locator = files && new Locator(files, this.pageApp());
    const now =
      s && front && locator && this.edits && !this.hold()
        ? aloneOn(this.edits.edits, front, s.nodes, (served) => locator.fileAt(served)?.path)
        : NOT_ALONE;
    if (JSON.stringify(now) === JSON.stringify(this.state.alone)) return false;
    this.patch({ alone: now });
    return true;
  }

  /**
   * Where each line of the group's pattern stands in its exemplar, in one
   * version — the box round the nodes the exemplar's own line of that shape is about, relative to the exemplar's; a line
   * the exemplar does not say has none (a member's own). None while `uid` is not the exemplar of the group in the lens.
   */
  private patternIn(
    uid: string | null,
    side: Side,
    nodes: readonly SnapNode[],
    at: number,
  ): Record<string, Rect> {
    const view = this.state.lensGroup;
    const entry = uid && view?.exemplar === uid ? this.list.get(uid) : undefined;
    const box = nodes[at]?.rect;
    if (!view || !entry || !box) return {};
    const own = explainOf(entry);
    const out: Record<string, Rect> = {};
    view.lines.forEach((line, k) => {
      // Of an element folded with alike ones the line names the nodes of each: only its own are in this box.
      const its = (own.find((l) => l.shape === line.shape)?.at?.[side] ?? []).filter(
        (i) => i === at || isInside(nodes, i, at),
      );
      const u = unionOf(its.flatMap((i) => nodes[i]?.rect ?? []));
      if (u) out[`line:${k}`] = { ...u, x: u.x - box.x, y: u.y - box.y };
    });
    return out;
  }

  /** The items of the group in the lens that are on the page now. */
  private memberItems(): DiffItem[] {
    return (this.state.lensGroup?.members ?? []).flatMap((uid) => this.list.liveItem(uid) ?? []);
  }

  /** The group in the lens as the screen holds it, from the list and the snapshots now; null — no group, or none of it live. */
  private groupView(): GroupLensView | null {
    const open = this.list.lens;
    if (open?.kind !== "group") return null;
    const entries = this.list.entries;
    const group = groupByKey(entries, open.key);
    const members = group ? liveMembers(group, entries) : [];
    if (!group || !members.length) return null;
    return {
      key: group.key,
      shape: open.shape,
      title: groupTitle(group, entries),
      members: members.map((e) => e.uid),
      big: members.some((e) => e.uid === open.big) ? open.big : null,
      exemplar: open.shape === "exemplar" ? exemplarOf(members) : null,
      lines: patternLines(members),
      frames: groupFrames(members, {
        base: this.screen.get("base"),
        branch: this.screen.get("branch"),
      }),
    };
  }

  /**
   * The one setter of the selection: an entry, a task, or none — the other kind goes with it. The selected
   * entry is the subject of the check (`compare/highlight.ts`), so a change of it repaints the marks — the commands.
   */
  private choose(selection: Selection | null): Command[] {
    const was = this.list.selected;
    const edit = this.chosenEdit();
    this.list.select(pickedEntry(selection));
    if (pickedEntry(selection) === null) this.patch({ selection });
    this.syncList();
    // Another edit of the same element: the page frames its part, not the last one's.
    return this.list.selected === was && this.chosenEdit() === edit ? [] : this.paint();
  }

  /**
   * The group the panel points at (`compare/highlight.ts`); null — none. A chosen group (not only
   * under the pointer): both versions bring its first live member on screen to the middle, bare — no spotlight, no
   * callout: the page is the group's, not one item's.
   */
  pointGroup(point: PointedGroup | null): Command[] {
    const next = point?.uids.length ? point : null;
    if (samePoint(next, this.groupPointed)) return [];
    this.groupPointed = next;
    // Let go: the chip pointed at went with the card.
    if (!next) this.memberLit = null;
    const out = this.paint();
    const first = point?.chosen ? point.uids.find((uid) => this.list.liveItem(uid)) : undefined;
    const item = first ? this.list.liveItem(first) : null;
    if (!item) return out;
    for (const side of SIDES) {
      const s = this.screen.get(side);
      const at = this.screen.nodeOf(item, side);
      if (!s || !at) continue;
      out.push({
        side,
        msg: {
          type: "focus",
          seq: s.seq,
          i: at.i,
          align: "center",
          decor: { kind: "entry", spotlight: false, callout: null, decide: false },
        },
      });
    }
    return out;
  }

  /** The member of the pointed group whose chip the pointer is on — lit on the page; null — none. */
  pointMember(uid: string | null): Command[] {
    if (uid === this.memberLit) return [];
    this.memberLit = uid;
    return this.paint();
  }

  /**
   * The entries the panel's tab does not list (`offTab`): their marks leave the page; [] — the tab lists all. `round` —
   * under the «Round N» tab, what the round brought to each listed item: said at its number on the page.
   */
  hideOffTab(uids: readonly string[], round: Readonly<Record<string, RoundKind>> = {}): Command[] {
    const next = new Set(uids);
    const tags = Object.entries(round);
    const sameTags =
      tags.length === this.roundTags.size && tags.every(([u, k]) => this.roundTags.get(u) === k);
    if (sameTags && next.size === this.offTab.size && uids.every((u) => this.offTab.has(u)))
      return [];
    this.offTab = next;
    this.roundTags = new Map(tags);
    // The tab lists nothing now (every decision taken): what was selected has no row to stand for — its frame, spotlight and
    // callout go with it, as an accepted item's frame goes with its row.
    if (this.tabListsNothing() && this.list.selected) return this.select(null);
    return this.paint();
  }

  /**
   * The panel's tab lists no entry at all («Decide» with every decision taken) — the page then draws no
   * subject: not the selected item (the exception of `offTab`), not a group pointed at. A lens open is the person's own look
   * at an element: it stays.
   */
  private tabListsNothing(): boolean {
    const { entries } = this.list;
    return !this.list.lens && entries.length > 0 && entries.every((e) => this.offTab.has(e.uid));
  }

  /** The person's pointer on the block of values base says differently on another open: their elements are framed. */
  pointNoise(on: boolean): Command[] {
    this.noisePointed = on;
    return this.paint();
  }

  /** What each agent draws: the mirror marks, unless hidden or the page is special. */
  private paint(): Command[] {
    this.syncParts();
    const cmds = this.painted();
    this.syncStand(cmds);
    const { stood } = this;
    return cmds.map((c) =>
      c.side === "branch" && c.msg.type === "highlight" && c.msg.seq === stood?.seq
        ? { ...c, msg: { ...c.msg, stand: stood.i } }
        : c,
    );
  }

  private painted(): Command[] {
    const { diff, highlight, autoHidden } = this.state;
    const listed = this.listed();
    const { alone } = this.state;
    const onlyAlone = !listed && alone !== NOT_ALONE;
    const visible = highlight && (listed || onlyAlone) && !autoHidden;
    const nothingListed = this.tabListsNothing();
    const { overview } = this.state;
    // The parts of the open change are what the page says, until the person chooses an item of the list.
    const parts = this.partsShown();
    if (parts) {
      if (!this.list.lens) this.setClicks(highlight && !this.state.recording ? "one" : null);
      return this.paintParts(parts, highlight && !autoHidden);
    }
    // Chosen by a show: the window went out round it, the page does not light it again (`selectShown`). Its lens is as any.
    const unlit = this.isUnlit(this.list.selected) && !this.list.lens;
    // What waits for base's second open is not painted yet: it comes with its item, or not at all.
    const marks = listed
      ? marksFor(this.notWaiting(diff), this.screen.get("base"), this.screen.get("branch"))
      : onlyAlone
        ? marksFor(emptyDiff(), null)
        : null;
    if (marks && this.noisePointed) {
      for (const side of SIDES) {
        const framed = [...this.state.pageNoise, ...this.state.serverMade].flatMap((n) =>
          n.nodes[side] !== undefined ? [n.nodes[side]] : [],
        );
        for (const i of framed)
          marks[side].marks.push({ i, kind: "changed", style: "outline", data: "noise" });
      }
    }
    let changes: ReturnType<typeof this.changesHere> = null;
    let numbers: ReadonlyMap<string, number> = new Map();
    // Each live entry's number in the list and the person's verdict, at its own element.
    if (marks) {
      const { shown: entries, held } = this.diverged.split(this.list.entries);
      // An element under a data root is drawn as the root's echo, not on its own. What was found while the
      // versions diverged compares two different states: not drawn.
      // An entry the panel's tab does not list is not drawn either (`offTab`), unless it is the one selected.
      const off = (e: Entry) =>
        this.offTab.has(e.uid) && (nothingListed || e.uid !== this.list.selected);
      // A value that changes by itself is no difference of the branch: the quiet block says it.
      const itself = (e: Entry) => !!this.edits?.itself.has(e.uid);
      for (const side of SIDES) {
        const under = new Set(
          [...entries, ...held].flatMap((e) =>
            isElement(e) && e.live && (isUnder(e) || held.includes(e) || off(e) || itself(e))
              ? nodesOf(e.item, side)
              : [],
          ),
        );
        marks[side].marks = marks[side].marks.filter((m) => !under.has(m.i));
      }
      // The numbers of the panel: the screen's order, a task's changes under it; a difference carries its edit's.
      const rows = this.rows(entries);
      changes = this.changesHere(rows);
      numbers = this.numbersOn(rows, changes);
      const order = numberedIn(rows);
      const numbered = (e: ElementEntry, n: number | undefined, v?: object) => {
        for (const side of SIDES) {
          const i = e.item[side];
          for (const m of marks[side].marks) {
            if (m.i === i) Object.assign(m, n === undefined ? {} : { n }, v);
          }
        }
      };
      order.forEach((e) => {
        const n = numbers.get(e.uid);
        // Off the tab: not drawn, its number kept — the marks of the others say the panel's numbers still.
        if (off(e)) return;
        const tag = this.roundTags.get(e.uid);
        const said = this.verdictOn(e.uid, changes);
        const v = tag ? { ...said, ...roundLook(tag) } : said;
        if (e.kind === "data" && e.live && e.marks) {
          for (const side of SIDES) {
            dataMarks(marks[side].marks, e.marks, side, {
              ...(n === undefined ? {} : { n }),
              ...v,
            });
            this.objectionMarks(marks[side].marks, e, side);
          }
          return;
        }
        if (isElement(e) && e.live) numbered(e, n, v);
      });
      // The numbers waiting for their data item carry the number of its row.
      // The data item they stand under, or the row of a data item still to be found.
      for (const e of entries) {
        if (!isChecking(e) || order.includes(e)) continue;
        numbered(e, this.edits ? numbers.get(e.checking.root ?? "") : waitingRow(order, e));
      }
      this.numberOwnPlace(marks);
      // What the branch shows with nothing in base to compare: a frame of its own, or the number on the one it has.
      for (const [uid, nodes] of Object.entries(alone)) {
        const n = numbers.get(uid);
        const chosen = uid === this.chosenEdit() && !unlit && !overview;
        for (const i of nodes) {
          const had = marks.branch.marks.find((m) => m.i === i);
          const mark: Mark = had ?? { i, kind: "added", style: "outline" };
          if (!had) marks.branch.marks.push(mark);
          if (n !== undefined && mark.n === undefined)
            Object.assign(mark, { n }, this.verdictOn(uid, changes));
          if (chosen) mark.strong = true;
        }
      }
    }
    // One subject of the check — the selected item, else the group pointed at (`compare/highlight.ts`).
    // A tab that lists nothing has no subject on the page (`tabListsNothing`).
    // With every change framed none of them is.
    const plain = nothingListed || !!overview;
    const picked = plain || unlit ? undefined : this.list.get(this.list.selected);
    const subject = subjectOf(
      picked ? { uid: picked.uid, label: picked.label, detail: picked.detail } : null,
      plain ? null : this.groupPointed,
      this.memberLit,
    );
    const held = this.list.lens;
    const lens = this.list.liveItem(liveElement(held));
    // A group's frames are about its members, as an element's lens is about the element.
    const members = held?.kind === "group" && held.shape === "frames" ? this.memberItems() : null;
    const inLens = members ?? (lens ? [lens] : null);
    const has = marks
      ? dressMarks(
          { base: marks.base.marks, branch: marks.branch.marks },
          subject,
          this.list.entries,
        )
      : { base: false, branch: false };
    const open = this.changesTold?.open;
    const clicks = this.setClicks(this.clicksFor(marks));
    if (marks && open && !inLens && !overview) {
      // Of a fold only the row the change is at: by its number, not as the item whole.
      const seat = this.standsAt();
      const own = [...(changes ?? [])].flatMap(([uid, c]) =>
        c.n === open.n && !(seat?.row && uid === seat.uid) ? [uid] : [],
      );
      const drawn = { base: marks.base.marks, branch: marks.branch.marks };
      markOpen(drawn, open.n, new Set(own), this.list.entries);
    }
    const hand = marks && !inLens && !nothingListed ? this.inHand(numbers) : null;
    if (marks && (overview || hand)) frameRepeats(marks, this.list.entries);
    if (marks && overview) {
      const told = marks.base.marks.concat(marks.branch.marks);
      const count = new Set(told.flatMap((m) => m.n ?? [])).size;
      const back = hand?.n ?? null;
      if (count !== overview.count || back !== overview.back)
        this.patch({ overview: { count, back } });
      this.nameMarks(told, numbers);
    } else if (marks && hand) keepInHand(marks, hand, this.list.entries);
    if (marks) {
      // The selected element's ghost of base over the branch — where it and its parts stood.
      const [base, branch] = [this.screen.get("base"), this.screen.get("branch")];
      const part = unlit || overview ? null : this.partNow();
      // Of another change than the open one, the part is framed as any difference is.
      const ofOpen = !open || changes?.get(this.chosenEdit() ?? "")?.n === open.n;
      if (part && !lens) for (const side of SIDES) this.partMarks(marks[side], part, side, ofOpen);
      else if (picked && isElement(picked) && picked.live && base && branch)
        marks.branch.marks.push(
          ...ghostMarks(picked.item, base, branch, new Map(diff.pairs), { below: !lens }),
        );
      if (!inLens && base && branch) this.gapMarks(marks, { base, branch }, !hand || !!overview);
      // The lens is about its element only — no «below», no other item's mark (`lensPaint`).
      if (inLens)
        for (const side of SIDES)
          marks[side] = this.lensPartNow()
            ? { marks: [], seams: [] }
            : lensPaint(marks[side], inLens, side);
    }
    return SIDES.flatMap((side): Command[] => {
      const s = this.screen.get(side);
      if (!s) return [];
      // The line where the one in hand would stand says it is not here.
      const gap = hand && marks?.[side].seams.some((x) => x.gap);
      const note = marks && visible && !inLens && !gap ? subjectNote(subject, side, has) : null;
      return [
        {
          side,
          msg: {
            type: "highlight",
            seq: s.seq,
            visible,
            marks: marks?.[side].marks ?? [],
            seams: marks?.[side].seams ?? [],
            ...(note ? { note } : {}),
            ...(highlight ? {} : { off: true as const }),
            ...(clicks ? { clicks } : {}),
          },
        },
      ];
    });
  }

  /** The clicks were Twinfork's when the versions were last compared: it holds while they are compared anew. */
  private took = false;

  /**
   * Whose a plain click in the site is: Twinfork's while there is a change to open by it; the site's while the person uses it or
   * records a way through it. `marks` — every change of the page, before the one in hand is left alone.
   */
  private clicksFor(
    marks: Record<Side, { marks: readonly Mark[] }> | null,
  ): SessionState["clicks"] {
    const { highlight, recording, overview, diff } = this.state;
    if (marks) this.took = SIDES.some((s) => marks[s].marks.some((m) => m.data !== "noise"));
    else if (!this.hold() && diff.state !== "loading") this.took = false;
    if (!highlight || recording || !this.took) return null;
    return overview || !this.hasInHand() ? "all" : "one";
  }

  private setClicks(clicks: SessionState["clicks"]) {
    if (clicks !== this.state.clicks) this.patch({ clicks });
    return clicks;
  }

  hasInHand(): boolean {
    return !!this.changesTold?.open || !!this.state.selection || !!this.groupPointed?.chosen;
  }

  /** What the page frames alone; null — nothing is in hand: every change of the page is framed. */
  private inHand(numbers: ReadonlyMap<string, number>): InHand | null {
    const open = this.changesTold?.open;
    const { selected } = this.list;
    const edit = this.chosenEdit();
    const uids = new Set(selected ? [selected] : []);
    if (open) return { uids, n: open.n };
    if (this.state.selection) {
      const n = numbers.get(edit ?? selected ?? "");
      // An edit is seen by several differences: they carry its number.
      if (n !== undefined) for (const [uid, m] of numbers) if (m === n) uids.add(uid);
      const nodes = edit ? this.state.alone[edit] : undefined;
      return { uids, ...(n === undefined ? {} : { n }), ...(nodes ? { nodes } : {}) };
    }
    // One the pointer only passes over is not in hand.
    return this.groupPointed?.chosen ? { uids: new Set(this.groupPointed.uids) } : null;
  }

  /** What each numbered frame is called, for the pointer on it. */
  private nameMarks(marks: readonly Mark[], numbers: ReadonlyMap<string, number>) {
    const names = new Map<number, string>();
    for (const c of this.changesTold?.list ?? []) if (c.name) names.set(c.n, c.name);
    if (!this.changesTold)
      for (const [uid, n] of numbers) {
        const edit = this.edits?.edits.find((e) => e.id === uid)?.subject;
        const name = edit?.kind === "edit" ? edit.label : this.list.get(uid)?.label;
        if (name && !names.has(n)) names.set(n, name);
      }
    for (const m of marks) {
      const name = names.get(m.n ?? m.of ?? -1);
      if (name) m.name = name;
    }
  }

  /** What only one version has: where it would stand in the other, a dashed line with its number (and, alone, the words). */
  private gapMarks(
    marks: Record<Side, { marks: Mark[]; seams: Seam[] }>,
    screens: Record<Side, Snapshot>,
    all: boolean,
  ) {
    const { pairs } = this.state.diff;
    for (const side of SIDES) {
      let across: ReadonlyMap<number, number> | null = null;
      const there = other(side);
      const kind = side === "branch" ? "added" : "removed";
      if (marks[there].marks.some((m) => m.style === "ghost")) continue;
      const seen = new Set<string>();
      for (const m of marks[side].marks) {
        if (m.n === undefined || m.kind !== kind || m.data) continue;
        across ??= new Map(side === "base" ? pairs : pairs.map(([b, r]) => [r, b]));
        const at = besideOf(screens[side], m.i, across);
        const key = JSON.stringify([m.n, at]);
        if (!at || seen.has(key)) continue;
        seen.add(key);
        const label = all ? "" : ITEM_NOTE.notIn(there);
        marks[there].seams.push({ ...at, kind, label, gap: { n: m.n } });
      }
    }
  }

  /** The page says the open change's parts: until the person chooses an item of the list. Null — it says the list's marks. */
  private partsShown(): PartsView | null {
    const { parts } = this.state;
    const { selected, lens } = this.list;
    // Every change of the page is framed: the open one as one of them.
    if (this.state.overview) return null;
    if (!parts?.entries.length || !this.partsAsked?.listed) return null;
    const theirs = lens ? partOf(liveElement(lens)) !== null : !selected || this.isUnlit(selected);
    return theirs ? parts : null;
  }

  /** The parts' numbers alone, as the card lists them; the lens on one draws none — it is about that one. */
  private paintParts(view: PartsView, visible: boolean): Command[] {
    const accepted = (j: number) => !!this.partsAsked?.parts[j]?.accepted;
    return SIDES.flatMap((side): Command[] => {
      const seq = this.screen.get(side)?.seq;
      if (seq === undefined) return [];
      const marks = this.list.lens ? [] : partMarks(view, accepted, side);
      const { highlight } = this.state;
      const off = highlight ? {} : { off: true as const };
      const clicks = this.state.clicks ? { clicks: this.state.clicks } : {};
      return [
        { side, msg: { type: "highlight", seq, visible, marks, seams: [], ...off, ...clicks } },
      ];
    });
  }

  /** The node of the branch's page the portal has the open change's card at; null — none, or not known on this page yet. */
  private stood: { seq: number; i: number } | null = null;

  /** What answers on screen for the place the open change's telling names; null — nothing does, or it names none. */
  private standsAt(): Seat | null {
    const look = this.changesTold?.open?.look;
    return look ? this.seatAt(look) : null;
  }

  private seatAt(look: Place): Seat | null {
    const nodes = this.nodesShown();
    const drawn = drawnAt(look, nodes, this.resolveIn);
    return seatOf(look, drawn, nodes, this.list.entries, this.mates);
  }

  /**
   * Where the open change stands on the branch's page: at the place its telling names — the element framed there, else what the
   * place's own words name —, else at the first frame down the page that carries its number (`cmds` — what is drawn now).
   */
  private syncStand(cmds: readonly Command[]) {
    const open = this.changesTold?.open;
    const s = this.screen.get("branch");
    const nodes = this.nodesShown().branch;
    const drawn = (i: number | null | undefined) => {
      const n = i === null || i === undefined ? undefined : nodes?.[i];
      return n?.visible && n.rect.w > 0 && n.rect.h > 0 ? n : null;
    };
    const named = () =>
      drawn(this.standsAt()?.at.branch) ??
      (open?.look && nodes ? drawn(this.resolveIn("branch", open.look)) : null);
    // The parts of a change carry numbers of their own.
    const numbered = () =>
      (this.partsShown() ? [] : cmds)
        .flatMap(({ side, msg }) =>
          side === "branch" && msg.type === "highlight" ? msg.marks : [],
        )
        .flatMap((m) => (m.n === open?.n && m.style !== "ghost" ? (drawn(m.i) ?? []) : []))
        .sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x)[0];
    const at = open ? (named() ?? numbered()) : null;
    // Nothing is drawn while the versions are compared anew: it stands where it stood, and the page of then follows it.
    const waits = this.hold() !== null || this.state.diff.state === "loading";
    if (open && !at && waits && this.stood) return;
    this.stood = at && s ? { seq: s.seq, i: at.i } : null;
    const stand = open ? (this.stood ? "here" : "none") : null;
    if (stand !== this.state.stand) this.patch({ stand });
  }

  /** The place followed now is this node: the word of an older page, or of another change's place, is late. */
  isStand(seq: number, i: number): boolean {
    return this.stood?.seq === seq && this.stood.i === i;
  }

  /** The branch's changes, on a branch told as reasons (null — it is not): the site's numbers are theirs. */
  tellChanges(told: ChangesTold | null): Command[] {
    if (JSON.stringify(told) === JSON.stringify(this.changesTold)) return [];
    // Where another change stood says nothing of this one.
    if (told?.open?.n !== this.changesTold?.open?.n) this.stood = null;
    if (JSON.stringify(told?.same) !== JSON.stringify(this.changesTold?.same)) {
      this.screen.tellPairs(told?.same ?? []);
      this.partsFoundIn = [];
    }
    if (told?.open && told.open.n !== this.changesTold?.open?.n)
      this.patch({ highlight: true, overview: null });
    this.changesTold = told;
    if (this.stays && this.stays.n !== (told?.open?.n ?? null)) {
      this.endStay(this.stays.strolled);
      return this.recompute();
    }
    return this.paint();
  }

  private changesTold: ChangesTold | null = null;

  /** The change each edit and each difference on screen is of; null — the branch is not told, the list's own numbers stand. */
  private changesHere(rows: readonly Row[]): ReadonlyMap<string, ToldChangeMark> | null {
    const told = this.changesTold;
    if (!told) return null;
    const out = changesOfRows(rows, told.list);
    // The place its telling names is known for sure: it was walked to.
    const open = told.list.find((c) => c.n === told.open?.n);
    const at = open && this.standsAt();
    if (open && at?.uid) out.set(at.uid, open);
    return out;
  }

  /** The nodes of the open change's place when no item's number stands there: it is no item, or one row of a fold. */
  private ownPlace(): At | null {
    const seat = this.standsAt();
    return seat && (seat.row || seat.uid === null) ? seat.at : null;
  }

  /** Its number at that very place, on the frame it has or on one of its own. */
  private numberOwnPlace(marks: Record<Side, { marks: Mark[] }>) {
    const { n } = this.changesTold?.open ?? {};
    const at = this.ownPlace();
    if (!at || n === undefined) return;
    const accepted = this.changesTold?.list.find((c) => c.n === n)?.accepted;
    const kind = !("base" in at) ? "added" : !("branch" in at) ? "removed" : "changed";
    for (const side of SIDES) {
      const i = at[side];
      if (i === undefined) continue;
      const had = marks[side].marks.find((m) => m.i === i && m.style !== "ghost");
      const mark: Mark = had ?? { i, kind, style: "outline" };
      if (!had) marks[side].marks.push(mark);
      Object.assign(mark, { n }, accepted ? { verdict: "accepted" } : {});
    }
  }

  /** The number each row and each difference carries on the site: the panel's, whichever count the panel decides by. */
  private numbersOn(
    rows: readonly Row[],
    of = this.changesHere(rows),
  ): ReadonlyMap<string, number> {
    return of ? new Map([...of].map(([uid, c]) => [uid, c.n])) : numbersOf(rows);
  }

  /** What a number stands accepted or commented as: a change's — the change's word, any other — its own in the list. */
  private verdictOn(uid: string, changes: ReturnType<typeof this.changesHere>) {
    const of = changes?.get(uid);
    if (!of) return this.verdicts.get(uid);
    return of.accepted ? { verdict: "accepted" as const } : undefined;
  }

  /** The row of the list that carries the number. */
  uidOfNumber(n: number): string | null {
    const numbers = this.numbersOn(this.rows(this.shown()));
    return [...numbers].find(([, m]) => m === n)?.[0] ?? null;
  }

  /** The number of the change drawn at this node; null — it carries none. */
  changeNumberAt(side: Side, seq: number, i: number): number | null {
    const open = this.changesTold?.open;
    if (open && this.screen.get(side)?.seq === seq && this.ownPlace()?.[side] === i) return open.n;
    const uid = this.changeAt(side, seq, i);
    return (uid && this.changesHere(this.rows(this.shown()))?.get(uid)?.n) || null;
  }

  private partsAsked: PartsAsked | null = null;
  /** What the parts were last found in: the same — they stand where they stood. */
  private partsFoundIn: readonly unknown[] = [];

  /** What the versions the person sees have drawn: of a branch shown alone, its page only. */
  private nodesShown(): Nodes {
    const { lone } = this.state;
    const of = (side: Side) => (!lone || lone === side ? this.screen.get(side)?.nodes : undefined);
    const [base, branch] = [of("base"), of("branch")];
    return { ...(base ? { base } : {}), ...(branch ? { branch } : {}) };
  }

  private readonly resolveIn: Resolve = (side, look) =>
    (isByCode(look) && look.entry !== SCROLLED
      ? this.list.liveItem(look.entry)?.[side]
      : this.screen.nodeNamed(side, look)) ?? null;

  private readonly mates: Mates = {
    twin: (side, i) => this.screen.twinOf(side, i),
    pair: (side, i) => this.screen.pairedWith(side, i),
  };

  /**
   * Where this code shows on the page on screen: of the differences it made for sure (`change-numbers.ts`), the first down the page.
   * Null — none; undefined — whose a difference there is, is still being told (`late` — that is waited for no more): one above
   * what is found already may turn out to be its own too.
   */
  private madeBy(
    code: CodeOf,
    late: boolean,
    look: Anchor | null = null,
  ): ByCode | null | undefined {
    const entries = this.shown().filter(onScreen);
    const { edits } = this;
    if (!late && (!edits || entries.some((e) => isChecking(e) || isWaiting(e, edits))))
      return undefined;
    const nodes = this.nodesShown();
    const found = madeBy(this.rows(entries), code).flatMap((e) => {
      const item = this.list.liveItem(e.uid);
      if (!item || isChecking(e)) return [];
      const at = drawnAt({ entry: e.uid, label: e.label }, nodes, this.resolveIn);
      const side = at.branch !== undefined ? "branch" : "base";
      const n = nodes[side]?.[at[side] ?? -1];
      const anchor = n && this.screen.anchors(side)?.anchorOf(n.i);
      return n && anchor
        ? [{ place: { ...anchor, entry: e.uid, label: e.label }, rect: n.rect }]
        : [];
    });
    const [first] = found.sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x);
    return first?.place ?? this.scrolledBy(code, look);
  }

  /**
   * The box this code left scrolled differently, where it made no difference the list has: one no other change's file draws, else one
   * that holds what the telling's words (`look`) are of; null — none.
   */
  private scrolledBy({ own, others }: CodeOf, look: Anchor | null): ByCode | null {
    const { base, branch } = this.nodesShown();
    if (!base || !branch) return null;
    const mate = (i: number) => this.mates.pair("branch", i);
    const drawnBy = (i: number) => this.screen.drawnBy(i);
    const its = scrolledApart(
      { base, branch, mate, drawnBy },
      new Set(own.map((p) => p.file)),
      new Set(others.map((p) => p.file)),
    );
    const at = its.find((x) => x.sure || (look && holdsWords(x.branch, branch, look)));
    const n = at && branch[at.branch];
    const anchor = n && this.screen.anchors("branch")?.anchorOf(n.i);
    return n && anchor ? { ...anchor, entry: SCROLLED, label: nodeLabel(n) } : null;
  }

  /** Whether the versions differ at the place (`ReplayHost.differsAt`). */
  private differsAt(look: Place | null, code: CodeOf | undefined, late: boolean): boolean | null {
    if (this.screen.lone) return true;
    // On two addresses the other version is sent over next (`syncApart`): what they differ in is told once it came, or does not stay
    // there. Where it is not sent, each stands where its own way led it.
    if (!samePage(this.screen.get("base")?.path ?? "", this.screen.get("branch")?.path ?? "")) {
      const sent = this.state.mirror && !this.journal.onPosted();
      return this.screen.standApart || (!sent && late) || null;
    }
    const { diff } = this.screen;
    if (this.hold() || diff.state === "loading") return null;
    // What a version has not drawn yet is no difference: its place is on its way (the skeleton of the page base was sent over to).
    if (this.catchup.undrawn(this.now()).length) return null;
    if (apartAsWhole(diff)) return true;
    if (diff.state !== "normal" || !look) return false;
    const [nodes, { edits }] = [this.nodesShown(), this];
    const at = this.withMate(drawnAt(look, nodes, this.resolveIn), nodes);
    const live = this.list.entries.filter((e) => onScreen(e) && !edits?.itself.has(e.uid));
    const here = live.flatMap((e) => {
      const item = this.list.liveItem(e.uid);
      return item ? [{ item, whose: whoseIs(e, code, edits) }] : [];
    });
    if (differsThere(at, nodes, here)) return true;
    // The list does not read everything a style does: the pages say how the place is drawn. Where another change's difference stands,
    // it is drawn differently by that one.
    const theirs = here
      .filter((x) => x.whose === "others")
      .map((x) => ({ ...x, whose: "unknown" as const }));
    if (this.sighting.apart() && !differsThere(at, nodes, theirs)) return true;
    const told = !!edits && !live.some((e) => isChecking(e) || isWaiting(e, edits));
    return told || late ? false : null;
  }

  /** A place drawn in one version by its words, and the element the comparison takes for the same in the other, if that draws it. */
  private withMate(at: At, nodes: Nodes): At {
    const [side, ...both] = SIDES.filter((x) => at[x] !== undefined);
    const i = side && !both.length ? this.mates.pair(side, at[side] ?? -1) : null;
    if (!side || i === null) return at;
    const of = other(side);
    const n = nodes[of]?.[i];
    return n?.visible && n.rect.w > 0 && n.rect.h > 0 ? { ...at, [of]: i } : at;
  }

  /** The parts where the pages have them now; a part that left the page takes its lens with it. */
  private syncParts() {
    const asked = this.partsAsked;
    const { parts: was } = this.state;
    const { base, branch } = this.nodesShown();
    const by = [asked, base, branch, asked && this.list.entries, asked && this.edits, this.stays];
    if (by.every((x, k) => x === this.partsFoundIn[k])) return;
    this.partsFoundIn = by;
    const now =
      asked &&
      partsHere(
        asked,
        this.nodesShown(),
        this.resolveIn,
        this.list.entries,
        branch ? (this.screen.get("branch")?.path ?? "") : "",
        was?.of === asked.of ? was.chosen : null,
        (code) => this.madeBy(code, true) ?? null,
        this.mates,
        this.stays !== null,
      );
    // A place before the part of its name: it has both versions' elements.
    this.list.parts = now ? [...now.places, ...now.entries] : [];
    if (JSON.stringify(now) !== JSON.stringify(was)) this.patch({ parts: now });
    const held = liveElement(this.list.lens);
    if (partOf(held) !== null && !this.list.liveItem(held)) {
      this.list.closeLens();
      this.patch(LENS_CLEARED);
    }
  }

  /** The open change's parts, to be found and numbered on the site; null — no change is on screen. */
  placeParts(asked: PartsAsked | null): Command[] {
    if (JSON.stringify(asked) === JSON.stringify(this.partsAsked)) return [];
    this.partsAsked = asked;
    this.syncList();
    return this.paint();
  }

  /**
   * The person is on part `j` (null — on none): it stands out on the site, and the window goes out round it; `lens` — it is
   * small: the lens opens on it instead.
   */
  choosePart(j: number | null, lens = false): Command[] {
    this.syncParts();
    const { parts } = this.state;
    if (!parts) return [];
    this.patch({ parts: { ...parts, chosen: j !== null && parts.parts[j] ? j : null } });
    const cleared = this.select(null);
    if (lens && j !== null) return [...cleared, ...this.openLens(partUid(j))];
    const item = j === null ? undefined : this.list.liveItem(partUid(j));
    // Only where it is: the person stands on this page, and a version without it stays as they see it.
    const at = (side: Side) => {
      const aim = item && this.aimAt(item, side);
      return aim && !aim.at ? aim : null;
    };
    // Asked for by the person: shown whatever they pressed during the show before.
    const shown =
      item && !this.replay.active ? this.outRound({ base: at("base"), branch: at("branch") }) : [];
    return [...cleared, ...this.paint(), ...shown];
  }

  /**
   * The page with an edit's part chosen: the part alone is framed — in every element folded with this one —, what other edits made
   * of the element is not drawn, the element keeps its number. A version without the part has its place outlined.
   */
  private partMarks(
    paint: ReturnType<typeof marksFor>[Side],
    { item, part }: NonNullable<ReturnType<CompareSession["partNow"]>>,
    side: Side,
    strong: boolean,
  ): void {
    const roots = new Set([item[side], ...(item.repeat?.[side] ?? [])]);
    const n = this.numbersOn(this.rows(this.shown())).get(this.chosenEdit() ?? "");
    const inner = new Set(nodesOf(item, side).filter((i) => !roots.has(i)));
    for (const i of item.repeat?.fills?.[side] ?? []) inner.add(i);
    paint.marks = paint.marks.filter((m) => !inner.has(m.i) || m.data);
    for (const m of paint.marks)
      if (roots.has(m.i)) {
        m.style = "bare";
        // The element carries the number of the edit it is looked at for, not of the first that made it.
        if (n !== undefined && m.n !== undefined) m.n = n;
      }
    for (const i of part.all[side])
      paint.marks.push({
        i,
        kind: part.kind,
        style: "outline",
        ...(strong ? { strong } : {}),
        lit: true,
      });
    if (part.all[side].length) return;
    for (const there of part.all[other(side)]) {
      const at = this.screen.placeOfNodes([there], side);
      const box = at && this.screen.placeOnBox(side, at);
      if (at && box)
        paint.marks.push({
          i: at.i,
          kind: part.kind,
          style: "ghost",
          ghost: { at: at.i, box, label: "", still: true },
        });
    }
  }

  /**
   * The echo element of an Effect with an open objection carries it — found by the
   * Effect's anchor keys, as the root keeps them.
   */
  private objectionMarks(marks: Mark[], e: DataEntry, side: Side): void {
    const open = this.objections.get(e.uid);
    const both = open && this.screen.anchorsOfBoth();
    if (!open || !both) return;
    for (const m of marks) {
      if (m.data !== "echo") continue;
      const key = effectKey(side, anchorKey(both[side].anchorOf(m.i)));
      const o = open.find((x) => x.objection.effect.keys.includes(key));
      if (!o) continue;
      const { label, value } = o.objection.effect;
      m.objection = {
        label,
        ...(value ? { value: { base: value.base, branch: value.branch } } : {}),
        root: e.root.label,
        agent: o.agent,
      };
    }
  }

  // ---------- focus ----------

  /**
   * The rect the crop of `side` shows for the element the agent placed at `rect`: with a neighbour that moved, taken wide
   * enough for where it stands in either version. An element the page does not draw stays as it is (`drawnRects`).
   */
  private lensRect(side: Side, rect: Rect | null): Pick<SessionState, "lensRects" | "lensOwn"> {
    const box = this.state.lensShift?.box;
    const wide = box && rect && rect.w > 0 && rect.h > 0;
    const { lensRects, lensOwn } = this.state;
    return {
      lensRects: {
        ...lensRects,
        [side]: wide ? { x: rect.x + box.x, y: rect.y + box.y, w: box.w, h: box.h } : rect,
      },
      lensOwn: {
        ...lensOwn,
        [side]: wide ? { x: -box.x, y: -box.y, w: rect.w, h: rect.h } : null,
      },
    };
  }

  /**
   * «Add task → Create task» on branch, «becomes: Create task» on base; a reworked element — its lines, one per row, as its
   * card says them.
   */
  private callout(item: DiffItem, side: Side, entry: Entry | undefined): string | null {
    if (item.kind === "reworked" && item.explain?.length) {
      const chosen = this.edits?.edits.find((i) => i.id === this.chosenEdit())?.subject;
      const edit = chosen && isEdit(chosen) ? chosen : undefined;
      const made = entry && linesOf(entry, edit, this.edits);
      const lines = made ? (made.own.length ? made.own : made.shared) : item.explain;
      return explainDetail(lines, "\n");
    }
    const t = item.changes.find((c) => c.field === "text");
    if (!t || item.kind !== "changed") return null;
    return side === "branch"
      ? `${t.before || "∅"} → ${t.after || "∅"}`
      : `becomes: ${t.after || "∅"}`;
  }

  /** Nothing of the selection on the pages. */
  private unfocus(): Command[] {
    this.selAsked = { base: null, branch: null };
    if (this.state.selRects.base || this.state.selRects.branch)
      this.patch({ selRects: { base: null, branch: null } });
    return SIDES.map((side) => ({ side, msg: { type: "blur" } }));
  }

  /**
   * Both versions scroll the element to the middle of the frame. As the selection it gets its spotlight, callout and
   * buttons; in the lens it is centred bare — the dimmed page round it shows above
   * the band, and nothing on the site covers the element in the crop.
   */
  private focus(uid: string | null, as: "selection" | "lens"): Command[] {
    const lens = as === "lens";
    if (!lens && this.isUnlit(uid)) return this.unfocus();
    const item = this.list.liveItem(uid);
    if (item && !lens) {
      const has = SIDES.filter((side) => this.screen.nodeOf(item, side)?.exact);
      this.lendTop(has.length === 1 ? (has[0] as Side) : null);
    }
    // A data item's card is its row — the page only dims round the root's element;
    // an element's card there would name the element's diff, not the root.
    const entry = this.list.entries.find((e) => e.uid === uid);
    const card = entry?.kind !== "data";
    // A text item's lens rings the changed words in each version.
    const words = lens && item ? textMarksOf(item) : null;
    // The lens's state: each version shows the element as in it; the selection leaves the page as it is.
    const own = item ? stateOf(item.changes) : null;
    const chosen = lens ? this.state.lensState : null;
    const classes: Record<Side, string[] | null> = { base: null, branch: null };
    const out: Command[] = [];
    // Before the agents are asked: their rects are taken wide enough for the neighbour that moved (`lensRect`).
    if (lens) {
      this.lensTaken = uid && item ? this.lensLayout(uid, item) : "";
      const shift = item ? this.screen.shiftOf(item) : null;
      if (JSON.stringify(shift) !== JSON.stringify(this.state.lensShift))
        this.patch({ lensShift: shift });
    }
    const part = lens ? this.lensPartNow() : null;
    if (lens && this.state.lensPart !== !!part) this.patch({ lensPart: !!part });
    const chosenPart = lens ? null : this.partNow();
    const partChanges = new Set(part && this.state.part?.changes);
    for (const side of SIDES) {
      const s = this.screen.get(side);
      // The selection focuses an added element's nearest matched neighbour on base (and a removed one's in the branch); the
      // lens — the place the element has in the other version: what stands there instead of it.
      const near = item ? this.screen.nodeOf(item, side) : null;
      const place = part
        ? this.partAt(part, side)
        : lens && item && !near?.exact
          ? this.screen.placeOf(item, side)
          : null;
      const lacks = part ? !part.part.inside[side].length : !!place;
      const at = place ? { i: place.i, exact: false } : lens && !near?.exact ? null : near;
      if (!lens) {
        this.selAsked[side] = s && item && at ? at.i : null;
        if (this.state.selRects[side])
          this.patch({ selRects: { ...this.state.selRects, [side]: null } });
      }
      if (lens) {
        this.lensAsked[side] = s && item && at ? at.i : null;
        if (this.state.lensPlace[side] !== lacks)
          this.patch({ lensPlace: { ...this.state.lensPlace, [side]: lacks } });
      }
      if (!s || !item || !at) {
        out.push({ side, msg: { type: "blur" } });
        if (lens)
          this.patch({
            lensRects: { ...this.state.lensRects, [side]: null },
            lensKids: { ...this.state.lensKids, [side]: {} },
            lensWords: { ...this.state.lensWords, [side]: [] },
          });
        continue;
      }
      // Where each change inside is in the element, as this snapshot has them (the element itself — only).
      // The exemplar of a group's lens — also where each line of the group's pattern is in it (`line:<k>`).
      if (lens && part) {
        const stands = place && this.screen.standsAt(side, place);
        const kids = stands ? kidsIn(item, side, s.nodes, stands, partChanges) : {};
        this.patch({ lensKids: { ...this.state.lensKids, [side]: kids } });
      } else if (lens)
        this.patch({
          lensKids: {
            ...this.state.lensKids,
            [side]: at.exact
              ? {
                  ...kidsIn(item, side, s.nodes, at.i),
                  ...this.patternIn(uid, side, s.nodes, at.i),
                }
              : {},
          },
        });
      if (at.exact) classes[side] = s.nodes[at.i]?.classes ?? [];
      const dressed = !lens && at.exact;
      const aim = (dressed && chosenPart && this.partAt(chosenPart, side)) || null;
      const numbers = this.numbersOn(this.rows(this.shown()));
      // Of an element several edits made, the number is of the one the person is at.
      const n = numbers.get(this.chosenEdit() ?? "") ?? numbers.get(uid ?? "") ?? 0;
      out.push({
        side,
        msg: {
          type: "focus",
          seq: s.seq,
          i: at.i,
          align: "center",
          ...(lens && this.lensRoom[side] !== null ? { room: this.lensRoom[side] } : {}),
          ...(lens ? {} : { smooth: true as const }),
          ...(lens && at.exact && words ? { text: words[side] } : {}),
          ...(place ? { place: place.place } : {}),
          ...(chosen && at.exact ? { state: stateRequestOf(classes[side] ?? [], chosen) } : {}),
          ...(aim && aim.i === at.i ? { aim: aim.place } : {}),
          decor: {
            kind: "entry",
            spotlight: dressed,
            ...(chosenPart ? { bare: true as const } : {}),
            ...(!lens && !at.exact ? { dim: true as const } : {}),
            // The lens shows the element itself; a callout would only cover the crop.
            callout:
              card && dressed
                ? uid !== null && this.state.hidden[uid] === ""
                  ? HIDDEN.none
                  : (this.callout(item, side, entry) ?? item.label)
                : null,
            ...(item.kind === "reworked" && item.explain?.length ? { lines: true as const } : {}),
            decide: card && dressed,
            ...(card
              ? {
                  card: {
                    kind: item.kind,
                    // Of the screen's numbered rows (rows.ts): not an entry under a data root, nor one of a
                    // state the person left.
                    ...(n ? { n } : {}),
                    of: this.changesTold?.list.length ?? Math.max(0, ...numbers.values()),
                    more: item.repeat ? item.repeat.count - 1 : 0,
                  },
                }
              : {}),
          },
        },
      });
    }
    // An item that is itself resized or shifted — the branch crop draws its own dimension lines.
    if (lens) {
      const [base, branch] = [this.screen.get("base"), this.screen.get("branch")];
      const self =
        item && isGeometryKind(item.kind) && base && branch
          ? selfBoxes(item, base, branch, new Map(this.state.diff.pairs))
          : null;
      // What the switch offers for this element (a version without it has none of its states).
      const states = item ? lensStatesOf(classes.base, classes.branch, own) : [];
      const same = JSON.stringify(states) === JSON.stringify(this.state.lensStates);
      this.patch({ lensSelf: self, ...(same ? {} : { lensStates: states }) });
    }
    return out;
  }

  /**
   * The lens's switch: show its element as in the state `key` (`LensStateOption.key`), in both
   * versions; null — «Now», as it is. No live lens — nothing.
   */
  chooseLensState(key: string | null): Command[] {
    const uid = liveElement(this.list.lens);
    if (!showsLive(this.list.lens) || key === this.state.lensState) return [];
    // On an item only a state shows «Now» is the page (variant B): the lens closes.
    if (key === null && uid !== null && this.state.inState[uid]) return this.openLens(null);
    this.patch({ lensState: key });
    return this.lensFocus();
  }

  // ---------- the person ----------

  setTop(top: Side): Command[] {
    this.lentFrom = null;
    if (this.lonePage) this.lonePage.was = null;
    if (top === this.state.top) return [];
    this.patch({ top, autoHidden: true });
    return this.paint();
  }

  toggleTop(): Command[] {
    return this.setTop(other(this.state.top));
  }

  /**
   * One version on top (the split view shows both), and what the person is to look at is in `side` only: it comes to the
   * top. Null — in both, or in neither: the version the person had on top is back. Their own switch ends the loan.
   */
  private lendTop(side: Side | null): void {
    if (this.state.mode === "split") return;
    const top = side ?? this.lentFrom ?? this.state.top;
    if (side === null) this.lentFrom = null;
    else if (side !== this.state.top) this.lentFrom ??= this.state.top;
    if (top !== this.state.top) this.patch({ top });
  }

  /** The controller's timer, AUTO_HIDE_MS after a switch. */
  showMarks(): Command[] {
    if (!this.state.autoHidden) return [];
    this.patch({ autoHidden: false });
    return this.paint();
  }

  /** The site in use, or back to the changes. The lens lies over the site: it closes as the site is taken. */
  toggleHighlight(): Command[] {
    this.patch({ highlight: !this.state.highlight, overview: null });
    return !this.state.highlight && this.list.lens ? this.openLens(null) : this.paint();
  }

  /** Every change of the page framed, or — again — the one in hand. With nothing in hand they are all framed as it is. */
  toggleOverview(on = !this.state.overview): Command[] {
    if (on && (!this.hasInHand() || this.state.overview)) return [];
    if (!on) return this.oneChange();
    this.patch({ highlight: true, overview: { count: null, back: null } });
    return this.paint();
  }

  /** Back to the change in hand: from the overview, and from the site in use. */
  oneChange(): Command[] {
    if (this.state.highlight && !this.state.overview) return [];
    this.patch({ highlight: true, overview: null });
    return this.paint();
  }

  /** The page drawn as it stands now: what a click there does has changed. */
  repaint(): Command[] {
    return this.paint();
  }

  /**
   * The entry is of another web app of the pair than the one on screen: its way is walked there (`setApp`, then
   * `select`) — here its address is another page, or none. Null — it is this app's, or shown already.
   */
  elsewhere(uid: string | null): { app: string; path: string } | null {
    // An edit is gone to by its difference (`selectEdit`): that one's app.
    const e = this.list.get(uid) ?? this.leadOfEdit(uid);
    if (!e?.app || !this.app || e.app === this.app || onScreen(e)) return null;
    const first = e.route?.steps[0]?.step;
    return { app: e.app, path: first?.type === "goto" ? first.path : e.page };
  }

  /**
   * A live entry is focused right away. One that is not on screen is reached first: its route
   * plays in both versions (by address where it can), then it is focused. `back` — a step back (K).
   */
  select(uid: string | null, back = false): Command[] {
    const wasUnlit = this.unlit !== null;
    this.unlit = null;
    this.backwards = back;
    try {
      // Chosen by a show already, now by the person: lit from here on, though the choice is the same.
      // Chosen, it is the one in hand; whoever was using the site is back at the changes.
      return [
        ...(uid === null ? [] : this.oneChange()),
        ...(uid !== null && (this.state.scenarios.texts || this.state.scenarios.logs)
          ? this.dropTexts()
          : []),
        ...(wasUnlit ? this.paint() : []),
        ...this.pick(uid),
      ];
    } finally {
      this.backwards = false;
    }
  }

  /**
   * The show has brought the person to the entry and the window went out round it: chosen, not lit on the page again. Never a
   * way to it: an item of another state, or one still to be opened, would lead them off the place they have just been shown.
   */
  selectShown(uid: string): Command[] {
    const e = this.list.get(uid);
    if (!e || !onScreen(e) || this.hiddenWay(uid)?.length) return [];
    this.unlit = uid;
    return [...this.oneChange(), ...this.pick(uid)];
  }
  private unlit: string | null = null;
  private isUnlit(uid: string | null): boolean {
    return uid !== null && uid === this.unlit;
  }

  private pick(uid: string | null): Command[] {
    if (uid !== null && this.edits?.edits.some((i) => i.id === uid)) return this.selectEdit(uid);
    // What the lens shows and what is selected are one. A member of the group in the lens
    // goes into it; anything else — another item, none — closes the lens: the crops must never centre the selection while
    // the head still names what the lens held («element not in this version» after a click
    // on the group's card, the group's lens left over item 10).
    const held = this.list.lens;
    if (held?.kind === "group" && uid !== null && this.state.lensGroup?.members.includes(uid)) {
      const into = this.pickInGroupLens(uid);
      if (into.length || liveElement(held) === uid) return into;
    }
    const closed = held !== null && uid !== liveElement(held);
    if (closed) {
      this.list.closeLens();
      this.patch(LENS_CLEARED);
    }
    let painted = this.choose(asEntry(uid));
    // The selection may be the same (the lens's own element): the marks still go from the lens's to the page's.
    if (closed && !painted.length) {
      this.syncList();
      painted = this.paint();
    }
    const e = this.list.get(uid);
    // On screen but hidden in both versions (a closed tab, a popover): its way is the clicks that open it.
    const opens = e && onScreen(e) ? this.hiddenWay(e.uid) : null;
    if (e && opens?.length) {
      const blur = SIDES.map((side): Command => ({ side, msg: { type: "blur" } }));
      return [
        ...painted,
        ...blur,
        ...this.afterReplay(this.replay.toEntry(e.uid, { steps: opens })),
      ];
    }
    if (!e || onScreen(e) || !e.route) {
      return [...painted, ...this.focus(uid, liveElement(this.list.lens) ? "lens" : "selection")];
    }
    const blur = SIDES.map((side): Command => ({ side, msg: { type: "blur" } }));
    return [...painted, ...blur, ...this.afterReplay(this.replay.toEntry(e.uid, e.route))];
  }

  /**
   * The way to an item on screen whose element is hidden in every version that has it: the clicks on
   * what opens it, in the leading version's snapshot (src/compare/reveal.ts), and those clicks in words. Null — it is
   * visible somewhere (nothing to open), or not an element on screen; no steps — hidden, and nothing known opens it.
   */
  private hiddenOf(uid: string): { steps: TrailStep[]; words: string } | null {
    const item = this.list.liveItem(uid);
    if (!item) return null;
    let hidden = false;
    for (const side of SIDES) {
      const at = this.screen.nodeOf(item, side);
      const n = at?.exact ? this.screen.get(side)?.nodes[at.i] : undefined;
      if (n?.visible) return null;
      if (n) hidden = true;
    }
    if (!hidden) return null;
    const lead = this.leader();
    const side = this.screen.nodeOf(item, lead)?.exact ? lead : other(lead);
    const nodes = this.screen.get(side)?.nodes;
    const at = this.screen.nodeOf(item, side);
    if (!nodes || !at) return null;
    const path = revealPath(nodes, at.i) ?? [];
    return { steps: revealSteps(nodes, path), words: revealWords(nodes, path) };
  }

  /** The items of `entries` on screen and hidden in both versions, each with its way in words (`SessionState.hidden`). */
  private hiddenNow(entries: readonly Entry[]): Record<string, string> {
    const out: Record<string, string> = {};
    for (const e of entries) {
      if (!onScreen(e)) continue;
      const h = this.hiddenOf(e.uid);
      if (h) out[e.uid] = h.words;
    }
    return kept(this.state.hidden, out);
  }

  /** The items of `entries` on screen whose change only a state shows, each with the state in words (`SessionState.inState`). */
  private inStateNow(entries: readonly Entry[]): Record<string, string> {
    const out: Record<string, string> = {};
    for (const e of entries) {
      if (!onScreen(e)) continue;
      const item = this.list.liveItem(e.uid);
      const st = item ? stateOf(item.changes) : null;
      if (st) out[e.uid] = st.words;
    }
    return kept(this.state.inState, out);
  }

  /** The elements of the items of `entries` on screen, as each version's snapshot measured them (`SessionState.boxes`). */
  private boxesNow(entries: readonly Entry[]): Record<string, ElementBoxes> {
    const out: Record<string, ElementBoxes> = {};
    for (const e of entries) {
      if (!isElement(e) || !e.live) continue;
      const item = this.list.liveItem(e.uid);
      if (!item) continue;
      const box = (side: Side) => {
        const at = this.screen.nodeOf(item, side);
        const r = at?.exact ? this.screen.get(side)?.nodes[at.i]?.rect : undefined;
        return r ? { w: Math.round(r.w), h: Math.round(r.h) } : null;
      };
      out[e.uid] = { base: box("base"), branch: box("branch") };
    }
    return JSON.stringify(out) === JSON.stringify(this.state.boxes) ? this.state.boxes : out;
  }

  /** What of the selected element the chosen edit made; null — nothing to tell it from the whole. */
  private partNow(): {
    entry: ElementEntry;
    item: DiffItem;
    part: EditPart;
    said: string;
  } | null {
    const uid = this.list.selected;
    const entry = this.list.get(uid);
    const item = this.list.liveItem(uid);
    const edit = this.edits?.edits.find((i) => i.id === this.chosenEdit())?.subject;
    if (!entry || !isElement(entry) || !item?.explain?.length || !edit || !isEdit(edit))
      return null;
    if (this.state.inState[entry.uid]) return null;
    const [base, branch] = [this.screen.get("base")?.nodes, this.screen.get("branch")?.nodes];
    const root = {
      base: this.screen.nodeOf(item, "base"),
      branch: this.screen.nodeOf(item, "branch"),
    };
    if (!base || !branch || !root.base?.exact || !root.branch?.exact) return null;
    const own = linesOf(entry, edit, this.edits)?.own ?? [];
    const part = editPart(
      item,
      own,
      { base, branch },
      { base: root.base.i, branch: root.branch.i },
    );
    return part && { entry, item, part, said: explainDetail(own) };
  }

  /** `partNow` as the screen reads it. */
  private partView(): PartView | null {
    const now = this.partNow();
    const [base, branch] = [this.screen.get("base")?.nodes, this.screen.get("branch")?.nodes];
    const edit = this.chosenEdit();
    if (!now || !base || !branch || !edit) return null;
    const { entry, item, part } = now;
    const changes = changesOf(item, part, { base, branch });
    // Named by the element it is: a change inside may be of two elements the snapshots took for one («USD» gone, «W» come).
    const has = part.inside.branch.length ? part.inside.branch : part.inside.base;
    const node =
      has.length === 1 ? (part.inside.branch.length ? branch : base)[has[0] ?? -1] : null;
    const named = this.edits?.edits.find((i) => i.id === edit)?.subject.label;
    const inPlace = changes.length === 1 ? changes[0]?.kind : undefined;
    const size = (side: Side) => {
      const at = part.inside[side].length ? this.partAt(now, side) : null;
      return at && { w: Math.round(at.place.w), h: Math.round(at.place.h) };
    };
    return {
      uid: entry.uid,
      edit,
      kind: part.kind,
      label: node ? nodeLabel(node) : (named ?? item.label),
      tile: part.kind === "changed" ? (inPlace ?? part.kind) : part.kind,
      said: now.said,
      changes: changes.map((c) => c.id),
      boxes: { base: size("base"), branch: size("branch") },
    };
  }

  /** Where the part stands in `side`, or would stand: the node to measure from and its box there. */
  private partAt(now: NonNullable<ReturnType<CompareSession["partNow"]>>, side: Side) {
    const { item, part } = now;
    const at = part.inside[side];
    const root = this.screen.nodeOf(item, side);
    return at.length && root
      ? this.screen.placeIn(side, root.i, at)
      : this.screen.placeOfNodes(part.inside[other(side)], side);
  }

  /** The part the lens shows now; null — the whole element, a group, or no lens. */
  private lensPartNow() {
    if (!this.partWanted || this.list.lens?.kind !== "item") return null;
    const now = this.partNow();
    return now?.entry.uid === this.list.lens.uid ? now : null;
  }

  /** The screen's word: the lens shows the chosen edit's part (it comes up larger so), or the whole element. */
  setLensPart(on: boolean): Command[] {
    if (on === this.partWanted) return [];
    this.partWanted = on;
    return showsLive(this.list.lens) && this.partNow()
      ? [...this.paint(), ...this.lensFocus()]
      : [];
  }

  /** `hiddenOf`'s steps: what selecting the item plays. */
  hiddenWay(uid: string): TrailStep[] | null {
    return this.hiddenOf(uid)?.steps ?? null;
  }

  /**
   * The person picked a task (null — none). The entry selection goes; the task's element gets a dashed
   * frame, its pin and its card in each version where it is on screen (scrolled to) — on branch at its pair, so
   * switching versions keeps the frame on the same element. No element on screen: only the row is selected. Its
   * page not on screen: the page is opened, and the frame goes up once base finds the element there.
   */
  selectTask(uid: string | null): Command[] {
    this.list.openLens(null);
    const back = this.tasks.has(uid) ? this.oneChange() : [];
    const painted = [...back, ...this.choose(this.tasks.has(uid) ? asTask(uid) : null)];
    // Its page not on screen: open it, as an entry of another page is gone to.
    const path = uid ? this.tasks.pageOf(uid) : undefined;
    const away =
      path && path !== this.state.path
        ? this.playScenarios([{ name: `Open ${path}`, start: path, steps: [] }], "all")
        : [];
    this.patch(LENS_CLEARED);
    return [...painted, ...away, ...this.focusTask()];
  }

  /** The selected task's frame, pin and card in each version where its element is on screen. */
  private focusTask(): Command[] {
    const uid = pickedTask(this.state.selection);
    const task = uid ? this.tasks.card(uid, (u) => this.list.get(u)) : null;
    return SIDES.map((side): Command => {
      const s = this.screen.get(side);
      const i = uid ? this.tasks.nodeOf(uid, side) : null;
      if (!s || !task || i === null) return { side, msg: { type: "blur" } };
      return {
        side,
        msg: { type: "focus", seq: s.seq, i, align: "center", decor: { kind: "task", task } },
      };
    });
  }

  /**
   * Another state of a page — its tab `tab`
   * pressed in both versions on `path`, opened first when the versions stand elsewhere. Walked as a route is: the
   * steps go into the journal and border the data windows; the run's status is at `uid` (the card that asked).
   */
  openTab(uid: string, path: string, tab: string): Command[] {
    const press: Step = { type: "click", target: { role: "tab", text: tab } };
    const here = this.screen.get(this.leader())?.path ?? this.state.path;
    const steps = [...(here === path ? [] : [gotoStep(path)]), { step: press, urlAfter: "" }];
    return this.afterReplay(this.replay.toEntry(uid, { steps }));
  }

  /** «Drop» / «Drop all» under «Earlier states»: those entries of states the person left go, here and in the review. */
  dropLeft(uids: readonly string[]): Command[] {
    this.list.dropLeft(new Set(uids));
    this.syncList();
    return this.paint();
  }

  /** Fields marked «always differs»: the requests' items they explain whole go, those found in another state too. */
  dropMarked(marked: readonly NoisyField[]): Command[] {
    const is = (f: NoisyField) =>
      marked.some((m) => m.request === f.request && m.field === f.field);
    const uids = this.list.entries.flatMap((e) =>
      e.kind === "data" && !this.list.keep.has(e.uid) && e.root.markable?.fields.every(is)
        ? [e.uid]
        : [],
    );
    if (!uids.length) return [];
    this.list.drop(new Set(uids));
    this.syncList();
    return this.paint();
  }

  /** «Stay here»: forget the stopped route's message, the versions stay where they are. */
  dismissRoute(uid: string): Command[] {
    this.replay.dismiss(uid);
    return this.afterReplay([]);
  }

  /** Stop whatever runs, the window back at once; the entry it was going to loses its progress line. */
  stopRun(): Command[] {
    const lead = this.leader();
    const went = this.replay.went(lead);
    const stopped = this.afterReplay([...this.showing.end(), ...this.replay.stop()]);
    // Its step led the version away already, and the run was to say so: it is the person's way now, as a page they went to.
    return went === null ? stopped : [...stopped, ...this.arrived(lead, went)];
  }

  /** The replay's view into the state, when it changed. */
  private afterReplay(cmds: Command[]): Command[] {
    const shown = this.syncShow();
    const { run, queueView: scenarios } = this.replay;
    if (run !== this.state.run || scenarios !== this.state.scenarios) {
      this.patch({ run, scenarios });
    }
    this.syncLeft();
    this.syncLanded();
    // A run began a step, both versions did it (the list looked at `walked`, the frames not yet), or it
    // ended without that (a stop, the person took over).
    return [...cmds, ...shown, ...this.holdMoved()];
  }

  /** The person goes on from the server's answers over the pages: the pages are there again. */
  dropTexts(): Command[] {
    this.replay.dropTexts();
    return this.afterReplay([]);
  }

  // ---------- the show of a change (showing.ts) ----------

  private showing = new Showing();
  /** The person did something of their own during the show: where it ends is not shown to them. */
  private hushed = false;

  /** When the controller is to ask the clock (`poll`) for the show; null — nothing is shown. */
  get wakesAt(): number | null {
    return this.showing.wakesAt;
  }

  /** The show goes on: a step of the slow one is pointed at, then taken; the window is out for nothing else. */
  private syncShow(): Command[] {
    const { cmds, act, lacking } = this.showing.tick(this.now());
    const out = [...cmds];
    const next = this.replay.showsNext;
    if (act === "rest") out.push(...this.replay.next(true));
    else if (next && act) {
      // A version still drawing its page, or waiting for an answer, may have the element yet.
      const rested = (side: Side) => {
        const s = this.screen.get(side);
        return !!s && !s.loading && !s.unanswered;
      };
      out.push(...this.replay.showStep(lacking.filter(rested)));
    } else if (next && !this.showing.points && !this.showing.resting)
      out.push(...(isPointed(next.step.step) ? this.pointAtStep(next) : this.replay.showStep([])));
    else if (!next && this.showing.points === "step") out.push(...this.showing.end());
    // The way is over, or being told anew: its place is shown no more, and no step comes after the last.
    const { active, arrived } = this.replay.queueView;
    if (active && !arrived && this.showing.points === "place") out.push(...this.showing.end());
    if (!active && !this.showing.points) this.showing.fade(this.now());
    if (this.showing.view !== this.state.showing) this.patch({ showing: this.showing.view });
    return out;
  }

  private pointAtStep({ step: s, at, of }: { step: TrailStep; at: number; of: number }): Command[] {
    const look = (side: Side): Step | null => {
      if (s.alone && s.alone !== side) return null;
      const target = targetOf(s.step) && this.screen.targetIn(side, s);
      return target ? ({ ...s.step, target } as Step) : s.step;
    };
    const both = { base: look("base"), branch: look("branch") };
    return this.showing.begin({ kind: "step", look: both, at, of }, this.now());
  }

  /** A show has arrived: the window goes out round `place` in each version that has it, and comes back by itself. */
  showPlace(place: Place): Command[] {
    if (this.hushed || (this.replay.active && !this.replay.queueView.arrived)) return [];
    return this.outRound(this.aimsAt(place));
  }

  private sighting = new Sighting();
  /** What to look at for `place` in each version: the element itself, or — too tall to be seen whole — what differs in it. */
  private aimsAt(place: Place): Aims {
    const windows: Partial<Record<Side, number>> = {};
    for (const side of SIDES) {
      const high = this.screen.get(side)?.viewport?.h;
      if (high !== undefined) windows[side] = high;
    }
    const nodes = this.nodesShown();
    // By its code it is one item of the list: what else differs inside a tall one may be another change's.
    const inside = isByCode(place)
      ? this.list.entries.filter((e) => e.uid === place.entry)
      : this.list.entries;
    const at =
      differsIn(place, nodes, this.resolveIn, inside, windows) ??
      (isByCode(place) ? drawnAt(place, nodes, this.resolveIn) : this.namedElsewhere(place));
    if (at) return { base: this.aimAt(at, "base"), branch: this.aimAt(at, "branch") };
    const whole = (side: Side): Aim | null => {
      const look = this.placeIn(side, place);
      return look && { look };
    };
    return { base: whole("base"), branch: whole("branch") };
  }

  /** The place's nodes where its words alone do not lead to them in both versions: a row of a fold, a pair of the telling. */
  private namedElsewhere(place: Place): At | null {
    const seat = this.seatAt(place);
    return seat && (seat.row || (seat.uid === null && this.changesTold?.same?.length))
      ? seat.at
      : null;
  }

  /** The element in `side`; not drawn there — where it would stand; null — neither can be named, or that version is not on screen. */
  private aimAt(at: At, side: Side): Aim | null {
    const { lone } = this.state;
    if (lone && lone !== side) return null;
    const [own, there] = [at[side], at[side === "base" ? "branch" : "base"]];
    const beside =
      own === undefined && there !== undefined ? this.screen.placeOfNodes([there], side) : null;
    const i = own ?? beside?.i;
    const look = i === undefined ? undefined : this.screen.anchors(side)?.anchorOf(i);
    return look ? { look, ...(beside ? { at: beside.place } : {}) } : null;
  }

  /** `place` as this version has it; null — it is not looked for there: the other one is on screen alone. */
  private placeIn(side: Side, place: Anchor): Anchor | null {
    const { lone } = this.state;
    if (lone && lone !== side) return null;
    return this.screen.targetIn(side, { step: { type: "wait", target: place }, urlAfter: "" });
  }

  /** What is kept in sight of `place` in this version (`uncover`): what a show of it goes round. */
  private keptIn(side: Side, place: Place): Anchor | null {
    const aim = this.aimsAt(place)[side];
    return aim && !aim.at ? aim.look : null;
  }

  private uncovering = new Uncovering();
  private syncUncovered() {
    const { view } = this.uncovering;
    if (view !== this.state.uncovered) this.patch({ uncovered: view });
  }

  /** The portal stands over the lower part of the windows, and keeps a place in sight above it; null — it stands there no more. */
  uncover(ask: UncoverAsk | null): Command[] {
    const cmds = this.uncovering.ask(ask, (side, place) => this.keptIn(side, place));
    this.syncUncovered();
    return cmds;
  }

  private outRound(aims: Aims): Command[] {
    const both: Record<Side, Step | null> = { base: null, branch: null };
    const beside: NonNullable<Shown["beside"]> = {};
    for (const side of SIDES) {
      const aim = aims[side];
      const step = aim && ({ type: "wait", target: aim.look } as const);
      if (step && aim.at) beside[side] = { step, at: aim.at };
      else both[side] = step;
    }
    const cmds = this.showing.begin(
      { kind: "place", look: both, beside, at: 0, of: 0 },
      this.now(),
    );
    return this.afterReplay(cmds);
  }

  /** «Skip»: the window is back, the rest of the way plays at once, and the person stands on the change. */
  skipShow(): Command[] {
    return this.afterReplay([...this.showing.end(), ...this.replay.next(true)]);
  }

  /**
   * The person pressed something of their own while a show was on: the window is back at once and stays so — the rest plays
   * without pauses, and its end is not shown. A press in the page may be a step of theirs: the show waits to hear it.
   */
  liftShow(from: "portal" | "page" = "portal"): Command[] {
    const slow = showsSlowly(this.replay.queueView);
    if (!slow) return this.afterReplay(this.showing.end());
    this.hushed = true;
    return this.afterReplay(
      from === "page"
        ? this.showing.rest(this.now())
        : [...this.showing.end(), ...this.replay.next(true)],
    );
  }

  /** The frames load anew under the show (a new commit, a restart): it was of the pages that are gone. */
  leaveShow(): Command[] {
    const cmds = this.showing.end();
    const { active, current } = this.replay.queueView;
    return active && current?.show ? [...cmds, ...this.stopRun()] : this.afterReplay(cmds);
  }

  /** Where the app took the versions from — a stopped goto's, else the journal's. */
  private syncLeft() {
    const status = this.state.run?.status;
    const left = (status?.state === "stopped" && status.away) || this.journal.bounced();
    const was = this.state.left;
    if (left?.from !== was?.from || left?.to !== was?.to) this.patch({ left });
    if (left) this.redirected(left.from, left.to);
  }

  /** `from` was shown as `to`: the address a route names is where the app took it (kept, `SessionState.redirects`). */
  private redirected(from: string, to: string) {
    if (from === to || this.state.redirects.some((r) => r.from === from && r.to === to)) return;
    this.patch({ redirects: [...this.state.redirects, { from, to }] });
  }

  /** The one page the diff on screen compares (`SessionState.compared`); null — none. */
  private comparedPage(): string | null {
    const base = this.screen.get("base");
    const branch = this.screen.get("branch");
    if (!base || !branch || base.path !== branch.path || !this.screen.compared) return null;
    if (this.screen.diff.state === "loading" || base.loading || branch.loading) return null;
    return branch.path;
  }

  /** The page both versions' snapshots are of now is a page looked at (`SessionState.visited`). */
  private noteVisited() {
    const base = this.screen.get("base");
    const branch = this.screen.get("branch");
    if (!base || !branch || base.path !== branch.path) return;
    // A blank document still on its way is no page yet; an empty one that has loaded is a page seen.
    if ([base, branch].some((x) => x.broken?.how === "blank" && x.loading)) return;
    const at = `${branch.path}${fragmentOf(branch.href)}`;
    if (!this.state.visited.includes(at)) this.patch({ visited: [...this.state.visited, at] });
  }

  /** The numbers waited CHECKING_MAX_MS for their data item — items of their own now. */
  private waitedLong(): Command[] {
    if (this.waitingSince === null || this.now() - this.waitingSince < CHECKING_MAX_MS) return [];
    this.waitedOut = true;
    this.syncList();
    return this.paint();
  }

  /** The controller's clock (a few times a second): timeouts of runs and landings. */
  poll(): Command[] {
    const at = (side: Side) => this.screen.get(side);
    this.observation.tick(
      this.now(),
      { base: at("base")?.path ?? null, branch: at("branch")?.path ?? null },
      SIDES.some((side) => this.resting.restless(side, at(side), this.now())),
    );
    this.reading.tick();
    // The wait for a page to be drawn ran out (`Catchup.undrawn`): what it left out of the diff is compared now.
    const drawn = this.screen.drawingNow(this.catchup.undrawn(this.now()));
    return [
      ...this.waitedLong(),
      ...(drawn ? this.recompute() : this.holdMoved()),
      ...this.afterReplay(this.replay.poll()),
      ...this.syncApart(),
      ...this.syncLook(),
    ];
  }

  toggleMirror(): Command[] {
    this.patch({ mirror: !this.state.mirror });
    if (this.state.mirror) return [];
    // Each version goes on by itself; its next hover or focus stays there, and is no item.
    this.repeats.stopped();
    return [...SIDES.flatMap((side) => [ghostOff(side), caretOff(side)]), ...this.repeatsMoved()];
  }

  // ---------- scenarios (the file layer is src/scenarios) ----------

  /** Play scenarios one after another; the summary comes in state.scenarios at the end. `opened` — `Replay.playScenarios`. */
  playScenarios(items: PlayItem[], mode: "all" | "step", auto = false, opened = false): Command[] {
    this.hushed = false;
    this.answers = null;
    this.press = null;
    const cleared = this.showing.end();
    const played = this.afterReplay(this.replay.playScenarios(items, mode, auto, opened));
    return [...cleared, ...played];
  }

  /** Whose what the versions write now is (`DataWriter`): an address opened by a run is the person's way, not a play. */
  get writer(): DataWriter {
    if (this.signing.sides.length) return "nobody";
    const { active, current } = this.replay.queueView;
    return active && current?.steps.length ? "show" : "own";
  }

  /** The person signed in with their own hand (`SigningIn.byHand`): of this tab's session, the browser keeps it longer. */
  get signedByHand(): boolean {
    return this.signing.byHand;
  }

  /**
   * What the versions keep in the browser may go: whoever is signed in there, the agent signs in again. Not where it could not:
   * the person did it by hand (`SigningIn.byHand`), or the site asks for more — each try sends them another code.
   */
  get signsInAgain(): boolean {
    const gaveUp = SIDES.some((s) => ["failed", "guest"].includes(this.state.login[s]));
    return !this.signing.byHand && !gaveUp;
  }

  /** The versions open as somebody else from now on: who signed in there before, and how, is no word on them. */
  openedAnother() {
    this.signing.byHand = false;
  }

  /** The person signed in in a window of its own: where the app led a guest says nothing of them. */
  signedInMyself() {
    this.signing.byHand = true;
    this.patch({ redirects: [] });
  }

  /** Grows as a run is ended or another begins (`Replay.stops`). */
  get stops(): number {
    return this.replay.stops;
  }

  /** Step mode: the next step; `rest` — run the remaining ones without pausing. */
  nextStep(rest = false): Command[] {
    return this.afterReplay(this.replay.next(rest));
  }

  /** Step mode: play on through the trail step `target` and pause after it. */
  stepTo(target: number): Command[] {
    return this.afterReplay(this.replay.nextUntil(target));
  }

  /** Start recording the person's way. A run still going stops first: what is recorded is the person's, not the run's. */
  startRecording(): Command[] {
    const stopped = this.stopRun();
    this.recorded = { start: this.journal.address(), since: this.now(), mark: this.journal.mark() };
    this.patch({ recording: { since: this.recorded.since, steps: 0 } });
    return [...stopped, ...this.paint()];
  }

  /** The recorded steps from where recording began; null if nothing was recording. */
  stopRecording(): { start: string; steps: Step[]; unstable: string[] } | null {
    const r = this.recorded;
    this.recorded = null;
    this.patch({ recording: null });
    if (!r) return null;
    const trail = this.journal.since(r.mark);
    return {
      start: r.start,
      steps: trail.map((t) => t.step),
      unstable: trail.flatMap((t) => (t.unstable ? [t.unstable] : [])),
    };
  }

  /** The row `d` away from the selection: what `step` goes to; null — none. */
  stepTarget(d: 1 | -1): Selection | null {
    const rows = this.rows(this.shown());
    const { selection, walk } = this.state;
    const uid = stepOn(walk.way, rows.map(rowUid), selection?.uid ?? null, d);
    const next = rows.find((r) => rowUid(r) === uid);
    return next ? rowSelection(next) : null;
  }

  /**
   * J / K: the row `d` steps away from the selection — an entry, an edit or a task — in the screen's order, wrapping
   * around; back among the edits — the one the person came from (`stepOn`).
   */
  step(d: 1 | -1): Command[] {
    const next = this.stepTarget(d);
    if (!next) return [];
    const { kind, uid } = next;
    return kind === "task" ? this.selectTask(uid) : this.select(uid, d < 0);
  }

  /** The screen's rows over `entries`: the one order of the panel, the page's numbers and J / K. */
  private rows(entries: readonly Entry[]): Row[] {
    const index = this.edits;
    return screenRows(
      entries,
      this.state.tasks,
      this.app,
      index && {
        index,
        path: this.state.path,
        walk: this.state.walk.on,
        alone: this.state.alone,
        landed: this.state.landed,
      },
    );
  }

  /** What is selected as the list has `entry` selected: the edit it comes from, else the entry itself; none — a task or an edit with no difference known stays. */
  private selectionOf(entry: string | null, was: Selection | null): Selection | null {
    if (entry === null) {
      if (was?.kind === "task") return was;
      const there = was?.kind === "edit" && this.edits?.edits.some((i) => i.id === was.uid);
      return there ? asEdit(was.uid) : null;
    }
    return selectionOf(entry, this.edits, this.edit);
  }

  /**
   * The person picked an edit: it is looked at by one of its differences — on screen, else where one was seen, gone to as an
   * entry is. One nobody has seen yet is selected alone: its card says the way.
   */
  selectEdit(uid: string): Command[] {
    this.edit = uid;
    const lead = this.leadOfEdit(uid);
    if (lead) {
      const out = this.pick(lead.uid);
      this.list.led();
      return out;
    }
    if (this.list.lens) {
      this.list.closeLens();
      this.patch(LENS_CLEARED);
    }
    const blur = SIDES.map((side): Command => ({ side, msg: { type: "blur" } }));
    const chosen = this.choose(asEdit(uid));
    return this.state.alone[uid]
      ? [...this.paint(), ...this.focusAlone(uid)]
      : [...chosen, ...blur];
  }

  /** The branch's page brought to what shows the edit, named at it; base has no place of it. */
  private focusAlone(uid: string): Command[] {
    // The last of several: its name stands under what is framed, not over it.
    const i = this.state.alone[uid]?.at(-1);
    const s = this.screen.get("branch");
    if (i === undefined || !s) return [];
    this.lendTop("branch");
    const numbers = this.numbersOn(this.rows(this.shown()));
    const n = numbers.get(uid);
    return [
      { side: "base", msg: { type: "blur" } },
      {
        side: "branch",
        msg: {
          type: "focus",
          seq: s.seq,
          i,
          align: "center",
          smooth: true,
          decor: {
            kind: "entry",
            spotlight: false,
            callout: EDIT_WORDS.newInBranch,
            decide: false,
            card: {
              kind: "added",
              ...(n ? { n } : {}),
              of: this.changesTold?.list.length ?? Math.max(0, ...numbers.values()),
              more: 0,
            },
          },
        },
      },
    ];
  }

  /** The difference an edit is looked at by as it is chosen; undefined — none is known here, or `uid` is no edit. */
  private leadOfEdit(uid: string | null): Entry | undefined {
    const row = this.rows(this.shown()).find((r) => "edit" in r && r.edit.uid === uid);
    return row && "edit" in row ? leadOf(row.edit) : undefined;
  }

  /** The edit the panel has open; null — something else is, or nothing. */
  private chosenEdit(): string | null {
    const { selection } = this.state;
    return selection?.kind === "edit" ? selection.uid : null;
  }

  /** The change drawn at node `i` of the snapshot `seq` — as `paint` draws it: an entry's or an edit's uid; null — none. */
  changeAt(side: Side, seq: number, i: number): string | null {
    if (this.screen.get(side)?.seq !== seq) return null;
    const part = partAt(this.partsShown(), side, i);
    if (part) return part;
    const nothingListed = this.tabListsNothing();
    const drawn = this.diverged
      .split(this.list.entries)
      .shown.filter(
        (e) => !this.offTab.has(e.uid) || (!nothingListed && e.uid === this.list.selected),
      );
    // A value's own mark is drawn over the element's.
    for (const e of drawn)
      if (e.kind === "data" && e.live && e.marks)
        if (dataNodes(e.marks, side).some((n) => n.i === i)) return e.uid;
    const elements = drawn.filter(
      (e): e is ElementEntry =>
        isElement(e) && e.live && !isUnder(e) && !this.edits?.itself.has(e.uid),
    );
    const at =
      elements.find((e) => e.item[side] === i) ??
      elements.find((e) => nodesOf(e.item, side).includes(i));
    // A number that waits for its data item stands under that item's.
    if (at) return at.checking?.root ?? at.uid;
    if (side === "base") return null;
    return Object.entries(this.state.alone).find(([, nodes]) => nodes.includes(i))?.[0] ?? null;
  }

  openLens(uid: string | null): Command[] {
    // An entry in the lens is the selection (EntryList.openLens selects it): no task stays selected with it.
    this.list.openLens(uid);
    return this.lensOpened();
  }

  /**
   * The lens of a group (`key`; null — close the lens): shown as a block of its members (A), its
   * first member large (B — that member is the lens's element, `pickInGroupLens` another), or frames (C, no live crop).
   * A group with no lens opens nothing.
   */
  openGroupLens(key: string | null): Command[] {
    if (key === null) return this.openLens(null);
    const entries = this.list.entries;
    const group = groupByKey(entries, key);
    const shape = group ? groupLensShape(group, entries) : null;
    if (!group || !shape) return [];
    // The exemplar is the lens's element and the selection; frames are the group's — none.
    const big = shape === "exemplar" ? exemplarOf(liveMembers(group, entries)) : null;
    this.list.openGroupLens(key, shape, big);
    return this.lensOpened();
  }

  /** The member of the group in the lens shown large — its tile, its chip, J / K, ‹ ›; the exemplar — back. */
  pickInGroupLens(uid: string): Command[] {
    if (!this.state.lensGroup?.members.includes(uid) || !this.list.pickMember(uid)) return [];
    return this.lensOpened();
  }

  /** The lens opened, closed or changed what it holds: its rects anew, the marks, the agents' focus. */
  private lensOpened(): Command[] {
    this.patch(LENS_CLEARED);
    // A lens is on a change: the site is in use no more.
    if (this.list.lens && !this.state.highlight) this.patch({ highlight: true });
    // An item a state shows opens the lens on that state.
    const item = this.list.liveItem(liveElement(this.list.lens));
    const own = item ? stateOf(item.changes) : null;
    if (own) this.patch({ lensState: own.variants.join("+") });
    this.syncList();
    return [...this.paint(), ...this.lensFocus()];
  }

  /** What the agents centre for the lens: its element (a group's member shown large), nothing for frames; no lens — the selection. */
  private lensFocus(): Command[] {
    const subject = this.list.lens;
    const element = liveElement(subject);
    if (element) return this.focus(element, "lens");
    return subject ? [] : this.focus(this.list.selected, "selection");
  }

  /**
   * The screen's frames resized (the view, the sidebar, the window — stage.tsx): the agents measure the element in the
   * lens again (the same `focus`), and the crops keep the rects they have until the answer comes — no «not in this
   * version» in between, the selection and the lens's row stay. No live lens — nothing to measure.
   */
  measureLens(): Command[] {
    return showsLive(this.list.lens) ? this.lensFocus() : [];
  }

  /**
   * The window's px above the lens changed (the band grew, the view moved): the element in the lens is centred there anew and
   * measured again. A change of a few px moves nothing.
   */
  setLensRoom(room: Record<Side, number | null>): Command[] {
    const near = (a: number | null, b: number | null) =>
      a === b || (a !== null && b !== null && Math.abs(a - b) < 8);
    const next = {
      base: room.base === null ? null : Math.round(room.base),
      branch: room.branch === null ? null : Math.round(room.branch),
    };
    if (SIDES.every((side) => near(next[side], this.lensRoom[side]))) return [];
    this.lensRoom = next;
    return this.measureLens();
  }

  setShowAll(showAll: boolean): Command[] {
    this.patch({ showAll });
    this.refreshList();
    // A rewritten page shown in full is compared element by element: its tasks are looked for now.
    return [...this.linkTasks(), ...this.paint()];
  }

  retryLogin(): Command[] {
    return SIDES.filter((s) => ["failed", "guest"].includes(this.state.login[s])).map((side) => ({
      side,
      msg: { type: "login-retry" },
    }));
  }

  /**
   * «Start over»: the session as on the first opening — on `path`, no page looked at, nothing found, the review as the
   * keeper has it now.
   */
  startOver(path: string, app: string | null): Command[] {
    this.seenBy.clear();
    this.signing.byHand = false;
    const lifted = this.reset(path, app);
    this.patch({ visited: [], redirects: [], walk: NO_WALK });
    return lifted;
  }

  /**
   * Another app of the pair (or the same one anew): new frames, nothing carried over. `app` — the
   * web app they show. What a scenario held in the proxies — an answer, a date — is lifted by the commands it returns.
   */
  reset(path: string, app: string | null): Command[] {
    this.app = app;
    this.screen.clear();
    this.journal.reset(path, this.now());
    // The holds of the frames that are gone go with them (`hold()`): the run, the catchup and its reason; a paused
    // version stays paused — its service is still down.
    const lifted = this.replay.stop();
    this.showing.end();
    this.hushed = false;
    this.mirroring.clear();
    this.diverged.forget();
    this.catchup.clear();
    this.repeats = new HoverRepeats();
    this.screen.compareHovers(this.repeats.ready);
    this.look.clear();
    this.dataDeps.clear();
    this.ferried = null;
    this.press = null;
    this.stays = null;
    this.stayed = null;
    this.apart.forget();
    this.along = null;
    this.afterSignIn = null;
    this.drawn = null;
    this.observation.clear();
    this.recorded = null;
    this.list.clear(app);
    this.unmeasuredActs.clear();
    this.syncMirrorQueue();
    this.patch({
      unmeasured: 0,
      tooLarge: [],
      shapesCompared: [],
      diff: emptyDiff(),
      compared: null,
      entries: [],
      selection: null,
      lens: null,
      lensGroup: null,
      lensSubject: null,
      path,
      ...LENS_CLEARED,
      run: null,
      showing: null,
      recording: null,
      links: NO_LINKS,
      tabs: NO_TABS,
      seen: this.seenBy.get(app ?? "") ?? [],
      checked: [],
      left: null,
      held: false,
      waiting: null,
      diverged: null,
      expected: null,
      alone: NOT_ALONE,
      lone: null,
      landed: null,
      hidden: {},
      consequences: [],
      look: null,
      pageNoise: [],
      serverMade: [],
    });
    // Another app was opened for the edit in hand, the selection gone with the old list: it is what the page came up for still.
    const { way } = this.state.walk;
    this.patch({ walk: { way, on: onPage(way, way.trail[way.at] ?? null) } });
    // A cleared list is no removal: the sync forgets, the review's entries
    // are back at once, not live, as after a load.
    this.review.reset();
    this.restoreReview();
    return lifted;
  }
}

/**
 * The own-origin links of a snapshot, in the order of the page, each address once: the agent keeps
 * an own link's `href` as path + search (text/normalize.ts normUrl), another origin's whole.
 */
export function linksOf(snap: Snapshot | null): ScreenLink[] {
  const out = new Map<string, ScreenLink>();
  for (const n of snap?.nodes ?? []) {
    const path = n.attrs.href;
    if (n.tag !== "a" || !path || !isOwnPath(path)) continue;
    const text = (n.label ?? n.text).trim().slice(0, 60);
    const had = out.get(path);
    if (!had || (!had.text && text)) out.set(path, { path, text });
  }
  return [...out.values()];
}

/**
 * The visible tabs of a snapshot (`role="tab"`), in the order of the page, each label once — what it
 * says and whether it is selected (`aria-selected`, the agent's `state`).
 */
export function tabsOf(snap: Snapshot | null): ScreenTab[] {
  const out = new Map<string, ScreenTab>();
  for (const n of snap?.nodes ?? []) {
    const label = (n.label || n.text).trim().slice(0, 60);
    if (n.role !== "tab" || !n.visible || !label || out.has(label)) continue;
    out.set(label, { label, selected: n.state?.["aria-selected"] === "true" });
  }
  return [...out.values()];
}

/** Links seen kept at most per app. */
const MAX_SEEN = 300;

/**
 * `seen` with the links of `page` noted — each address once, its first words kept, but those to the
 * page's own path (its states, not its name). The same array when nothing is new. Pure.
 */
export function noteLinks(seen: ScreenLink[], page: string, links: ScreenLink[]): ScreenLink[] {
  const at = pathname(page);
  const had = new Set(seen.map((l) => l.path));
  const add: ScreenLink[] = [];
  for (const l of links) {
    const path = ownAddress(l.path);
    const text = l.text.trim();
    if (!text || path === null || pathname(path) === at || had.has(path)) continue;
    if (seen.length + add.length >= MAX_SEEN) break;
    had.add(path);
    add.push({ path, text });
  }
  return add.length ? [...seen, ...add] : seen;
}

/** Where the branch's probe goes (`CompareSession.dataTarget`). */
export interface DataTarget {
  key: string;
  start: string;
  steps: Step[];
  normal: Snapshot;
}

/** The key of a state of a page for the probe: the page and the in-memory state steps left it in (`Trail.signature`). */
export const dataKey = (page: string, signature: string): string => `${page}␟${signature}`;
