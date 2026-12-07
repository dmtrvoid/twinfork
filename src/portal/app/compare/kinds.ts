// How a kind of item looks, in one table: the colour token, its soft background and ink, the
// glyph on the kind's tile and the word. The list,
// the strip, the lens and the sheets take it from here; the page's own marks have their copy of the
// colours in src/agent/palette.ts. The chrome around stays grey.
import { type EntryKind, UNREPEATED_WORD } from "../../../compare/list.js";
import { NO_CHANGE } from "../../../text/no-change-words.js";
import { UNCOMPARED_WORD } from "../../../text/uncompared-words.js";

export type Look = {
  /** The colour token of src/portal/app/index.css («kind-changed»); null — the chrome's grey. */
  token: string | null;
  /** The kind's colour as a background: the dot, the tile under the glyph. */
  dot: string;
  /** Soft background and its ink, for chips. */
  soft: string;
  ink: string;
  /** The border of a banner or card in the kind's colour. */
  edge: string;
  /** A frame of the kind's colour in an SVG (a group's members as frames, `GroupFrames.tsx`). */
  stroke: string;
  glyph: string;
  word: string;
};

export type LookName =
  | "changed"
  | "added"
  | "removed"
  | "moved"
  | "resized"
  | "shifted"
  | "reworked"
  | "backend"
  | "schema"
  | "test"
  | "data"
  | "neutral"
  | "scenario";

// Literal class names: Tailwind finds them in the source.
const LOOKS: Record<LookName, Omit<Look, "word">> = {
  changed: {
    token: "kind-changed",
    dot: "bg-kind-changed",
    soft: "bg-kind-changed-soft",
    edge: "border-kind-changed/40",
    stroke: "stroke-kind-changed",
    ink: "text-kind-changed-ink",
    glyph: "≈",
  },
  added: {
    token: "kind-added",
    dot: "bg-kind-added",
    soft: "bg-kind-added-soft",
    edge: "border-kind-added/40",
    stroke: "stroke-kind-added",
    ink: "text-kind-added-ink",
    glyph: "+",
  },
  removed: {
    token: "kind-removed",
    dot: "bg-kind-removed",
    soft: "bg-kind-removed-soft",
    edge: "border-kind-removed/40",
    stroke: "stroke-kind-removed",
    ink: "text-kind-removed-ink",
    glyph: "−",
  },
  moved: {
    token: "kind-moved",
    dot: "bg-kind-moved",
    soft: "bg-kind-moved-soft",
    edge: "border-kind-moved/40",
    stroke: "stroke-kind-moved",
    ink: "text-kind-moved-ink",
    glyph: "↕",
  },
  // An element that changed its size or place by itself takes the colour of «moved», with a sign of its own.
  resized: {
    token: "kind-moved",
    dot: "bg-kind-moved",
    soft: "bg-kind-moved-soft",
    edge: "border-kind-moved/40",
    stroke: "stroke-kind-moved",
    ink: "text-kind-moved-ink",
    glyph: "↔",
  },
  shifted: {
    token: "kind-moved",
    dot: "bg-kind-moved",
    soft: "bg-kind-moved-soft",
    edge: "border-kind-moved/40",
    stroke: "stroke-kind-moved",
    ink: "text-kind-moved-ink",
    glyph: "→",
  },
  reworked: {
    token: "kind-reworked",
    dot: "bg-kind-reworked",
    soft: "bg-kind-reworked-soft",
    edge: "border-kind-reworked/40",
    stroke: "stroke-kind-reworked",
    ink: "text-kind-reworked-ink",
    glyph: "◇",
  },
  backend: {
    token: "kind-backend",
    dot: "bg-kind-backend",
    soft: "bg-kind-backend-soft",
    edge: "border-kind-backend/40",
    stroke: "stroke-kind-backend",
    ink: "text-kind-backend-ink",
    glyph: "{}",
  },
  schema: {
    token: "kind-schema",
    dot: "bg-kind-schema",
    soft: "bg-kind-schema-soft",
    edge: "border-kind-schema/40",
    stroke: "stroke-kind-schema",
    ink: "text-kind-schema-ink",
    glyph: "▦",
  },
  // The palette has no free hue for a ninth kind (scripts/check-palette.ts: no colour near the coral is
  // ΔE ≥ 10 from the kinds, in both themes and for the colour-blind), so a test red on the branch's code takes the red of
  // «removed» with a sign of its own, as `resized` takes «moved»'s colour.
  test: {
    token: "kind-removed",
    dot: "bg-kind-removed",
    soft: "bg-kind-removed-soft",
    edge: "border-kind-removed/40",
    stroke: "stroke-kind-removed",
    ink: "text-kind-removed-ink",
    glyph: "≠",
  },
  data: {
    token: "kind-data",
    dot: "bg-kind-data",
    soft: "bg-kind-data-soft",
    edge: "border-kind-data/40",
    stroke: "stroke-kind-data",
    ink: "text-kind-data-ink",
    glyph: "#",
  },
  neutral: {
    token: null,
    dot: "bg-muted-foreground",
    soft: "bg-muted",
    edge: "border-border",
    stroke: "stroke-muted-foreground",
    ink: "text-muted-foreground",
    glyph: "≠",
  },
  // An agent's scenario that gave no change — a dashed
  // tile in the chrome's grey, no kind's colour.
  scenario: {
    token: null,
    dot: "border-pill border-dashed border-muted-foreground bg-transparent text-muted-foreground",
    soft: "bg-muted",
    edge: "border-border",
    stroke: "stroke-muted-foreground",
    ink: "text-muted-foreground",
    glyph: NO_CHANGE.glyph,
  },
};

const KIND_LOOK: Record<EntryKind, [LookName, string]> = {
  changed: ["changed", "changed"],
  added: ["added", "added"],
  removed: ["removed", "removed"],
  moved: ["moved", "moved"],
  resized: ["resized", "resized"],
  shifted: ["shifted", "moved"],
  reworked: ["reworked", "reworked"],
  "api-shape": ["backend", "API"],
  "api-status": ["backend", "API"],
  "api-headers": ["backend", "API"],
  slower: ["backend", "API"],
  queries: ["backend", "API"],
  writes: ["backend", "API"],
  schema: ["schema", "DB schema"],
  test: ["test", "test"],
  "new-page": ["added", "New page"],
  rewritten: ["reworked", "page rewritten"],
  diverged: ["neutral", "versions diverged"],
  unrepeated: ["neutral", UNREPEATED_WORD],
  uncompared: ["neutral", UNCOMPARED_WORD],
  data: ["data", "value"],
  "no-change": ["scenario", "no change"],
};

/** The look of an item kind (or of a backend layer: «backend», «schema»). */
export function lookOf(kind: EntryKind | "backend"): Look {
  const [name, word] = kind === "backend" ? (["backend", "backend"] as const) : KIND_LOOK[kind];
  return { ...LOOKS[name], word };
}

/**
 * The look by colour name, for what is not an item kind but takes a kind's colour: the banners of a
 * new page («added») and a rewritten one («reworked»), the +N / −N of a file.
 */
export const lookNamed = (name: LookName): Omit<Look, "word"> => LOOKS[name];

export { SIDE_BG } from "../components/work/version";
