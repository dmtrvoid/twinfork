// The rows of the screen's list, top to bottom: the list's page groups with the review's tasks put in — a task stands in the group of
// its page and heads the entries of its link; an entry no task asked for stays a plain row; a task with nothing
// changed stands alone; a task whose page has no group on screen gets a group of its own. This is the one order
// of the screen: the panel draws it, item numbers (in the panel and on the site), the strip, the bar and J / K
// follow it. Only the screen's app's tasks (or those of no app) join.

import { isCriticalTest } from "../basetests/types.js";
import type { ReviewFile } from "../review/types.js";
import { AREA } from "../text/areas.js";
import type { Alone } from "./alone.js";
import { type EditIndex, type EditRow, editIndex, editRows, isWaiting } from "./edit-rows.js";
import {
  areaOf,
  type Entry,
  isChecking,
  isNoChange,
  type ListSection,
  listSections,
} from "./list.js";
import { bySection, type Section, sectionOf } from "./sections.js";
import { inStepTree, stepsAside, stepTrees } from "./step-cause.js";
import { ofApp, type TaskView } from "./tasks.js";
import type { WalkOnPage } from "./walk.js";

/**
 * A row of the list: a task (with «Task <n>», its place among the review's tasks, from 1), an edit of the branch with the
 * differences it was seen by inside, or an entry — under the task whose link it is (`under`, that task's uid) or on its own.
 */
export type Row =
  | { task: TaskView; n: number }
  | { edit: EditRow }
  | { entry: Entry; under?: string };

interface TaskBlock {
  view: TaskView;
  n: number;
  /** The entries of its link in this group, in list order. */
  children: Entry[];
}

export interface ListArea {
  area: string;
  /** Flat, top to bottom: the tasks in import order, each followed by its children; the area's other entries next. */
  rows: Row[];
}

export interface PageGroup {
  key: string;
  page: string;
  state: string | null;
  areas: ListArea[];
}

/**
 * The list's page sections with the tasks put in. A task's children are the entries of its link — only once it
 * is linked this round — taken from any section of its page; an entry two tasks asked for goes under the first.
 * The task stands in the area of its first child, else in the first area of its page, else in «Page».
 */
export function withTasks(
  pages: readonly ListSection[],
  tasks: readonly TaskView[],
  app: string | null,
): PageGroup[] {
  type Building = { area: string; tasks: TaskBlock[]; entries: Entry[] };
  type Group = Omit<PageGroup, "areas"> & { areas: Building[] };
  const groups: Group[] = pages.map((p) => ({
    key: p.key,
    page: p.page,
    state: p.state,
    areas: p.areas.map((a) => ({ area: a.area, tasks: [], entries: [...a.entries] })),
  }));
  const own: Group[] = [];
  const claimed = new Set<string>();
  tasks.forEach((view, k) => {
    if (!ofApp(view.task.page, app)) return;
    const path = view.task.page.path;
    const linked = new Set(view.check === "linked" ? (view.task.link?.entries ?? []) : []);
    const children: Entry[] = [];
    for (const g of groups) {
      if (g.page !== path) continue;
      for (const a of g.areas) {
        a.entries = a.entries.filter((e) => {
          if (!linked.has(e.uid) || claimed.has(e.uid)) return true;
          claimed.add(e.uid);
          children.push(e);
          return false;
        });
      }
    }
    let group =
      groups.find((g) => g.page === path && g.state === null) ??
      groups.find((g) => g.page === path) ??
      own.find((g) => g.page === path);
    if (!group) {
      group = { key: `task␟${path}`, page: path, state: null, areas: [] };
      own.push(group);
    }
    const first = children[0];
    const name = first ? areaOf(first) : (group.areas[0]?.area ?? AREA.page);
    let area = group.areas.find((a) => a.area === name);
    if (!area) {
      area = { area: name, tasks: [], entries: [] };
      // First in its group — after the area an agent's scenario that gave no change heads.
      group.areas.splice(group.areas[0]?.entries.some(isNoChange) ? 1 : 0, 0, area);
    }
    area.tasks.push({ view, n: k + 1, children });
  });
  // One flat order per area: what the panel draws, filters, counts and folds in one pass.
  return [...groups, ...own].map((g) => ({
    ...g,
    areas: g.areas.map((a) => ({
      area: a.area,
      rows: [
        // An agent's scenario that gave no change heads the list, above a task too.
        ...a.entries.filter(isNoChange).map((entry) => ({ entry })),
        ...a.tasks.flatMap((b): Row[] => [
          { task: b.view, n: b.n },
          ...b.children.map((entry) => ({ entry, under: b.view.uid })),
        ]),
        ...a.entries.filter((e) => !isNoChange(e)).map((entry) => ({ entry })),
      ],
    })),
  }));
}

/**
 * A row's section: a task and the entries under it — Elements, the person's own
 * requests at their elements; an entry — its own.
 */
export const rowSection = (r: Row): Section =>
  "entry" in r && !r.under ? sectionOf(r.entry) : "elements";

