// The lens that opens by itself: selecting an item opens its lens — on any element with something to show, whatever its size or
// how many changes it holds (the change is accepted in the lens, its changes side by side, brought up close); a small element
// (`AUTO_LENS_SMALL_PX`) comes up ×4. The change only a state shows opens it whatever the switch. One no version draws, a group —
// the lens stays closed. Kinds of changes the lens is in the way of are left out only once people's feedback names them. The verdict is taken once a selection, when the element is on the page and the page is compared (`lensCall`):
// the lens's own scale or the window changing later neither opens nor closes it. It opens after a short pause, so J / K through the
// list do not ask the agents to measure every item on the way; stepping to another item closes the one that was open.
// Esc or Z closing the lens on an item is the person's word for that item: it does not open again until the selection leaves it
// and comes back. The switch is the screen's own and the browser remembers it (on by default — by the rule; off — only by hand and
// the state's rule); the session knows nothing of it — it is only «open the lens» and «close the lens» said at the right moments.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { liveMembers } from "../../../compare/group-lens.js";
import type { Group } from "../../../compare/groups.js";
import { type LensOpen, subjectKey } from "../../../compare/lens-subject.js";
import { type Entry, hasLens } from "../../../compare/list.js";
import { pickedEntry } from "../../../compare/rows.js";
import type { ElementBoxes } from "../../../compare/session.js";
import { remembered } from "../lib/remembered";
import { lensView, openGroupLens, openLens } from "./lens-view";
import type { CompareActions, CompareState } from "./model";
import { useDecide } from "./panel/decide";
import { comparingNow } from "./screenSays";
import { useViewLayout } from "./view-zoom";

/** How long a selection stays put before its lens opens. */
export const AUTO_LENS_DELAY_MS = 150;

/**
 * An element smaller than this on screen — its larger side in the larger version, the site's px times the frames' scale — is
 * brought up close by itself. Measured on the demo's branches and three projects: a checkbox, an
 * icon, a badge, a number in a row; a button with a word in it, a heading, a row of a list are not.
 */
export const AUTO_LENS_SMALL_PX = 32;
/** The zoom a lens opened for a small element starts at: the site's pixels ×4. */
export const AUTO_LENS_SMALL_ZOOM = 4;

/**
 * The switch. «on» — the lens opens by the rule (`lensCall`); «off» — only by hand, and on an item only a state shows. On by
 * default; before, «on» opened it on every item with a lens — it means the rule now; «off» stays off.
 */
