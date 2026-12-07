// J / K of the key table while a data item's group of rows is the selected card (keys.ts) walk its
// rows first; past the last (or before the first) — the list's next item, as before. A leaf, so the key table's node tests
// do not load the panel: the card registers how it steps, and unregisters.

let stepper: ((by: 1 | -1) => boolean) | null = null;

export function setRowStepper(step: ((by: 1 | -1) => boolean) | null): void {
  stepper = step;
}

/** One step through the selected group's rows; false — none is selected, or it is at its end that way. */
export const stepRows = (by: 1 | -1): boolean => stepper?.(by) ?? false;
