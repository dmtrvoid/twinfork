// The list of the compare screen: entries gathered over every state the versions visited —
// pages, open dialogs, form steps, tabs — not only the current one. Each entry keeps a stable
// id that survives leaving the page and the route that leads back to it. The diff of the
// current state refreshes the entries it contains and marks them live.
import type { ActionRequest, BackendKind } from "../backend/types.js";
import type { CodeDiff, FourRuns, TestFindingKind, TestSignal } from "../basetests/types.js";
import type { Found, NodePair } from "../data/analyze.js";
import type { DataRoot } from "../data/types.js";
import { isLineKind } from "../review/kinds.js";
import { AREA } from "../text/areas.js";
import { NO_CHANGE } from "../text/no-change-words.js";
import { ALIKE, ONE_VERSION, type OneVersionWhy } from "../text/one-version-words.js";
import { PASSING_LIFE_MS, PASSING_RECHECK_MS } from "../text/rules.js";
import { type Blind, blindKinds, partDetail, partLabel } from "../text/uncompared-words.js";
import { otherSide, SIDES, type Side } from "../types.js";
import { type Anchor, type AnchorIndex, anchorKey, anchorName, effectKey } from "./anchor.js";
import { pageContent } from "./content.js";
import { Fading } from "./fading.js";
import { type Journal, type Trail, trailOf } from "./journal.js";
import { type GroupLensShape, type LensSubject, mapElement } from "./lens-subject.js";
import type { StepReport } from "./mirroring.js";
import {
  asleep,
  asOpens,
  changeAcross,
  type ElementCode,
  type ItemKeys,
  isElement,
  joinSame,
  type PageResult,
  pageResult,
  pagesOf,
  recode,
  seenOnPage,
  upsertPage,
  withPages,
  withParts,
  withWay,
} from "./one-change.js";
import { onlySide, type Snapshot } from "./protocol.js";
import type { Screen } from "./screen.js";
import { describeStep, gotoStep, type Route, type Step, stateAfter, targetOf } from "./steps.js";
import type { DiffItem, ExplainLine, ItemKind, PageDiff } from "./types.js";

export type EntryKind =
  | ItemKind
  | "diverged"
  | "unrepeated"
  | BackendKind
  | "schema"
  | "test"
  | PageKind
  | "uncompared"
  | "data"
  | "no-change";

/**
 * The word for «done in one version, the engine does not carry it over» (drag, contenteditable,
 * the app's context menu): seen in the list, does not hold the merge. One place for the word.
 */
export const UNREPEATED_WORD = "not mirrored";

/** A page that is new on the branch, or rewritten past matching: accepted as a whole. */
export type PageKind = "new-page" | "rewritten";

interface EntryBase {
  /** Stable across states and visits. */
  uid: string;
  kind: EntryKind;
  label: string;
  detail: string;
  /**
   * List group: the page (path + search), then the state inside it. Always a page, never a group's name (review format 2): an API item — the page its action was on; a schema change — "" (no page).
   */
  page: string;
  /**
   * The web app (its config service) whose screen found it — two apps both answer at «/». Absent — not
   * known (a screen that did not say, an entry saved before entries had it, an API or schema finding): any app.
   * Not part of `uid`: the same element on «/» of two apps is one review item.
   */
  app?: string;
  /** «Dialog “Edit task”», «after: click “Edit”»; null — the page as it opens. */
  state: string | null;
  /** How to get back here; null — the start of the page is enough. */
  route: Route | null;
  /**
   * Its state was seen again and it no longer differs. Only an entry the review has a record of
   * (a verdict, a remark) is kept like this; others are simply gone.
   */
  gone?: true;
  /**
   * Of an in-memory state the person left without
   * a word — listed under «Earlier states», no row of the list, back once the state is on screen again (`markLeft`). It
   * holds the merge all the same (review/counting.ts `leftWithoutVerdict`).
   */
  left?: true;
  /**
   * Found after this step — the uid of its `diverged` item, a step of a
   * different outcome the person decided «✓ Intended». A consequence of it, the way to it goes through the step. (Not `after`:
   * a backend item's `after` is its answer.)
   */
  afterStep?: string;
}

export interface ElementEntry extends EntryBase {
  kind: ItemKind;
  /** The element in each version where it exists. */
  anchor: Partial<Record<Side, Anchor>>;
  /** What makes it this element: «side␟anchor key» of the element and of a block's head. */
  keys: string[];
  /** In the current state of both versions: `item` holds this snapshot's node indexes. */
  live: boolean;
  /** The diff item as last seen. */
  item: DiffItem;
  /**
   * The element's key (`DiffItem.key`) on the page it names (`page`) while `item` is another of its pages' — the page it
   * was on screen on last. What its group of changes reads (`groupsOf`): the group stays one whichever of its pages was
   * open last. Absent — `item` is of the page it names.
   */
  namedKey?: string;
  /** Which in-memory state of the page it was found in (see Visit.signature). */
  signature: string;
  /**
   * An added block: its `item.content` when an entry saved without one was first seen again — an accept signed
   * before blocks had a content holds while the block stays as it was then (review/signature.ts; decision
   * 2026-11-03, B2 — the trick of `PageEntry.first`).
   */
  first?: string;
  /**
   * Every difference of the element grows from this data root (its uid): the list shows
   * it under the root as echo, and it is accepted with the root.
   */
  under?: string;
  /**
   * Its numbers may grow from a data root and the
   * page's requests are still read — it stands for the data item to come («Checking the page’s requests…», in the
   * data items' area, one row for all such elements of the page), not as an item of its own: not to the review yet.
   * `root` — the data item not on screen it most likely grows from (`standFor`): that item's row stands for it, in
   * the page on screen, with its number; absent — a data item still to be found, the first such element's row.
   */
  checking?: { root?: string };
  /**
   * The code that draws the element — the
   * component above it in React's tree (`FrontFacts.owner`, `comps[].src`), its file as the dev server serves it and the
   * line its body starts at. It is what makes the item one over every page: the same element of the same code changed
   * the same way on another page is this item, that page one of its pages (`on`). null — known to have none (a
   * production build, no React, an element outside every component): the item is the element of its route instead
   * (`ROUTE_WORDS`). Absent — not known yet (the React facts of its snapshot have not come), or saved before.
   */
  code?: ElementCode | null;
  /**
   * What a style may name the element by and, after it, each of its parents, nearest first (`AnchorIndex.wornBy`): which edit of a
   * stylesheet the difference comes from is read off it. Absent — something came or went in it, or saved before.
   */
  wears?: string[][];
  /**
   * Every page the change was seen on, first found first, with what it showed there; absent — one page,
   * `page` (an entry of one page, or saved before). «Seen on» marks them ✓; more than one result — «differs
   * by page»; the accept stands on all of them (review/signature.ts).
   */
  on?: PageResult[];
  /**
   * Where it is on screen now (live only) when that is not where it was first found (`page`): the list
   * groups it under that page, as a data item's `shown`. `page`, `state` and `route` stay the way to where it was found.
   */
  shown?: { page: string; state: string | null };
  /**
   * On screen on a page its React facts have not told the code of yet, joined to this item by the element
   * and the change alone (live only, this tab's). Its facts confirm it, or take the page's change out as an item of its
   * own (`EntryList.coded`).
   */
  unsure?: true;
}

// One item per change in the code — its rule lives in one-change.ts; its names stay
// readable from here.
export {
  type CodeOf,
  differsByPage,
  type ElementCode,
  type ItemKeys,
  isElement,
  joinPages,
  type PageResult,
  pagesOf,
  routeOfPage,
  sameCode,
} from "./one-change.js";

export interface DivergedEntry extends EntryBase {
  kind: "diverged";
  /** The step the other version could not do, and why. */
  step: Step;
  /** The version that could not do it. */
  side: Side;
  reason: string;
  /**
   * The step was done in the other version
   * only — «Click “X” — done in branch only», no verdict; the data chain's window ends at it. Why the version
   * `side` did not: it has no such element, or it did not repeat it. Absent — a value that ended up
   * different (both did the step), or an entry saved before.
   */
  oneVersion?: OneVersionWhy;
  /**
   * A step done in one version — the keys of its target and of the target's
   * ancestors in the version it was done in (`nodeKey`), nearest first, read when it was done. The item of one of them is
   * what the step follows from.
   */
  within?: string[];
}

/** What the person did in one version that the engine does not carry over: one per state. */
export interface UnrepeatedEntry extends EntryBase {
  kind: "unrepeated";
  /** The version it was done in. */
  side: Side;
  /** «drag», «right click» — in the order first seen. */
  what: string[];
}

