// The review panel: one list of the review, a pane of the workspace. On the right (P1) a
// 312 px column — the head (PanelHead.tsx), the cards (ItemList.tsx, ItemCard.tsx), the composer at the foot whatever is selected —
// ⇄ a 38 px rail (cells of 26: the items, or the changes of a branch told as reasons, «Off the page», the decision at the foot).
// At the bottom (P2) a 300 px panel — the head on one line, the list and, beside it, the selected card with the composer under it — ⇄ the
// collapsed line (38 px; on a narrow window one line of 48 — with an item picked, its card under it). Expanded or not is the screen's `panelOpen`
// (L); where it stands — layout.ts (Shift+L); its frame — `panelFrame`.
import { ArrowUp, ChevronLeft, ChevronRight, ChevronUp, Folder, List } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { WORK_PANE_EDGE } from "@/components/ui/work";
import { Rail, RailCell } from "@/components/work";
import { cn } from "@/lib/utils";
import { leadOf } from "../../../../compare/edit-rows.js";
import { isOffPage } from "../../../../compare/list.js";
import { isPicked, type Row, rowUid } from "../../../../compare/rows.js";
import { CHANGE_WORDS } from "../../../../text/change-words.js";
import { FOLD_HINT, KEY_HINT } from "../../../../text/key-words.js";
import { READ } from "../../../../text/pile-words.js";
import { DECISION, TASK_WORD } from "../../../../text/review-words.js";
import { useWorkspace } from "../../shell/layout";
import { headline } from "../headline";
import { useRoomyLine } from "../hooks";
import { ItemTile } from "../ItemTile";
import { type CompareActions, useCompare } from "../model";
import { CommitPicker } from "../older";
import { AgentLine } from "../review/AgentLine";
import { ChatButton } from "../review/ChatButton";
import { CardsHoldComposer, Composer } from "../review/Composer";
import { DecisionBar, DecisionMenu } from "../review/DecisionBar";
import { isOver } from "../review/end-state";
import { POINTED, RowActions, useDecisionPoint, useSay } from "../review/ItemActions";
import { markSaid, shapeOf } from "../review/marks";
import { ReviewCard } from "../review/StoppedCard";
import {
  type ItemFilter,
  markIn,
  matchesMark,
  type ReviewView,
  useCount,
  useDecision,
  useMarkOf,
  useReviewView,
} from "../review/state";
import { ToldDecision } from "../review/ToldDecision";
import { EditTitle } from "./EditCard";
import { FixTurnLine } from "./FixTurn";
import { ItemList } from "./ItemList";
import { ItemFilterContext } from "./item-filter";
import { type PanelLayout, panelFrame, usePanelLayout } from "./layout";
import { PartLines } from "./Notes";
import { OpenChangeProvider, useOpenChange } from "./open-change";
import { PanelFoldToggle, PanelMove } from "./PanelFoldToggle";
import {
  BranchName,
  countData,
  Filter,
  PanelCommits,
  PanelTitle,
  Progress,
  ReviewState,
  Segments,
} from "./PanelHead";
import { ChangeTile, RailChanges } from "./RailChanges";
import { RailDecisions } from "./RailDecisions";
import { RailTabs } from "./RailTabs";
import { RoundDot } from "./RoundList";
import { taskWords } from "./RowParts";
import { PanelRowsProvider, usePanelRows } from "./rows";
import { SelectedCard } from "./SelectedCard";
import { SnapshotStrip } from "./SnapshotStrip";
import { StartOverButton } from "./StartOver";
import { taskNothing } from "./TaskRow";

