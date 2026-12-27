// The items of the panel as cards: page (and state) groups by area, each with a chevron; a task's card
// holds the changes found at its element on the sunk level; each item numbered as on the page. Notes of the list — no
// box, a line under them — over and under the items. A review made of the branch's edits lists them (EditList.tsx), those that do not
// differ and those that cannot be shown in two blocks under the cards (EditBlocks.tsx); a file is no
// card of its own — what holds the merge is an edit. The pages nobody opened, the basket and «Scenarios» close the list. The list only assembles: a card is ItemCard.tsx, the
// rows and numbers are the panel's (rows.tsx). The cards are keyed by the item's uid, not by a page's address.
import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FoldChevron } from "@/components/work";
import { cn } from "@/lib/utils";
import { type Group, groupTitle, largestFirst } from "../../../../compare/groups.js";
import type { PointedGroup } from "../../../../compare/highlight.js";
import { type Entry, isStateLine } from "../../../../compare/list.js";
import {
  pickedEdit,
  pickedEntry,
  pickedTask,
  type Row,
  rowSection,
  rowUid,
  shownRows,
} from "../../../../compare/rows.js";
import { groupSection, SECTIONS, type Section } from "../../../../compare/sections.js";
import { inStepTree, outcomeStep, stepTrees } from "../../../../compare/step-cause.js";
import type { TaskView } from "../../../../compare/tasks.js";
import { fileWait } from "../../../../review/counting.js";
import { CHECKING_WORDS } from "../../../../text/data-words.js";
import { GROUP, LIST_WORDS, SECTION_WORDS } from "../../../../text/group-words.js";
import { notDrawnList } from "../../../../text/not-drawn-words.js";
import { FIX_ROUND, QUIET } from "../../../../text/review-words.js";
import { useCompare } from "../model";
import { useNothingChanged } from "../NothingChanged";
import {
  type ItemFilter,
  markIn,
  matchesMark,
  openIn,
  useCount,
  useFixTurn,
  useReviewView,
  useUnviewedRoutes,
} from "../review/state";
import { AgentWay } from "../scenarios/AgentWay";
import { ScenariosSection } from "../scenarios/ScenariosPanel";
import { useWalking } from "../scenarios/useAgentAutoplay";
import { foundInList, listSays } from "../screenSays";
import { Basket } from "./Basket";
import { BranchNotes } from "./BranchNotes";
import { CommentedFiles, useCommentedFiles } from "./CommentedFiles";
import {
  clickGroup,
  type DecisionRow,
  pickMember,
  pointedGroupKey,
  toggleOpen,
  useDecide,
  useDecisionOrder,
  useFollowSelection,
  useTellPointed,
} from "./decide";
import { EarlierItem, EarlierStates } from "./Earlier";
import { EditBlocks } from "./EditBlocks";
import { EditList } from "./EditList";
import { blocksIn } from "./edit-blocks";
import { GroupBar } from "./GroupBar";
import { HiddenTestOnly } from "./HiddenTestOnly";
import { useHoldPlace } from "./hold-place";
import { EntryCard } from "./ItemCard";
import { JustAccepted } from "./JustAccepted";
import { lastTaken } from "./just-accepted";
import { NoisyRow } from "./NoisyFields";
import {
  ApiElsewhereCard,
  DivergedCard,
  ElsewhereTasks,
  HeldRow,
  PartLines,
  PausedRow,
  SheetsHeldCard,
  StateLines,
  TooLargeRow,
  UncomparedRow,
  UnmeasuredRow,
} from "./Notes";
import { PageNoiseBlock } from "./PageNoise";
import { Filter } from "./PanelHead";
import { Reasons } from "./Reasons";
import { ReviewGone } from "./ReviewGone";
import { RoundList } from "./RoundList";
import type { CardMode } from "./RowParts";
import { useReasonsOn } from "./reason-mode";
import { usePanelRows } from "./rows";
import { StepCard } from "./StepCard";
import { TaskEdits } from "./TaskEdits";
import { TaskRow } from "./TaskRow";
import { TestsSection, testsInOrder } from "./TestsSection";
import { UnviewedRoutes } from "./UnviewedRoutes";

