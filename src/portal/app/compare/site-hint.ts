// The hint at the person's click on something of the site's own while clicks are Twinfork's (SiteUse.tsx): how to press it. It
// comes at each such click until the person has used the site once, by the key or by the switch; then never again in this browser.
import { useSyncExternalStore } from "react";
import type { Point } from "../../../compare/anchor.js";
import type { Side } from "../../../types.js";
import { marks } from "../lib/remembered";
import { createStore } from "../store";

export interface SiteHint {
  side: Side;
  /** Where the click was, in the version's window. */
  at: Point;
}

const learned = marks("twinfork.hint.", "learned");
const KEY = "use-the-site";
const store = createStore<{ hint: SiteHint | null }>({ hint: null });

/** False — the person knows it: nothing is shown. */
export function showSiteHint(hint: SiteHint): boolean {
  if (learned.has(KEY)) return false;
  store.set({ hint });
  return true;
}
export const closeSiteHint = () => {
  if (store.get().hint) store.set({ hint: null });
};
/** The person used the site: the hint has done its work. */
export function siteUsed() {
  learned.set(KEY);
  closeSiteHint();
}
/** The site is taken by a switch. */
export function takeSite(actions: { toggleHighlight(): void }) {
  siteUsed();
  actions.toggleHighlight();
}
export const siteHint = (): SiteHint | null => store.get().hint;
export const onSiteHint = (fn: () => void) => store.subscribe(fn);
export const useSiteHint = (): SiteHint | null => useSyncExternalStore(store.subscribe, siteHint);

/** Tests only. */
export const forgetSiteHintForTest = () => {
  learned.drop(KEY);
  closeSiteHint();
};