export function ItemPanel() {
  const { state } = useCompare();
  const layout = usePanelLayout();
  // The list opens on «Decide» — the decisions left, a group one card; what is accepted is under «All»
  // (with 50+ items the open ones are not to be found among the accepted).
  const [tab, setFilter] = useState<ItemFilter>("unseen");
  // The «Round N» tab is there from round 2 only — on a review without it (round 1, another pair) it is «All».
  const hasRound = !!useReviewView()?.slice;
  const filter = tab === "round" && !hasRound ? "all" : tab;
  const open = state.panelOpen;
  // The site's A or C points at the item's button — a frame's word never changes the portal's layout: a folded column stays
  // folded and its rail points at the item's cell, the folded bar at its own button.
  useDecisionPoint();
  useHideOffTab(filter);
  // The screen's rows read once for the list, the cards, the rail and the bar (rows.tsx).
  return (
    <PanelRowsProvider>
      <ItemFilterContext.Provider value={filter}>
        {/* Around the folded shapes too: the open change of a branch told as reasons is decided with the panel folded. */}
        <OpenChangeProvider>
          {layout.side === "right" ? (
            open ? (
              <Column layout={layout} filter={filter} onFilter={setFilter} />
            ) : (
              <Strip filter={filter} onFilter={setFilter} />
            )
          ) : open ? (
            <Bottom layout={layout} filter={filter} onFilter={setFilter} />
          ) : (
            <Bar />
          )}
        </OpenChangeProvider>
      </ItemFilterContext.Provider>
    </PanelRowsProvider>
  );
}

/**
 * The page draws what the tab lists — under «Decide» an accepted item's frame leaves the page with its
 * row, under «All» every item is drawn. The filter's test of an entry's mark (`matchesMark`, the list's; not its folding
 * of a group's members into the card — the open ones stay drawn), told to the session as one string of uids, so a new
 * array of the same uids is no word. Nothing hidden and nothing told yet — no word either (the fixtures' call lists stay
 * the screens' own); the panel gone, the page draws all again.
 */
function useHideOffTab(filter: ItemFilter) {
  const { state, actions } = useCompare();
  const view = useReviewView();
  const key = useMemo(
    () =>
      filter === "all"
        ? ""
        : state.entries
            .filter((e) => !matchesMark(filter, markIn(view, e.uid)))
            .map((e) => e.uid)
            .join("\n"),
    [filter, state.entries, view],
  );
  // Under «Round N» the page says what the round brought at each item's number.
  const tags = useMemo(
    () =>
      filter === "round" && view?.slice ? JSON.stringify(Object.fromEntries(view.slice.kinds)) : "",
    [filter, view],
  );
  const told = useRef(false);
  useEffect(() => {
    if (!key && !tags && !told.current) return;
    told.current = !!key || !!tags;
    actions.hideOffTab(key ? key.split("\n") : [], tags ? JSON.parse(tags) : {});
  }, [actions, key, tags]);
  useEffect(
    () => () => {
      if (told.current) actions.hideOffTab([]);
    },
    [actions],
  );
}

/** Expanded: the column. Over the site when the window is narrower than 1100. */
function Column({
  layout,
  filter,
  onFilter,
}: {
  layout: PanelLayout;
  filter: ItemFilter;
  onFilter: (f: ItemFilter) => void;
}) {
  const told = !!useCount().told;
  return (
    <aside
      aria-label="Items"
      data-panel="right"
      className={cn(
        "overflow-hidden",
        WORK_PANE_EDGE,
        panelFrame(layout),
        layout.over && "shadow-lift",
      )}
    >
      <header className="shrink-0 border-b py-1.75 pr-2 pl-2.5">
        {/* In the 312 px column the row did not fit (362 px of content in 294), and the last two buttons lay past
            the window's edge at 1440 px. In a row narrower than 340 px (the row is the `@container`) the gaps are 4 px and the
            commit pill drops its icon (older.tsx), and the branch's name gives way first — to nothing, its full name on hover. */}
        <div className="@container flex items-center gap-1.5 whitespace-nowrap @max-[339px]:gap-1">
          <ReviewState />
          <BranchName className="min-w-0 flex-1" />
          <CommitPicker />
          <DecisionBar />
          <PanelMove />
          <PanelFoldToggle />
        </div>
        {/* «↩ Chat»: on the title's line, in any state of the review. */}
        <div className="mt-1.5 flex items-center gap-2">
          <PanelTitle className="min-w-0 flex-1 truncate" />
          <ChatButton className="shrink-0" />
        </div>
        {/* Told as changes, the count's line is full: «Start over…» stands by the commits. */}
        <div className="mt-1 flex items-start gap-2 empty:hidden">
          <PanelCommits className="min-w-0 flex-1" />
          {told && (
            <span className="ml-auto shrink-0">
              <StartOverButton />
            </span>
          )}
        </div>
        <Segments className="mt-2" />
        <div className="mt-1.25 flex items-baseline gap-2">
          <Progress className="min-w-0 flex-1" />
          {!told && <StartOverButton />}
        </div>
        <AgentLine className="mt-2" />
        <ToldDecision className="mt-2" />
        {/* Told as changes, the list and what its pages lack are a check under them, with their own head (ItemList.tsx). */}
        {!told && (
          <>
            <PartLines className="mt-1.5" />
            <Filter className="mt-1.75" value={filter} onChange={onFilter} />
          </>
        )}
      </header>
      <SnapshotStrip />
      <ReviewCard />
      <FixTurnLine filter={filter} onFilter={onFilter} />
      <CardsHoldComposer value>
        <ItemList filter={filter} onFilter={onFilter} className="flex-1" />
      </CardsHoldComposer>
      <Composer />
    </aside>
  );
}

