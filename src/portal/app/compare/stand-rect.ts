// Where the place of the open change stands in the branch's window, as its page says it on each move of the frame round it. A
// store of its own, not the session's state: a page scrolled says it many times a second, and the card at the place is all that
// reads it (panel/ChangeCard.tsx).
import { useSyncExternalStore } from "react";
import type { Rect } from "../../../compare/protocol.js";
import { createStore } from "../store";

const store = createStore<{ rect: Rect | null }>({ rect: null });

/** Null — another place is asked for, its page has not answered yet. */
export const setStandRect = (rect: Rect | null) => store.set({ rect });
export const standRect = (): Rect | null => store.get().rect;
export const useStandRect = (): Rect | null => useSyncExternalStore(store.subscribe, standRect);
