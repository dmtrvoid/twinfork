// «Decide»: the decisions left, a
// group one card. A group is chosen the way an item is selected — a click on its card, J / K — and stays chosen: its
// elements stay framed on the page, A accepts its open members. The choice is the panel's, not the session's: the
// session's selection is an entry or a task, and choosing a group clears it (the page is the group's then). The list
// (ItemList) tells what the decisions are, in its order; the keys (keys.ts) walk them. A module store, like the auto
// lens's switch: what React reads with `useSyncExternalStore`, what the keys read with `get`.
import { useEffect, useRef, useSyncExternalStore } from "react";
import { acceptCalls } from "../../../../compare/groups.js";
import type { PointedGroup } from "../../../../compare/highlight.js";
import { pickedEdit } from "../../../../compare/rows.js";
import { nextRow } from "../../../../compare/walk.js";
import { GATE } from "../../../../text/pile-words.js";
import type { CompareActions, CompareState } from "../model";
import { attempt, clearRefusal, lineOf } from "../review/refusal";
import { unseenOf } from "../review/unseen";

/**
 * One decision of «Decide» or of the folded panel's rail: a group (its members, in the order J / K walk them, and the open
 * ones — what «Accept» takes), an entry of its own — a step decided «✓ Intended» with its consequences as `members` (J goes
 * into its tree as into a group's members) — or a task (the rail's).
 */
export type DecisionRow =
  | {
      kind: "group";
      key: string;
      members: readonly string[];
      open: readonly string[];
      /**
       * The members drawn on screen right now — an unfolded card's cards under it, the tray's
       * cells the tab lists. J goes from the card into them, K from the next decision lands on the last; absent or empty — the
       * group is one step (folded).
       */
      shown?: readonly string[];
    }
  | { kind: "entry"; uid: string; members?: readonly string[] }
  | { kind: "task"; uid: string };

interface Decide {
  /** The decisions in the list's order. */
  order: readonly DecisionRow[];
  /**
   * `order` is the walk of the tab on screen — «Decide», «Comments», «Round N», the folded rail —
   * and an empty one means the tab lists nothing: J / K go nowhere, not to an item the tab does not show. false — «All» or
   * no list: the keys walk the screen's rows as before (`CompareActions.next`).
   */
  tab: boolean;
  /** The group chosen; null — none. */
  chosen: string | null;
  /** The entry selected when the group was chosen: another selected after it un-chooses the group. */
  chosenOver: string | null;
  /** The groups whose items are open under their card. */
  open: Readonly<Record<string, boolean>>;
  /** `order` is the «Round N» tab's walk: A goes on to its next open item. */
  round: boolean;
}

let now: Decide = {
  order: [],
  tab: false,
  chosen: null,
  chosenOver: null,
  open: {},
  round: false,
};
const subs = new Set<() => void>();
const set = (next: Partial<Decide>) => {
  const was = now.chosen;
  now = { ...now, ...next };
  for (const fn of subs) fn();
  // Another group is chosen, or none: what was refused was about the last one (review/refusal.ts).
  if (now.chosen !== was) clearRefusal();
};

export const decide = {
  get: (): Decide => now,
  subscribe(fn: () => void) {
    subs.add(fn);
    return () => subs.delete(fn);
  },
};

export const useDecide = (): Decide => useSyncExternalStore(decide.subscribe, decide.get);

/**
 * The list's decisions, as it draws them; [] — «Decide» left the screen. `round` — the «Round N» tab's walk. `tab` —
 * the order is a tab's own walk even when empty (the tab lists nothing: the keys go nowhere); by default only a non-empty one is.
 */
export function setDecisions(
  order: readonly DecisionRow[],
  round = false,
  tab = order.length > 0,
): void {
  const same =
    round === now.round &&
    tab === now.tab &&
    order.length === now.order.length &&
    order.every((d, k) => JSON.stringify(d) === JSON.stringify(now.order[k]));
  if (!same) set({ order, round, tab });
}

/**
 * A under «Round N» — accept the item, then select the next item of the tab's
 * walk that is still open (round to the top). false — not the round's walk, or the item is not in it: A is as elsewhere.
 */
export function acceptInRound(
  item: string,
  open: (uid: string) => boolean,
  actions: Pick<CompareActions, "say" | "select">,
): boolean {
  if (!now.round) return false;
  const uids = now.order.flatMap((d) => (d.kind === "entry" ? [d.uid] : []));
  const k = uids.indexOf(item);
  if (k < 0) return false;
  const rest = [...uids.slice(k + 1), ...uids.slice(0, k)];
  const next = rest.find(open);
  // Already decided: A only goes on, as elsewhere.
  const said = open(item)
    ? attempt(lineOf("item", item), () => actions.say(item, { type: "accept" }))
    : Promise.resolve(true);
  void said.then((taken) => {
    if (taken && next) actions.select(next);
  });
  return true;
}

