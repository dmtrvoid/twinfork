// The lens that opens by itself: selecting an item opens its lens when the lens shows the whole element
// clearly larger than the page does (`AUTO_LENS_GAIN`); a small element (`AUTO_LENS_SMALL_PX`) comes up ×4. An element the page
// shows as large — a whole screen, a form — stays on the page, its decision on a line under it (ChangeBar.tsx). The change only a state shows opens it whatever the switch. One no version draws, a group —
// the lens stays closed. The verdict is taken once a selection, when the element is on the page and the page is compared (`lensCall`):
// the lens's own scale or the window changing later neither opens nor closes it. It opens after a short pause, so J / K through the
// list do not ask the agents to measure every item on the way; stepping to another item closes the one that was open.
// Esc or Z closing the lens on an item is the person's word for that item: it does not open again until the selection leaves it
// and comes back. The switch is the screen's own and the browser remembers it (on by default — by the rule; off — only by hand and
// the state's rule); the session knows nothing of it — it is only «open the lens» and «close the lens» said at the right moments.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { liveMembers } from "../../../compare/group-lens.js";
import type { Group } from "../../../compare/groups.js";
import { type LensOpen, subjectKey } from "../../../compare/lens-subject.js";
import { type Entry, hasLens, isChecking, isElement } from "../../../compare/list.js";
import { partOf } from "../../../compare/parts-here.js";
import { pickedEdit, pickedEntry } from "../../../compare/rows.js";
import type { ElementBoxes } from "../../../compare/session.js";
import { remembered } from "../lib/remembered";
import { createStore } from "../store";
import { LENS_ZOOM_MIN, type LensZoom, useStageSize } from "./geometry";
import { type LargestBox, wholeScale } from "./lens-gain";
import { lensView, openGroupLens, openLens } from "./lens-view";
import { type CompareActions, type CompareState, useCompare } from "./model";
import { useDecide } from "./panel/decide";
import { useReasonsOn } from "./panel/reason-mode";
import { comparingNow } from "./screenSays";
import { useSplitAxis } from "./split-axis";
import { useViewLayout } from "./view-zoom";

/** How long a selection stays put before its lens opens. */
export const AUTO_LENS_DELAY_MS = 150;

/**
 * An element smaller than this on screen — its larger side in the larger version, the site's px times the frames' scale — is
 * brought up close by itself. Measured on the demo's branches and three projects: a checkbox, an
 * icon, a badge, a number in a row; a button with a word in it, a heading, a row of a list are not.
 */
export const AUTO_LENS_SMALL_PX = 32;
/** How much larger than on the page the lens must show the whole element to open by itself. */
export const AUTO_LENS_GAIN = 1.25;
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

/** The item whose lens the person asked for on the page; null — none waits. The follower opens it, whatever the switch. */
const asked = createStore<{ uid: string | null }>({ uid: null });

/**
 * The person asked for a change on the page (src/agent/pick.ts): it is selected and opened large — an element's lens, a value's
 * band «Data»; one with neither is selected alone, its card has the rest.
 */
export function openChange(
  uid: string,
  state: Pick<CompareState, "entries">,
  actions: Pick<CompareActions, "select" | "openData" | "setPanelOpen">,
) {
  const entry = state.entries.find((e) => e.uid === uid);
  actions.setPanelOpen(true);
  actions.select(uid);
  if (entry?.kind === "data") actions.openData(uid);
  asked.set({ uid: entry && hasLens(entry) ? uid : null });
  pageChange.set({ closed: null });
}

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

/**
 * The change shown on the page itself, its decision on the line under the site (ChangeBar.tsx); null — none is. `closed` — the one
 * the person put the line away on: it does not come back until the selection leaves it, or the person asks for it on the page.
 */
const pageChange = createStore<{ uid: string | null; closed: string | null }>({
  uid: null,
  closed: null,
});
export const closePageChange = () => pageChange.set({ closed: pageChange.get().uid });
export const usePageChange = (): string | null =>
  useSyncExternalStore(pageChange.subscribe, pageChange.get).uid;

/**
 * Why the lens opens by itself: the element is small (it comes up ×4), only a state shows the change, or the lens shows it
 * larger. «page» — it does not: the page shows the element as large.
 */
export type LensCall = "small" | "element" | "state" | "page";

/**
 * Whether the selected item's lens opens by itself, and why; null — it does not; undefined — not known yet (its element's box has
 * not come). `boxes` — the element in each version's snapshot; `scale` — the frames' scale on screen (the page's, never the lens's);
 * `inState` — only a state of the element shows the change; `whole` — the scale the lens shows the whole of a box at (lens-gain.ts),
 * none — not weighed (a narrow window's sheet).
 */
