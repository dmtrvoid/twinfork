// The kind colours of the portal's tokens (src/portal/app/index.css, light theme: the page under
// review is drawn on whatever its own background is, the chrome's theme does not reach it).
// The agent runs inside that page and cannot read the portal's CSS, so the values live here.
// They are written from the tokens, not typed: `node scripts/palette-sync.ts` (the agent build runs
// it first), and palette.test.ts keeps the checked-in copy equal to the tokens. «L C H» — for
// `oklch(var(--c))` and `oklch(var(--c) / .28)`.
import { type GeometryKind, type ItemKind, isGeometryKind } from "../compare/protocol.js";

export const KIND: Record<Exclude<ItemKind, GeometryKind>, string> = {
  changed: "0.652 0.144 65.1",
  added: "0.52 0.111 161.4",
  removed: "0.583 0.22 16.5",
  moved: "0.637 0.144 240",
  reworked: "0.576 0.24 297.5",
};

/** The «data» kind: the data item's tile, its marks and its echo on the page. */
export const DATA_COLOR = "0.672 0.22 335.9";

/** Text in the data colour on white (`--kind-data-ink`): the «↳N» of an echo. */
export const DATA_INK = "0.44 0.186 335.9";

/** A kind's «L C H»: an element that changed its size or place takes the colour of «moved». */
export const toneOf = (kind: ItemKind): string => KIND[isGeometryKind(kind) ? "moved" : kind];

export const kindColor = (kind: ItemKind, alpha = 1): string =>
  `oklch(${toneOf(kind)}${alpha < 1 ? ` / ${alpha}` : ""})`;

/** The glyph and the word of each kind, as the portal's list has them (compare/kinds.ts). */
export const KIND_LOOK: Record<ItemKind, { glyph: string; word: string }> = {
  changed: { glyph: "≈", word: "changed" },
  added: { glyph: "+", word: "added" },
  removed: { glyph: "−", word: "removed" },
  moved: { glyph: "↕", word: "moved" },
  resized: { glyph: "↔", word: "resized" },
  shifted: { glyph: "→", word: "moved" },
  reworked: { glyph: "◇", word: "reworked" },
};

/** The grey of what no version did (`--muted-foreground`): a value base says differently on another open. */
export const NOISE_COLOR = "0.49 0 0";

/** A mark's colour: its kind's, or the data colour for a value of a data root; no version's value, grey. */
export const markColour = (mark: { kind: ItemKind; data?: "root" | "echo" | "noise" }): string =>
  mark.data === "noise" ? NOISE_COLOR : mark.data ? DATA_COLOR : toneOf(mark.kind);