export interface BackendEntry extends EntryBase {
  kind: BackendKind;
  method: string;
  /** Path template: /api/projects/:id/tasks. */
  path: string;
  before: string;
  after: string;
  /**
   * An action's item — N+1, writes to a table: the action's requests — the branch map leads the item to their
   * backend files.
   */
  requests?: ActionRequest[];
  /**
   * What the branch did alone (`BackendFinding.only`) — a request base never made in the session
   * (its card says base's status to the check), a write of a step base could not repeat.
   */
  only?: "branch";
  /** With `only` on a request: base's status to the check (`BackendFinding.checked`); absent — base was not asked or did not answer. */
  checked?: number;
  /** Of an `api-shape`, the fields the branch's answer lost (`BackendFinding.lost`). */
  lost?: string[];
}

/**
 * The page an API item's action happened on (path and query, as an element's `page`); undefined — not known (an item
 * an early round saved, read from version 1 without `where`): nothing is said about it. Review format 2: `page` itself.
 */
export const whereOf = (e: BackendEntry): string | undefined => e.page || undefined;

/** Every kind a backend finding gives: a `Record`, so a new `BackendKind` has to be named here. */
const BACKEND_KINDS: Record<BackendKind, true> = {
  "api-shape": true,
  "api-status": true,
  "api-headers": true,
  slower: true,
  queries: true,
  writes: true,
};

/** The entry is a finding of the backend (an API answer, the database's work) — by its kind. */
export const isBackendEntry = (e: Entry): e is BackendEntry => Object.hasOwn(BACKEND_KINDS, e.kind);

