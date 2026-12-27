// The folded panel's rail, its cells: a cell per
// decision — a group one stack (its kind's tile with two cards under it and the number of its items; a ✓ when all are
// accepted, a bar while some are) — and under the group chosen, or the one whose member is selected, a tray of its members
// as small cells. A click on a stack chooses the group, as a click on its card does (`chooseGroup`): the page frames its
// elements; a click on the stack of an unfolded tray folds it (the selected member stays selected, the stack ringed softly).
// J / K walk the same cells (`setDecisions`), a group's members while one of them is selected.
import { Fragment, type ReactNode, useCallback, useMemo, useState } from "react";
import { RailCell, SIDE_RING_SOFT } from "@/components/work";
import { cn } from "@/lib/utils";
import { type StepMark, stepStanding } from "../../../../compare/consequences.js";
import { type Group, groupTitle } from "../../../../compare/groups.js";
import type { PointedGroup } from "../../../../compare/highlight.js";
import type { Entry } from "../../../../compare/list.js";
import { pickedEntry, type Row, rowSection } from "../../../../compare/rows.js";
import { groupSection } from "../../../../compare/sections.js";
import { inStepTree, stepTrees } from "../../../../compare/step-cause.js";
import { GROUP } from "../../../../text/group-words.js";
import { decides } from "../fresh-press";
import { ItemTile } from "../ItemTile";
import { lookOf } from "../kinds";
import { useCompare } from "../model";
import { useGroupSay } from "../review/ItemActions";
import { markSaid, shapeOf } from "../review/marks";
import { markIn, openIn, useReviewView } from "../review/state";
import {
  clickGroup,
  type DecisionRow,
  pickMember,
  useDecide,
  useDecisionOrder,
  useFollowSelection,
  useTellPointed,
} from "./decide";
import { blocksIn } from "./edit-blocks";
import { useItemFilter } from "./item-filter";
import { RoundDot } from "./RoundList";
import { type Folded, railItems, ruleBetween, tallyOf, unfoldedGroup } from "./rail";
import { usePanelRows } from "./rows";

/** What a row of its own needs on the rail: its uid and row, and how its cell draws. */
export interface RailRow {
  uid: string;
  row: Row;
}

