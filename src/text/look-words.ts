// How a change of an element's look is said: its colours part by part — «text colour #1a5fb4 → #0b3d91 darker» —
// and its font — «font size 16px → 18px». The value is the snapshot's (capture.ts `ownLook`, `svgColours`): «text #1a5fb4,
// background #ffffff, border #e4e4e7 #e4e4e7», «fill #9ca3af, stroke #000000», «16px 400 Inter». A leaf: the list's detail line,
// the lens, `feedback.md`, the branch map (which lines of a stylesheet an item shows) and the portal's swatches read it.
import { colourHex } from "./css-colour.js";
import { LOOK_COLOURS, LOOK_FONT } from "./rules.js";

/** The parts of a colours value, by what they paint: `text`, `background`, `border`, an svg's `fill` and `stroke`. */
export type LookPart = "text" | "background" | "border" | "fill" | "stroke";

/** A part as a person names it. */
export const PART_WORDS: Record<LookPart, string> = {
  text: "text colour",
  background: "background",
  border: "border",
  fill: "fill",
  stroke: "stroke",
};

/** How a swatch of a part is drawn: a dot filled with it, a ring of it. A text colour is a dot too:
 * «Aa» on a chip of a light text colour would vanish; the part's word says it is the text's. */
export const SWATCH_OF: Record<LookPart, "fill" | "frame"> = {
  text: "fill",
  background: "fill",
  border: "frame",
  fill: "fill",
  stroke: "frame",
};

/** A colour the snapshot writes: `#rrggbb` or `#rrggbbaa`, or a colour of another space as the browser says it (`oklch(0.424
 * 0.199 265.638)`, Tailwind 4's palette; `lab(…)`, `color(display-p3 …)`). */
export const COLOUR = /#[0-9a-f]{6}(?:[0-9a-f]{2})?\b|\b(?:oklch|oklab|lab|lch|color)\([^)]*\)/gi;

const isPart = (s: string): s is LookPart => s in PART_WORDS;

/** The parts of a colours value, each with its colours in order; a part not known is left out. */
export function lookParts(v: string | undefined): Map<LookPart, string[]> {
  const out = new Map<LookPart, string[]>();
  for (const piece of (v ?? "").split(",")) {
    const [name = "", ...values] = piece.trim().match(/[a-z-]+\([^)]*\)|\S+/gi) ?? [];
    if (!isPart(name) || !values.length) continue;
    out.set(name, [...(out.get(name) ?? []), ...values]);
  }
  return out;
}

/** The relative luminance of a colour (WCAG), 0 black … 1 white; null — not a colour this reads. */
export function luminance(hex: string): number | null {
  const rgb = rgbOf(hex);
  if (!rgb) return null;
  const [r, g, b] = rgb.map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  ) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

type Rgb = [number, number, number];

/** The channels 0…1 of a colour (`#rrggbb`, `oklch(…)` …); null — not a colour this reads. */
function rgbOf(colour: string): Rgb | null {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(colourHex(colour) ?? "");
  return m ? ([m[1], m[2], m[3]].map((x) => Number.parseInt(x ?? "0", 16) / 255) as Rgb) : null;
}

/** Contrast ratio this far apart reads as darker or lighter; less — the same lightness, another colour (the swatches say it). */
const LIGHTER_RATIO = 1.25;

/** Hue in degrees and saturation 0…1 of `#rrggbb` (HSL); null — not a plain colour. */
function hueOf(hex: string): { hue: number; sat: number } | null {
  const rgb = rgbOf(hex);
  if (!rgb) return null;
  const [r, g, b] = rgb;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d === 0) return { hue: 0, sat };
  const hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { hue: (hue * 60 + 360) % 360, sat };
}

/** Two coloured (not grey) colours this many degrees apart are another colour, not a lighter or darker one. */
const OTHER_HUE_DEG = 40;
const GREY_SAT = 0.2;

/** Is it another colour — blue → orange — whatever the lightness says. */
function otherHue(before: string, after: string): boolean {
  const a = hueOf(before);
  const b = hueOf(after);
  if (!a || !b || a.sat < GREY_SAT || b.sat < GREY_SAT) return false;
  const d = Math.abs(a.hue - b.hue);
  return Math.min(d, 360 - d) > OTHER_HUE_DEG;
}

/** «darker», «lighter», or "" — the swatches alone say it (another hue, or not a plain colour). */
export function lightnessWord(before: string, after: string): string {
  const a = luminance(before);
  const b = luminance(after);
  if (a === null || b === null || otherHue(before, after)) return "";
  const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  if (ratio < LIGHTER_RATIO) return "";
  return b < a ? "darker" : "lighter";
}

