// The words of the view's zoom: the toolbar's group, its keys, the end of a bare window under it. A leaf.

/** Under a window shorter than its cell: where the window the site sees ends, and its size. */
export const WINDOW_END = (w: number, h: number): string =>
  `the site’s window ends here · ${Math.round(w)}×${Math.round(h)}`;

export const ZOOM_WORDS = {
  group: "Zoom",
  out: "Zoom out",
  in: "Zoom in",
  fit: "Fit",
  /** The toolbar's hint on the zoom group: what else moves it. */
  hint: "⌘ + / ⌘ − · pinch or ⌘ + wheel at the pointer · ⌘ 0 — fit · space + drag — move",
  /** The canvas as the site's window, in the device menu. */
  canvas: "Canvas · the window’s size",
  reload: "Reload both",
  reloadHint: "Reload both versions where they are now",
} as const;

/**
 * The zoom's lines in the sheet «?» (src/portal/app/shell/Shortcuts.tsx): not keys of the table (src/compare/keytable.ts) —
 * a chord with ⌘ / Ctrl, a pinch, a key held while dragging. The caps as they are drawn, the label.
 */
export const ZOOM_KEYS: ReadonlyArray<{ caps: readonly string[][]; label: string }> = [
  {
    caps: [
      ["⌘", "+"],
      ["⌘", "−"],
    ],
    label: "Zoom the versions in / out",
  },
  { caps: [["⌘", "0"]], label: "Fit the versions to the canvas" },
  { caps: [["Pinch"], ["⌘", "Wheel"]], label: "Zoom at the pointer" },
  { caps: [["Space", "Drag"]], label: "Move the zoomed versions" },
];