export function RailDecisions<F extends RailRow>({
  rows,
  cell,
  listed,
}: {
  /** The rows the rail shows, in the screen's order: the ones a group holds go into its stack. */
  rows: readonly F[];
  cell: (f: F) => ReactNode;
  /** What the panel's tab lists (`matchesMark`): the rail draws only that, as the list and the page do. */
  listed?: (uid: string) => boolean;
}) {
  const { state, actions } = useCompare();
  const { groups, numbers } = usePanelRows();
  const { chosen } = useDecide();
  const view = useReviewView();
  const filter = useItemFilter();
  const round = filter === "round";
  // The rows of the blocks under the cards, as the list has them in this tab.
  const blocks = useMemo(() => blocksIn(view, filter), [view, filter]);
  const inTab = useCallback(
    (uid: string) =>
      blocks.ids.has(uid)
        ? [...blocks.same, ...blocks.reads].some((r) => r.id === uid)
        : !listed || listed(uid),
    [blocks, listed],
  );
  const selected = pickedEntry(state.selection);
  // The rail by cause, as «Decide» (src/compare/sections.ts).
  // A step decided «✓ Intended» is the
  // stack of its consequences — tray, J / K, A as a group's; its consequences are no cells of their own.
  const steps = useMemo(
    () => stepStacks(state.entries, (uid) => markIn(view, uid)),
    [state.entries, view],
  );
  const stacked = useMemo(() => [...groups, ...steps], [groups, steps]);
  const items = useMemo(() => {
    const byUid = new Map(state.entries.map((e) => [e.uid, e]));
    const out = new Set(steps.map((g) => stepOfStack(g.key)));
    return railItems(
      rows.filter(
        (f) => !out.has(f.uid) && !inStepTree(byUid.get(f.uid) ?? ({} as Entry), state.entries),
      ),
      stacked,
      inTab,
      {
        row: (f) => rowSection(f.row),
        group: (g) => (stepOfStack(g.key) ? "behaviour" : groupSection(g, byUid)),
        pile: (f) =>
          !blocks.ids.has(f.uid)
            ? undefined
            : blocks.same.some((r) => r.id === f.uid)
              ? "same"
              : "read",
      },
    );
  }, [rows, stacked, steps, inTab, blocks, state.entries]);
  const [folded, setFolded] = useState<Folded | null>(null);
  const unfolded = unfoldedGroup(stacked, chosen, selected, folded);
  const lensKey = state.lensSubject?.kind === "group" ? state.lensSubject.key : null;
  // A click on a stack. Its tray unfolded: fold it — the chosen group let go, as its card's click does (the tray goes with
  // the choice); a member selected, or the group's own lens open, stays as it is and only the tray folds. Folded: the group
  // chosen, its tray open again.
  const onStack = (key: string) => {
    if (unfolded !== key) {
      setFolded(null);
      clickGroup(key, state, actions);
    } else if (chosen === key && lensKey !== key) clickGroup(key, state, actions);
    else setFolded({ key, chosen, selected });
  };

  // J / K and A walk the rail's decisions as they walk «Decide»'s (decide.ts); the list sets its own when it opens.
  const order = useMemo(
    () =>
      items.map(
        (it): DecisionRow =>
          it.kind === "group"
            ? {
                kind: "group",
                key: it.group.key,
                members: it.group.members,
                open: openIn(view, it.group.members),
                // An open tray's cells — those the tab lists — are steps of J; a folded tray, none.
                shown:
                  unfolded === it.group.key
                    ? it.group.members.filter((uid) => !listed || listed(uid))
                    : [],
              }
            : { kind: "task" in it.facts.row ? "task" : "entry", uid: it.facts.uid },
      ),
    [items, view, unfolded, listed],
  );
  // The rail is a tab's walk even with no cell: J / K go nowhere then, not to an item it does not show.
  useDecisionOrder(order, false, true);
  // Another item selected after a group was chosen ends the choice — on the page too, not only on the rail.
  useFollowSelection(selected, state);
  // The chosen group framed on the page: the rail has no card under the pointer, only the choice.
  const chosenGroup = !selected ? groups.find((g) => g.key === chosen) : undefined;
  const pointed = useMemo(
    (): PointedGroup | null =>
      chosenGroup
        ? { uids: chosenGroup.members, label: groupTitle(chosenGroup, state.entries), chosen: true }
        : null,
    [chosenGroup, state.entries],
  );
  useTellPointed(pointed, actions);

  const byUid = useMemo(() => new Map(state.entries.map((e) => [e.uid, e])), [state.entries]);
  const member = (g: Group, uid: string) => {
    const e = byUid.get(uid);
    if (!e) return null;
    const mark = markIn(view, uid);
    const n = numbers.get(uid);
    return (
      <RailCell
        key={uid}
        mini
        label={`${n ? `${n}: ` : ""}${e.label} · ${markSaid(mark)}`}
        current={selected === uid}
        version={state.top}
        ticked={shapeOf(mark) === "accepted"}
        recheck={shapeOf(mark) === "recheck"}
        // Under «R2» the tray shows whole — a member the round brought nothing to is pale.
        className={cn(round && !mark.round && "opacity-40")}
        data-testid={`cell:${uid}`}
        // As the card's chip: inside the group's own lens the member is picked in it; else it is selected on its own.
        onClick={() => pickMember(g.key, uid, state, actions)}
      >
        <ItemTile kind={e.kind} />
        {round && mark.round && <RoundDot kind={mark.round} />}
      </RailCell>
    );
  };
  const stack = (g: Group) => {
    const step = byUid.get(stepOfStack(g.key));
    const first: Entry | undefined = step ?? byUid.get(g.members[0] ?? "");
    const tally = tallyOf(g.members.map((uid) => shapeOf(markIn(view, uid))));
    const open = unfolded === g.key;
    const holds = !open && !!selected && g.members.includes(selected);
    const title = step ? step.label : groupTitle(g, state.entries);
    const partial = !tally.ticked && !tally.rechecked && tally.accepted + tally.recheck > 0;
    return (
      <div key={g.key} className="flex shrink-0 flex-col items-center gap-1">
        <div
          className={cn(
            "flex flex-col items-center",
            open && "rounded-lg bg-muted ring-1 ring-border",
          )}
        >
          <RailCell
            label={`${title} · ${tally.size} items · ${tally.accepted} of ${tally.size} accepted${holds ? " · the selected item is in it" : ""}`}
            current={chosen === g.key}
            version={state.top}
            ticked={tally.ticked}
            recheck={tally.rechecked}
            data-testid={`cell-group:${g.key}`}
            onClick={() => onStack(g.key)}
            // Its tray folded with the selected item inside: the stack says the selection is there.
            className={cn(holds && SIDE_RING_SOFT[state.top])}
          >
            <Stack kind={first?.kind ?? "changed"} />
            <span
              aria-hidden
              data-group-size={tally.size}
              className="absolute -top-0.5 -right-1 grid h-2.75 min-w-3 place-items-center rounded-full bg-pane px-0.5 text-[8.5px] leading-none font-bold tabular-nums ring-1 ring-foreground/30"
            >
              {tally.size}
            </span>
          </RailCell>
          {open && (
            <div
              className="flex flex-col items-center gap-1 px-1 pt-0.5 pb-1"
              data-testid={`rail-tray:${g.key}`}
            >
              {g.members.map((uid) => member(g, uid))}
              <TrayUndo group={g} title={title} />
            </div>
          )}
        </div>
        {partial && !open && (
          <span
            aria-hidden
            data-testid={`rail-progress:${g.key}`}
            className="h-0.75 w-5 overflow-hidden rounded-full bg-foreground/15"
          >
            <span
              className="block h-full bg-foreground"
              style={{
                width: `${Math.round(((tally.accepted + tally.recheck) / tally.size) * 100)}%`,
              }}
            />
          </span>
        )}
      </div>
    );
  };
  // A step of another outcome not decided «Intended» — its cell, and under it the grey number of the
  // consequences it holds back (undecided) or ↩ (sent back).
  const stepCell = (uid: string, node: ReactNode) => {
    const held = state.consequences.find((c) => c.step === uid);
    if (!held) return node;
    return (
      <div
        className="relative flex shrink-0 flex-col items-center gap-0.5"
        data-rail-step={held.standing}
      >
        {node}
        {held.standing === "wrong" ? (
          <span
            aria-hidden
            className="absolute -right-1 bottom-0 grid size-2.75 place-items-center rounded-full bg-kind-removed text-[7px] font-black text-background"
          >
            ↩
          </span>
        ) : (
          <span
            aria-hidden
            data-rail-step-count
            className="text-[8.5px] leading-none text-muted-foreground tabular-nums"
          >
            {held.what.length}
          </span>
        )}
      </div>
    );
  };
  // Section by section, the groups, then the rows of their own — a rule between them and between the sections.
  return (
    <>
      {items.map((it, k) => (
        <Fragment key={it.kind === "group" ? `g␟${it.group.key}` : `r␟${it.facts.uid}`}>
          {ruleBetween(items[k - 1], it) && (
            <span aria-hidden className="my-0.5 h-px w-4.5 shrink-0 bg-border" />
          )}
          {it.kind === "group" ? stack(it.group) : stepCell(it.facts.uid, cell(it.facts))}
        </Fragment>
      ))}
    </>
  );
}