/**
 * Collapsed: the rail: «« L», «A/T», a cell per row of the
 * list on the page — a task's too, in the screen's order — ✓ accepted, ringed — current; under a rule «Off the page»; at the
 * foot the decision's cell — the same menu as the head's «⋯». A branch told as reasons has its changes for cells
 * (RailChanges.tsx), and none of Twinfork's own list.
 */
function Strip({ filter, onFilter }: { filter: ItemFilter; onFilter: (f: ItemFilter) => void }) {
  const { state, actions } = useCompare();
  const view = useReviewView();
  const { rows, numbers } = usePanelRows();
  const count = useCount();
  const facts = rows.map((x) => rowFacts(x, view, numbers));
  const onPage = facts.filter((f) => !f.offPage);
  // The rail lists what the tab lists: the list's own test of a mark.
  const listed = (uid: string) => matchesMark(filter, markIn(view, uid));
  // The items no page shows (the server's, the database's): one cell for them, that opens the list at the first.
  const firstOff = facts.find((f) => f.offPage);
  const openAtItem = (uid: string) => {
    actions.setPanelOpen(true);
    requestAnimationFrame(() =>
      document
        .querySelector(`[data-testid="item:${CSS.escape(uid)}"]`)
        ?.scrollIntoView({ block: "start" }),
    );
  };
  const cell = (f: RowFacts) => {
    const mark = markIn(view, f.uid);
    // The site's A or C while the column is folded — its rail points at the item's cell (no button).
    const pointed = state.decisionPoint?.item === f.uid;
    // What cannot be shown is read, not accepted: its cell says which.
    const toRead = view?.readiness.reads.find((r) => r.id === f.uid);
    return (
      <RailCell
        key={f.uid}
        label={toRead ? READ.mark(f.cellName, toRead.read) : `${f.cellName} · ${markSaid(mark)}`}
        current={isPicked(f.row, state.selection)}
        version={state.top}
        // ✓ — accepted and done; accepted in an earlier round and not checked in this one — the dashed ✓ (as its mark).
        ticked={shapeOf(mark) === "accepted" || !!toRead?.read}
        recheck={shapeOf(mark) === "recheck"}
        data-pointed={pointed || undefined}
        // Under «R2» a group's tray shows whole — the members the round brought nothing to pale.
        className={cn(filter === "round" && !mark.round && "opacity-40", pointed && POINTED)}
        data-testid={f.testId}
        onClick={() => f.select(actions)}
      >
        {f.tile}
        {filter === "round" && mark.round && <RoundDot kind={mark.round} />}
      </RailCell>
    );
  };
  return (
    <Rail of="review" role="complementary" aria-label="Items" data-panel="strip">
      <PanelFoldToggle />
      {view && !count.told && <RailTabs value={filter} onChange={onFilter} counts={count} />}
      <div className="text-meta font-medium tabular-nums" {...countData(count)}>
        {view ? `${count.accepted}/${count.total}` : count.total}
      </div>
      <div className="flex min-h-0 flex-col items-center gap-1.5 overflow-y-auto px-1 pt-1 pb-0.5">
        {count.told ? <RailChanges /> : <RailDecisions rows={onPage} cell={cell} listed={listed} />}
      </div>
      {firstOff && !count.told && (
        <>
          <span aria-hidden className="my-0.5 h-px w-4.5 shrink-0 bg-border" />
          <RailCell
            label="Off the page"
            className="text-muted-foreground"
            onClick={() => openAtItem(firstOff.uid)}
            data-testid="cell-off-page"
          >
            <Folder className="size-3.25" />
          </RailCell>
        </>
      )}
      <RailDecision />
    </Rail>
  );
}

