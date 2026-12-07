// A card names an address that ends in
// an empty parameter — the bar opens it in both versions and waits with the cursor at the end, the person writes the value
// (Twinfork knows the parameter's name, not the value past the last page: guessing it is left out). A module store
// like decide.ts: the card asks, the address field (Toolbar.tsx `PathField`) takes the ask once.
import { useSyncExternalStore } from "react";

interface Ask {
  /** The address to put in the field. */
  path: string;
  /** A counter, so the same address asked twice is two asks. */
  n: number;
}

let now: Ask | null = null;
let seq = 0;
const subs = new Set<() => void>();

export const addressAsk = {
  /** Ask the bar to hold `path` with the cursor at its end. */
  ask(path: string): void {
    now = { path, n: ++seq };
    for (const fn of subs) fn();
  },
  get: (): Ask | null => now,
  subscribe(fn: () => void) {
    subs.add(fn);
    return () => subs.delete(fn);
  },
};

export const useAddressAsk = (): Ask | null =>
  useSyncExternalStore(addressAsk.subscribe, addressAsk.get);