/**
 * The group (`compare/highlight.ts`): the panel points at — the chosen one, else the card under the
 * pointer, and none while an entry is selected: the selected item is the one subject, and a card under the pointer must
 * not take the page from it (or from a chosen group) as the pointer walks the list.
 */
export function pointedGroupKey(
  selected: string | null,
  chosen: string | null,
  hovered: string | null,
): string | null {
  return selected ? null : (chosen ?? hovered);
}

/**
 * Tell the session the group the panel points at (addition 8) — the list's or the rail's, whichever is on screen. Told on
 * every change; nothing pointed at as it opens is no word to the session (the fixtures' call lists stay the screens' own),
 * and going it takes its word back. The session says nothing again for the same group pointed at the same way.
 */
export function useTellPointed(
  pointed: PointedGroup | null,
  actions: Pick<CompareActions, "pointGroup">,
): void {
  const told = useRef(false);
  useEffect(() => {
    if (!pointed && !told.current) return;
    told.current = !!pointed;
    actions.pointGroup(pointed);
  }, [actions, pointed]);
  useEffect(
    () => () => {
      if (told.current) actions.pointGroup(null);
    },
    [actions],
  );
}

/** The group whose lens is open: its member selected is the group's, not an entry of its own. */
const lensOf = (state: Pick<CompareState, "lensSubject">): string | null =>
  state.lensSubject?.kind === "group" ? state.lensSubject.key : null;

/**
 * Choose a group (null — none): the entry selected goes, the page is the group's. The group whose lens is open keeps its
 * member selected — the lens shows it (a click on the card broke the lens, «element not in this version»).
 */
export function chooseGroup(key: string | null, state: CompareState, actions: CompareActions) {
  if (key === now.chosen) return;
  const selected = state.selection?.uid ?? null;
  set({ chosen: key, chosenOver: key ? null : now.chosenOver });
  if (key && selected && lensOf(state) !== key) actions.select(null);
}

/**
 * Another entry selected since the group was chosen: the choice is over — unless it is a member shown in the chosen group's
 * own lens (the exemplar, a member gone into): the lens is the group's.
 */
export function followSelection(
  selected: string | null,
  state: Pick<CompareState, "lensSubject" | "lensGroup">,
): void {
  const ownMember =
    lensOf(state) === now.chosen && !!selected && !!state.lensGroup?.members.includes(selected);
  if (now.chosen && selected && selected !== now.chosenOver && !ownMember) set({ chosen: null });
}

/**
 * The decisions on screen for J / K and A — «Decide»'s or the folded rail's, whichever is drawn: set by their words (not
 * by a new array each draw), cleared as it goes.
 */
export function useDecisionOrder(
  order: readonly DecisionRow[] | null,
  round = false,
  tab?: boolean,
): void {
  const key = JSON.stringify(order);
  // null — another part of the list tells the order (the «Round N» tab's own list). `tab` — see `setDecisions`.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the order is read by its words, not by a new array each draw
  useEffect(() => {
    if (order) setDecisions(order, round, tab);
  }, [key, round, tab]);
  useEffect(() => () => setDecisions([]), []);
}

/** `followSelection` as the selection changes, from the list or the rail, whichever is drawn. */
export function useFollowSelection(
  selected: string | null,
  state: Pick<CompareState, "lensSubject" | "lensGroup">,
): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: the lens is read when the selection changes, as it is then
  useEffect(() => followSelection(selected, state), [selected]);
}

/** A click on a group — its card, its stack on the rail: chosen; again — let go, unless its own lens is open (it is its). */
export function clickGroup(key: string, state: CompareState, actions: CompareActions): void {
  chooseGroup(now.chosen === key && lensOf(state) !== key ? null : key, state, actions);
}

/**
 * A group's member picked — its chip, its cell in the rail's tray (the map of scenarios): inside the group's own
 * lens, that member in it; else the member selected on its own, the group no longer chosen.
 */
export function pickMember(
  key: string,
  uid: string,
  state: CompareState,
  actions: CompareActions,
): void {
  if (lensOf(state) === key) {
    actions.pickInGroupLens(uid);
    return;
  }
  chooseGroup(null, state, actions);
  actions.select(uid);
}

export function toggleOpen(key: string): void {
  set({ open: { ...now.open, [key]: !now.open[key] } });
}

/**
 * Where the person stands among the decisions: the chosen group, else the selected entry or task — or the group whose member
 * is selected, with that member's place in it (`member`, -1 — the group itself or no group); -1 — nowhere.
 */
function at(state: CompareState): { k: number; member: number } {
  const sel = now.chosen ? null : (state.selection ?? null);
  for (const [k, d] of now.order.entries()) {
    if (d.kind === "group") {
      if (d.key === now.chosen) return { k, member: -1 };
      const member = sel?.kind === "entry" ? d.members.indexOf(sel.uid) : -1;
      if (member >= 0) return { k, member };
    } else if (sel && d.uid === sel.uid && (d.kind === "task") === (sel.kind === "task"))
      return { k, member: -1 };
    else if (d.kind === "entry" && sel?.kind === "entry" && d.members?.includes(sel.uid))
      return { k, member: d.members.indexOf(sel.uid) };
  }
  return { k: -1, member: -1 };
}