export const autoLens = remembered<"on" | "off", "on">("twinfork.autoLens", ["on", "off"], "on", {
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
 * What the screen does about the lens now (switch on): the choice `moved` to another subject — close the lens that is not on it;
 * open the lens of what they chose when it opens by itself (`openable`), the lens is closed and they did not close it on that.
 * A lens the person opened on what is chosen now — a group's over the edit's alike elements, an item's by Z — is theirs: it stays
 * while the choice does. `shown` — what is in the lens and `dismissed` — what they closed it on, as `subjectKey` words; `wanted` —
 * what they chose (the group chosen, else the item selected).
 */
export function autoLensStep(s: {
  shown: string | null;
  wanted: LensOpen | null;
  openable: boolean;
  dismissed: string | null;
  moved: boolean;
}): { close: boolean; open: LensOpen | null } {
  const want = subjectKey(s.wanted);
  const close = s.moved && s.shown !== null && s.shown !== want;
  const open = s.shown === null && s.wanted && s.openable && s.dismissed !== want ? s.wanted : null;
  return { close, open };
}

/** Why the lens opens by itself: the element is small (it comes up ×4), only a state shows the change, or it is any other element. */
export type LensCall = "small" | "element" | "state";

/**
 * Whether the selected item's lens opens by itself, and why; null — it does not; undefined — not known yet (its element's box has
 * not come). `boxes` — the element in each version's snapshot; `scale` — the frames' scale on screen (the page's, never the lens's);
 * `inState` — only a state of the element shows the change.
 */
export function lensCall(s: {
  boxes: ElementBoxes | undefined;
  scale: number;
  inState: boolean;
}): LensCall | null | undefined {
  if (s.inState) return "state";
  if (!s.boxes) return undefined;
  const drawn = [s.boxes.base, s.boxes.branch].filter(
    (b): b is { w: number; h: number } => !!b && b.w > 0 && b.h > 0,
  );
  // No version draws it: the lens would show two empty crops.
  if (!drawn.length) return null;
  const larger = Math.max(...drawn.map((b) => Math.max(b.w, b.h)));
  return larger * s.scale < AUTO_LENS_SMALL_PX ? "small" : "element";
}

/**
 * The screen may take the verdict now: the page is opened and compared, the versions show the same state, and nothing plays or
 * records — what the person sees then is not the element's to judge, and the page may still go elsewhere.
 */
export const lensMayCall = (
  s: Pick<
    CompareState,
    | "status"
    | "diff"
    | "held"
    | "requests"
    | "entries"
    | "recording"
    | "run"
    | "diverged"
    | "scenarios"
  >,
): boolean =>
  !comparingNow(s) &&
  !s.recording &&
  !s.diverged &&
  !s.scenarios.active &&
  !(s.run && s.run.status.state === "running");

/** The screen's follower: reads the selection and the lens, says «open» / «close» to the session. */
export function useAutoLensFollow(state: CompareState, actions: CompareActions) {
  const on = useAutoLens();
  const { k: scale } = useViewLayout();
  const { chosen } = useDecide();
  const selected = pickedEntry(state.selection);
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
  const want = subjectKey(wanted);
  // The verdict, once a selection: taken when it can be, kept while the selection stays (`lensCall`).
  const verdict = useRef<{ want: string | null; call: LensCall | null | undefined }>({
    want: null,
    call: undefined,
  });
  if (verdict.current.want !== want) verdict.current = { want, call: undefined };
  const inState = wanted?.kind === "item" && !!state.inState[wanted.uid];
  if (verdict.current.call === undefined && wanted?.kind === "item" && entry && hasLens(entry)) {
    if (inState) verdict.current.call = "state";
    else if (lensMayCall(state))
      verdict.current.call = lensCall({
        boxes: state.boxes[entry.uid],
        scale,
        inState,
      });
  }
  const call = verdict.current.call;
  // A group's lens is its card's «Lens» or Z: its shape is the group's own, not an element's.
  const openable = wanted?.kind === "item" && !!call && (on || call === "state");

  const shown = subjectKey(held);
  const [dismissed, setDismissed] = useState<string | null>(null);

  // The person closing the lens on what they chose — or any lens while the choice stays — dismisses it there; another choice
  // forgets that. Closing a group's lens that had its member large leaves that member selected: it is dismissed with the group.
  const was = useRef({ want, shown });
  const moved = was.current.want !== want;
  // The lens this follower closed itself (the choice moved): its closing is no word of the person's.
  const selfClosed = useRef<string | null>(null);
  useEffect(() => {
    const before = was.current;
    was.current = { want, shown };
    const ours = before.shown !== null && selfClosed.current === before.shown;
    if (shown === null) selfClosed.current = null;
    const closed =
      !ours &&
      before.shown !== null &&
      shown === null &&
      (before.shown === before.want || before.want === want);
    const memberLeft = closed && before.want !== want && wanted?.kind === "item";
    if (before.want !== want && !memberLeft) setDismissed(null);
    else if (closed) setDismissed(want);
    else if (shown === want) setDismissed(null);
  }, [want, shown, wanted?.kind]);

  const { close, open } = autoLensStep({ shown, wanted, openable, dismissed, moved });
  const shownRef = useRef(shown);
  shownRef.current = shown;
  // A new object every render: the timer goes by its word, and reads the object when it fires.
  const openKey = subjectKey(open);
  const opening = useRef(open);
  opening.current = open;
  const why = useRef(call);
  why.current = call;
  // An item only a state shows opens its lens whatever the switch: the page cannot show it.
  const active = on || inState;
  useEffect(() => {
    if (!active) return;
    if (close) {
      selfClosed.current = shownRef.current;
      openLens(actions, null);
      return;
    }
    if (!openKey) return;
    const timer = setTimeout(() => {
      const o = opening.current;
      if (o?.kind === "group") openGroupLens(actions, o.key);
      else if (o) {
        openLens(actions, o.uid);
        // A small element comes up ×4 («Fit» brings it at most ×2); any other starts at «Fit», whatever the last one had.
        if (why.current === "small")
          lensView.set({ zoom: AUTO_LENS_SMALL_ZOOM, scroll: 0, scrollX: 0 });
        else if (why.current === "element") lensView.set({ zoom: "fit", scroll: 0, scrollX: 0 });
      }
    }, AUTO_LENS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [active, close, openKey, actions]);
}
