// The words of the hint «Press A to accept» (src/portal/app/compare/review/KeyHint.tsx): after the person's third mouse
// action in a branch, the next click on «✓ Accept», «Lens» or an item's row shows it at that control before acting.

export const KEY_HINT_WORDS = {
  /** The first line: the key of the control the person just clicked. */
  press: { accept: "Press A to accept", lens: "Press Z to open the lens" },
  row: "next / previous item",
  why: "faster than the mouse — the same as this button",
  /** The other keys, quiet, under it. */
  also: { accept: "accept", next: "next item", lens: "lens", help: "all keys" },
  /** The hint's own button: the held action. */
  run: {
    accept: "✓ Accept",
    lens: "Lens",
    row: (n?: string) => (n ? `Open item ${n}` : "Open item"),
  },
  notNow: "Not now",
} as const;