/** Go to decision `d`: choose the group, or select the entry or the task. */
function goTo(d: DecisionRow, state: CompareState, actions: CompareActions, back = false) {
  if (d.kind === "group") return chooseGroup(d.key, state, actions);
  set({ chosen: null });
  if (d.kind === "task") actions.selectTask(d.uid);
  else if (back) actions.select(d.uid, true);
  else actions.select(d.uid);
}

/**
 * J / K under «Decide» or on the folded panel's rail: the next / previous decision, round the ends; from a group's member
 * selected, the next / previous member — past the last the next decision, before the first the group itself (decision
 * 2026-11-12, rail-groups). A group whose members are on screen (`shown`: an unfolded card's cards, the rail's open tray) is
 * walked into from its card, and its last member comes before the next decision; a folded group is one
 * step. Among the branch's edits K goes to the one the person came from, and J after it on again (compare/walk.ts): the list is
 * another one on every page. false — no tab's walk on screen (`tab`), the keys walk the list.
 */
export function stepDecision(by: 1 | -1, state: CompareState, actions: CompareActions): boolean {
  if (!now.tab) return false;
  // A tab that lists nothing has nowhere to go: not to an item it does not show.
  if (!now.order.length) return true;
  const { k, member } = at(state);
  const here = now.order[k];
  // A step's tree: from the step J goes to its first consequence.
  const tree = here?.kind === "entry" ? (here.members ?? []) : [];
  if (here?.kind === "entry" && member < 0 && by > 0 && tree[0]) {
    actions.select(tree[0]);
    return true;
  }
  // A group's members on screen: from its card J goes into the first.
  const shown = here?.kind === "group" ? (here.shown ?? []) : [];
  if (here?.kind === "group" && member < 0 && by > 0 && shown[0]) {
    actions.select(shown[0]);
    return true;
  }
  if ((here?.kind === "group" || tree.length) && member >= 0) {
    const members = here?.kind === "group" ? here.members : tree;
    // Among the members drawn the walk stays on them: an accepted one has no card to stop at.
    const cur = members[member] ?? "";
    const walk = shown.includes(cur) ? shown : members;
    const to = walk.indexOf(cur) + by;
    if (to < 0) {
      if (here?.kind === "group") chooseGroup(here.key, state, actions);
      else if (here) actions.select(here.uid);
      return true;
    }
    const uid = walk[to];
    if (uid) {
      actions.select(uid);
      return true;
    }
  }
  const rows = now.order.map((d) => (d.kind === "entry" ? d.uid : null));
  const next = now.order[nextRow(state.walk.way, rows, k, pickedEdit(state.selection), by)];
  if (!next) return true;
  // Backwards into a group with its members on screen: the last of them, as J left by the last.
  const last = next.kind === "group" ? next.shown?.at(-1) : undefined;
  if (by < 0 && last) actions.select(last);
  else goTo(next, state, actions, by < 0);
  return true;
}

/**
 * Accept a group's open members one after another (A on a chosen group, A on a group's exemplar in its lens), stopping at
 * the first the review refuses — its words stand under the group (`refusal.ts`). false — it stopped.
 */
export async function acceptOpen(
  actions: Pick<CompareActions, "say">,
  open: readonly string[],
): Promise<boolean> {
  for (const c of acceptCalls(open))
    if (!(await attempt(lineOf("item", c.uid), () => actions.say(c.uid, c.input)))) return false;
  return true;
}

/** The same of those that were shown: the rest stay, and that is said under the group. false — it stopped, or some stay. */
export async function acceptShown(
  state: CompareState,
  actions: Pick<CompareActions, "say">,
  open: readonly string[],
): Promise<boolean> {
  const left = open.filter((uid) => unseenOf(state, uid) !== null);
  const taken = await acceptOpen(
    actions,
    open.filter((uid) => !left.includes(uid)),
  );
  const [first] = left;
  if (!taken || first === undefined) return taken;
  return attempt(lineOf("item", first), () => Promise.reject(new Error(GATE.notShown)));
}

/**
 * A with a group chosen: accept its open members, one after another, then go to the next decision — a refusal leaves the
 * group chosen. false — no group is chosen, A is the item's.
 */
export function acceptChosen(state: CompareState, actions: CompareActions): boolean {
  const { k } = at(state);
  const d = now.order[k];
  if (!now.chosen || d?.kind !== "group") return false;
  const next = now.order[(k + 1) % now.order.length];
  void acceptShown(state, actions, d.open).then((taken) => {
    // The person moved on meanwhile: their place is theirs.
    if (taken && next && next !== d && now.chosen === d.key) goTo(next, state, actions);
  });
  return true;
}
