// How an element looks, as the snapshot keeps it: the colours an svg paints its shapes in, and an
// ordinary element's own colours and font — beside the attributes, so the diff reads them as it reads any attribute
// (`compared.ts`). What only CSS decides and the markup does not say; computed by the browser, read once per capture.
import {
  LOOK_COLOURS,
  LOOK_FONT,
  LOOK_MOVING,
  SVG_COLOUR_SHAPES,
  SVG_COLOURS,
} from "../text/rules.js";

/** The shapes an svg paints with: their fills and strokes are what a person sees of its colour. */
const SVG_SHAPES = "path,rect,circle,ellipse,line,polyline,polygon,text,use";

/** A colour as `#rrggbb`; undefined — nothing painted (none, transparent) or not a plain colour (a gradient). */
function hexOf(v: string): string | undefined {
  const m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(v.trim());
  if (!m) return undefined;
  const alpha = m[4] === undefined ? 1 : Number.parseFloat(m[4]) / (m[4].endsWith("%") ? 100 : 1);
  if (alpha === 0) return undefined;
  return `#${[m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, "0")).join("")}`;
}

/**
 * What an svg paints in: its shapes' fills and strokes as the browser computes them, whatever set them (an attribute, a class, a
 * stylesheet), one each, in one order — «fill #9ca3af, stroke #000000». An svg is one element and what is inside it stays out,
 * so a chart recoloured by its stylesheet was «no difference found». At most SVG_COLOUR_SHAPES shapes are read (a chart
 * of thousands) and SVG_COLOURS kept; undefined — it paints nothing.
 */
export function svgColours(svg: Element): string | undefined {
  const seen = new Set<string>();
  const shapes = svg.querySelectorAll(SVG_SHAPES);
  for (let i = 0; i < shapes.length && i < SVG_COLOUR_SHAPES; i++) {
    const cs = getComputedStyle(shapes[i] as Element);
    const fill = hexOf(cs.fill);
    const stroke = cs.strokeWidth === "0px" ? undefined : hexOf(cs.stroke);
    if (fill) seen.add(`fill ${fill}`);
    if (stroke) seen.add(`stroke ${stroke}`);
  }
  return seen.size ? [...seen].sort().slice(0, SVG_COLOURS).join(", ") : undefined;
}

/** A colour as the page paints it: `#rrggbb`, with its alpha when see-through; another space (oklch …) as the browser says it. */
function paintOf(v: string): string | undefined {
  const raw = v.trim();
  if (/\/\s*0(\.0*)?%?\s*\)$/.test(raw) || raw === "transparent") return undefined;
  const m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(raw);
  if (!m) return raw;
  const hex = hexOf(raw);
  if (!hex || m[4] === undefined) return hex;
  const alpha = Number.parseFloat(m[4]) / (m[4].endsWith("%") ? 100 : 1);
  return alpha >= 1
    ? hex
    : `${hex}${Math.round(alpha * 255)
        .toString(16)
        .padStart(2, "0")}`;
}

/** What an element passes on to what is inside it: its text colour and its font. */
export type Inherited = { color: string; font: string };

/** The properties whose motion makes a look unknown: camelCase, as keyframes name them. */
const PAINTED =
  /^(all|color|background|backgroundColor|border|border(Top|Right|Bottom|Left)?(Color)?|font|fontSize|fontWeight)$/;

/** The elements whose colours or font a running transition or animation moves now. */
export function lookInMotion(): Set<Element> {
  const out = new Set<Element>();
  for (const a of document.getAnimations?.() ?? []) {
    const effect = a.effect as KeyframeEffect | null;
    const target = effect?.target;
    if (!target || effect.pseudoElement) continue;
    const props =
      "transitionProperty" in a
        ? [String((a as CSSTransition).transitionProperty)]
        : effect.getKeyframes().flatMap((k) => Object.keys(k));
    const camel = (p: string) => p.replace(/-([a-z])/g, (_, x: string) => x.toUpperCase());
    if (props.some((p) => PAINTED.test(camel(p)))) out.add(target);
  }
  return out;
}

/**
 * What an element writes and paints in where it is its own (a theme recoloured, «Running» black → white, a
 * field's font 14 → 16 px — «Nothing differs on this page»): its text colour and its font where they differ from its parent's
 * (an inherited one is said once, by the element it comes from), its background and its border wherever painted. In the
 * attributes (`LOOK_COLOURS`, `LOOK_FONT`), beside an svg's colours: the diff reads them as an svg's. `up` — the parent's,
 * none for the root; `moving` — a transition or an animation moves them now (`LOOK_MOVING`). Also what it passes on.
 */
export function ownLook(
  cs: CSSStyleDeclaration,
  up: Inherited | null,
  moving: boolean,
): { look: Record<string, string>; passes: Inherited } {
  const family = (cs.fontFamily.split(",")[0] ?? "").trim().replace(/^["']|["']$/g, "");
  const style = cs.fontStyle === "normal" ? "" : ` ${cs.fontStyle}`;
  const passes = { color: cs.color, font: `${cs.fontSize} ${cs.fontWeight}${style} ${family}` };
  if (moving) return { look: { [LOOK_COLOURS]: LOOK_MOVING }, passes };
  const look: Record<string, string> = {};
  const parts: string[] = [];
  const text = up?.color === passes.color ? undefined : paintOf(passes.color);
  if (text) parts.push(`text ${text}`);
  const background = paintOf(cs.backgroundColor);
  if (background) parts.push(`background ${background}`);
  const borders = new Set<string>();
  for (const side of ["Top", "Right", "Bottom", "Left"] as const) {
    if (cs[`border${side}Style`] === "none" || cs[`border${side}Width`] === "0px") continue;
    const c = paintOf(cs[`border${side}Color`]);
    if (c) borders.add(c);
  }
  if (borders.size) parts.push(`border ${[...borders].join(" ")}`);
  if (parts.length) look[LOOK_COLOURS] = parts.join(", ");
  if (up?.font !== passes.font) look[LOOK_FONT] = passes.font;
  return { look, passes };
}
