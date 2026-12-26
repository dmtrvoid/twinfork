// What the review refused to a press of a decision: one line for the whole screen, the last press's. A button, a key and
// a row of the lens write it through `attempt`, and the place `about` names says it (`useRefusal`). It is about one press:
// the next press, a write the review takes — whatever entry made it (`endsRefusal`) — and the person going on to another
// item end it. On a branch told as reasons the subject is the open change, not the item chosen on the site: its line goes
// when another change opens (panel/open-change.tsx).
import { useSyncExternalStore } from "react";
import { createStore } from "../../store";

/**
 * Whose line a refusal is: an item's, a change's of a branch told as reasons (by the reason's key), a row's of «Just
 * accepted» (`taken`), a row's of the lens, or the pressed button's own (`press`, its `useId`).
 */
export interface About {
  kind: "item" | "change" | "taken" | "row" | "press";
  id: string;
}

export const lineOf = (kind: About["kind"], id: string): About => ({ kind, id });

interface Refusal {
  about: About | null;
  text: string;
}

const NONE: Refusal = { about: null, text: "" };
const store = createStore<Refusal>(NONE);

/** What stands now; a new object with every refusal, the same words again too. */
export const refusalNow = () => store.get();
export const useRefusalNow = () => useSyncExternalStore(store.subscribe, store.get);

export const isAbout = ({ about }: Refusal, of: About): boolean =>
  about?.kind === of.kind && about.id === of.id;

/** The words refused to one of `about`; null — none. */
export function useRefusal(...about: readonly About[]): string | null {
  const now = useRefusalNow();
  return about.some((a) => isAbout(now, a)) ? now.text : null;
}

/** No refusal stands any more. */
export const clearRefusal = () => store.set(NONE);

/**
 * Another item is chosen, or none. The site chooses items by itself as an open change is walked to: the line of a change
 * stays through that.
 */
export function itemLeft(): void {
  if (refusalNow().about?.kind !== "change") clearRefusal();
}

/** A step of J / K in the lens, or a lens opened or closed: the line under its row goes, any other stays. */
export function rowLeft(): void {
  if (refusalNow().about?.kind === "row") clearRefusal();
}

/** A press: the line of the last one goes, and a refusal of this one is kept under `about`. false — refused. */
export async function attempt(about: About, write: () => Promise<unknown>): Promise<boolean> {
  clearRefusal();
  try {
    await write();
    return true;
  } catch (e) {
    store.set({ about, text: (e as Error).message });
    return false;
  }
}

/**
 * A write of the review that, taken, ends the refusal that stood as it began. One said while it was on its way is
 * another press's and stays.
 */
export function endsRefusal<A extends unknown[]>(write: (...args: A) => Promise<void>) {
  return async (...args: A): Promise<void> => {
    const stood = refusalNow();
    await write(...args);
    if (refusalNow() === stood) clearRefusal();
  };
}
