// A version's colour in the three places it appears: the dot beside its name, the ring around what shows it (the canvas,
// a rail's current cell, a lens half) and the lighter ring of a selected card. One table each, so the lens, the canvas,
// the rail and the list do not each write the class (the wave-5 and wave-7 reviews: `VERSION_RING` twice, `Tag` / `Dot`).
// A leaf with no imports: `compare/kinds.ts` re-exports it and the Node tests read that.

export type VersionSide = "base" | "branch";

/** The version colour as a background (tokens `--base` / `--branch`): the stripe, the toggle's dot, the lens. */
export const SIDE_BG: Record<VersionSide, string> = {
  base: "bg-side-base",
  branch: "bg-side-branch",
};

/** The 1.5 px ring in the version's colour: the canvas's frame, the rail's current cell, a lens half. */
export const SIDE_RING: Record<VersionSide, string> = {
  base: "ring-version ring-side-base",
  branch: "ring-version ring-side-branch",
};

/** The same ring a little lighter: a selected card. */
export const SIDE_RING_SOFT: Record<VersionSide, string> = {
  base: "ring-version ring-side-base/70",
  branch: "ring-version ring-side-branch/70",
};
