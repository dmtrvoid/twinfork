// The hint «Press A to accept» (review/KeyHint.tsx): after the person's third mouse action in a branch — a click on
// «✓ Accept», on «Lens» or on an item's row — the next such click does not act at once: the hint shows at that control
// with its key, and the action waits for the key, the hint's own button or a second click; «Not now», Esc or a click
// elsewhere close it doing nothing. Once per branch (the review's pair): whatever the person then chooses, it does not
// show again in this branch; in the next one it does, if the person goes by the mouse again. A person who already pressed
// a key it teaches in this branch never sees it there.

import { useSyncExternalStore } from "react";
import type { KeyId } from "../../../compare/keytable.js";

/** The mouse actions that act at once; the next one shows the hint. */
export const HINT_AFTER = 3;

/** What the hint stopped: the key it teaches follows from it. */
export type HintKind = "accept" | "lens" | "row";

/** The keys the hint teaches; a press of any of them is «the person knows the keys» for this branch. */
const TAUGHT: ReadonlySet<KeyId> = new Set([
  "accept",
  "next",
  "prev",
  "lens",
  "row-next",
  "row-prev",
]);

export interface Held {
  kind: HintKind;
  /** The control it stopped (its own id, `useId`): the hint stands there. */
  anchor: string;
  /** The stopped action: the hint's button, the key or a second click carry it out. */
  run: () => void;
}

/** The branch's pair from the portal's address (`/pair/<hash>/…`); "" outside a pair. */
const pairNow = (): string =>
  typeof location === "undefined" ? "" : (/\/pair\/([^/]+)/.exec(location.pathname)?.[1] ?? "");

const storeKey = (pair: string) => `twinfork.hint.keys:${pair}`;

// The branches whose hint is spent — in memory first: a closed storage (a private window) keeps it for the page's life.
const spentHere = new Set<string>();
const spent = (pair: string): boolean => {
  if (spentHere.has(pair)) return true;
  try {
    return localStorage.getItem(storeKey(pair)) === "spent";
  } catch {
    return false;
  }
};
const spend = (pair: string) => {
  spentHere.add(pair);
  try {
    localStorage.setItem(storeKey(pair), "spent");
  } catch {
    // the memory holds it
  }
};

// The mouse actions of this page's life in this branch: the hint is about what the person does now.
let counted = { pair: "", n: 0 };
let held: Held | null = null;
const subs = new Set<() => void>();
const tell = () => {
  for (const fn of subs) fn();
};
const subscribe = (fn: () => void) => {
  subs.add(fn);
  return () => subs.delete(fn);
};

/** The action the hint holds now, if any. */
export const heldNow = (): Held | null => held;

export const useHeld = (): Held | null => useSyncExternalStore(subscribe, heldNow);

/**
 * A control's press. `mouse`: a click (not Enter on a focused control). Acts at once, unless it is the press that shows the
 * hint; a second press of the control the hint stands at carries the held action out.
 */
export function press(kind: HintKind, anchor: string, run: () => void, mouse: boolean): void {
  if (held?.anchor === anchor) {
    runHeld();
    return;
  }
  if (held) closeHint();
  const pair = pairNow();
  if (counted.pair !== pair) counted = { pair, n: 0 };
  if (!mouse || spent(pair)) {
    run();
    return;
  }
  if (counted.n < HINT_AFTER) {
    counted.n++;
    run();
    return;
  }
  spend(pair);
  held = { kind, anchor, run };
  tell();
}

/** The hint's own button (or a second press): the held action, then the hint is gone. */
export function runHeld(): void {
  const h = held;
  held = null;
  tell();
  h?.run();
}

/** «Not now», Esc, a click elsewhere: gone, nothing done. */
export function closeHint(): void {
  if (!held) return;
  held = null;
  tell();
}

/**
 * A key of the keys' table carried out (it did its own action already): the hint, if shown, has done its work; a key it
 * teaches spends this branch's hint for good.
 */
export function keyPressed(key: KeyId): void {
  if (!TAUGHT.has(key)) return;
  spend(pairNow());
  closeHint();
}

/** Tests only: a page's life from the start, the storage as it is. */
export function resetKeyHintForTest(): void {
  counted = { pair: "", n: 0 };
  held = null;
  spentHere.clear();
  tell();
}