/** The rail's foot: «Merge into main…» as a cell that opens the menu of the decision; of a finished review — «Branch decision». */
function RailDecision() {
  const { state } = useCompare();
  const d = useDecision();
  if (!d) return null;
  const label = isOver(state.pair?.liveness) ? DECISION.menu : DECISION.merge;
  return (
    <div className="mt-auto">
      <DecisionMenu side="left" align="end">
        <Button
          variant={d.ready ? "pri" : "ghost"}
          size="icon-22"
          className="size-6.5 rounded-md"
          aria-label={label}
          title={label}
          data-ready={d.ready}
          data-testid="rail-decision"
        >
          <ArrowUp />
        </Button>
      </DecisionMenu>
    </div>
  );
}

/**
 * P2 expanded: the head on one line, the list and, beside it, the
 * selected card — an entry's or a task's — with the composer under it; on a narrow window the card opens in place, the
 * composer is the panel's foot, the decision is in «⋯» of the line on top.
 */
function Bottom({
  layout,
  filter,
  onFilter,
}: {
  layout: PanelLayout;
  filter: ItemFilter;
  onFilter: (f: ItemFilter) => void;
}) {
  const { wide } = useWorkspace();
  const roomy = useRoomyLine();
  const told = !!useCount().told;
  return (
    <section
      aria-label="Items"
      data-panel="bottom"
      className={cn("overflow-hidden", WORK_PANE_EDGE, panelFrame(layout, { roomy: wide }))}
    >
      <header
        className={cn(
          "flex shrink-0 items-center gap-x-2 gap-y-1.5 border-b px-2 py-1.5 whitespace-nowrap",
          !wide && "flex-wrap",
        )}
      >
        {/* One line whatever the width. «Merge into main…» and «Panel to side» are one
            group at the right end, whole; on a tight line the branch gives way first, then the segments, then the count
            (cut, the whole of it on hover). The order is strict: the branch and the segments start from nothing and
            take only what the full count leaves (the segments first), the count alone shrinks — never by a hair while
            anything else still could. */}
        <PanelFoldToggle edge="bottom" />
        {wide && <ReviewState />}
        {/* The commit pill is the branch's — it gives way with the branch, never the count. */}
        {wide && (
          <span className="flex max-w-max min-w-0 grow basis-0 items-center gap-1.5 overflow-hidden">
            <BranchName className="max-w-32 min-w-0" />
            <CommitPicker />
          </span>
        )}
        <Segments className={cn("w-16", wide && "max-w-16 min-w-0 grow-[1000] basis-0")} />
        <Progress short={!roomy} cut={wide} />
        {!told && (
          <Filter
            short
            className={cn(wide ? "shrink-0" : "order-last w-full")}
            value={filter}
            onChange={onFilter}
          />
        )}
        <span className="ml-auto flex shrink-0 items-center gap-2">
          <ChatButton />
          {wide && <DecisionBar />}
          {wide && <AgentLine inline />}
          {wide && <ToldDecision className="flex-nowrap" />}
          <PanelMove />
        </span>
        {!wide && <AgentLine className="order-last w-full whitespace-normal" />}
        {!wide && <ToldDecision className="order-last w-full" />}
      </header>
      {!told && <PartLines className="shrink-0 border-b px-2 py-1.5" />}
      {wide ? (
        <div className="flex min-h-0 flex-1">
          <div className="flex max-w-155 min-h-0 flex-1 flex-col border-r">
            <SnapshotStrip />
            <ReviewCard />
            <FixTurnLine filter={filter} onFilter={onFilter} />
            <ItemList filter={filter} onFilter={onFilter} mode="list" className="flex-1" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto">
              <SelectedCard />
            </div>
            <Composer />
          </div>
        </div>
      ) : (
        <>
          <SnapshotStrip />
          <ReviewCard />
          <FixTurnLine filter={filter} onFilter={onFilter} />
          <CardsHoldComposer value>
            <ItemList filter={filter} onFilter={onFilter} className="flex-1" />
          </CardsHoldComposer>
          <Composer />
        </>
      )}
    </section>
  );
}

