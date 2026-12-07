// The words of the row over the items while the list is held — a version has not
// caught up with the other's steps (src/compare/catchup.ts).
// A leaf: plain strings; the panel decides when the
// row is there.

/** What the list waits for: a step the version repeats, its page still drawing, or anything else. */
export type HeldWhy = "step" | "ahead" | "loading" | "several";

/**
 * «Comparing… base is repeating your last step», «Comparing… branch is still drawing the page»,
 * «Comparing… waiting for the versions to catch up» (a snapshot ahead of the steps, or several
 * reasons at once — no one version to name). `side` is the version's name as the screen calls it.
 */
export function heldWords(why: HeldWhy, side: string | null): string {
  if (why === "step" && side) return `Comparing… ${side} is repeating your last step`;
  if (why === "loading" && side) return `Comparing… ${side} is still drawing the page`;
  return "Comparing… waiting for the versions to catch up";
}