/**
 * The screen's rows top to bottom: by section (Behaviour, Elements, Layout), inside each the groups'
 * areas as before — tasks, each with its children, then the rest — then the entries no page shows. A step done in one
 * version that stands under its element is no row: its element's card says it.
 */
export function screenRows(
  entries: readonly Entry[],
  tasks: readonly TaskView[] = [],
  app: string | null = null,
  edits: EditsOnScreen | null = null,
): Row[] {
  if (edits) return rowsOfEdits(entries, tasks, app, edits);
  const { pages, offPage } = listSections(stepsAside(entries).entries);
  const rows = withTasks(pages, tasks, app).flatMap((g) => g.areas.flatMap((a) => a.rows));
  // The backend's items and the schema (no page of their own) stand in Behaviour.
  return afterTheirStep(
    bySection([...rows, ...offPage.map((entry) => ({ entry }))], rowSection),
    entries,
  );
}

/** The edits of the review, the page on screen, and the way the person came to it. */
export interface EditsOnScreen {
  index: EditIndex;
  path: string;
  walk?: WalkOnPage;
  /** The edits the page shows with nothing in base to compare (alone.ts). */
  alone?: Alone;
  /** The edit the app's buttons led to, the page still there (`SessionState.landed`). */
  landed?: string | null;
}

/**
 * The rows of a review made of edits: the tasks, the edits the page on screen shows, the other edits — then what is no
 * edit's: the steps of the person's with their consequences, a difference no edit explains. A difference of an edit has no
 * row: it stands in its edit's card.
 */
function rowsOfEdits(
  entries: readonly Entry[],
  tasks: readonly TaskView[],
  app: string | null,
  { index, path, walk, alone, landed }: EditsOnScreen,
): Row[] {
  const { here, next } = editRows(entries, index, path, walk, alone, landed);
  return [
    ...tasks.flatMap((task, k): Row[] => (ofApp(task.task.page, app) ? [{ task, n: k + 1 }] : [])),
    ...[...here, ...next].map((edit): Row => ({ edit })),
    ...screenRows(entries.filter((e) => isOwn(e, index))),
  ];
}

/**
 * An entry that stands on its own in a review made of edits. A test of base is the branch's tests' word: an item only when it
 * is critical, else a line beside them. A scenario that gave nothing is said in its edit's card or among the scenarios.
 */
export const isOwn = (e: Entry, index: EditIndex): boolean =>
  ![index.of, index.itself, index.under].some((s) => s.has(e.uid)) &&
  !isWaiting(e, index) &&
  !isNoChange(e) &&
  (e.kind !== "test" || isCriticalTest(e));

/**
 * A step's consequences (`stepTrees`) right under their step, in the order they had — its card draws them as
 * its tree, the numbers follow.
 */
function afterTheirStep(rows: readonly Row[], entries: readonly Entry[]): Row[] {
  const tree = stepTrees(entries);
  if (!tree.size) return [...rows];
  const byUid = new Map(rows.flatMap((r) => ("entry" in r ? [[r.entry.uid, r] as const] : [])));
  return rows.flatMap((r): Row[] => {
    if (!("entry" in r)) return [r];
    if (inStepTree(r.entry, entries)) return [];
    return [r, ...(tree.get(r.entry.uid) ?? []).flatMap((c) => byUid.get(c.uid) ?? [])];
  });
}

/**
 * The rows a filter shows: an entry when it passes; a task when it passes or one of its children does (its
 * children — those that pass).
 */
export function shownRows(
  rows: readonly Row[],
  entry: (e: Entry) => boolean,
  task: (v: TaskView) => boolean,
): Row[] {
  const heads = new Set(
    rows.flatMap((r) => ("entry" in r && r.under && entry(r.entry) ? [r.under] : [])),
  );
  return rows.filter((r) =>
    "task" in r ? heads.has(r.task.uid) || task(r.task) : "edit" in r || entry(r.entry),
  );
}

/**
 * The tasks the screen does not show — those of another app (`ofApp`, the one rule of what is on this screen) — by app, in the order first met. The review counts them; the panel says them in a line
 * with a switch.
 */
export function tasksElsewhere(
  tasks: readonly TaskView[],
  app: string | null,
): Array<{ app: string; uids: string[] }> {
  const by = new Map<string, string[]>();
  for (const v of tasks) {
    const other = v.task.page.app;
    if (other === null || ofApp(v.task.page, app)) continue;
    by.set(other, [...(by.get(other) ?? []), v.uid]);
  }
  return [...by].map(([name, uids]) => ({ app: name, uids }));
}

/** The entries in the screen's order, numbered from 1 — the item numbers of the panel and the site. */
export const screenEntries = (
  entries: readonly Entry[],
  tasks: readonly TaskView[] = [],
  app: string | null = null,
): Entry[] => screenRows(entries, tasks, app).flatMap((r) => ("entry" in r ? [r.entry] : []));

