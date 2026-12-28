// The words of the keys: the sheet «?» (src/portal/app/shell/Shortcuts.tsx) — its groups, in the
// order they are read, and a line per key of the table (src/compare/keytable.ts) — and the hints of
// the fold chevrons. Group headings are written as words, never in capitals.

export type KeyGroup = "Versions and view" | "Scenarios" | "Panels" | "Items";

export interface KeyWord {
  group: KeyGroup;
  label: string;
  /** A few words after the label. */
  note?: string;
}

/** A line per key of the table but «?» (the sheet itself); the sheet's type checks none is missing. */
export const KEY_WORDS = {
  "toggle-side": { group: "Versions and view", label: "Switch version", note: "base ⇄ branch" },
  "toggle-mode": { group: "Versions and view", label: "Overlay / Side by side" },
  "toggle-highlight": { group: "Versions and view", label: "Use the site / back to the changes" },
  "toggle-mirror": { group: "Versions and view", label: "Mirror clicks on / off" },
  record: { group: "Scenarios", label: "Record scenario" },
  "fold-sidebar": { group: "Panels", label: "Fold the sidebar" },
  "fold-toolbar": { group: "Panels", label: "Fold the toolbar" },
  focus: { group: "Panels", label: "Focus: fold everything, press again to bring back" },
  close: { group: "Panels", label: "Close the comment box or the lens, back to the change" },
  next: { group: "Items", label: "Next item" },
  prev: { group: "Items", label: "Previous item" },
  "row-next": {
    group: "Items",
    label: "Next change in the lens",
    note: "J / K when the lens opens by itself",
  },
  "row-prev": { group: "Items", label: "Previous change in the lens" },
  accept: { group: "Items", label: "Accept" },
  "undo-accept": {
    group: "Items",
    label: "Undo the newest accept",
    note: "the top row of «Just accepted»",
  },
  remark: { group: "Items", label: "Comment" },
  lens: { group: "Items", label: "Open / close the lens" },
  code: {
    group: "Items",
    label: "Show / hide the code of the open change",
    note: "a branch its agent explained",
  },
  panel: { group: "Items", label: "Show / hide the panel" },
  "move-panel": { group: "Items", label: "Move the panel" },
} as const satisfies Record<string, KeyWord>;

/**
 * The hints of the fold chevrons, the key in brackets; the
 * review panel's are main's words (L). A section's chevron is named after its heading («Collapse Reviews»).
 * The chevrons take them through shell/FoldToggle.tsx.
 */
export const FOLD_HINT = {
  sidebar: { fold: "Collapse sidebar (B)", unfold: "Expand sidebar (B)" },
  toolbar: { fold: "Hide toolbar (T)", unfold: "Show toolbar (T)" },
  composer: { fold: "Fold (Esc)", unfold: "Comment on the selected item…" },
  panel: { fold: "Collapse panel (L)", unfold: "Expand panel (L)" },
  /** The quiet icon beside the panel's chevron: where Shift+L moves it. */
  move: { right: "Panel to bottom (Shift+L)", bottom: "Panel to right (Shift+L)" },
  section: {
    fold: (name: string) => `Collapse ${name}`,
    unfold: (name: string) => `Expand ${name}`,
  },
} as const;

/**
 * The other hints that name a key in brackets — the panel bar's step buttons and the record button. Written
 * as words here, in one place, and checked against the key table (`compare/panel/fold-hint.test.ts`) like the chevrons'.
 */
export const KEY_HINT = {
  prev: "Previous (K)",
  next: "Next (J)",
  record: "Record scenario (R)",
  /** The recording pill, and the sidebar's «Shortcuts ?» — from here too. */
  stopRecord: "Stop recording (R)",
  shortcuts: "Keyboard shortcuts (?)",
} as const;

/** What opens a change from the page (src/agent/pick.ts), in the sheet «?»: presses, not keys of the table. */
export const PAGE_PRESSES: ReadonlyArray<{ caps: readonly string[][]; label: string }> = [
  { caps: [["Click"]], label: "On a change: open it" },
  { caps: [["Click"], ["J", "K"]], label: "Past the changes, or J and K together: frame them all" },
  { caps: [["⌘", "Click"]], label: "Press the site itself" },
];