/** An address without its query and fragment: «/projects/p-1?tab=x» is the page «/projects/p-1». */
export const withoutQuery = (address: string): string => address.replace(/[?#].*$/s, "");

/** The action happened on this page (the query does not tell pages diverged); unknown `where` — no. */
export const sameWhere = (where: string | undefined, page: string): boolean =>
  where !== undefined && withoutQuery(where) === withoutQuery(page);

/**
 * The one rule for «an action's item» (N+1, writes to a table): it belongs to the
 * whole action, not to one request, so its `method` and `path` are empty. A request's item
 * (api-shape, api-status, slower) has both. Whoever reads the difference asks here.
 */
export const isActionItem = (e: { method: string }): boolean => e.method === "";

export interface SchemaEntry extends EntryBase {
  kind: "schema";
  /** «Task», «Task.dueDate», «Task_projectId_idx». */
  object: string;
  change: "added" | "removed" | "changed" | "renamed";
  /** «renamed» only: the old name, in the form of `object`. */
  from?: string;
  before?: string;
  after?: string;
}

/**
 * A test of base that fails on the branch's code while the branch's version of it passes
 * (`changed`), or the branch deleted the file (`deleted`). One item per test file; the test names are its evidence. No page
 * shows it, the list keeps it «Off the page». What it holds is clipped: the whole output and diff are the keeper's
 * (`BaseTestsState`), asked for by the card's «Full output».
 */
export interface BaseTestEntry extends EntryBase {
  kind: "test";
  /** Repo-relative path of the test file. */
  file: string;
  /** What the rule found (`TestFindingKind`); an item stored before the test runs says only «changed» or «deleted». */
  change: TestFindingKind;
  /** Base's tests that failed on the branch's code, with the runner's message; none when the project's runner gives no report, or the file did not load. */
  failing: Array<{ name: string; message: string }>;
  didNotLoad: boolean;
  /** The branch's version's tests that passed (what the test reads now). */
  branchTests: string[];
  /** The runner's words on base's version, clipped. */
  output: string;
  /** The test's diff, base → branch, clipped. */
  diff: string;
  /** The project's test command, as it was run (without the file): `feedback.md` tells how to run base's version. */
  command: string;
  /** The code the branch changed besides tests («money.ts +1 −1»): what changed with the behaviour. */
  code: Array<{ path: string; added: number; removed: number }>;
  /** Why the rule named the kind (the panel's ⚑ lines, `feedback.md`). */
  signals?: TestSignal[];
  /** The four runs, green or red (A base·main, B base·branch, C branch·branch, D branch·main). */
  runs?: FourRuns;
  /** The branch's own tests red on its code («Tests red in the branch», «New test of the branch fails»), clipped. */
  branchFailing?: Array<{ name: string; message: string }>;
  /** The hunks of the code the branch changed that this test reaches (for «locked», «loosened»), clipped. */
  codeDiffs?: CodeDiff[];
}

export interface PageEntry extends EntryBase {
  kind: PageKind;
  /** The state is on screen in both versions now. */
  live: boolean;
  /**
   * The branch page as it opens, as a hash (`pageContent`): what an accept of the whole page stands
   * on. Absent on an entry saved before.
   */
  content?: string;
  /**
   * The `content` of the page when an entry saved without one was first seen again: an accept signed
   * before pages had a content holds while the page stays as it was then (review/signature.ts).
   */
  first?: string;
}

/** A page compared in part (`PageDiff.truncated`, `PageDiff.uncompared`): one entry «not compared» per page. */
export interface UncomparedEntry extends EntryBase {
  kind: "uncompared";
  /** What the comparison does not read there, by kind; absent — only a page cut at the node limit. */
  blind?: Array<keyof Blind>;
  /** The state is on screen in both versions now. */
  live: boolean;
}

/**
 * A root of values that differ — the list item, and in the review the package for the
 * agent (`root`: verdict, place in code, chain, echo with the numbers of both versions).
 */
export interface DataEntry extends EntryBase {
  kind: "data";
  root: DataRoot;
  /** Seen on screen in both versions now: `focus` and `marks` are of the current snapshots. */
  live: boolean;
  /** The diff item of its headline element (live only): focus and the lens follow it. */
  focus?: DiffItem;
  /**
   * Node indexes in the current snapshots (live only): the headline, more elements the root draws
   * itself (`own`), the echo.
   */
  marks?: { root: NodePair | null; own?: NodePair[]; echo: NodePair[] };
  /**
   * Where it is on screen now (live only) —
   * the list groups it under that page; `page` stays the one it was first found on (its route, the review).
   */
  shown?: { page: string; state: string | null };
  /**
   * The pages this screen found it on, in that order: «Seen on» marks them ✓. This
   * tab's only — never to the review: in another tab or session they are pages not opened there.
   */
  seen?: string[];
}

/**
 * An agent's scenario
 * (`source: "agent"`) played in both versions whose end differs in nothing — what it was written to show is not
 * there. An item to accept like any other; its page is where the scenario ended, and the list puts it first.
 */
export interface NoChangeEntry extends EntryBase {
  kind: "no-change";
  /** The scenario's name: its file is `.twinfork/scenarios/<name>.json`. */
  scenario: string;
}

/** The uid of the item of an agent's scenario that gave no change. */
export const noChangeUid = (scenario: string): string => `no-change␟${scenario}`;

/** The uid of the data item of a root. */
export const dataUid = (key: string): string => `data␟${key}`;

/**
 * An entry as it travels to the review and other tabs: without what only means something in this
 * tab (a data item's focus and marks are node indexes of its snapshots, `shown` and `seen` its screen).
 */
export function portable(e: Entry): Entry {
  if (isElement(e)) return e.shown || e.unsure ? asleep(e, e.live) : e;
  if (e.kind !== "data") return e;
  const { seen: _s, ...rest } = offScreen(e);
  return rest;
}

/** Not on screen any more: no node indexes, no place on screen; the pages this tab found it on stay. */
function dormant(e: DataEntry): DataEntry {
  return { ...offScreen(e), live: false };
}

/** Without the current snapshots' node indexes and the place on screen — `shown` is there only while it is live. */
function offScreen(e: DataEntry): DataEntry {
  const { focus: _f, marks: _m, shown: _w, ...rest } = e;
  return rest;
}

/**
 * Where an entry stands in the list: a data item on screen — the page on screen (`shown`, only a live one has it), one
 * the waiting numbers of the page on screen stand under (`standing`) — that page; any other — its own.
 */
const groupOf = (
  e: Entry,
  standing: ReadonlyMap<string, { page: string; state: string | null }>,
): { page: string; state: string | null } =>
  e.kind === "data" ? (e.shown ?? standing.get(e.uid) ?? e) : isElement(e) ? (e.shown ?? e) : e;

/**
 * The page a data item is on now, one rule for the list and the card: the
 * one on screen where the list shows it there (`shown`, live only — `groupOf` puts it under that page), else the page
 * it was first found on. Its head, strip, tree and «Seen on» say that page.
 */
export const pageOf = (e: DataEntry): string => e.shown?.page ?? e.page;

/**
 * The data items not on screen that the waiting numbers of the page on screen stand
 * under (`ElementEntry.checking.root`) — uid → that page and state, and the first such element. Their rows stand for
 * those numbers.
 */
export function standIns(
  entries: readonly Entry[],
): Map<string, { page: string; state: string | null; element: string }> {
  const out = new Map<string, { page: string; state: string | null; element: string }>();
  for (const e of entries) {
    const root = isChecking(e) ? e.checking.root : undefined;
    if (root && !out.has(root)) out.set(root, { page: e.page, state: e.state, element: e.uid });
  }
  return out;
}

export type Entry =
  | ElementEntry
  | DivergedEntry
  | UnrepeatedEntry
  | BackendEntry
  | SchemaEntry
  | BaseTestEntry
  | PageEntry
  | UncomparedEntry
  | DataEntry
  | NoChangeEntry;

/** Where the versions stand now: the page, the state inside it and the way here. */
export interface Visit {
  page: string;
  state: string | null;
  /**
   * The versions are being walked by a replay: they started from wherever they were, maybe
   * with in-memory state left over (a dialog that survives an in-app navigation). Entries are
   * seen, but a way found now does not replace the way an entry was found with.
   */
  walking?: boolean;
  /** Key of the in-memory state: the steps after the last address change; "" — none. */
  signature: string;
  route: Route | null;
  /** The web app on screen (`Entry.app`); absent — not known. */
  app?: string;
}

/** The app field of an entry found on the screen of `app` (none when the screen did not say). */
const appOf = (app: string | null | undefined): { app?: string } => (app ? { app } : {});

/** The page of an entry may be the one on screen: apps that say nothing differ in nothing. */
const ofApp = (e: Entry, app: string | null | undefined): boolean =>
  !e.app || !app || e.app === app;

/** The id `uid` of an entry on screen; two apps have pages at one address — the second one's says its app. */
const uidIn = (entries: readonly Entry[], uid: string, app: string | undefined): string =>
  app && entries.some((e) => e.uid === uid && !ofApp(e, app)) ? `${app}␟${uid}` : uid;

/** The diff of the current page gives list items: a normal page, or a rewritten one on demand. */
export function diffListed(diff: PageDiff, showAll: boolean): boolean {
  return diff.state === "normal" || (diff.state === "rewritten" && showAll);
}

/** A reworked element's lines «was → is»; none — not one, or none could be made. */
export const explainOf = (e: Entry): readonly ExplainLine[] =>
  (isElement(e) && e.kind === "reworked" && e.item.explain) || [];

/**
 * What the line «Hidden · test attributes only · N» under the list opens — the elements of the page on
 * screen whose only change is their testid, as the items they used to be (`PageDiff.testOnly`). None where the page lists
 * nothing.
 */
export function testOnlyOf(diff: PageDiff, showAll: boolean): DiffItem[] {
  return diffListed(diff, showAll) ? (diff.testOnly ?? []) : [];
}

/** Items in list order: groups in page order, items in each group. */
export function ordered(diff: PageDiff): DiffItem[] {
  const byId = new Map(diff.items.map((i) => [i.id, i]));
  return diff.groups.flatMap((g) => g.items.flatMap((id) => byId.get(id) ?? []));
}

/** On screen in both versions now (elements and pages; other kinds never are). */
export const isLive = (e: Entry): boolean => "live" in e && e.live;

/** Nothing is on screen any more (another page loads, a version is gone). */
export function leave(entries: Entry[]): Entry[] {
  return entries.some(isLive)
    ? entries.map((e) =>
        !isLive(e)
          ? e
          : e.kind === "data"
            ? dormant(e)
            : isElement(e)
              ? asleep(e)
              : ({ ...e, live: false } as Entry),
      )
    : entries;
}

const PAGE_LABEL: Record<PageKind, string> = {
  "new-page": "New page",
  rewritten: "Page rewritten",
};

/**
 * What an accept of an entry saved before contents existed knew (`first`): the content as it is now (`now`) when the saved
 * entry had none (`saved`), else the one it already carries. Page entries and added blocks.
 */
const firstContent = (
  before: { first?: string } | undefined,
  saved: string | undefined,
  now: string | undefined,
): string | undefined => (before && saved === undefined ? now : before?.first);

/**
 * A page that is new on the branch, or rewritten past matching, is one entry of its own: the
 * person accepts the page as a whole — the branch page as it opens, `branch` (`content`). Seen as
 * the page opens (no in-memory state); once the page compares normally again it is gone — dropped,
 * or kept as gone when the review has a record.
 */
export function mergePage(
  entries: Entry[],
  diff: PageDiff,
  visit: Visit,
  keep: ReadonlySet<string> = new Set(),
  branch?: Snapshot,
): Entry[] {
  entries = mergeUncompared(entries, diff, visit, keep);
  if (visit.signature !== "") return entries;
  const uid = uidIn(entries, `${visit.page}␟page`, visit.app);
  const had = entries.find((e) => e.uid === uid);
  if (diff.state === "new-page" || diff.state === "rewritten") {
    const content = branch && pageContent(branch);
    // An entry saved before pages had a content: the page as it is now is the one its accept knew.
    const was = had && (had.kind === "new-page" || had.kind === "rewritten") ? had : undefined;
    const first = firstContent(was, was?.content, content);
    const entry: PageEntry = {
      uid,
      kind: diff.state,
      label: PAGE_LABEL[diff.state],
      detail:
        diff.state === "new-page"
          ? "base has no such page"
          : `${Math.round(diff.matchRate * 100)}% of elements matched`,
      page: visit.page,
      ...appOf(visit.app),
      state: null,
      route: had?.route ?? visit.route,
      live: true,
      ...(content === undefined ? {} : { content }),
      ...(first === undefined ? {} : { first }),
    };
    return had ? entries.map((e) => (e.uid === uid ? entry : e)) : [...entries, entry];
  }
  if (!had || diff.state !== "normal") return entries;
  return keep.has(uid)
    ? entries.map((e) => (e.uid === uid ? ({ ...e, live: false, gone: true } as Entry) : e))
    : entries.filter((e) => e.uid !== uid);
}

/**
 * A page larger than the node limit (in either version), or one with what the snapshot does not compare (a canvas, a
 * frame), is one entry «not compared»: what the cut took is not compared. It
 * stays while the page is so in any of its states and goes when the page as it opens is taken whole again — kept as gone
 * when the review has a record of it.
 */
function mergeUncompared(
  entries: Entry[],
  diff: PageDiff,
  visit: Visit,
  keep: ReadonlySet<string>,
): Entry[] {
  const uid = uidIn(entries, `${visit.page}␟uncompared`, visit.app);
  const had = entries.find((e) => e.uid === uid);
  const part = partDetail(diff.truncated, diff.uncompared);
  if (part) {
    const entry: UncomparedEntry = {
      uid,
      kind: "uncompared",
      label: partLabel(visit.page),
      detail: part,
      ...(diff.uncompared ? { blind: blindKinds(diff.uncompared) } : {}),
      page: visit.page,
      ...appOf(visit.app),
      state: null,
      route: had?.route ?? visit.route,
      live: true,
    };
    return had ? entries.map((e) => (e.uid === uid ? entry : e)) : [...entries, entry];
  }
  if (!had || visit.signature !== "") return entries;
  return keep.has(uid)
    ? entries.map((e) => (e.uid === uid ? ({ ...e, live: false, gone: true } as Entry) : e))
    : entries.filter((e) => e.uid !== uid);
}

/**
 * The diff of the current state into the list: entries it contains become live with fresh
 * node indexes, new ones are added with the route here, and entries of this very state that
 * the diff no longer has are gone at once (fixed, or never were) — unless a route is on its
 * way to one. Other states keep their entries. What ended by itself stays (`ended`, fading.ts).
 *
 * An entry is its element, not its kind: a diff item takes over the entry of the same page
 * whose element it is in either version (same anchor there). While the second version is
 * still drawing a dialog, its button is «removed», a moment later «changed» — one entry, with
 * its selection and its route.
 *
 * Another tab of the page (the same path, another query) shows the same entry when the element
 * is named by its key in each version (not by its place) and differs the same way: the heading
 * above the tabs is one entry, where it was first found.
 *
 * Another page shows the same entry when the element is drawn by the same
 * code (`keys.codeOf`) and changed the same way (its kind, its element) — one item per change in the code, the page
 * one of its pages (`on`); without a line of code, when the page is of the same route (`keys.routeOf`). The code of
 * this page not known yet (its React facts come after the snapshot): the entry of the same element and change on
 * another page, whose code is known, takes it at once, `unsure` until the facts confirm (`EntryList.coded`).
 */
export function mergeVisit(
  entries: Entry[],
  diff: PageDiff,
  /** The two snapshots' anchor lookups (the session keeps them per snapshot). */
  index: Record<Side, AnchorIndex>,
  visit: Visit,
  /** The entry a route is on its way to: kept while it is missing, to say how the route ended. */
  pinned: string | null = null,
  /** Entries the review has a record of: never dropped, marked gone instead. */
  keep: ReadonlySet<string> = new Set(),
  /** What keys an element's item over pages; absent — nothing is known: one item per page. */
  keyed: ItemKeys | null = null,
  /** An entry of this state the diff no longer has, as it stays when it ended by itself; null — it goes. */
  ended: (e: ElementEntry) => ElementEntry | null = () => null,
): Entry[] {
  const byKey = new Map<string, ElementEntry>();
  const onTabs = new Map<string, ElementEntry>();
  for (const e of entries) {
    // A step's consequence (`afterStep`) is the element as it read after the step — a snapshot, never what the page
    // shows now: the live element is its own item's (a later copy with the same keys took it, and the item was lost).
    if (!isElement(e) || e.afterStep || !ofApp(e, visit.app)) continue;
    // An entry seen on this page beside the one it was found on is this page's by the rule of one change
    // (`changeAcross`: the same code), not by its element alone.
    if (e.page === visit.page) for (const k of e.keys) byKey.set(k, e);
    else if (sameWhere(e.page, visit.page) && byOwnKey(e.anchor))
      for (const k of e.keys) onTabs.set(k, e);
  }
  const seen = new Map<string, ElementEntry>();
  for (const item of ordered(diff)) {
    const anchor: Partial<Record<Side, Anchor>> = {};
    for (const side of SIDES) {
      const i = item[side];
      if (i !== undefined) anchor[side] = index[side].anchorOf(i);
    }
    const first = anchor.base ?? anchor.branch;
    if (!first) continue;
    const keys = SIDES.flatMap((side) => {
      const a = anchor[side];
      return a ? [effectKey(side, anchorKey(a))] : [];
    });
    // A block only one version has is also known by the element that names it.
    const blockSide = onlySide(item.kind);
    if (blockSide && item.head !== undefined && item.head !== item[blockSide]) {
      keys.push(effectKey(blockSide, anchorKey(index[blockSide].anchorOf(item.head))));
    }
    const tab = byOwnKey(anchor)
      ? keys
          .map((k) => onTabs.get(k))
          .find((e) => e && !seen.has(e.uid) && sameChange(e.item, item))
      : undefined;
    const here = keys.map((k) => byKey.get(k)).find((e) => e && !seen.has(e.uid)) ?? tab;
    const code = keyed?.codeOf(item);
    // The same change of the same code on another page (first found there, or seen there).
    const across =
      here || !keyed
        ? undefined
        : changeAcross(
            entries,
            { ...visit, kind: item.kind, anchor: anchorKey(first), code },
            keyed,
            (uid) => seen.has(uid),
          );
    const before = here ?? across;
    const uid =
      before?.uid ?? uidIn(entries, `${visit.page}␟${item.kind}␟${anchorKey(first)}`, visit.app);
    if (seen.has(uid)) continue;
    // gone from the page it was found on, it is back on another of its pages — it is found
    // here now (its way here); the page it left is no page of it any more. Its id and its words stay.
    const moves = !!across?.gone && across.page !== visit.page;
    // The way here and the state it names go together: a shorter way is a different state. An
    // entry of another tab keeps its own: the way leads to that tab; one of another page — to where it was found.
    const way =
      before &&
      !moves &&
      (tab === before || across || visit.walking || !shorter(before.route, visit.route))
        ? before
        : visit;
    const page = moves ? visit.page : (before?.page ?? visit.page);
    // B2: an entry saved before added blocks had a content — the block as it is now is the one its accept knew.
    const firstSeen = firstContent(before, before?.item.content, item.content);
    const result = pageResult(visit.page, {
      kind: item.kind,
      label: item.label,
      detail: item.detail,
      item,
      first: firstSeen,
    });
    // Its pages: this one's result joins (another tab of where it was found is that page — not one more); one page
    // left — this one: an item of one page.
    const pages =
      before && (across || before.on) && !(tab === before && before.page !== visit.page)
        ? upsertPage(
            pagesOf(before).filter((p) => !moves || p.page !== before.page),
            result,
          )
        : undefined;
    const on = pages && pages.length > 1 ? pages : undefined;
    const known = code ? withWay(code, before?.code, item) : code === null ? null : before?.code;
    // Shown on another of its pages, its item is that page's: the key of the page it names stays for its group.
    const namedKey =
      page === visit.page
        ? undefined
        : (before?.namedKey ?? (before?.page === page ? before.item.key : undefined));
    seen.set(uid, {
      uid,
      kind: item.kind,
      label: item.label,
      detail: item.detail,
      page,
      ...appOf(visit.app),
      state: way.state,
      route: way.route,
      anchor,
      keys,
      ...(item.changes.length && !item.children?.length ? { wears: wornIn(item, index) } : {}),
      live: true,
      // Each change inside with the id a mark on it is said by (one-change.ts).
      item: withParts(item, index),
      signature: way.signature,
      ...(firstSeen !== undefined ? { first: firstSeen } : {}),
      ...(namedKey !== undefined ? { namedKey } : {}),
      ...(known !== undefined ? { code: known } : {}),
      ...(on ? { on } : {}),
      ...(page !== visit.page && tab !== before
        ? { shown: { page: visit.page, state: visit.state } }
        : {}),
      ...(across && code === undefined ? { unsure: true as const } : {}),
    });
  }
  const out: Entry[] = [];
  for (const e of entries) {
    if (!isElement(e)) {
      out.push(e);
      continue;
    }
    const again = seen.get(e.uid);
    if (again) {
      out.push(again);
      seen.delete(e.uid);
      continue;
    }
    // A route on its way to this entry keeps it until the route says how it ended.
    // One change on several pages is gone by the page it was found on, as an entry of one page — what the
    // others showed may be of an earlier round's code; the next of them that shows it brings it back (`moves` above).
    // A step's consequence is a snapshot of after the step — the page as it is now does not refute it.
    const gone =
      !e.afterStep &&
      e.page === visit.page &&
      ofApp(e, visit.app) &&
      e.signature === visit.signature &&
      e.uid !== pinned;
    if (gone && keep.has(e.uid)) out.push({ ...asleep(e), gone: true });
    else if (gone) {
      const stays = ended(e);
      if (stays) out.push(stays);
    }
    // another of its pages, as it opens, shows it no more — that page leaves its pages.
    else if (
      asOpens(visit) &&
      ofApp(e, visit.app) &&
      e.page !== visit.page &&
      seenOnPage(e, visit.page) &&
      e.uid !== pinned
    )
      out.push(
        withPages(
          asleep(e),
          pagesOf(e).filter((p) => p.page !== visit.page),
        ),
      );
    else out.push(e.live ? asleep(e) : e);
  }
  out.push(...seen.values());
  return out;
}

/**
 * On a real pair «1 of 111» — 112 items from 23
 * states of one page, 10 of them its page as it opens — an entry of an in-memory state is left once the versions show
 * the person another state, and back once they show its own. An element is here while it is live; a step done in one
 * version only (`diverged`), while the person goes on from the state it was done in (its route leads to where they are).
 * Never left: the page as it opens, what the review has a record of (`keep`), a data root — it is one entry wherever it
 * shows, explaining elements of several states.
 */
export function markLeft(entries: Entry[], visit: Visit, keep: ReadonlySet<string>): Entry[] {
  const unable = notRepeatable(entries);
  return entries.flatMap((e): Entry[] => {
    if (unable.has(e.uid) && e.state !== null && !keep.has(e.uid) && !hereNow(e, visit)) return [];
    return [marked(e)];
  });
  function marked(e: Entry): Entry {
    const away =
      (isElement(e) || e.kind === "diverged") &&
      e.state !== null &&
      !e.gone &&
      !keep.has(e.uid) &&
      !hereNow(e, visit);
    if (away === !!e.left) return e;
    if (away) return { ...e, left: true } as Entry;
    const { left: _l, ...rest } = e;
    return rest as Entry;
  }
}

/**
 * Steps in one version only that say nothing of the branch: Twinfork could not tell which of alike elements to press in the
 * other (`ALIKE`), and the steps after such a one — by then the versions stood apart by that limit. Said while the person is
 * there (they can do it in the other version themselves); the state left, there is nothing to decide about them.
 */
function notRepeatable(entries: readonly Entry[]): Set<string> {
  const one = entries.flatMap((e) => (e.kind === "diverged" && e.oneVersion ? [e] : []));
  const alike = one.filter((e) => e.oneVersion === "not-repeated" && e.reason.startsWith(ALIKE));
  const steps = new Set(alike.map((e) => `${e.page}␟${JSON.stringify(e.step)}`));
  const after = one.filter((e) =>
    e.route?.steps.slice(0, -1).some((s) => steps.has(`${e.page}␟${JSON.stringify(s.step)}`)),
  );
  return new Set([...alike, ...after].map((e) => e.uid));
}

/** The in-memory state a route leads to (`Trail.signature`): a route never changes, its signature is read once. */
const routeSignatures = new WeakMap<Route, string>();
const signatureOf = (route: Route): string => {
  let sig = routeSignatures.get(route);
  if (sig === undefined) {
    sig = trailOf(route.steps).signature;
    routeSignatures.set(route, sig);
  }
  return sig;
};

function hereNow(e: Entry, visit: Visit): boolean {
  if ("live" in e) return e.live;
  if (e.page !== visit.page || !ofApp(e, visit.app)) return false;
  const was = e.route ? signatureOf(e.route) : "";
  return visit.signature === was || visit.signature.startsWith(`${was}|`);
}

/** The element as the branch has it, with the classes base alone gives it: a style that went was worn there. */
function wornIn(item: DiffItem, index: Record<Side, AnchorIndex>): string[][] {
  const [was, now] = SIDES.map((side) => {
    const i = item[side];
    return i === undefined ? [] : index[side].wornBy(i);
  }) as [string[][], string[][]];
  if (!now.length) return was;
  return now.map((own, level) =>
    level === 0 ? [...new Set([...own, ...(was[0] ?? []).filter((c) => /^[.#]/.test(c))])] : own,
  );
}

/** Each version names the element by its own key, not by its place among alike ones. */
const byOwnKey = (anchor: Partial<Record<Side, Anchor>>): boolean =>
  SIDES.every((side) => !anchor[side] || (anchor[side].nth === undefined && !anchor[side].within));

/** The element differs the same way: the same kind of difference, the same words. */
const sameChange = (a: DiffItem, b: DiffItem): boolean =>
  a.kind === b.kind && a.label === b.label && a.detail === b.detail;

/** This visit reached the entry in fewer steps than the route it was found with. */
function shorter(had: Route | null, now: Route | null): boolean {
  if (!had || !now) return !had && !!now;
  const cost = (r: Route) => r.steps.length - (r.jump?.from ?? 0);
  return cost(now) < cost(had);
}

export interface EntryGroup {
  page: string;
  state: string | null;
  entries: Entry[];
}

/** Groups in the order they were first found: page, then the state inside it (a data item on screen — that page). */
export function groupEntries(
  entries: Entry[],
  standing: ReadonlyMap<string, { page: string; state: string | null }> = standIns(entries),
): EntryGroup[] {
  const groups: EntryGroup[] = [];
  for (const e of entries) {
    const { page, state } = groupOf(e, standing);
    const g = groups.find((x) => x.page === page && x.state === state);
    if (g) g.entries.push(e);
    else groups.push({ page, state, entries: [e] });
  }
  return groups;
}

/** API, schema and test entries: no page shows them, the list keeps them apart («Off the page»). */
export const isOffPage = (e: Entry): boolean =>
  isBackendEntry(e) || e.kind === "schema" || e.kind === "test";

/**
 * «Not mirrored», «not compared»: seen, nothing to accept. The list says them as lines of
 * state under the page's items — no number, no J / K, no spotlight; the review's count has them as `line`.
 */
export const isStateLine = (e: Entry): boolean => isLineKind(e.kind);

/**
 * On screen in both versions now, with its element there to focus: a live element entry, or (part
 * 7) a live data item. A page entry is live too, but has no element — it is walked to.
 */
export const onScreen = (e: Entry): boolean => hasElement(e) && e.live;

/**
 * The one rule for «the item has a lens»: an element on screen of any kind but
 * `moved` (a small change — a caption under a list — is brought up close without changing
 * the canvas's scale; a moved one's two crops are alike — what changed, its place, is seen on the canvas), that is an item
 * of its own (not waiting for its data item — its detail is not drawn then). Before, only a reworked element and
 * one itself resized or shifted had one. What the screen offers asks here: the «lens» button of the item's
 * actions, Z and the lens opening by itself (`auto-lens.ts`: on every kind that has a lens). The lens
 * sheet (`Lens.tsx`) does not: it holds any lens that is already open on a live element. `EntryList.openLens` is wider:
 * the model takes any live element or data item. An element in the lens that goes under a data root closes the lens
 * (`putData`).
 */
export const hasLens = (e: Entry): e is ElementEntry & { live: true } =>
  isElement(e) && e.kind !== "moved" && e.live && !isChecking(e);

/** Shows as an element on the page: an element entry, or a data item's headline element. */
export const hasElement = (e: Entry): e is ElementEntry | DataEntry =>
  isElement(e) || e.kind === "data";

/** The item of an agent's scenario that gave no change. */
export const isNoChange = (e: Entry): e is NoChangeEntry => e.kind === "no-change";

/** An element entry shown under a data root (as its echo), not on its own. */
export const isUnder = (e: Entry): boolean => isElement(e) && !!e.under;

/** An entry left on another state of the page, under «Earlier states» of its own. */
export const isEarlier = (e: Entry): boolean => !!e.left && !isUnder(e);

/** An element entry waiting for its data item (`ElementEntry.checking`). */
export const isChecking = (
  e: Entry,
): e is ElementEntry & { checking: NonNullable<ElementEntry["checking"]> } =>
  isElement(e) && !!e.checking;

/** The list area of an entry: its page area, or a group of its own for non-element kinds. */
export function areaOf(e: Entry): string {
  if (e.kind === "data" || isChecking(e)) return "Values";
  if (isElement(e)) return e.item.area;
  if (e.kind === "diverged") return "Versions diverged";
  if (e.kind === "unrepeated") return UNREPEATED_WORD.replace(/^./, (c) => c.toUpperCase());
  if (
    e.kind === "new-page" ||
    e.kind === "rewritten" ||
    e.kind === "uncompared" ||
    e.kind === "no-change"
  )
    return AREA.page;
  if (e.kind === "schema") return "DB schema";
  if (e.kind === "test") return "Tests";
  return "API";
}

export interface ListSection {
  key: string;
  page: string;
  state: string | null;
  /** Areas in the order they were first found, entries in each. */
  areas: Array<{ area: string; entries: Entry[] }>;
}

/**
 * The list as the panel draws it: page (and state) sections split by area, then the entries no
 * page shows. With the review's tasks put in, this is the screen's order (src/compare/rows.ts): item numbers,
 * the strip and J / K follow that. `lines` — the lines of state (`isStateLine`), which are no part of that order.
 */
export function listSections(entries: Entry[]): {
  pages: ListSection[];
  offPage: Entry[];
  lines: Entry[];
  /** Of states the person left (`left`): «Earlier states», no row of the screen. */
  earlier: Entry[];
} {
  // The numbers waiting for their data item are one row: the data item they stand under, else the first of them.
  const standing = standIns(entries);
  const checking = entries.find((e) => isChecking(e) && !e.checking.root);
  const shown = entries.filter(
    (e) =>
      !e.left &&
      !isOffPage(e) &&
      !isUnder(e) &&
      !isStateLine(e) &&
      (!isChecking(e) || e === checking),
  );
  // An agent's scenario that gave no change heads the list: its page group first.
  const first = [...shown.filter(isNoChange), ...shown.filter((e) => !isNoChange(e))];
  const pages = groupEntries(first, standing).map((g) => {
    const areas: ListSection["areas"] = [];
    for (const e of g.entries) {
      const area = areaOf(e);
      const a = areas.find((x) => x.area === area);
      if (a) a.entries.push(e);
      else areas.push({ area, entries: [e] });
    }
    return { key: `${g.page}|${g.state ?? ""}`, page: g.page, state: g.state, areas };
  });
  return {
    pages,
    offPage: entries.filter(isOffPage),
    lines: entries.filter(isStateLine),
    earlier: entries.filter(isEarlier),
  };
}

// ---------- the list of a compare session ----------

/**
 * The uid of the `diverged` item a step report makes (`EntryList.report`): the page the step's trail ends on, the kind, the
 * step's target. The step the versions diverged at is known by it — its consequences are kept under it.
 */
export function stepUidOf(
  r: Extract<StepReport, { kind: "step" | "values" }>,
  fallbackPage: string,
): string {
  const page = r.trail.steps[r.trail.steps.length - 1]?.urlAfter ?? fallbackPage;
  const t = targetOf(r.step.step);
  return `diverged␟${page}␟${r.kind}␟${t ? anchorKey(t) : r.step.step.type}`;
}

/**
 * The list a person works with: its entries, the selected one, the one in the lens. It sees
 * the screen and the journal and keeps itself consistent — a selection or a lens whose entry
 * went away is dropped here, not by the caller.
 */
export class EntryList {
  entries: Entry[] = [];
  selected: string | null = null;
  /**
   * What is in the lens (`lens-subject.ts`): an element — only a live element entry —, or a group with its member shown
   * large. The list keeps the element through joins, a data root and the page; a group gone is the session's to close.
   */
  lens: LensSubject | null = null;
  /** The parts of the open change on screen (parts-here.ts): the lens may hold one, they are no items of the list. */
  parts: readonly ElementEntry[] = [];
  /** Entries the review has a record of (a verdict, a remark): kept as gone, never dropped. */
  keep: ReadonlySet<string> = new Set();
  /**
   * What keys an element's item over pages — the session's (the React facts of the snapshots on screen,
   * the branch map's routes); null — nothing known: one item per page.
   */
  keys: ItemKeys | null = null;
  /** Entries joined into another since the review was last told (`takeMoved`): uid → the one it joined. */
  private moved = new Map<string, string>();
  /** The person chose the selected element while it was under a root (its echo): it stays chosen. */
  private pickedUnder = false;
  /** Where the versions stood at the last `see`: data roots found now belong there. */
  private visit: Visit | null = null;
  /** The web app on screen (`clear`); null — not known: what is found has no app. */
  private app: string | null = null;
  /** The page's requests are being read — what may wait for its data item (`waitFor`); null — none. */
  private waiting: ReadonlySet<string> | null = null;
  /** The elements on screen known to grow from no data item (`waitFor`): the page's next snapshot asks nothing of them. */
  private judged = new Set<string>();
  /** The uids the review has (`restore`): no item is sent to it while it waits to be judged. */
  private reviewed: ReadonlySet<string> = new Set();
  /** Diff item id → the data item its element last grew from (`under`). */
  private readonly grew = new Map<string, string>();
  /** What an entry the diff no longer has means. */
  private readonly fading: Fading;
  /** When each element entry was first on screen, and when it was left (`dropPassing`). */
  private readonly born = new Map<string, number>();
  private readonly leftAt = new Map<string, number>();

  constructor(
    private screen: Screen,
    private journal: Journal,
    private now: () => number = Date.now,
  ) {
    this.fading = new Fading(screen);
  }

  /**
   * A difference of a state the person left within moments of its showing, which the versions stop having a moment
   * later, was a phase, not a finding: one version is a beat behind the other (it gets the person's keys and clicks after
   * them), and a page that answers input for a while — an editor hiding its chrome as you type — stood in another
   * phase in each when the person went on. Such an entry goes: lived under `PASSING_LIFE_MS` before it was left, and within
   * `PASSING_RECHECK_MS` after it its element is in both versions again with no difference. What lived longer, what the
   * review has a record of, and what went with its state (the element is gone) is left as before (`markLeft`).
   */
  private dropPassing(both: Record<Side, AnchorIndex>) {
    const now = this.now();
    const items = this.screen.diff.items;
    const differs = (side: Side, i: number) => items.some((it) => it[side] === i);
    this.entries = this.entries.filter((e) => {
      if (!isElement(e) || !e.left || this.keep.has(e.uid)) return true;
      const left = this.leftAt.get(e.uid);
      const born = this.born.get(e.uid);
      if (left === undefined || born === undefined) return true;
      if (now - left > PASSING_RECHECK_MS || left - born >= PASSING_LIFE_MS) return true;
      // A phase is of one element in one form in both (shown or hidden — not another text): the same anchor in both, and
      // that element is in both now with no difference (tutorial 08: the sign-in error, its text changed by the branch and
      // left at once, went for a phase while the anchors were not asked).
      const { base, branch } = e.anchor;
      if (!base || !branch || anchorKey(base) !== anchorKey(branch)) return true;
      const at = SIDES.map((side) => both[side].resolve(side === "base" ? base : branch)?.i);
      const alike = at.every((i, k) => i !== undefined && !differs(SIDES[k] as Side, i));
      if (alike) {
        this.born.delete(e.uid);
        this.leftAt.delete(e.uid);
      }
      return !alike;
    });
  }

  /** The element entries on screen now and the ones just left get their moments (`dropPassing`). */
  private noteMoments(wasLeft: ReadonlySet<string>) {
    const now = this.now();
    const here = new Set<string>();
    for (const e of this.entries) {
      if (!isElement(e)) continue;
      // Asleep (the diff no longer has it), it is born again when it comes back: a page that flickers in one version
      // (chrome hidden on each key) shows the same entry many times, each time for a moment.
      if (e.live) {
        here.add(e.uid);
        if (!this.born.has(e.uid)) this.born.set(e.uid, now);
      }
      if (e.left && !wasLeft.has(e.uid)) this.leftAt.set(e.uid, now);
      if (!e.left) this.leftAt.delete(e.uid);
    }
    for (const uid of this.born.keys())
      if (!here.has(uid) && !this.leftAt.has(uid)) this.born.delete(uid);
  }

  /**
   * The versions show something new (a snapshot came, the journal moved): entries of what is
   * on screen become live, new ones join with the way here, gone ones leave. `listed` — the
   * page is one the list is shown for; `pinned` — an entry a route is on its way to.
   */
  see(listed: boolean, pinned: string | null, walking = false) {
    const branch = this.screen.get("branch");
    const both = this.screen.anchorsOfBoth();
    // The journal moves on with the navigation, the snapshots of the new page come later:
    // snapshots of the page the journal has already left say nothing about its routes.
    const onTrail = this.journal.address() === branch?.path;
    if (both && branch && onTrail) {
      const trail = this.journal.trail();
      const visit: Visit = {
        page: branch.path,
        state: this.stateName(trail),
        signature: trail.signature,
        route: trail.route,
        walking,
        ...appOf(this.app),
      };
      const diff = this.screen.diff;
      this.visit = visit;
      this.entries = mergePage(leave(this.entries), diff, visit, this.keep, branch);
      if (listed) {
        this.entries = mergeVisit(
          this.entries,
          diff,
          both,
          visit,
          pinned,
          this.keep,
          this.keys,
          (e) => this.fading.stays(e, both),
        );
        this.fading.note(this.entries);
        this.joinSame();
        // A route walking to an entry passes states on its way: none of them is left by it.
        if (!walking) {
          const wasLeft = new Set(this.entries.filter((e) => e.left).map((e) => e.uid));
          this.entries = markLeft(this.entries, visit, this.keep);
          this.noteMoments(wasLeft);
          this.dropPassing(both);
        } else this.noteMoments(new Set(this.entries.filter((e) => e.left).map((e) => e.uid)));
      }
    } else {
      this.visit = null;
      this.entries = leave(this.entries);
    }
    this.dropUnjudged();
    this.repair();
  }

  /**
   * Numbers that left the screen while they still waited for their data item (`checking`): whether they are items of their
   * own was never found out, and what is off screen is judged no more. They go — found again, and judged, when they are on
   * screen again. What the review has stays: it was judged before it got there, and a page left sooner than it was judged once
   * more takes nothing back.
   */
  private dropUnjudged() {
    this.entries = this.entries.filter((e) => !isChecking(e) || e.live || this.reviewed.has(e.uid));
  }

  /**
   * A version does not answer — what is on screen is not compared. Every entry stays as it
   * is, none is live; nothing becomes gone and nothing new joins until `see` runs again.
   */
  hold() {
    this.visit = null;
    this.entries = leave(this.entries);
    this.repair();
  }

  /**
   * The data roots found in the state on screen now. A root is one entry wherever it shows
   * (its key): first found here, it takes this state and its way here; found again, its echo on
   * this page is renewed. Element entries all of whose differences a root explains go under it.
   * A root of this very state that is no longer found is gone, like an element entry. False —
   * the versions stand nowhere the list knows yet (the journal has moved on): nothing was put.
   * `network` — items whose order the network gave (`orderOfNetwork`): no item of the list.
   */
  putData(
    all: Found[],
    keysOf: (at: NodePair) => string[],
    network: ReadonlySet<string> = new Set(),
  ): boolean {
    const visit = this.visit;
    if (!visit) return false;
    // A field the person marked «always differs — don't compare», or a value the server made anew (said in a quiet block):
    // its root is no item, and the elements on screen that grew from it are none either.
    const still = (f: Found) => !!(f.root.noise?.marked || f.root.noise?.minted);
    const found = all.filter((f) => !still(f));
    const quiet = new Set([...network, ...all.filter(still).flatMap((f) => f.items)]);
    const now = new Map(found.map((f) => [dataUid(f.root.key), f]));
    const under = new Map<string, string>();
    for (const [uid, f] of now) for (const id of f.items) under.set(id, uid);
    const out: Entry[] = [];
    for (const e of this.entries) {
      if (e.kind !== "data") {
        out.push(e);
        continue;
      }
      const f = now.get(e.uid);
      if (f) {
        out.push(this.dataEntry(f, keysOf, visit, e));
        now.delete(e.uid);
      } else if (e.page === visit.page && e.state === visit.state) {
        // Found on this page before and not now: fixed — kept only if the review has a record.
        if (this.keep.has(e.uid)) out.push({ ...dormant(e), gone: true });
      } else out.push(e.live ? dormant(e) : e);
    }
    for (const f of now.values()) {
      // A root of numbers that waited for it takes their row's place.
      const items = new Set(f.items);
      const at = out.findIndex((e) => isChecking(e) && items.has(e.item.id));
      out.splice(at < 0 ? out.length : at, 0, this.dataEntry(f, keysOf, visit));
    }
    // An element is under a root while the root explains it here, or while its root is listed.
    const roots = new Set(out.filter((e) => e.kind === "data").map((e) => e.uid));
    // What grew from a marked field in an earlier state of the page goes with it: the mark is the field's, not the state's.
    const marked = new Set(all.filter(still).map((f) => dataUid(f.root.key)));
    const listed =
      quiet.size || marked.size
        ? out.filter(
            (e) =>
              !isElement(e) ||
              !(e.live ? quiet.has(e.item.id) : e.under !== undefined && marked.has(e.under)),
          )
        : out;
    this.entries = listed.map((e) => {
      if (!isElement(e)) return e;
      const root = e.live
        ? under.get(e.item.id)
        : e.under && roots.has(e.under)
          ? e.under
          : undefined;
      if (root === e.under) return e;
      const { under: _u, ...rest } = e;
      return root ? { ...rest, under: root } : rest;
    });
    // The selected element went under a root just now: the root is what the person looks at — the
    // element is listed with it, not on its own. One chosen while already under a
    // root (a click on its echo) stays chosen. The lens is an element's: one whose element went over
    // to a root closes (a root has no lens to draw, the canvas stayed empty).
    const rootOf = (uid: string | null) => {
      const e = this.get(uid);
      return e && isElement(e) && e.under && !this.pickedUnder ? e.under : uid;
    };
    this.selected = rootOf(this.selected);
    this.lens = mapElement(this.lens, (uid) => (rootOf(uid) === uid ? uid : null));
    this.repair();
    return true;
  }

  /** A new page or document on screen: what its numbers grow from is to be found out again. */
  judgeAnew() {
    this.judged.clear();
  }

  /**
   * The data chain does not compare the state on screen (a step was done in one
   * version only). No root is found here and none found before is taken for fixed: data items stay as
   * they were, off screen; an element on screen is an item of its own again, no root explains it now.
   */
  uncompared() {
    this.entries = this.entries.map((e) => {
      if (e.kind === "data") return e.live ? dormant(e) : e;
      if (!isElement(e) || !e.live || !e.under) return e;
      const { under: _u, ...rest } = e;
      return rest;
    });
    this.repair();
  }

  private dataEntry(
    f: Found,
    keysOf: (at: NodePair) => string[],
    visit: Visit,
    had?: DataEntry,
  ): DataEntry {
    // The echo the root's number sits on here (the headline element is one of the echoes: calc-input's
    // list is not, its totals are): the item is named by it on this page (data/head.ts).
    const headAt = (at: NodePair[]) =>
      !!f.at && at.some((n) => n.base === f.at?.base && n.branch === f.at?.branch);
    const echo = f.root.echo.map((e, k) => ({
      ...e,
      keys: (f.echoAt[k] ?? []).flatMap(keysOf),
      ...(headAt(f.echoAt[k] ?? []) ? { head: true as const } : {}),
    }));
    // Echo of the other pages stays; this page's is renewed. The root itself is the one of the
    // page it was first found on.
    const others = had ? had.root.echo.filter((e) => e.page !== visit.page) : [];
    const keys = f.at ? keysOf(f.at) : [];
    // On another page than the root's own, the headline element there is one more echo.
    const head = f.headEcho && f.at ? [{ ...f.headEcho, keys, head: true as const }] : [];
    const root: DataRoot =
      !had || had.page === visit.page
        ? { ...f.root, echo: [...echo, ...others], ...(keys.length ? { keys } : {}) }
        : { ...had.root, echo: [...others, ...head, ...echo] };
    return {
      uid: dataUid(f.root.key),
      kind: "data",
      label: root.label,
      detail: root.sentence,
      page: had?.page ?? visit.page,
      ...appOf(had ? had.app : visit.app),
      state: had ? had.state : visit.state,
      route: had ? had.route : visit.route,
      root,
      live: true,
      ...(f.item ? { focus: f.item } : {}),
      marks: { root: f.at, own: f.ownAt, echo: f.echoAt.flat() },
      shown: { page: visit.page, state: visit.state },
      seen: [...new Set([...(had?.seen ?? []), visit.page])],
    };
  }

  /**
   * Entries the review knows and this list does not (found in another tab or session) join,
   * not live; and the record set changes. Entries this list has stay as they are — they are fresher.
   */
  restore(known: Entry[], keep: ReadonlySet<string>) {
    this.keep = keep;
    this.reviewed = new Set([...keep, ...known.map((e) => e.uid)]);
    const have = new Set(this.entries.map((e) => e.uid));
    const fresh = known
      .filter((e) => !have.has(e.uid))
      .map((e) => ("live" in e && e.live ? ({ ...e, live: false } as Entry) : e));
    if (fresh.length) {
      this.entries = [...this.entries, ...fresh];
      this.joinSame();
    }
    // A word on an item under «Earlier states» («Accept» there) puts it back on the list at once, not
    // with the next snapshot: never in two places.
    this.entries = this.entries.map((e) => {
      if (!e.left || !keep.has(e.uid)) return e;
      const { left: _l, ...rest } = e;
      return rest as Entry;
    });
  }

  /**
   * The React facts of the snapshots on screen came — the code of the live elements is known now, and each
   * takes it. One joined to the item of another page by its element and change alone (`unsure`) stays there when the
   * code is that item's; else its change here is an item of its own (the selection on it goes with what is on
   * screen). Items that turn out one change join (`joinSame`). True — anything changed.
   */
  coded(): boolean {
    const keys = this.keys;
    if (!keys) return false;
    const before = JSON.stringify(this.entries.map((e) => [e.uid, isElement(e) ? e.code : 0]));
    // A step's consequence (`afterStep`) is the element as it read after the step, a decision of its own — not
    // recoded or joined with the element's item.
    const aside = this.entries.filter((e) => e.afterStep);
    const { entries, split } = recode(
      this.entries.filter((e) => !e.afterStep),
      keys,
      this.visit,
    );
    this.entries = [...entries, ...aside];
    for (const [from, into] of Object.entries(split)) this.follow(from, into);
    this.joinSame();
    this.repair();
    return JSON.stringify(this.entries.map((e) => [e.uid, isElement(e) ? e.code : 0])) !== before;
  }

  /** The selection and the lens on `from` go to `into` (it took its place on screen, or it joined `into`). */
  private follow(from: string, into: string) {
    if (this.selected === from) this.selected = into;
    this.lens = mapElement(this.lens, (uid) => (uid === from ? into : uid));
  }

  /**
   * Entries that are one change in the code become one (one-change.ts `joinSame`); the review is told
   * (`takeMoved`), the selection and the lens follow.
   */
  private joinSame() {
    const keys = this.keys;
    if (!keys) return;
    const { entries, moved } = joinSame(this.entries, keys);
    this.entries = entries;
    for (const [from, into] of moved) {
      this.moved.set(from, into);
      for (const [f, t] of this.moved) if (t === from) this.moved.set(f, into);
      this.follow(from, into);
    }
  }

  /** The entries joined into another since the last call (uid → the one it joined), for the review. */
  takeMoved(): Record<string, string> {
    const out = Object.fromEntries(this.moved);
    this.moved.clear();
    return out;
  }

  /** Entries removed elsewhere (another tab saw them fixed): gone here too, unless on screen. */
  forget(uids: ReadonlySet<string>) {
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => !uids.has(e.uid) || isLive(e));
    if (this.entries.length !== before) this.repair();
  }

  /** Entries that are no findings after all (the consequences of diverged versions, src/compare/diverged.ts): gone, live or not. */
  drop(uids: ReadonlySet<string>) {
    if (!uids.size) return;
    this.entries = this.entries.filter((e) => !uids.has(e.uid));
    this.repair();
  }

  /**
   * «Drop» under «Earlier states»: the person's entries of states they left go — the review drops
   * them too (`ReviewSync.take`). Only what is left: an entry on screen, or one written about, is not dropped this way.
   */
  dropLeft(uids: ReadonlySet<string>) {
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => !uids.has(e.uid) || !e.left || this.keep.has(e.uid));
    if (this.entries.length !== before) this.repair();
  }

  /** «Dialog “Edit task”», «after: click “Edit”», or null for the page as it opens. */
  private stateName(trail: Trail): string | null {
    const last = trail.inMemory[trail.inMemory.length - 1];
    if (!last) return null;
    const dialog = this.screen.dialog();
    if (dialog)
      return dialog.area === AREA.dialog ? AREA.dialog : `${AREA.dialog} “${dialog.area}”`;
    return stateAfter(last.step);
  }

  /**
   * What mirroring said about a step, as an entry on the page and in the state its trail leads to:
   * «versions diverged» (a step, a value), or «not mirrored» — one per state, listing what.
   * False when the list already says so.
   */
  report(r: StepReport, fallbackPage: string): boolean {
    const { trail, side } = r;
    const page = trail.steps[trail.steps.length - 1]?.urlAfter ?? fallbackPage;
    const state = this.stateName(trail);
    const route = trail.route;
    if (r.kind === "address") {
      // No state of a page but the versions' parting: it does not go under «Earlier states», and the data chain
      // goes on (no `oneVersion`): both versions stand on one page again as soon as the other one comes over.
      const go = gotoStep(r.to).step;
      const reason = ONE_VERSION.stands(r.stands, r.after);
      this.put([
        {
          uid: `diverged␟${page}␟address␟${r.to}`,
          kind: "diverged",
          label: ONE_VERSION.title(describeStep(go), otherSide(side)),
          detail: ONE_VERSION.detail(side, "not-repeated", reason),
          page,
          ...appOf(this.app),
          state: null,
          route,
          step: go,
          side,
          reason,
        },
      ]);
      return true;
    }
    if (r.kind === "unrepeated") {
      const uid = `unrepeated␟${page}␟${state ?? ""}`;
      const had = this.get(uid);
      const before = had?.kind === "unrepeated" ? had.what : [];
      if (before.includes(r.what)) return false;
      const all = [...before, r.what];
      this.put([
        {
          uid,
          kind: "unrepeated",
          label: all.join(", ").replace(/^./, (c) => c.toUpperCase()),
          detail: `${UNREPEATED_WORD} · done only in ${side}: Twinfork does not carry it over — do the same in ${otherSide(side)} yourself`,
          page,
          ...appOf(this.app),
          state,
          route,
          side,
          what: all,
        },
      ]);
      return true;
    }
    const { step, kind, reason } = r;
    const t = targetOf(step.step);
    const uid = stepUidOf(r, fallbackPage);
    const base = { uid, kind: "diverged" as const, page, ...appOf(this.app), state, route };
    if (kind === "values") {
      const label = t
        ? `Field ${anchorName(t)}`
        : describeStep(step.step).replace(/^./, (c) => c.toUpperCase());
      this.put([{ ...base, label, detail: reason, step: step.step, side, reason }]);
      return true;
    }
    // Done in the leading version only. Done in both, of no effect in one.
    const why: OneVersionWhy = r.noElement
      ? "no-element"
      : r.noEffect
        ? "no-effect"
        : "not-repeated";
    this.put([
      {
        ...base,
        label:
          why === "no-effect"
            ? ONE_VERSION.nothing(describeStep(step.step), side)
            : ONE_VERSION.title(describeStep(step.step), otherSide(side)),
        detail: ONE_VERSION.detail(side, why, reason),
        step: step.step,
        side,
        reason,
        oneVersion: why,
        ...(why !== "no-effect" && r.within?.length ? { within: r.within } : {}),
      },
    ]);
    return true;
  }

  /**
   * An agent's scenario ended in both versions, on `page`. `same` — nothing differs
   * there: its item joins (or stays where it was first found). Something differs: the item goes — kept as gone
   * when the review has a record of it, as an element that no longer differs.
   */
  noChange(scenario: string, page: string, same: boolean) {
    const uid = noChangeUid(scenario);
    const had = this.get(uid);
    if (same) {
      if (had && !had.gone) return;
      this.put([
        {
          uid,
          kind: "no-change",
          label: NO_CHANGE.title(scenario),
          detail: NO_CHANGE.detail,
          page: had?.page ?? page,
          ...appOf(had ? had.app : this.app),
          state: null,
          route: null,
          scenario,
        },
      ]);
    } else if (had && !had.gone) {
      if (this.keep.has(uid)) this.put([{ ...had, gone: true }]);
      else this.put([], (e) => e.uid === uid);
    }
  }

  /** Entries as they read before (the versions' parting is over): each in its place, by uid. */
  readBack(was: readonly Entry[]) {
    if (!was.length) return;
    const by = new Map(was.map((e) => [e.uid, e]));
    this.entries = this.entries.map((e) => by.get(e.uid) ?? e);
    this.repair();
  }

  /** Add entries, replacing those with the same uid — and those `replaces` says go. */
  put(fresh: Entry[], replaces: (e: Entry) => boolean = () => false) {
    if (!fresh.length && !this.entries.some(replaces)) return;
    const uids = new Set(fresh.map((e) => e.uid));
    this.entries = [...this.entries.filter((e) => !uids.has(e.uid) && !replaces(e)), ...fresh];
    this.repair();
  }

  get(uid: string | null): Entry | undefined {
    return this.entries.find((e) => e.uid === uid);
  }

  /** The diff item of a live entry: node indexes of the current snapshots. */
  liveItem(uid: string | null): DiffItem | undefined {
    const e = this.get(uid) ?? this.parts.find((p) => p.uid === uid);
    if (e?.kind === "data") return e.live ? e.focus : undefined;
    return e && isElement(e) && e.live ? e.item : undefined;
  }

  select(uid: string | null) {
    this.selected = uid;
    const e = this.get(uid);
    this.pickedUnder = !!e && isUnder(e);
  }

  /** The selection is the screen's, not the person's: once its element grows from a value on screen, the value is in front. */
  led() {
    this.pickedUnder = false;
  }

  /**
   * Put an entry into the lens (only a live one goes in); it becomes the selection too. Wider than `hasLens`, which
   * is what the screen offers. A part of the open change is no item: nothing is selected with it.
   */
  openLens(uid: string | null): boolean {
    this.lens = uid && this.liveItem(uid) ? { kind: "item", uid } : null;
    if (uid) this.select(this.parts.some((p) => p.uid === uid) ? null : uid);
    return this.lens !== null;
  }

  /**
   * Put a group into the lens, shown by `shape`; `big` — its member shown large (the exemplar), which
   * becomes the selection; no member large (frames) — no item stands for the group: nothing is selected.
   */
  openGroupLens(key: string, shape: GroupLensShape, big: string | null) {
    const live = big && this.liveItem(big) ? big : null;
    this.lens = { kind: "group", key, shape, big: live };
    this.select(live);
  }

  /**
   * The member of the group in the lens shown large (a live one) — the person went into it, or back to the
   * exemplar; false — no group shown so, or not live.
   */
  pickMember(uid: string): boolean {
    const s = this.lens;
    if (s?.kind !== "group" || s.shape !== "exemplar" || !this.liveItem(uid)) return false;
    this.lens = { ...s, big: uid };
    this.select(uid);
    return true;
  }

  closeLens() {
    this.lens = null;
  }

  /** A new list on the screen of `app` (what it finds is that app's; null — not known). */
  clear(app: string | null) {
    this.app = app;
    this.entries = [];
    this.grew.clear();
    this.judged.clear();
    this.fading.clear();
    this.selected = null;
    this.lens = null;
  }

  /**
   * What on screen is still to be judged: the diff items whose numbers may grow from a data root (`values`, `valueItems`; null —
   * all was read, or waited for long enough) and those base's second open is to speak of (`look`). A live element entry of one,
   * or one whose element grew from a data item on another page, no root over it, waits as the data item to come (`checking`).
   * With nothing left to read the rest are items of their own (`judged`). True — an entry began or ended waiting, or changed
   * its root.
   */
  waitFor(values: ReadonlySet<string> | null, look: ReadonlySet<string> | null = null): boolean {
    const key = () =>
      JSON.stringify(this.entries.flatMap((e) => (isChecking(e) ? [e.uid, e.checking] : [])));
    const was = key();
    this.waiting = values || look ? new Set([...(values ?? []), ...(look ?? [])]) : null;
    if (!values)
      for (const e of this.entries)
        if (isElement(e) && e.live && !e.under && !look?.has(e.item.id)) this.judged.add(e.uid);
    this.repair();
    return key() !== was;
  }

  /**
   * The data items not on screen (of this app), and the one a waiting element most likely grows from: the one its
   * element (diff item) last grew from, here or on another page (`grew`); else the only one. None — a new one. A guess
   * until the requests are read: a wrong one leaves that item where it was, and the element joins anew.
   */
  private standFor(e: ElementEntry, away: ReadonlySet<string>): string | undefined {
    const before = this.grew.get(e.item.id);
    if (before && away.has(before)) return before;
    return away.size === 1 ? [...away][0] : undefined;
  }

  private repair() {
    for (const e of this.entries) if (isElement(e) && e.under) this.grew.set(e.item.id, e.under);
    const away = new Set(
      this.entries.flatMap((x) =>
        x.kind === "data" && !x.live && !x.gone && (!x.app || !this.app || x.app === this.app)
          ? [x.uid]
          : [],
      ),
    );
    // A number that may grow from a root, or an element that grew from one before (calc-input's removed rows).
    const waits = (e: ElementEntry) => {
      if (!this.waiting || !e.live || e.under || this.judged.has(e.uid)) return false;
      const before = this.grew.get(e.item.id);
      return this.waiting.has(e.item.id) || (!!before && away.has(before));
    };
    this.entries = this.entries.map((e) => {
      if (!isElement(e)) return e;
      // Not compared for a moment (`hold`): the page is the same, its numbers are still to be judged.
      if (e.checking && !e.live && !this.visit) return e;
      if (waits(e)) {
        const root = this.standFor(e, away);
        if (e.checking && e.checking.root === root) return e;
        return { ...e, checking: root ? { root } : {} };
      }
      if (!e.checking) return e;
      const { checking: _c, ...rest } = e;
      return rest;
    });
    if (!this.get(this.selected)) this.selected = null;
    this.lens = mapElement(this.lens, (uid) => (this.liveItem(uid) ? uid : null));
  }
}