export function lensCall(s: {
  boxes: ElementBoxes | undefined;
  scale: number;
  inState: boolean;
  whole?: (box: { w: number; h: number }) => number;
}): LensCall | null | undefined {
  if (s.inState) return "state";
  if (!s.boxes) return undefined;
  const drawn = [s.boxes.base, s.boxes.branch].filter(
    (b): b is { w: number; h: number } => !!b && b.w > 0 && b.h > 0,
  );
  // No version draws it: the lens would show two empty crops.
  if (!drawn.length) return null;
  const box = largest(drawn);
  if (Math.max(box.w, box.h) * s.scale < AUTO_LENS_SMALL_PX) return "small";
  return s.whole && s.whole(box) < s.scale * AUTO_LENS_GAIN ? "page" : "element";
}

const largest = (boxes: readonly { w: number; h: number }[]) => ({
  w: Math.max(0, ...boxes.map((b) => b.w)),
  h: Math.max(0, ...boxes.map((b) => b.h)),
});

/**
 * The screen may take the verdict now: the page is opened and compared, the versions show the same state, and nothing plays or
 * records — what the person sees then is not the element's to judge, and the page may still go elsewhere. The window coming back
 * after a show is no play: the lens takes over from it.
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
    | "showing"
  >,
): boolean =>
  !comparingNow(s) &&
  !s.recording &&
  (!s.showing || s.showing.phase === "out") &&
  !s.diverged &&
  !s.scenarios.active &&
  !(s.run && s.run.status.state === "running");

/**
 * Whether the lens is worth taking to the chosen edit's part of an element (compare/edit-part.ts): it shows the part clearly larger
 * than the whole element. A part spread over the element is not: the element whole is the closest look there is.
 */
export function partWorth(
  part: ElementBoxes,
  element: ElementBoxes | undefined,
  whole: (box: { w: number; h: number }) => number,
): boolean {
  const [of, all] = [part, element].map((b) =>
    largest([b?.base, b?.branch].filter((x) => !!x)),
  ) as [LargestBox, LargestBox];
  return of.w > 0 && all.w > 0 && whole(of) >= whole(all) * AUTO_LENS_GAIN;
}

/**
 * Whether the lens brings an element closer than the page shows it: the rule of the lens that opens by itself (`lensCall`). A
 * branch told as reasons offers no lens where it does not: on a scene as large as the screen it shows the same size, cut. Not
 * measured yet, or a narrow window's sheet — it is offered.
 */
export function useLensAdds(
  wide: boolean,
): (boxes: ElementBoxes | undefined, inState?: boolean) => boolean {
  const { mode } = useCompare().state;
  const { k: scale } = useViewLayout();
  const size = useStageSize();
  const split = useSplitAxis();
  const whole = wide
    ? (box: { w: number; h: number }) => wholeScale(size, mode, split, box).whole
    : undefined;
  return (boxes, inState = false) => {
    const call = lensCall({ boxes, scale, inState, whole });
    return call !== "page" && call !== null;
  };
}