/**
 * P2 collapsed: progress, ‹ current ›, the item's buttons, the
 * decision. A task with no change at its element puts «Comment» first and primary, as its card does. A branch told as reasons is
 * stepped by its changes, as J and K do: the bar names the open one, whose the keys are, and no item of the list.
 */
function Bar() {
  const { actions } = useCompare();
  const { wide } = useWorkspace();
  const view = useReviewView();
  const { say, busy } = useSay();
  // The rows of the list, a task's too: the bar shows the selected one, entry or task.
  const { rows, at, picked: row, numbers } = usePanelRows();
  const count = useCount();
  const changes = useOpenChange();
  const told = !!count.told;
  const f = row && !told ? rowFacts(row, view, numbers) : null;
  const mark = useMarkOf(f?.uid);
  const change = changes.rows.find((r) => r.open);
  // What ‹ › walk: how many there are, which of them this is (0 — none), what it is named, what there is to do with none.
  const walk = told
    ? {
        of: changes.rows.length,
        n: change?.n ?? 0,
        now: change && { tile: <ChangeTile n={change.n} />, words: change.name },
        none: CHANGE_WORDS.pick,
        prev: () => changes.step(-1),
        next: () => changes.step(1),
      }
    : {
        of: rows.length,
        n: row ? at + 1 : 0,
        now: f,
        none: rows.length ? "Pick an item — ‹ › or J / K" : "No items yet",
        prev: actions.prev,
        next: actions.next,
      };
  const current = walk.now ? (
    <span className="flex min-w-0 items-center gap-1.5">
      {walk.now.tile}
      <span className="min-w-0 truncate text-ui font-medium">{walk.now.words}</span>
    </span>
  ) : (
    <span className="min-w-0 truncate text-ui text-muted-foreground">{walk.none}</span>
  );
  // The item's own row of buttons (review/ItemActions.tsx `RowActions`).
  const buttons = view && f && (
    <span className="flex shrink-0 gap-1.25">
      <RowActions
        id={f.uid}
        mark={mark}
        say={say}
        busy={busy}
        nothing={f.nothing}
        onComment={() => actions.comment(f.uid)}
      />
    </span>
  );
  const step = (label: string, onClick: () => void, Icon: typeof ChevronLeft) => (
    <Button variant="ghost" size="icon-22" aria-label={label} onClick={onClick}>
      <Icon />
    </Button>
  );
  if (!wide) {
    // The chevron that opens the list, ‹ «2/5» and «N left» under it ›; the decision is in «⋯» of the line on top
    // (NarrowChrome.tsx). An item picked: its card under the line, whole — right under the site, where its place is lit.
    const line = (
      <div className={cn("flex shrink-0 items-center gap-1 px-2", f ? "h-9.5" : "h-12")}>
        {/* Over the picked item's card the list is a word: a bare chevron was not read as «the list is here». */}
        {f ? (
          <Button
            variant="soft"
            size="22"
            aria-label={FOLD_HINT.panel.unfold}
            title={FOLD_HINT.panel.unfold}
            onClick={() => actions.setPanelOpen(true)}
          >
            <List />
            List
          </Button>
        ) : (
          <PanelFoldToggle edge="bottom" />
        )}
        {f && <span className="flex-1" />}
        {step(KEY_HINT.prev, walk.prev, ChevronLeft)}
        {/* The position among the rows J / K walk (a place, not a count), and under it the count's «N left». */}
        <span
          {...countData(count)}
          className={cn("flex shrink-0 items-center tabular-nums", f ? "gap-2 px-1" : "flex-col")}
        >
          <span className="text-meta font-medium">{walk.n ? `${walk.n}/${walk.of}` : walk.of}</span>
          {view && <span className="text-caption text-muted-foreground">{count.left} left</span>}
        </span>
        {step(KEY_HINT.next, walk.next, ChevronRight)}
        {!f && <span className="ml-1 min-w-0 flex-1">{current}</span>}
      </div>
    );
    return (
      <section
        aria-label="Items"
        data-panel="bar"
        className={cn(WORK_PANE_EDGE, "flex max-h-[45dvh] shrink-0 flex-col overflow-hidden")}
      >
        {line}
        {f && (
          <div className="min-h-0 overflow-y-auto">
            <SelectedCard />
          </div>
        )}
      </section>
    );
  }
  return (
    <section
      aria-label="Items"
      data-panel="bar"
      className={cn(WORK_PANE_EDGE, "flex h-9.5 shrink-0 items-center gap-2 px-2")}
    >
      <PanelFoldToggle edge="bottom" />
      <Segments className="w-16" />
      <Progress short />
      <span aria-hidden className="h-4 w-px bg-border" />
      <span className="flex items-center gap-0.5">
        {step(KEY_HINT.prev, walk.prev, ChevronLeft)}
        <span className="px-1 text-meta text-muted-foreground tabular-nums">
          {walk.n ? `${walk.n} of ${walk.of}` : `${walk.of}`}
        </span>
        {step(KEY_HINT.next, walk.next, ChevronRight)}
      </span>
      <span className="min-w-0 flex-1">{current}</span>
      {buttons}
      <BarDecision />
      <PanelMove />
    </section>
  );
}

