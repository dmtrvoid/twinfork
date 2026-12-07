// The workspace's look, shared by components/ui/* and components/work/*: the class
// strings that more than one control carries. One place, so a control does not import another control to borrow a
// constant (the sheet and the dialog used to take theirs from alert-dialog.tsx, the tabs and the toggle from button.tsx).

/** The keyboard focus: a solid 2 px outline, offset 2. */
export const FOCUS_OUTLINE =
  "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring";

/** The same on a control whose base draws shadcn's focus ring: the ring off. */
export const WORK_FOCUS = `focus-visible:ring-0 ${FOCUS_OUTLINE}`;

/**
 * The workspace's dialog — radius 12, padding 14, lifted, no
 * border, 460 wide; the title 13 / 600, the text in the body size, the buttons at the right. Shared by the
 * alert dialog, the dialog and (by its own classes) the sheet.
 */
export const WORK_DIALOG =
  "gap-2 rounded-dialog border-0 bg-pane p-3.5 text-ui shadow-lift data-[size=default]:sm:max-w-115";

/** The scrim behind a dialog or a sheet. */
export const WORK_SCRIM = "bg-scrim";

/**
 * A pane of the workspace: the rounded pale surface the canvas, the review panel and the rail
 * of a folded panel are. The canvas outlines itself in its version's colour (shell/Canvas.tsx), the others sit
 * lifted off the shell by their edge (`WORK_PANE_EDGE`).
 */
export const WORK_PANE = "rounded-xl bg-pane";
export const WORK_PANE_EDGE = `${WORK_PANE} shadow-edge`;
