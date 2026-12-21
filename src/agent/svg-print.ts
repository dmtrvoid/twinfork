// What an svg with words draws, as one hash. The snapshot takes an svg as one element and leaves out what is inside: a page
// with a chart was «compared in part» even when both versions drew the same chart. Two prints are equal only when every
// element inside has the same markup, words, place and paint. Where that does not say what is drawn — pixels, a shape kept
// elsewhere — there is no print, and the svg stays uncompared.

import { hashText } from "../text/normalize.js";
import { SVG_PRINT_ELEMENTS } from "../text/rules.js";
import { attr, attrNamesOf, nodesOf, queryIn, rectOf, tagOf, textOf } from "./own-dom.js";

/** Drawn by something the list below does not hold: a shape or a picture from elsewhere, a piece of a page. */
const ELSEWHERE = "use,image,feImage,foreignObject";

/** What a stylesheet decides of a shape or a word, and no attribute or box says. */
const PAINT = [
  "fill",
  "fill-opacity",
  "fill-rule",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-dasharray",
  "stroke-dashoffset",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-miterlimit",
  "paint-order",
  "vector-effect",
  "stop-color",
  "stop-opacity",
  "flood-color",
  "flood-opacity",
  "lighting-color",
  "color",
  "opacity",
  "visibility",
  "display",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "font-stretch",
  "font-variant",
  "font-feature-settings",
  "font-variation-settings",
  "letter-spacing",
  "text-anchor",
  "text-decoration",
  "text-shadow",
  "transform",
  "d",
  "rx",
  "ry",
  "filter",
  "clip-path",
  "mask-image",
  "mix-blend-mode",
  "marker-start",
  "marker-mid",
  "marker-end",
] as const;

/** The same picture a fraction of a px aside is the same picture. */
const step = (v: number): number => Math.round(v * 10);

/** undefined — what it draws is not known by what is inside it, or that is too much to read. */
export function svgPrint(svg: Element): string | undefined {
  const inside = svg.querySelectorAll("*");
  if (inside.length > SVG_PRINT_ELEMENTS || queryIn(svg, ELSEWHERE)) return undefined;
  const home = rectOf(svg);
  const said: string[] = [];
  for (const el of [svg, ...inside]) {
    const own = el === svg;
    said.push(tagOf(el));
    // The svg's own attributes are the snapshot's to compare, but the one that scales all that is inside.
    for (const name of own ? ["viewBox", "preserveAspectRatio"] : attrNamesOf(el).sort())
      said.push(name, attr(el, name) ?? "");
    const words = [...nodesOf(el)].flatMap((n) => (n.nodeType === 3 ? [textOf(n) ?? ""] : []));
    said.push(words.join("\u0001"));
    const css = getComputedStyle(el);
    said.push(...PAINT.map((p) => css.getPropertyValue(p)));
    if (own) continue;
    const r = rectOf(el);
    said.push([r.left - home.left, r.top - home.top, r.width, r.height].map(step).join());
  }
  const all = said.join("\u0000");
  const named = new Set([...all.matchAll(/url\(["']?#([^"')]+)["']?\)/g)].map((m) => m[1] ?? ""));
  for (const id of named) if (!queryIn(svg, `[id="${CSS.escape(id)}"]`)) return undefined;
  return `${all.length.toString(36)}.${hashText(all)}`;
}
