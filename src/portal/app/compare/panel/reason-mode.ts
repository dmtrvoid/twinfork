// What the screen around the panel knows of a branch told as reasons: that it is told so (no line of the list's own under the
// site, no walk of its keys), what stands in the lens's place for the open change, and what Z does on it. The open change
// (open-change.tsx) writes it, whether the panel is folded or not.
import { useSyncExternalStore } from "react";
import type { KeyId } from "../../../../compare/keytable.js";
import type { Decision } from "../../../../reasons/types.js";
import type { LinesAt } from "../../../../review/types.js";
import { createStore } from "../../store";
import { type CompareState, canDecide, type Decided, useCompare } from "../model";
import type { About, Draft, SaidText, Send } from "./CommentBox";
import type { Main, Shown } from "./shown-of";

// --- whether the branch is told as reasons -------------------------------------------------------------------------------

/** The pair whose branch has a telling: of the pair, not of the panel — folded, it is told all the same. */
const told = createStore<{ hash: string | null }>({ hash: null });
export const setTold = (hash: string | null) => told.set({ hash });

/** `useReasonsOn` for what is no component: the keys, the controller. */
export const isTold = (hash: string | undefined): boolean =>
  hash !== undefined && told.get().hash === hash;

/** How many of its changes, and of the parts of those not accepted whole, are accepted: «Start over» says that they go. */
const taken = createStore<{ n: number }>({ n: 0 });
export const setChangesAccepted = (n: number) => taken.set({ n });
export const useChangesAccepted = (): number => {
  const { n } = useSyncExternalStore(taken.subscribe, taken.get);
  return useReasonsOn() ? n : 0;
};

/** The pair has a telling of its branch: the list is the reasons, Twinfork's own rows are a check. */
export const useReasonsOn = (): boolean => {
  const hash = useCompare().state.view?.hash;
  const of = useSyncExternalStore(told.subscribe, told.get).hash;
  return of !== null && of === hash;
};

/** The comments that stand in the cards of the changes, by id: the block «To the whole branch» leaves them there. */
const inCards = createStore<{ ids: ReadonlySet<string> }>({ ids: new Set() });
export const setNotesInCards = (ids: ReadonlySet<string>) => inCards.set({ ids });
export const useNotesInCards = (): ReadonlySet<string> =>
  useSyncExternalStore(inCards.subscribe, inCards.get).ids;

// --- «1 to show» of the head ------------------------------------------------------------------------------------------------

const leftOpens = createStore({ there: false });
/** The changes are here, so there is a first one to go to (review/left.ts); false — the branch has no telling, or it has not come. */
export const setLeftOpens = (there: boolean) => {
  if (leftOpens.get().there !== there) leftOpens.set({ there });
};
export const useLeftOpens = (): boolean =>
  useSyncExternalStore(leftOpens.subscribe, leftOpens.get).there;

/**
 * The numbers of the changes shown whole on this commit, in this tab (shown-of.ts `allShown`): the keeper does not know it, to it
 * every card is still to be shown.
 */
const shown = createStore<{ of: ReadonlySet<number> }>({ of: new Set() });
export const setShownChanges = (of: ReadonlySet<number>) => shown.set({ of });
export const shownChanges = (): ReadonlySet<number> => shown.get().of;
export const useShownChanges = (): ReadonlySet<number> =>
  useSyncExternalStore(shown.subscribe, shown.get).of;

// --- lines of the open change's code, pressed ----------------------------------------------------------------------------

/** The lines the comment being written is about (null — none), and what a press on a line's number does: they become those. */
export interface CodePick {
  lines: LinesAt | null;
  pick: (at: LinesAt) => void;
}
const codePick = createStore<{ of: CodePick | null }>({ of: null });
/** Null — no change is open. */
export const setCodePick = (of: CodePick | null) => codePick.set({ of });
export const useCodePick = () => useSyncExternalStore(codePick.subscribe, codePick.get).of;

// --- whose the decision keys are -------------------------------------------------------------------------------------------

/** The keys the open change takes from the list. */
export type ChangeKey = Extract<
  KeyId,
  "accept" | "undo-accept" | "remark" | "code" | "record" | "next" | "prev"
>;
let changeKeys: ((key: ChangeKey) => boolean) | null = null;
/** What they do on the open change (open-change.tsx); false — not its key now. null — there is no panel: it broke. */
export const setChangeKeys = (press: ((key: ChangeKey) => boolean) | null) => {
  changeKeys = press;
};
/**
 * The one answer to «whose is this key» (keys.ts and the record button ask it, past what the review allows at all): true — the
 * open change's, and it is done; false — the list's, as in any other branch. The panel broken (PanelError.tsx), an accept, or
 * its undo, is nobody's: never an item's of the list they do not decide by.
 */
export const pressChangeKey = (key: ChangeKey, hash: string | undefined): boolean => {
  if (!isTold(hash)) return false;
  if (changeKeys) return changeKeys(key);
  return key === "accept" || key === "undo-accept";
};

// --- Z on the open change ------------------------------------------------------------------------------------------------

let lensOpener: (() => void) | null = null;
/** What opens the lens on the open change's place; null — it has none on screen. */
export const setReasonLens = (open: (() => void) | null) => {
  lensOpener = open;
};
/** Z with no lens open: the open change's place comes first; false — it has none. */
export const openReasonLens = (): boolean => {
  lensOpener?.();
  return lensOpener !== null;
};