/** The screen's follower: reads the selection and the lens, says «open» / «close» to the session. */
export function useAutoLensFollow(state: CompareState, actions: CompareActions, wide: boolean) {
  const on = useAutoLens();
  const { k: scale } = useViewLayout();
  const size = useStageSize();
  const split = useSplitAxis();
  const scales = (box: { w: number; h: number }) => wholeScale(size, state.mode, split, box);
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
        : // A part of the open change is in the lens with no item chosen: the lens is what they chose.
          held?.kind === "item" && partOf(held.uid) !== null
          ? held
          : null;
  const entry = selected ? state.entries.find((e) => e.uid === selected) : undefined;
  const want = subjectKey(wanted);
  // What the chosen edit made of the element: weighed once a choice, before the verdict — the lens is of that part then.
  const part =
    wide && wanted?.kind === "item" && state.part?.uid === wanted.uid ? state.part : null;
  const partKey = part && `${part.uid} ${part.edit}`;
  const worth = useRef<{ key: string | null; is: boolean }>({ key: null, is: false });
  if (worth.current.key !== partKey)
    worth.current = {
      key: partKey,
      is: !!part && partWorth(part.boxes, state.boxes[part.uid], (box) => scales(box).whole),
    };
  const whole = useSyncExternalStore(lensView.subscribe, () => lensView.get().whole);
  const onPart = worth.current.is && !whole;
  // Said before the lens opens: it comes up on the part at once.
  useEffect(() => actions.setLensPart(onPart), [onPart, actions]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another choice starts on its own change, fitted
  useEffect(
    () => lensView.set({ whole: false, zoom: "fit", scroll: 0, scrollX: 0, row: null }),
    [partKey],
  );
  const boxes = worth.current.is && part ? part.boxes : entry && state.boxes[entry.uid];
  const pick = partKey ?? want;
  // The verdict, once a selection: taken when it can be, kept while the selection stays (`lensCall`).
  const verdict = useRef<{ want: string | null; call: LensCall | null | undefined }>({
    want: null,
    call: undefined,
  });
  if (verdict.current.want !== pick) verdict.current = { want: pick, call: undefined };
  const inState = wanted?.kind === "item" && !!state.inState[wanted.uid];
  if (verdict.current.call === undefined && wanted?.kind === "item" && entry && hasLens(entry)) {
    if (inState) verdict.current.call = "state";
    else if (lensMayCall(state))
      verdict.current.call = lensCall({
        boxes,
        scale,
        inState,
        whole: wide ? (box) => scales(box).whole : undefined,
      });
  }
  const call = verdict.current.call;
  // A group's lens is its card's «Lens» or Z: its shape is the group's own, not an element's.
  const forced = useSyncExternalStore(asked.subscribe, asked.get).uid;
  const byHand = wanted?.kind === "item" && wanted.uid === forced;
  const openable =
    wanted?.kind === "item" && !!call && call !== "page" && (on || call === "state" || byHand);

  const shown = subjectKey(held);
  const [dismissed, setDismissed] = useState<string | null>(null);

  // The person closing the lens on what they chose — or any lens while the choice stays — dismisses it there; another choice
  // forgets that. Closing a group's lens that had its member large leaves that member selected: it is dismissed with the group.
  const edit = pickedEdit(state.selection);
  const was = useRef({ want, shown, edit });
  const moved = was.current.want !== want;
  // The lens this follower closed itself (the choice moved): its closing is no word of the person's.
  const selfClosed = useRef<string | null>(null);
  useEffect(() => {
    const before = was.current;
    was.current = { want, shown, edit };
    const ours = before.shown !== null && selfClosed.current === before.shown;
    if (shown === null) selfClosed.current = null;
    const closed =
      !ours &&
      before.shown !== null &&
      shown === null &&
      (before.shown === before.want || before.want === want);
    const memberLeft = closed && before.want !== want && wanted?.kind === "item";
    // Another edit of the same element is another choice.
    const other = before.edit !== null && edit !== null && before.edit !== edit;
    if ((before.want !== want && !memberLeft) || other) setDismissed(null);
    else if (closed) setDismissed(want);
    else if (shown === want) setDismissed(null);
  }, [want, shown, edit, wanted?.kind]);

  // Asked for by hand: answered once its lens is open, given up once another thing is chosen.
  useEffect(() => {
    if (forced && (shown === want || !byHand || call === "page")) asked.set({ uid: null });
  }, [forced, shown, want, byHand, call]);

  // Decided on the line under the site: the page shows the element as large as the lens would, or it has no lens (it only moved).
  const { closed } = useSyncExternalStore(pageChange.subscribe, pageChange.get);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another choice forgets the line put away
  useEffect(() => pageChange.set({ closed: null }), [pick]);
  const told = useReasonsOn();
  const onPage =
    wide &&
    // A branch told as reasons is decided in the panel, on its open change: no line of the list's own under the site.
    !told &&
    wanted?.kind === "item" &&
    shown === null &&
    entry &&
    isElement(entry) &&
    entry.live &&
    !isChecking(entry) &&
    entry.uid !== closed &&
    (hasLens(entry) ? call === "page" || call === null : lensMayCall(state))
      ? entry.uid
      : null;
  useEffect(() => pageChange.set({ uid: onPage }), [onPage]);
  useEffect(() => () => pageChange.set({ uid: null }), []);

  const { close, open } = autoLensStep({
    shown,
    wanted,
    openable,
    dismissed: byHand ? null : dismissed,
    moved,
  });
  const shownRef = useRef(shown);
  shownRef.current = shown;
  // A new object every render: the timer goes by its word, and reads the object when it fires.
  const openKey = subjectKey(open);
  const opening = useRef(open);
  opening.current = open;
  const why = useRef(call);
  why.current = call;
  // Too tall to show whole across its slot: opened at the scale it shows whole at.
  const start = useRef<LensZoom>("fit");
  const drawn = boxes;
  const at = drawn && wide ? scales(largest([drawn.base, drawn.branch].filter((b) => !!b))) : null;
  start.current = at && at.whole < at.fit ? Math.max(LENS_ZOOM_MIN, at.whole) : "fit";
  // An item only a state shows opens its lens whatever the switch: the page cannot show it.
  const active = on || inState || byHand;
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
        else if (why.current === "element")
          lensView.set({ zoom: start.current, scroll: 0, scrollX: 0 });
      }
    }, AUTO_LENS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [active, close, openKey, actions]);
}
