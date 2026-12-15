// The keys of the view's zoom: one table for the portal's own document and the keys the agent forwards from the
// site (src/agent/view-keys.ts). A leaf: no imports, so the portal and the agent bundle it alike.

export type ZoomAsk = "in" | "out" | "fit";

/** `KeyboardEvent.code` → what it asks of the view, with ⌘ (Ctrl) held. */
export const ZOOM_KEYS: Readonly<Record<string, ZoomAsk>> = {
  Equal: "in",
  NumpadAdd: "in",
  Minus: "out",
  NumpadSubtract: "out",
  Digit0: "fit",
  Numpad0: "fit",
};
