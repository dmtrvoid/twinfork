// Whether the sheet of keys (Shortcuts.tsx) is open. Apart from the component so that the keys'
// code (keys.ts), which the node tests load, does not pull the sheet's components along.
import { createStore } from "../store";

export const shortcuts = createStore({ open: false });

/** «?»: opens the sheet, or closes it when it is open. */
export const toggleShortcuts = () => shortcuts.set({ open: !shortcuts.get().open });