/** One part that changed: its colours on each side (empty — none painted there). */
export interface PartChange {
  part: LookPart;
  before: string[];
  after: string[];
}

/** The parts of two colours values that differ, in the order of the parts. */
export function partChanges(before: string | undefined, after: string | undefined): PartChange[] {
  const a = lookParts(before);
  const b = lookParts(after);
  const out: PartChange[] = [];
  for (const part of Object.keys(PART_WORDS) as LookPart[]) {
    const x = a.get(part) ?? [];
    const y = b.get(part) ?? [];
    if (x.join(" ") !== y.join(" ")) out.push({ part, before: x, after: y });
  }
  return out;
}

const NONE = "none";

/** «text colour #1a5fb4 → #0b3d91 darker», «background none → #fef3c7». */
export function partLine(c: PartChange): string {
  const side = (v: string[]) => (v.length ? v.join(" ") : NONE);
  const word =
    c.before.length === 1 && c.after.length === 1
      ? lightnessWord(c.before[0] ?? "", c.after[0] ?? "")
      : "";
  return `${PART_WORDS[c.part]} ${side(c.before)} → ${side(c.after)}${word ? ` ${word}` : ""}`;
}

/** The colours change as one line: each part that changed, «·» between. "" — no known part changed. */
export function coloursLine(before: string | undefined, after: string | undefined): string {
  return partChanges(before, after).map(partLine).join(" · ");
}

/** One side of a colours change for the lens's rows: the changed parts as they were there. */
export function coloursSide(
  before: string | undefined,
  after: string | undefined,
  side: "before" | "after",
): string {
  return partChanges(before, after)
    .map((c) => `${PART_WORDS[c.part]} ${(c[side].length ? c[side] : [NONE]).join(" ")}`)
    .join(" · ");
}

/** A font as the snapshot writes it: «16px 400 Inter», «20px 700 italic Inter». */
interface Font {
  size: string;
  weight: string;
  style: string;
  family: string;
}

function fontOf(v: string | undefined): Font | null {
  const m = /^(\S+)\s+(\d+)(?:\s+(italic|oblique\S*))?\s*(.*)$/.exec((v ?? "").trim());
  return m ? { size: m[1] ?? "", weight: m[2] ?? "", style: m[3] ?? "", family: m[4] ?? "" } : null;
}

/** «bold» from 600 up, else «regular» — the word a person uses for a weight. */
const weightWord = (w: string) => (Number(w) >= 600 ? "bold" : "regular");

/** The font change as one line: «font size 16px → 18px · bold → regular · Inter → Roboto»; the value itself where unread. */
export function fontLine(before: string | undefined, after: string | undefined): string {
  const a = fontOf(before);
  const b = fontOf(after);
  if (!a || !b) return `font ${before ?? NONE} → ${after ?? NONE}`;
  const out: string[] = [];
  if (a.size !== b.size) out.push(`font size ${a.size} → ${b.size}`);
  if (a.weight !== b.weight)
    out.push(
      weightWord(a.weight) === weightWord(b.weight)
        ? `weight ${a.weight} → ${b.weight}`
        : `${weightWord(a.weight)} → ${weightWord(b.weight)}`,
    );
  if (a.style !== b.style) out.push(`${a.style || "upright"} → ${b.style || "upright"}`);
  if (a.family !== b.family) out.push(`font ${a.family || NONE} → ${b.family || NONE}`);
  return out.join(" · ") || `font ${before} → ${after}`;
}

/** The values of a look change a line of code may hold: its colours as `#rrggbb`, its font's size and family. */
export function lookValues(name: string | undefined, v: string | undefined): string[] {
  if (name === LOOK_FONT) {
    const f = fontOf(v);
    return f ? [f.size, f.family].filter(Boolean) : [];
  }
  if (name !== LOOK_COLOURS) return [];
  return [...(v ?? "").matchAll(COLOUR)].flatMap((m) => colourHex(m[0]) ?? []);
}

/** How the blocks of an element stand (`LOOK_LAYOUT`), as a person says it. */
const LAYOUT_WORDS: Record<string, string> = { row: "side by side", column: "one under another" };

/** The change of how an element's blocks stand: «one under another → side by side». */
export function layoutWords(before = "", after = "") {
  const [was, is] = [LAYOUT_WORDS[before] ?? before, LAYOUT_WORDS[after] ?? after];
  return { before: was, after: is, line: `${was} → ${is}` };
}