/** A group of this many items or fewer folds into «Small groups». */
const SMALL_GROUP = 2;

/** Groups with more items than this start folded. */
const FOLD_OVER = 5;

/** One block of an area: a task with the changes under it, or an item of its own. */
type Block = { task: Extract<Row, { task: TaskView }>; under: Entry[] } | { entry: Entry };

/** The rows of an area as blocks: the rows under a task (`under`) go into its card. */
function blocksOf(rows: readonly Row[]): Block[] {
  const out: Block[] = [];
  for (const r of rows) {
    if ("task" in r) {
      out.push({ task: r, under: [] });
      continue;
    }
    // An edit has no block here: its card is drawn by the list of edits.
    if ("edit" in r) continue;
    const last = out.at(-1);
    if (r.under && last && "task" in last && last.task.task.uid === r.under)
      last.under.push(r.entry);
    else out.push({ entry: r.entry });
  }
  return out;
}

export function ItemList({
  filter,
  onFilter,
  mode = "inline",
  className,
}: {
  filter: ItemFilter;
  /** The chips of Twinfork's own list, when the branch is told as changes: they stand in its fold, not in the head. */
  onFilter?: (f: ItemFilter) => void;
  /** `inline` — the selected item opens in its card; `list` — the bottom panel shows it aside (`SelectedCard`). */
  mode?: Exclude<CardMode, "aside">;
  className?: string;
}) {
  const { state, actions } = useCompare();
  const { entries } = state;
  const selected = pickedEntry(state.selection);
  const view = useReviewView();
  const fixTurn = useFixTurn();
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  // A branch told as reasons: they are what the person decides; the list's own rows are a check under them.
  const reasonsOn = useReasonsOn();
  const { told, listed: inList } = useCount();
  const [ownList, setOwnList] = useState(false);
  const scroller = useRef<HTMLDivElement | null>(null);
  const place = useHoldPlace();
  const { bind } = place;
  const bindList = useCallback(
    (node: HTMLDivElement | null) => {
      scroller.current = node;
      bind(node);
    },
    [bind],
  );
  // The review's tasks in their page groups, heading the entries at their elements.
  const { pages, offPage, lines, earlier, groups, groupOf, edits } = usePanelRows();
  const commentedFiles = useCommentedFiles();
  const { chosen, open: unfolded } = useDecide();
  const [smallOpen, setSmallOpen] = useState(false);

  // Keep the selected item in view when J / K or the page walks past the visible part.
  useEffect(() => {
    if (!selected) return;
    scroller.current
      ?.querySelector(`[data-testid="item:${CSS.escape(selected)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  // An edit the page came to show moves up, to «On this page»: its card stays before the person.
  const edit = pickedEdit(state.selection);
  const onPage = !!edit && !!edits?.here.some((r) => r.uid === edit);
  useEffect(() => {
    if (!edit || !onPage) return;
    scroller.current
      ?.querySelector(`[data-testid="item:${CSS.escape(edit)}"]`)
      ?.scrollIntoView({ block: "center" });
  }, [edit, onPage]);
  // A row of a block taken in hand, or a card that became one under the person's hand — looked for everywhere and not found.
  const blocks = useMemo(() => blocksIn(view, filter), [view, filter]);
  const inBlock = !!edit && blocks.ids.has(edit);
  useEffect(() => {
    if (!edit || !inBlock) return;
    scroller.current
      ?.querySelector(`[data-pile-row="${CSS.escape(edit)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [edit, inBlock]);

  // The round, so an item accepted earlier and not seen now says «to recheck».
  // «Decide»: a group is one card with its open members inside; its members are
  // no rows of their own there. A group with nothing left to accept leaves «Decide», as an accepted item does.
  const decide = filter === "unseen";
  // A consequence in a step's tree (`stepTrees`) is drawn in its step's card, not as a row of its own; a
  // step decided «✓ Intended» stays while its tree has something the tab lists — as «Decide» keeps a group with open members.
  const trees = stepTrees(entries);
  const listedTree = (uid: string) =>
    (trees.get(uid) ?? []).flatMap((c) =>
      matchesMark(filter, markIn(view, c.uid)) ? [c.uid] : [],
    );
  const listed = (e: Entry) =>
    (matchesMark(filter, markIn(view, e.uid)) || listedTree(e.uid).length > 0) &&
    !(decide && groupOf.has(e.uid)) &&
    !inStepTree(e, entries);
  // «Decide» puts the agent's fixes to check first, in a section of their own — not in their
  // causes'. Which items — the end of the turn's own list (`fixTurnOf`), the one the line over the list counts.
  const fixedIds = new Set(decide ? (fixTurn?.ids ?? []) : []);
  const matches = (e: Entry) => listed(e) && !fixedIds.has(e.uid);
  const fixes = [
    ...pages.flatMap((p) => p.areas.flatMap((a) => a.rows)),
    ...offPage.map((entry) => ({ entry })),
  ].flatMap((r) => ("entry" in r && fixedIds.has(r.entry.uid) && listed(r.entry) ? [r.entry] : []));
  const openOf = (uids: readonly string[]) => openIn(view, uids);
  // Largest first (decide-v3, 4): the group of most items is the one decision that clears most of the list; groups of two
  // fold into one line under them.
  const shownGroups = largestFirst(
    decide ? groups.filter((g) => openOf(g.members).length > 0) : groups,
  );
  const bigGroups = shownGroups.filter((g) => g.members.length > SMALL_GROUP);
  const smallGroups = shownGroups.filter((g) => g.members.length <= SMALL_GROUP);
  const byUid = useMemo(() => new Map(entries.map((e) => [e.uid, e])), [entries]);
  // «Just accepted»: the newest accepts on top of «Decide», each to take back; a group's members — its one row.
  const taken = useMemo(
    () => (decide ? lastTaken(view, byUid, groupOf, undefined, edits?.index) : []),
    [decide, view, byUid, groupOf, edits],
  );
  // One subject on the page — the selected
  // item, else the chosen group, else the card under the pointer. A card under the pointer is no subject while something
  // is chosen or selected: the page does not flicker as the pointer walks the list. A chosen group is brought on screen.
  const [hovered, setHovered] = useState<string | null>(null);
  const pointedKey = pointedGroupKey(selected, chosen, hovered);
  const pointedGroup = groups.find((g) => g.key === pointedKey);
  const pointedChosen = !!pointedKey && chosen === pointedKey;
  const pointed = useMemo(
    (): PointedGroup | null =>
      pointedGroup
        ? {
            uids: pointedGroup.members,
            label: groupTitle(pointedGroup, entries),
            chosen: pointedChosen,
          }
        : null,
    [pointedGroup, pointedChosen, entries],
  );
  useTellPointed(pointed, actions);
  // Another item selected after a group was chosen ends the choice (decide.ts).
  useFollowSelection(selected, state);
  // The decisions «Decide» shows, in its order, for J / K and A (decide.ts); none — not «Decide».
  // The list by causes — each section its groups, then its rows (src/compare/sections.ts).
  const singles = decide
    ? pages.flatMap((sec) =>
        sec.areas.flatMap((a) =>
          a.rows.flatMap((r) =>
            "entry" in r && matches(r.entry) ? [{ uid: r.entry.uid, section: rowSection(r) }] : [],
          ),
        ),
      )
    : [];
  const sectionOfGroup = (g: Group) => groupSection(g, byUid);
  // The backend's items and the schema stand in Behaviour, after its page rows.
  const offShown = offPage.filter(matches);
  // The tests of base have a section of their own, after Behaviour — the critical first.
  const tests = testsInOrder(offShown);
  const backend = offShown.filter((e) => e.kind !== "test");
  const offIn = (section: string): Entry[] =>
    section === "behaviour" ? backend : section === "tests" ? tests : [];
  const sections = SECTIONS.map((section) => ({
    section,
    big: bigGroups.filter((g) => sectionOfGroup(g) === section),
    small: smallGroups.filter((g) => sectionOfGroup(g) === section),
    singles: [
      ...singles.filter((x) => x.section === section).map((x) => x.uid),
      ...(decide ? offIn(section).map((e) => e.uid) : []),
    ],
    backend: offIn(section),
  }));
  const order: DecisionRow[] = decide
    ? sections.flatMap(({ big, small, singles: own }) => [
        ...[...big, ...small].map(
          (g): DecisionRow => ({
            kind: "group",
            key: g.key,
            members: g.members,
            open: openOf(g.members),
            // An unfolded card draws its open members under it — J goes into them (decide.ts).
            shown:
              unfolded[g.key] && (big.includes(g) || smallOpen || chosen === g.key)
                ? openOf(g.members)
                : [],
          }),
        ),
        ...own.map((uid): DecisionRow => {
          // A step decided «✓ Intended» — J goes into its tree, the consequences the tab lists.
          const tree = listedTree(uid);
          return tree.length ? { kind: "entry", uid, members: tree } : { kind: "entry", uid };
        }),
      ])
    : [];
  // A list of the branch's edits: what this page shows, the rest, then a difference none of them explains.
  // What stands in a block has no card, wherever it would be listed.
  const inTab = (uid: string) => !blocks.ids.has(uid) && matchesMark(filter, markIn(view, uid));
  const editsIn = edits && {
    here: edits.here.filter((r) => inTab(r.uid) && !fixedIds.has(r.uid)),
    next: edits.next.filter((r) => inTab(r.uid) && !fixedIds.has(r.uid)),
    fixed: [...edits.here, ...edits.next].filter(
      (r) => fixedIds.has(r.uid) && !blocks.ids.has(r.uid),
    ),
    loose: edits.loose.filter((e) => inTab(e.uid)),
  };
  const editStops: DecisionRow[] = editsIn
    ? [
        ...[...editsIn.fixed, ...editsIn.here, ...editsIn.next, ...editsIn.loose].map((r) => r.uid),
        ...[...blocks.same, ...blocks.reads].map((r) => r.id),
      ].map((uid) => ({ kind: "entry", uid }))
    : [];
  order.unshift(...editStops);
  // The agent's fixes first, as the list draws them.
  order.unshift(...fixes.map((e): DecisionRow => ({ kind: "entry", uid: e.uid })));
  const card = (g: Group) => {
    const cards = openOf(g.members).flatMap((uid) => {
      const e = byUid.get(uid);
      if (!e) return [];
      // A member of a state the person left has no row: its card is the one «Earlier states» draws.
      return e.left
        ? [
            <li key={uid}>
              <EarlierItem entry={e} place={e.state} />
            </li>,
          ]
        : [<EntryCard key={uid} entry={e} mode={mode} />];
    });
    return (
      <GroupBar
        key={g.key}
        group={g}
        entries={entries}
        members={decide ? cards : undefined}
        open={!!unfolded[g.key]}
        onToggle={() => toggleOpen(g.key)}
        onPoint={(on) => setHovered(on ? g.key : (k) => (k === g.key ? null : k))}
        chosen={chosen === g.key}
        onChoose={() => clickGroup(g.key, state, actions)}
        // The card is not unfolded by a chip: the chip shows the member selected, the canvas its card.
        onChip={(uid) => pickMember(g.key, uid, state, actions)}
        onChipPoint={(uid) => actions.pointMember(uid)}
      />
    );
  };
  const task = pickedTask(state.selection);
  // What the empty list says — the same reading the banners take (listSays).
  const says = listSays(state);
  const same = useNothingChanged();
  const walking = useWalking();
  const unviewed = useUnviewedRoutes().length;
  const { hint } = says;
  const found = foundInList(
    state.path,
    [...offPage, ...(edits?.loose ?? [])],
    edits?.here,
    edits?.next,
  );
  const line = says.line === "match" && found === "here" ? null : says.line;
  // While the list waits — a version catching up,
  // a version silent — its items are dimmed.
  const waits = !!says.stopped;

  // The edits at a task's element: what the branch did about it, each a row of its own in the list.
  const editsAt = (t: TaskView) => {
    const linked = new Set(t.check === "linked" ? (t.task.link?.entries ?? []) : []);
    return [...(edits?.here ?? []), ...(edits?.next ?? [])].filter((r) =>
      r.evidence.some((e) => linked.has(e.uid)),
    );
  };
  const block = (b: Block) =>
    "task" in b ? (
      <TaskRow
        key={b.task.task.uid}
        view={b.task.task}
        n={b.task.n}
        mark={markIn(view, b.task.task.uid)}
        selected={b.task.task.uid === task}
        mode={mode}
        inner={b.under.some((e) => e.uid === selected)}
        review={!!view}
      >
        {editsAt(b.task.task).length > 0 && <TaskEdits rows={editsAt(b.task.task)} />}
        {b.under.length > 0 &&
          b.under.map((e) => (
            <EntryCard key={e.uid} entry={e} mode={mode} under={b.task.task.uid} />
          ))}
      </TaskRow>
    ) : outcomeStep(b.entry) ? (
      // A step of another outcome — its card and its tree of consequences.
      <StepCard key={b.entry.uid} entry={b.entry} mode={mode} />
    ) : (
      <EntryCard key={b.entry.uid} entry={b.entry} mode={mode} />
    );

  // A section's rows in the list's page groups and areas (src/compare/sections.ts). A task shows while it
  // or one of its children passes the filter; its children — those that pass.
  const pagesIn = (section: Section) =>
    pages
      .map((sec) => ({
        sec,
        areas: sec.areas
          .map((g) => ({
            area: g.area,
            rows: shownRows(g.rows, matches, (t) =>
              matchesMark(filter, markIn(view, t.uid)),
            ).filter((r) => rowSection(r) === section),
          }))
          .filter((g) => g.rows.length),
      }))
      .filter((p) => p.areas.length);
  const drawPages = (here: ReturnType<typeof pagesIn>, section: Section) =>
    here.map(({ sec, areas }) => {
      return (
        <section key={sec.key} data-page={sec.page}>
          {sec.state && (
            // A page in a state — its path, the state on a line of
            // its own under it, then its areas; without one each area says «path · area».
            <div className="px-1 pt-2 text-caption text-muted-foreground">
              <span className="block truncate font-mono" title={sec.page}>
                {sec.page}
              </span>
              <span className="mt-0.5 inline-block max-w-full truncate rounded-sm bg-sunk px-1.25 text-foreground">
                {sec.state}
              </span>
            </div>
          )}
          {areas.map(({ area, rows }) => {
            const fold = `${section}|${sec.key}|${area}`;
            const count = rows.length;
            // An area with a task does not fold by itself — the person's own requests stay in sight.
            const long = filter === "all" && count > FOLD_OVER && !rows.some((r) => "task" in r);
            const isFolded =
              !rows.some((r) => "entry" in r && r.entry.uid === selected) && (folded[fold] ?? long);
            return (
              <div key={fold}>
                <div className="flex items-center gap-1 px-1 pt-2 pb-1 text-caption text-muted-foreground">
                  <FoldChevron
                    edge="section"
                    folded={isFolded}
                    label={`${isFolded ? "Expand" : "Collapse"} ${area}`}
                    onToggle={() => setFolded({ ...folded, [fold]: !isFolded })}
                  />
                  {/* One group: its page heads the area (the page on screen's path). */}
                  <span className="flex min-w-0 flex-1 items-center gap-1">
                    {!sec.state && (
                      <>
                        <span className="min-w-0 truncate font-mono" title={sec.page}>
                          {sec.page}
                        </span>
                        <span aria-hidden>·</span>
                      </>
                    )}
                    <span className="shrink-0">{area}</span>
                  </span>
                  <span className="tabular-nums">{count}</span>
                </div>
                {!isFolded && (
                  <ul className="m-0 flex list-none flex-col gap-1.25 p-0">
                    {blocksOf(rows).map(block)}
                  </ul>
                )}
              </div>
            );
          })}
        </section>
      );
    });

  // J / K, the arrows, Shift+↓ / ↑ walk the list the person sees: «Decide» — its decisions
  // (`order`); «Round N» — its own sections (RoundList.tsx tells them); any other tab but «All» — the rows it draws, in the
  // order it draws them, so the item the keys land on has a row here. «All» walks the screen's rows (`CompareActions.next`).
  const stop = (r: Row): DecisionRow =>
    "task" in r ? { kind: "task", uid: r.task.uid } : { kind: "entry", uid: rowUid(r) };
  const walked: DecisionRow[] | null =
    filter === "round"
      ? null
      : decide
        ? order
        : filter === "all"
          ? []
          : [
              ...editStops,
              ...sections.flatMap(({ section, backend: off }) => [
                ...pagesIn(section).flatMap((p) => p.areas.flatMap((a) => a.rows.map(stop))),
                ...off.map((e): DecisionRow => ({ kind: "entry", uid: e.uid })),
              ]),
            ];
  useDecisionOrder(walked, false, filter !== "all");

  // The «Round N» tab — what the round brought, in its own sections (RoundList.tsx), and nothing else of the list.
  if (filter === "round" && !reasonsOn)
    return (
      <div
        ref={bindList}
        className={cn("min-h-0 overflow-y-auto px-1.5 pt-0.5 pb-1.5", className)}
        data-list
      >
        <ReviewGone />
        <PausedRow />
        <RoundList mode={mode} />
      </div>
    );
  return (
    <div
      ref={bindList}
      className={cn("min-h-0 overflow-y-auto px-1.5 pt-0.5 pb-1.5", className)}
      data-list
    >
      {/* The rows here are the list's items. In reasons mode those are folded under the changes, and what moves there is the
          open card growing — nothing new came over the top. */}
      {place.above && !reasonsOn && (
        // Takes no room (`h-0`): a line that pushed the rows would be the shift it tells about.
        <div className="sticky top-0 z-10 h-0">
          <button
            type="button"
            data-testid="new-above"
            onClick={place.top}
            className="absolute inset-x-0 top-0 rounded-md border bg-background px-2 py-1 text-left text-ui text-muted-foreground shadow-sm hover:text-foreground"
          >
            {LIST_WORDS.newAbove}
          </button>
        </div>
      )}
      <ReviewGone />
      <SheetsHeldCard />
      <Reasons />
      {/* In reasons mode the comments on a reason are comments on the whole branch: they stay in sight, not folded. */}
      {reasonsOn && <BranchNotes />}
      {reasonsOn && (
        <button
          type="button"
          data-own-list
          onClick={() => setOwnList(!ownList)}
          className="flex w-full items-center gap-1 px-1 pt-3 text-caption text-muted-foreground uppercase hover:text-foreground"
        >
          {ownList ? "▾" : "▸"} Twinfork's own list — a check
          {inList > 0 && ` · ${inList}`}
        </button>
      )}
      {told && (!reasonsOn || ownList) && onFilter && (
        <>
          <Filter className="mt-1.5 px-1" value={filter} onChange={onFilter} />
          <PartLines className="mt-1.5 px-1" />
        </>
      )}
      {reasonsOn && ownList && filter === "round" && (
        <>
          <PausedRow />
          <RoundList mode={mode} />
        </>
      )}
      {(!reasonsOn || (ownList && filter !== "round")) && (
        <>
          {/* The agent's scenario walked on opening: items are still coming. */}
          <AgentWay />
          <PausedRow />
          <DivergedCard />
          <HeldRow />
          <UnmeasuredRow />
          <TooLargeRow />
          <ApiElsewhereCard />
          {line === "reading" && (
            // Until the page's requests are read, its data items may still come — said by the
            // empty list only; with something on screen the data item to come has its own row (`CheckingRow`).
            <p
              data-requests="reading"
              className="flex items-center gap-2 px-1 py-2.5 text-ui text-muted-foreground"
            >
              <Loader2 className="size-3.25 animate-spin" />
              {CHECKING_WORDS}
            </p>
          )}
          {line === "hidden" && hint && (
            // The banner says why the
            // page is not shown; the list says it too, so an empty panel is not read as «no changes».
            <p
              data-testid="login-hidden"
              className="px-1 pt-2.5 pb-2 text-meta text-muted-foreground"
            >
              <span className="block font-medium text-foreground">
                Logged in, this page is not shown
              </span>
              <span className="mt-0.75 block">
                Nothing to compare here: the app{" "}
                {hint.why === "redirect" ? (
                  <>
                    takes a logged-in user to{" "}
                    <code className="font-mono text-caption">{hint.to}</code>
                  </>
                ) : (
                  "shows a logged-in user a placeholder"
                )}
                , not the branch's page.
              </span>
            </p>
          )}
          {state.diff.state === "both-error" && !says.stopped && (
            <p
              data-both-error={state.diff.errorStatus}
              className="px-1 py-2.5 text-ui text-muted-foreground"
            >
              {QUIET.bothError(state.diff.errorStatus ?? 0)}
            </p>
          )}
          {state.diff.state !== "both-error" && state.diff.errorStatus && !says.stopped && (
            <p
              data-drew-despite={state.diff.errorStatus}
              className="px-1 py-2.5 text-ui text-muted-foreground"
            >
              {QUIET.drewDespite(state.diff.errorStatus)}
            </p>
          )}
          {state.diff.state === "not-drawn" && state.diff.notDrawn && !says.stopped && (
            <p data-not-drawn-list className="px-1 py-2.5 text-ui text-muted-foreground">
              {notDrawnList(state.diff.notDrawn)}
            </p>
          )}
          {/* While the agent's scenario walks, «nothing differs» would be said of a page the screen is leaving. */}
          {line === "match" && !walking && !(edits && same) && (
            <p
              className="px-1 py-2.5 text-ui text-muted-foreground"
              data-diverged={state.diverged ? true : undefined}
            >
              {/* Two different states on screen — «no difference» would claim a comparison. */}
              {state.diverged
                ? QUIET.diverged
                : pages.length || earlier.length || found
                  ? QUIET.noDifferenceHere
                  : unviewed
                    ? QUIET.noDifferenceYet(state.path, unviewed)
                    : state.branchmap?.files.some((f) => fileWait(f.at) === "after-action")
                      ? QUIET.noDifferenceOpened
                      : QUIET.noDifference}
            </p>
          )}
          <JustAccepted rows={taken} entries={entries} />
          {fixes.length > 0 && (
            <section data-section="fixes">
              <div className="px-1 pt-2.5 text-caption text-muted-foreground uppercase">
                {SECTION_WORDS.head(FIX_ROUND.section, fixes.length)}
              </div>
              <ul
                className={cn(
                  "m-0 flex list-none flex-col gap-1.25 p-0 pt-1.5",
                  waits && "opacity-50",
                )}
              >
                {fixes.map((e) => (
                  <EntryCard key={e.uid} entry={e} mode={mode} />
                ))}
              </ul>
            </section>
          )}
          {editsIn && edits && (
            <EditList
              fixed={editsIn.fixed}
              here={editsIn.here}
              same={same && filter !== "remarks"}
              now={editsIn.next.find(
                (r) => r.uid === state.walk.on.came && r.uid === pickedEdit(state.selection),
              )}
              next={editsIn.next}
              loose={editsIn.loose}
              waiting={edits.waiting}
              mode={mode}
              faint={waits}
            />
          )}
          {edits && (blocks.same.length > 0 || blocks.reads.length > 0) && (
            <EditBlocks blocks={blocks} rows={[...edits.here, ...edits.next]} mode={mode} />
          )}
          {sections.map(({ section, big, small, singles: own, backend: off }) => {
            if (section === "tests")
              return <TestsSection key={section} entries={tests} mode={mode} faint={waits} />;
            const here = pagesIn(section);
            const groupsHere = big.length + small.length;
            if (!groupsHere && !here.length && !off.length) return null;
            const rows =
              off.length +
              here.reduce(
                (n, p) =>
                  n + p.areas.reduce((m, a) => m + a.rows.filter((r) => "entry" in r).length, 0),
                0,
              );
            return (
              // The decisions by cause — Behaviour, Elements, Layout; each its
              // groups first (largest first, decide-v3), then its rows. Under «All» the groups' rows stay below as well.
              <section key={section} data-section={section}>
                <div className="px-1 pt-2.5 text-caption text-muted-foreground uppercase">
                  {SECTION_WORDS.head(
                    SECTION_WORDS[section],
                    decide ? groupsHere + own.length : groupsHere + rows,
                  )}
                </div>
                {groupsHere > 0 && (
                  <div data-testid="groups" className="flex flex-col gap-1.5 px-1 pt-1.5 pb-1">
                    {big.map(card)}
                    {small.length > 0 && (
                      <>
                        <button
                          type="button"
                          data-small-groups
                          onClick={() => setSmallOpen(!smallOpen)}
                          className="flex items-center gap-1 rounded-md border border-dashed border-border px-2 py-1 text-left text-meta text-muted-foreground"
                        >
                          <span aria-hidden>{smallOpen ? "⌄" : "›"}</span>
                          {GROUP.smallGroups(
                            small.length,
                            small.reduce((n, g) => n + g.members.length, 0),
                          )}
                        </button>
                        {(smallOpen || small.some((g) => g.key === chosen)) && small.map(card)}
                      </>
                    )}
                  </div>
                )}
                <div className={cn(waits && "opacity-50")}>
                  {drawPages(here, section)}
                  {off.length > 0 && (
                    <ul
                      className="m-0 flex list-none flex-col gap-1.25 p-0 pt-2"
                      data-backend-items
                    >
                      {off.map((e) => (
                        <EntryCard key={e.uid} entry={e} mode={mode} />
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            );
          })}
          {edits &&
            !order.length &&
            filter !== "all" &&
            !(filter === "remarks" && commentedFiles.length) && (
              <p className="px-1 py-5 text-center text-ui text-muted-foreground">No items</p>
            )}
          {!edits &&
            entries.some((e) => !isStateLine(e) && !e.left) &&
            !shownGroups.length &&
            !(filter === "remarks" && commentedFiles.length > 0) &&
            !fixes.length &&
            !entries.some((e) => !isStateLine(e) && !e.left && matches(e)) && (
              <p className="px-1 py-5 text-center text-ui text-muted-foreground">No items</p>
            )}
          <PageNoiseBlock />
          <StateLines lines={lines} />
          <EarlierStates />
          <HiddenTestOnly />
          <ElsewhereTasks />
          <UncomparedRow />
          <NoisyRow />
          {/* The pages of `routes` nobody opened, and what of the branch cannot change what the app does. */}
          <UnviewedRoutes />
          {edits && <Basket />}
          {filter === "remarks" && <CommentedFiles />}
          {decide && <CommentedFiles fixed />}
          {!reasonsOn && <BranchNotes />}
          <ScenariosSection />
        </>
      )}
    </div>
  );
}
