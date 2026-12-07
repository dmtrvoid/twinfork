// «A modal layer is open»: the one rule behind every key of the portal. A dialog (Merge, Discard,
// Send back, Summary, the save sheet of a recording, the sheet of keys «?»), a bottom sheet, a menu, a popover, a select's list
// is something the person is deciding in: a key pressed meanwhile belongs to it (Esc, Tab, Enter on its button) and to nothing
// under it — A must not accept the item behind «Merge with 2 decisions not made?», J must not move the selection behind it.
// It is asked of the document, not of where the focus is: Radix does not always pull the focus into a layer at once, and a
// frame's key does not come from a focus in the layer at all. So there is no check in any action: a key becomes an action
// only through `heardKey` (the portal's own document) or through `frameIntent`'s `layerOpen` (a frame's), and both ask here.
// Anything that listens to keys of the table goes through `heardKey`: `layers.test.ts` reads the sources for a listener that
// does not.
import { type KeyEventShape, type KeyId, portalKey } from "../../../compare/keytable.js";

/**
 * The open layers: Radix puts `role` and `data-state` on the content of each of them (components/ui: dialog, alert-dialog,
 * sheet, popover, dropdown-menu, select). A layer that is closing (`data-state="closed"`, until its animation ends) holds
 * nothing. The test card of a base test (`role="dialog"` too, no `data-state`) is no layer: it is a card in the canvas, its
 * own keys are the screen's (Z, Esc).
 */
const LAYER =
  '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"][data-state="open"], [role="listbox"][data-state="open"]';

/** A layer is open in the portal's document (false where there is no document: the node tests of the keys). */
export function modalLayerOpen(): boolean {
  return typeof document !== "undefined" && document.querySelector(LAYER) !== null;
}

/**
 * The key of the table the person pressed in the portal's own document and the screen is to carry out: `portalKey`'s, and
 * none while a layer is open.
 */
export function heardKey(e: KeyEventShape & { defaultPrevented: boolean }): KeyId | null {
  return modalLayerOpen() ? null : portalKey(e);
}