/** The entries the page draws with a number, in the rows' order: those on their own and those inside an edit. */
export const numberedIn = (rows: readonly Row[]): Entry[] => [
  ...new Set(
    rows.flatMap((r) =>
      "entry" in r
        ? [r.entry]
        : "edit" in r
          ? r.edit.evidence.filter((e) => !("under" in e && e.under) && !isChecking(e))
          : [],
    ),
  ),
];

/**
 * The number every row and every difference inside one carries, on the panel and on the page: an edit's own, the same for
 * all it was seen by; after the edits the entries on their own go on.
 */
export function numbersOf(rows: readonly Row[]): Map<string, number> {
  const out = new Map<string, number>();
  const edits = rows.flatMap((r) => ("edit" in r ? [r.edit] : []));
  for (const r of edits) {
    out.set(r.uid, r.n);
    // Of two edits with one difference the surer one says its number.
    for (const e of r.evidence) if (!out.has(e.uid) || !r.maybe.has(e.uid)) out.set(e.uid, r.n);
  }
  let n = edits.length;
  for (const r of rows) if ("entry" in r) out.set(r.entry.uid, ++n);
  return out;
}

/**
 * The number a waiting element (`checking`) carries — the row of the data item it
 * stands under in `order`, else the row of the first waiting element. Undefined — that row is not in `order`: the
 * mark has no number then (never a «0»).
 */
export function waitingRow(
  order: readonly Entry[],
  e: Entry & { checking: { root?: string } },
): number | undefined {
  const root = e.checking.root;
  const at = order.findIndex((x) => (root ? x.uid === root : isChecking(x)));
  return at < 0 ? undefined : at + 1;
}

/** The uid of a row: the task's or the entry's. */
export const rowUid = (r: Row): string =>
  "task" in r ? r.task.uid : "edit" in r ? r.edit.uid : r.entry.uid;

/**
 * What is selected on the screen: an entry, a task or an edit — one field, so no two are selected at once. `uid` is what the
 * person's words go to; an edit is looked at by one of its differences (`entry`), when it has any.
 */
export type Selection =
  | { kind: "entry" | "task"; uid: string }
  | { kind: "edit"; uid: string; entry?: string };

/** The selection of an edit, seen by this difference of it. */
export const asEdit = (uid: string, entry?: string | null): Selection => ({
  kind: "edit",
  uid,
  ...(entry ? { entry } : {}),
});

/** Two selections are one: the same item, looked at by the same difference. */
export const sameSelection = (a: Selection | null, b: Selection | null): boolean =>
  a?.kind === b?.kind && a?.uid === b?.uid && pickedEntry(a) === pickedEntry(b);

/**
 * The selection of `entry` in a review made of edits: the edit it comes from — of several, the one the person `chose` —
 * looked at by it; one that stands on its own — itself.
 */
export function selectionOf(
  entry: string,
  index: EditIndex | null,
  chose: string | null = null,
): Selection {
  const of = index?.of.get(entry) ?? [];
  const edit = chose && of.includes(chose) ? chose : of[0];
  return edit === undefined ? { kind: "entry", uid: entry } : asEdit(edit, entry);
}

/**
 * Whom the person's word on `uid` goes to: a difference has none of its own — its edit does, of several the one chosen. Every
 * input that writes asks it (the lens, the page's keys, a card), so none writes to what is not an item.
 */
export const wordsGoTo = (
  review: Pick<ReviewFile, "items" | "rounds"> | undefined,
  selection: Selection | null,
  uid: string,
): string =>
  selectionOf(
    uid,
    review ? editIndex(review.items, review.rounds.at(-1)?.n ?? 0) : null,
    pickedEdit(selection),
  ).uid;

/** The selection of an entry; none — null. */
export const asEntry = (uid: string | null | undefined): Selection | null =>
  uid ? { kind: "entry", uid } : null;

/** The selection of a task; none — null. */
export const asTask = (uid: string | null | undefined): Selection | null =>
  uid ? { kind: "task", uid } : null;

/** The selected entry's uid, or the difference the selected edit is seen by; null — none (or a task is selected). */
export const pickedEntry = (s: Selection | null): string | null =>
  s?.kind === "entry" ? s.uid : s?.kind === "edit" ? (s.entry ?? null) : null;

/** The selected edit's uid; null — none. */
export const pickedEdit = (s: Selection | null): string | null =>
  s?.kind === "edit" ? s.uid : null;

/** The selected task's uid; null — none (or an entry is selected). */
export const pickedTask = (s: Selection | null): string | null =>
  s?.kind === "task" ? s.uid : null;

/** The selection a row makes. */
export const rowSelection = (r: Row): Selection => ({ kind: rowKind(r), uid: rowUid(r) });

const rowKind = (r: Row): Selection["kind"] =>
  "task" in r ? "task" : "edit" in r ? "edit" : "entry";

/** The row is the selected one. */
export const isPicked = (r: Row, s: Selection | null): boolean =>
  !!s && rowKind(r) === s.kind && rowUid(r) === s.uid;

/** Where the selection stands among the rows; -1 — nothing selected (or not a row). */
export const rowAt = (rows: readonly Row[], s: Selection | null): number =>
  rows.findIndex((r) => isPicked(r, s));
