// C on a step of another outcome is «✗ Wrong — comment» — its card's
// form with the step's ready words, not the item's composer. The key (keys.ts) asks, the card (StepCard.tsx) opens its form. A
// module store, like «Decide»'s (decide.ts): the card reads it with `useSyncExternalStore`.
import { useCallback, useContext, useSyncExternalStore } from "react";
import { createStore } from "../../store";
import { DraftOwner } from "../review/draft";

let asked: { uid: string; n: number } | null = null;
const subs = new Set<() => void>();

const subscribe = (fn: () => void) => {
  subs.add(fn);
  return () => subs.delete(fn);
};

/** Ask the step's card to open its «Wrong» form (each ask is new: the same step asked twice opens it twice). */
export function askStepWrong(uid: string): void {
  asked = { uid, n: (asked?.n ?? 0) + 1 };
  for (const fn of subs) fn();
}

/** The last ask for `uid`'s form: its number, 0 — none. A card opens its form when the number grows. */
export const useStepWrongAsk = (uid: string): number =>
  useSyncExternalStore(subscribe, () => (asked?.uid === uid ? asked.n : 0));

// The invariant «what a person typed is not lost silently»: the form's text outlives its
// card. The card is drawn only under the tabs that show its step (a click on «Comments» takes it off the screen), and a
// text kept in the card's state went with it. Here it lives for the page's life, by pair and step — as the comment box's
// draft does (review/draft.ts) — and `ready` is what the form opened with, to tell the words the person changed.
interface Form {
  text: string;
  ready: string;
}
const forms = createStore<{ open: Readonly<Record<string, Form>> }>({ open: {} });

const SEP = "␟";
const keyOf = (owner: string, uid: string) => `${owner}${SEP}${uid}`;

/** The text of `uid`'s «Wrong» form (null — no form is open) and what opens, changes and closes it. */
export function useStepForm(uid: string) {
  const owner = useContext(DraftOwner);
  const key = keyOf(owner, uid);
  const now = useSyncExternalStore(forms.subscribe, forms.get);
  const put = useCallback(
    (form: Form | null) => {
      const open = { ...forms.get().open };
      if (form) open[key] = form;
      else delete open[key];
      forms.set({ open });
    },
    [key],
  );
  /** Open the form on `ready` — one already open keeps what is typed in it. */
  const open = useCallback(
    (ready: string) => {
      if (!forms.get().open[key]) put({ text: ready, ready });
    },
    [key, put],
  );
  const set = useCallback(
    (text: string) => {
      const was = forms.get().open[key];
      if (was) put({ ...was, text });
    },
    [key, put],
  );
  const close = useCallback(() => put(null), [put]);
  return { form: now.open[key]?.text ?? null, open, set, close };
}

/** Is a form open with words the person changed, at any step of the pair on screen. */
export function useHasEditedForm(): boolean {
  const owner = useContext(DraftOwner);
  const now = useSyncExternalStore(forms.subscribe, forms.get);
  return Object.entries(now.open).some(
    ([key, f]) => key.startsWith(`${owner}${SEP}`) && f.text !== f.ready,
  );
}