/**
 * What the rail's cell and the collapsed bar say and do of a row, a task's or an entry's — read in one place (one reading instead of a `"task" in` at every use).
 */
interface RowFacts {
  row: Row;
  uid: string;
  /** The kind's tile, a task's or the entry's. */
  tile: ReactNode;
  /** The bar's words: a task's, else the entry's headline. */
  words: ReactNode;
  /** The rail cell's name: «Task 2: …», «3: Heading h1». */
  cellName: string;
  testId: string;
  /** An entry no page shows: «Off the page» stands for it on the rail. */
  offPage: boolean;
  /** A task with nothing changed at its element, not accepted: «Comment» first (`RowActions`). */
  nothing: boolean;
  select: (actions: CompareActions) => void;
}

function rowFacts(row: Row, view: ReviewView | null, numbers: Map<string, number>): RowFacts {
  const uid = rowUid(row);
  if ("task" in row) {
    const words = taskWords(row.task, view?.byId.get(uid));
    return {
      row,
      uid,
      tile: <ItemTile task />,
      words,
      cellName: TASK_WORD.cell(row.n, words),
      testId: `cell-task:${uid}`,
      offPage: false,
      nothing: taskNothing(row.task) && markIn(view, uid).verdict !== "accepted",
      select: (actions) => actions.selectTask(uid),
    };
  }
  if ("edit" in row) {
    const { edit, n } = row.edit;
    const lead = leadOf(row.edit);
    return {
      row,
      uid,
      tile: lead ? <ItemTile kind={lead.kind} /> : <ItemTile kind="backend" glyph="·" />,
      words: <EditTitle edit={edit} />,
      cellName: `${n}: ${edit.label}`,
      testId: `cell:${uid}`,
      offPage: false,
      nothing: false,
      select: (actions) => actions.select(uid),
    };
  }
  const { entry } = row;
  return {
    row,
    uid,
    tile: <ItemTile kind={entry.kind} />,
    words: headline(entry).main,
    cellName: `${numbers.get(uid) ?? 0}: ${entry.label}`,
    testId: `cell:${uid}`,
    offPage: isOffPage(entry),
    nothing: false,
    select: (actions) => actions.select(uid),
  };
}

/**
 * The collapsed bottom bar's «Branch decision ▴» (≥ 768 px, the word as in the code —
 * under 768 the decision is in «⋯» of the line on top): the one menu of the decision, the merge in it.
 */
function BarDecision() {
  const d = useDecision();
  if (!d) return null;
  return (
    <DecisionMenu side="top">
      <Button
        variant={d.ready ? "pri" : "soft"}
        size="22"
        className={cn("shrink-0", d.ready && "font-semibold")}
        data-ready={d.ready}
      >
        {DECISION.menu}
        <ChevronUp />
      </Button>
    </DecisionMenu>
  );
}