// --- where the lens stands for the reason in focus: the branch alone with «NEW» (a place base has none of), or the rows of
// its parts (a new feature told with parts) — the lens of a reason with parts is its parts, nothing else ---------------------

export interface PartRow {
  name: string;
  /** On the screen the reason's steps end on; else it has a way of its own («▸ Show»). */
  here: boolean;
  /** …and the steps stopped before it: where the part is, nobody knows. */
  lost?: boolean;
  accepted: boolean;
  /** Was it shown: only then it is accepted. */
  shown: Shown;
  /** What the agent settled in it by itself. */
  decisions?: readonly Decision[];
}
export interface NewPlace {
  name: string;
  what: string;
  look: string | null;
  /** Base has none of it: the branch alone, «Branch only». */
  isNew: boolean;
  /** The reason's parts; null — it is one thing. */
  parts: PartRow[] | null;
}
/** What the rows of the parts do: the reason's block hands them over while it is in focus. */
export interface PartHands {
  accept(part: number): void;
  show(part: number): void;
  comment(part: number, said: SaidText, about: About | null): Promise<boolean>;
  /** Its number on the site was pressed. */
  choose(part: number): void;
}
const newPlace = createStore<{ place: NewPlace | null }>({ place: null });
export const setNewPlace = (place: NewPlace | null) => newPlace.set({ place });
/** A number of a change pressed on the site: that change opens (open-change.tsx). */
let opener: ((n: number) => void) | null = null;
export const setChangeOpener = (open: ((n: number) => void) | null) => {
  opener = open;
};
export const openChangeNow = (n: number) => opener?.(n);
/** The reason in focus as the lens shows it; null — the lens is the list's own. */
export const useNewPlace = (): NewPlace | null =>
  useSyncExternalStore(newPlace.subscribe, newPlace.get).place;
/** The hands of the rows on screen: read on a press, so no row is drawn again for them. */
let partHands: PartHands | null = null;
export const setPartHands = (hands: PartHands | null) => {
  partHands = hands;
};
export const partHandsNow = (): PartHands | null => partHands;

// --- the buttons over the site — under the lens, and on the card at the change's place with the panel folded: what is decided by
// them is the open change, not the list's item that is lit there ---------------------------------------------------------

export interface SiteDecision {
  /** The key of the open change, or of the part they are of. */
  id: string;
  /** The open change: its number in the list and its name. */
  n: number;
  name: string;
  /** How many parts it has; 0 — it is one thing. */
  parts: number;
  /** The part the lens shows, when the change has parts (`listed` — in its card); none — the change is one thing. */
  part: { at: number; name: string; listed: boolean } | null;
  /**
   * Where its card stands with no lens open (ChangeCard.tsx): at its `place`, whose rect the page says; in the `corner` — the page
   * has no place of it. Null — the way to it is walked, or shown: where it ends is not known yet.
   */
  card: "place" | "corner" | null;
  /** The lens stands on the change's place, or on a part of it; else on another element the person looks at. */
  atPlace: boolean;
  accepted: boolean;
  /** What the main button does; of a part accepted — on to the next one nobody has seen, or nothing. */
  main: Main;
  /** What the button that shows it is called (`wayWords`); null — it has no way to be shown by. */
  way: string | null;
  /**
   * What is on screen can be decided here: the change was shown, and of one with parts the lens stands on a part. Else only
   * the panel decides — the lens says whose it is.
   */
  here: boolean;
  /** Its comment box is open in the lens. */
  writing: boolean;
  /** What that comment is about; null — the whole of it. */
  about: About | null;
  error: string | null;
}
export interface SiteHands {
  /** What the main button does (`SiteDecision.main`). */
  main(): void;
  undo(): void;
  write(open: boolean): void;
  /** The comment is about the whole again. */
  whole(): void;
  comment: Send;
  /** What is typed on it: the card's box goes on with it when the lens closes. */
  draft: Draft;
  /** «Show the way» or «Show again», «Code»: with the panel folded they stand here, as in the card. */
  show(): void;
  code(): void;
}
const siteDecision = createStore<{ of: SiteDecision | null }>({ of: null });
export const setSiteDecision = (of: SiteDecision | null) => {
  const was = siteDecision.get().of;
  if (JSON.stringify(was) !== JSON.stringify(of)) siteDecision.set({ of });
};
/** What those buttons decide; null — no change is open. */
export const useSiteDecision = (): SiteDecision | null =>
  useSyncExternalStore(siteDecision.subscribe, siteDecision.get).of;
/**
 * What a decision key pressed in a site is of on a branch told as reasons (`pointAt`): the open change, or the part the buttons
 * over the site are of; null — none is open, or nothing is decided on this commit. Undefined — the branch is not told: the
 * selected item.
 */
export const changeDecided = (
  state: Pick<CompareState, "view" | "pair">,
): Decided | null | undefined => {
  if (!isTold(state.view?.hash)) return undefined;
  const { of } = siteDecision.get();
  return of && canDecide(state) ? { id: of.id, accepted: of.accepted } : null;
};
/** What they do: read on a press. */
let siteHands: SiteHands | null = null;
export const setSiteHands = (hands: SiteHands | null) => {
  siteHands = hands;
};
export const siteHandsNow = (): SiteHands | null => siteHands;
