// What is left to the person of the changes of a branch, and the way to the first of each kind: to show, to accept with «Nothing
// differs», to read. The numbers of the head and the main button of the merge dialog go there. Of a branch told as reasons they
// are its reasons (panel/reason-mode.ts), else its edits.
import { pileOf } from "../../../../review/piles.js";
import type { ScenarioInfo } from "../../../../scenarios/format.js";
import { goWay, mainActOf } from "../main-act";
import { type CompareState, useCompare } from "../model";
import { openChangeNow, shownChanges } from "../panel/reason-mode";
import { useLayer } from "../scenarios/runs";
import { openInOrder, type ReviewView, useReviewView } from "./state";

export type Left = "show" | "accept" | "read";

/** Where the first of them is: an edit's uid, or the key of a row and the number of a change. */
interface At {
  id?: string;
  n?: number;
}

/**
 * The first of `kind`; of the cards one nobody saw goes before one seen and not decided. Undefined — none. `shown` — the changes of a
 * telling shown whole, by number (panel/reason-mode.ts `shownChanges`).
 */
export function firstLeft(
  s: CompareState,
  view: ReviewView,
  kind: Left,
  shown: ReadonlySet<number>,
): At | undefined {
  const { same, reads, told } = view.readiness;
  if (kind === "accept") return same.find((r) => !r.accepted);
  if (kind === "read") return reads.find((r) => !r.read);
  if (told) {
    const cards = told.open.filter((r) => r.pile !== "same");
    return cards.find((r) => !shown.has(r.n)) ?? cards[0];
  }
  const inBlock = new Set([...same, ...reads].map((r) => r.id));
  const cards = openInOrder(s).filter((uid) => !inBlock.has(uid));
  const unseen = cards.find((uid) => {
    const item = view.byId.get(uid);
    return !!item && pileOf(item)?.pile === "to-show";
  });
  const id = unseen ?? cards[0];
  return id === undefined ? undefined : { id };
}

/** Whatever is left stands in «Decide»: the chips on screen (`Filter`) hand over how to go to it. */
let toDecide: (() => void) | null = null;
/** Asked for with no chips on screen: the panel is folded, and opens on it. */
let wanted = false;
export function setDecideTab(open: (() => void) | null): void {
  toDecide = open;
  if (open && wanted) {
    wanted = false;
    open();
  }
}
function openDecideTab(): void {
  if (toDecide) toDecide();
  else wanted = true;
}

/** Its card or its row, in the part of the list one sees: pressed again on what is in hand already, that is all there is to do. */
function bringInSight({ id, n }: At): void {
  const of = id === undefined ? [] : [`[data-list] [data-testid="item:${CSS.escape(id)}"]`];
  const row = id === undefined ? [] : [`[data-pile-row="${CSS.escape(id)}"]`];
  const change = n === undefined ? [] : [`[data-reason-focus="${n}"]`];
  document
    .querySelector([...of, ...row, ...change].join(", "))
    ?.scrollIntoView({ block: "nearest" });
}

/** Take the first of `kind` in hand and go to it, whatever tab is on; a row is read in the panel, so it opens. */
export function goToLeft(
  s: CompareState,
  view: ReviewView,
  kind: Left,
  actions: ReturnType<typeof useCompare>["actions"],
  scenarios: readonly ScenarioInfo[],
): void {
  const at = firstLeft(s, view, kind, shownChanges());
  if (!at) return;
  if (kind !== "show" && !s.panelOpen) actions.setPanelOpen(true);
  if (at.n !== undefined) openChangeNow(at.n);
  else if (at.id !== undefined) {
    openDecideTab();
    const act = kind === "show" ? mainActOf(s, at.id, scenarios) : null;
    actions.select(at.id);
    // Every other way is taken as the edit is chosen (controller.ts `leadOn`); the agent's is played.
    if (act?.kind === "go" && act.way.kind === "agent") goWay(act.uid, act.way, actions);
  }
  // Once the tab, and the panel if it was folded, are drawn.
  requestAnimationFrame(() => requestAnimationFrame(() => bringInSight(at)));
}

export function useGoToLeft(): (kind: Left) => void {
  const { state, actions } = useCompare();
  const view = useReviewView();
  const { list } = useLayer();
  return (kind) => {
    if (view) goToLeft(state, view, kind, actions, list ?? []);
  };
}
