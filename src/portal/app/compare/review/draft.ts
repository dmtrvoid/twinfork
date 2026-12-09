// What the comment box holds between two drawings of it: the words typed and not
// saved, the item they were asked for, and the selection the box last saw. The box is drawn with the panel — folded
// and unfolded (L), moved (Shift+L), the window across the 1100 px threshold — and a drawing is a new component: what
// lived in its state was lost. Here it lives for the page's life and nowhere else (not in the browser's storage: a
// reload is a new page, and a typed draft makes the browser ask before one — `useLeaveGuard`). It belongs to one pair
// (the `DraftOwner`, its hash): the screen of the pair may go and come back, another pair's box does not meet these words.
//
// The box speaks of one item at a time, but words typed about another are not thrown away
// when it is asked about an item of its own — they are `parked` with their item and come back when the box speaks of
// that item again (a C or «✎ Comment» there, or the item selected with nothing typed).
import { createContext, useContext, useSyncExternalStore } from "react";
import type { SayInput } from "../../../../review/types.js";
import { LENS_WORDS } from "../../../../text/lens-words.js";
import { createStore } from "../../store";
import type { ComposerTarget } from "../model";
import { composerTargetOf } from "./comment-subject";

/** Words typed about an item the box is not speaking of now, and what they were asked as (a comment, a question…). */
export interface Parked {
  text: string;
  asked: ComposerTarget;
  /** «Make it a fix» was chosen for these words. */
  fix?: boolean;
}

export interface Draft {
  /** The words typed and not saved. */
  text: string;
  /** What the last request (or the selection, once it moved) fixed the box on; null — the selected item. */
  asked: ComposerTarget | null;
  /** «Make it a fix» was chosen for the words in the box (it counts only while they end in «?»). */
  asFix?: boolean;
  /** The item selected when the box last looked, to tell a selection that moved while the box was not drawn. */
  seen: string | null;
  /** Words left at their items by the item the box moved to, by item. */
  parked: Readonly<Record<string, Parked>>;
}

const EMPTY: Draft = { text: "", asked: null, seen: null, parked: {} };

const held = createStore<{ drafts: Readonly<Record<string, Draft>> }>({ drafts: {} });

/** The pair whose screen is drawn (its hash): the compare screen provides it, the box and the leave guard read it. */
export const DraftOwner = createContext("");

/** The draft of the pair on screen and the way to change it. */
export function useDraft(): [Draft, (patch: Partial<Draft>) => void] {
  const owner = useContext(DraftOwner);
  const now = useSyncExternalStore(held.subscribe, held.get);
  const draft = now.drafts[owner] ?? EMPTY;
  const change = (patch: Partial<Draft>) => {
    const base = held.get().drafts[owner] ?? EMPTY;
    const keys = Object.keys(patch) as Array<keyof Draft>;
    if (keys.every((k) => Object.is(base[k], patch[k]))) return;
    held.set({ drafts: { ...held.get().drafts, [owner]: { ...base, ...patch } } });
  };
  return [draft, change];
}

/** Are there words typed and not saved anywhere in the pair's box: in it now, or parked at another item. */
export function useHasUnsavedWords(): boolean {
  const [draft] = useDraft();
  return !!draft.text.trim() || Object.values(draft.parked).some((p) => p.text.trim());
}

/**
 * The box is asked about `target` while it holds `draft`: the patch that makes it speak of `target`. Words typed about
 * another item are parked with it; words parked at `target`'s item come back (the new ask names the mode).
 */
export function askedPatch(
  draft: Draft,
  target: ComposerTarget,
  selected: string | null,
): Partial<Draft> {
  const now = draft.asked?.item ?? selected;
  if (target.item === now) return { asked: target };
  const parked = { ...draft.parked };
  if (draft.text.trim() && now)
    parked[now] = {
      text: draft.text,
      asked: draft.asked ?? { item: now, mode: "comment" },
      ...(draft.asFix ? { fix: true } : {}),
    };
  const back = parked[target.item];
  delete parked[target.item];
  return { text: back?.text ?? "", asked: target, asFix: !!back?.fix, parked };
}

/**
 * The box has nothing typed and no ask holding it, and the item selected has words parked: they come back, with what
 * they were asked as. null — nothing to bring back.
 */
export function cameBackPatch(draft: Draft, selected: string | null): Partial<Draft> | null {
  if (draft.text.trim() || draft.asked || !selected) return null;
  const back = draft.parked[selected];
  if (!back) return null;
  const parked = { ...draft.parked };
  delete parked[selected];
  return { text: back.text, asked: back.asked, asFix: !!back.fix, parked };
}

/** Words typed and not saved, and the item and mode they were typed for. */
export interface Unsaved {
  text: string;
  target: ComposerTarget;
  /** The item it is parked at; undefined — it is in the box. */
  parkedAt?: string;
  /** «Make it a fix» was chosen for it. */
  fix?: boolean;
}

/** «Make it a fix» holds for words that still end in «?» and are not a question's own. */
export const isFix = (text: string, asFix: boolean | undefined, question: boolean): boolean =>
  !!asFix && /\?\s*$/.test(text.trim()) && !question;

/** Every unsaved words of the pair: those in the box (for its target) and those parked at other items. */
export function unsavedOf(draft: Draft, selected: string | null): Unsaved[] {
  const all: Unsaved[] = [];
  if (draft.text.trim())
    all.push({
      text: draft.text,
      target: composerTargetOf(draft.asked, selected),
      ...(draft.asFix ? { fix: true } : {}),
    });
  for (const [item, p] of Object.entries(draft.parked))
    if (p.text.trim())
      all.push({ text: p.text, target: p.asked, parkedAt: item, ...(p.fix ? { fix: true } : {}) });
  return all;
}

/**
 * What saving words as a comment or a question writes to the review (a word from a row of the lens is the item's,
 * the row's words first). null for an objection: its save needs the effect it names and is the box's own.
 */
export function remarkInput(
  target: ComposerTarget,
  text: string,
  /** «Make it a fix»: the words end in «?» and are still a fix. */
  fix = false,
): SayInput | null {
  if (target.mode === "objection") return null;
  const words = text.trim();
  if (!words) return null;
  return {
    type: "remark",
    text: target.row ? LENS_WORDS.about(target.row.change, words) : words,
    question: target.mode === "question",
    ...(fix && target.mode !== "question" ? { fix: true } : {}),
  };
}
