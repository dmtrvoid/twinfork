// How a place is drawn, for the other version's to be set beside: what the list of differences does not read — where each line of its
// text starts and ends (an alignment), what its styles do to it (a picture cut to its box) — the person sees all the same. Said with
// the look at a place (`sighted`), of what stands in it now.
import type { Drawn } from "../compare/protocol.js";
import { hashText } from "../text/normalize.js";
import { DRAWN_MAX } from "../text/rules.js";
import { OVERLAY_ID } from "./capture.js";
import { idOf, nodesOf, rectOf, shadowOf, tagOf } from "./own-dom.js";

/** What a style alone does to an element, and the snapshot does not keep (`look.ts` keeps the colours and the font). */
const PAINTED = [
  "object-fit",
  "object-position",
  "opacity",
  "filter",
  "backdrop-filter",
  "mix-blend-mode",
  "clip-path",
  "box-shadow",
  "text-shadow",
  "text-decoration-line",
  "text-transform",
  "background-image",
  "background-size",
  "background-position",
  "background-repeat",
  "border-top-left-radius",
  "border-top-right-radius",
  "border-bottom-right-radius",
  "border-bottom-left-radius",
];

/** Each version is served from an address of its own, and a build names its files anew: which file it is the list tells. */
const styleOf = (el: Element): string => {
  const cs = getComputedStyle(el);
  return PAINTED.map((p) => cs.getPropertyValue(p).replace(/url\([^)]*\)/g, "url")).join(";");
};

/**
 * What is drawn at `root`; null — something in it moves, the pointer or the focus is in it in this version, or it is too much to read:
 * nothing can be said of it.
 */
export function drawnOf(root: Element): Drawn | null {
  const moves = root
    .getAnimations({ subtree: true })
    .some((a) => a.playState === "running" && !!a.effect);
  if (moves || root.matches(":hover, :focus-within")) return null;
  const from = rectOf(root);
  const boxes: number[] = [];
  const text: string[] = [];
  const looks: string[] = [];
  const add = (r: DOMRect) =>
    boxes.push(...[r.x - from.x, r.y - from.y, r.width, r.height].map((v) => Math.round(v)));
  const range = document.createRange();
  const walk = (el: Element): boolean => {
    if (idOf(el) === OVERLAY_ID) return true;
    const r = rectOf(el);
    if (getComputedStyle(el).visibility === "hidden") return true;
    if (r.width > 0 && r.height > 0) {
      if (looks.length >= DRAWN_MAX) return false;
      looks.push(`${tagOf(el)};${styleOf(el)}`);
      add(r);
    }
    // An svg is one element, as in the snapshot.
    if (el instanceof SVGElement) return true;
    for (const kid of nodesOf((shadowOf(el) ?? el) as Element)) {
      if (kid instanceof Element) {
        if (!walk(kid)) return false;
      } else if (kid.nodeType === Node.TEXT_NODE && kid.textContent?.trim()) {
        range.selectNodeContents(kid);
        const lines = [...range.getClientRects()].filter((x) => x.width > 0);
        if (!lines.length) continue;
        text.push(kid.textContent.replace(/\s+/g, " ").trim());
        for (const line of lines) add(line);
      }
    }
    return true;
  };
  if (!walk(root)) return null;
  return { text: hashText(text.join("\n")), looks: hashText(looks.join("\n")), boxes };
}