/** A group's tile: its kind's tile with two cards of the same colour under it — more than one item. */
function Stack({ kind }: { kind: Entry["kind"] }) {
  const dot = lookOf(kind).dot;
  return (
    <span className="relative -mt-1.5 inline-grid">
      <span
        aria-hidden
        className={cn("absolute inset-0 translate-y-1.5 scale-x-60 rounded-sm opacity-25", dot)}
      />
      <span
        aria-hidden
        className={cn("absolute inset-0 translate-y-0.75 scale-x-80 rounded-sm opacity-50", dot)}
      />
      <ItemTile kind={kind} className="relative" />
    </span>
  );
}

/** The key of a step's stack on the rail — the step decided «✓ Intended» and its consequences. */
const STACK = "step␟";

/** The step whose stack `key` is; "" — a group's key. */
export const stepOfStack = (key: string): string =>
  key.startsWith(STACK) ? key.slice(STACK.length) : "";

/**
 * The steps decided «✓ Intended» (their review mark accepted) with consequences after them, as stacks of the rail: a group of
 * their consequences under the step's key.
 */
export function stepStacks(entries: readonly Entry[], markOf: (uid: string) => StepMark): Group[] {
  return [...stepTrees(entries)].flatMap(([step, tree]) =>
    stepStanding(markOf(step)) === "intended"
      ? [{ key: `${STACK}${step}`, kind: "change" as const, members: tree.map((c) => c.uid) }]
      : [],
  );
}

/**
 * The unfolded tray of a group with something accepted ends in «↶» —
 * every accepted member taken back (`useGroupSay`); the tray stays as it is. Its name is its hover's too.
 */
function TrayUndo({ group, title }: { group: Group; title: string }) {
  const { undo, taken, busy, can } = useGroupSay(group.members);
  if (!can || !taken.length) return null;
  const name = GROUP.undoName(taken.length, title);
  return (
    <RailCell
      mini
      label={name}
      title={name}
      data-testid={`cell-undo:${group.key}`}
      {...decides(`group-undo:${group.key}:${taken.length}`)}
      onClick={() => {
        if (!busy) void undo();
      }}
      className="text-ui font-bold text-foreground ring-1 ring-border ring-inset"
    >
      <span aria-hidden>↶</span>
    </RailCell>
  );
}
