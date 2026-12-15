// The lens that opens by itself: with the switch on, selecting an item that
// has a lens (`hasLens`) opens it — after a short pause, so J / K through the list do not ask the agents to measure
// every item on the way — and stepping to an item that has none, or to another one, closes the one that was open.
// Esc or Z closing the lens on an item is the person's word for that item: it does not open again until the selection
// leaves it and comes back. The switch is the screen's own and the browser remembers it (off by default); the session
// knows nothing of it — it is only «open the lens» and «close the lens» said at the right moments.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { liveMembers } from "../../../compare/group-lens.js";
import { type Group, groupByKey } from "../../../compare/groups.js";
import { type LensOpen, subjectKey } from "../../../compare/lens-subject.js";
import { type Entry, hasLens } from "../../../compare/list.js";
import { remembered } from "../lib/remembered";
import { openGroupLens, openLens } from "./lens-view";
import type { CompareActions, CompareState } from "./model";
import { useDecide } from "./panel/decide";

/** How long a selection stays put before its lens opens. */
export const AUTO_LENS_DELAY_MS = 150;

export const autoLens = remembered<"on" | "off", "off">("twinfork.autoLens", ["on", "off"], "off", {
  crossTab: true,
});

export const isAutoLens = (): boolean => autoLens.get() === "on";
export const toggleAutoLens = () => autoLens.set(isAutoLens() ? "off" : "on");
export const useAutoLens = (): boolean => useSyncExternalStore(autoLens.subscribe, isAutoLens);

/**
 * A group has a lens when it is a group of changes and one of its members is live on screen (the session then
 * decides the shape, `groupLensShape`) — what its card's «Lens» button, Z on it and the automatic lens go by.
 */
export const groupHasLens = (group: Group | undefined, entries: readonly Entry[]): boolean =>
  !!group && group.kind === "change" && liveMembers(group, entries).length > 0;

/**
 * What the screen does about the lens now (switch on): close the lens that is not on what the person chose, open the lens of
 * what they chose when it has one, the lens is closed and they did not close it on that. `shown` — what is in the lens and
 * `dismissed` — what they closed it on, as `subjectKey` words; `wanted` — what they chose (the group chosen, else the item
 * selected), `openable` — it has a lens.
 */
export function autoLensStep(s: {
  shown: string | null;
  wanted: LensOpen | null;
  openable: boolean;
  dismissed: string | null;
}): { close: boolean; open: LensOpen | null } {
  const want = subjectKey(s.wanted);
  const close = s.shown !== null && s.shown !== want;
  const open = s.shown === null && s.wanted && s.openable && s.dismissed !== want ? s.wanted : null;
  return { close, open };
}

/** The screen's follower: reads the selection and the lens, says «open» / «close» to the session. */
export function useAutoLensFollow(state: CompareState, actions: CompareActions) {
  const on = useAutoLens();
  const { chosen } = useDecide();
  const selected = state.selection?.kind === "entry" ? state.selection.uid : null;
  const held = state.lensSubject;
  // A group's lens with its member large (B) selects that member, which ends the choice (decide.ts): a member of the group
  // in the lens selected is still the group.
  const ownMember =
    held?.kind === "group" &&
    selected !== null &&
    (state.lensGroup?.members.includes(selected) ?? false);
  const wanted: LensOpen | null = chosen
    ? { kind: "group", key: chosen }
    : ownMember
      ? { kind: "group", key: held.key }
      : selected
        ? { kind: "item", uid: selected }
        : null;
  const entry = selected ? state.entries.find((e) => e.uid === selected) : undefined;
  const openable =
    wanted?.kind === "group"
      ? ownMember || groupHasLens(groupByKey(state.entries, wanted.key), state.entries)
      : !!entry && hasLens(entry);
  const want = subjectKey(wanted);
  const shown = subjectKey(held);
  const [dismissed, setDismissed] = useState<string | null>(null);

  // The person closing the lens on what they chose dismisses it there; another choice forgets that. Closing a group's
  // lens that had its member large leaves that member selected: it is dismissed with the group.
  const was = useRef({ want, shown });
  useEffect(() => {
    const before = was.current;
    was.current = { want, shown };
    const closed = before.shown !== null && shown === null && before.shown === before.want;
    const memberLeft = closed && before.want !== want && wanted?.kind === "item";
    if (before.want !== want && !memberLeft) setDismissed(null);
    else if (closed) setDismissed(want);
    else if (shown === want) setDismissed(null);
  }, [want, shown, wanted?.kind]);

  const { close, open } = autoLensStep({ shown, wanted, openable, dismissed });
  // A new object every render: the timer goes by its word, and reads the object when it fires.
  const openKey = subjectKey(open);
  const opening = useRef(open);
  opening.current = open;
  // An item only a state shows opens its lens whatever the switch: the page cannot show it.
  const active = on || (wanted?.kind === "item" && !!state.inState[wanted.uid]);
  useEffect(() => {
    if (!active) return;
    if (close) {
      openLens(actions, null);
      return;
    }
    if (!openKey) return;
    const timer = setTimeout(() => {
      const o = opening.current;
      if (o?.kind === "group") openGroupLens(actions, o.key);
      else if (o) openLens(actions, o.uid);
    }, AUTO_LENS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [active, close, openKey, actions]);
}
