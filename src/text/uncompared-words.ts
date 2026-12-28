// The words for «not compared», in one place (like UNREPEATED_WORD in src/compare/list.ts for «not
// mirrored»): the line of a page compared in part (beside the decision), the banner over the site (portal) and
// the rows that close the page's items (panel notes). A leaf: plain strings, no imports (the chapters read it too, with
// the types stripped by Node).

/**
 * The word for what the snapshot did not take: a page larger than the node limit, a canvas, a frame. Said beside the decision from any page; a file of the branch on such a page holds the merge
 * until a person looks (`FileGroup.inPart`), a page the branch did not touch holds nothing.
 */
export const UNCOMPARED_WORD = "not compared";

/** `PageDiff.truncated` as the words need it: elements taken and the larger page of the two. */
export interface Cut {
  nodes: number;
  of: number;
}

/** What on a page is not compared, by kind (`Uncompared`, compare/protocol.ts, as the words need it). */
export interface Blind {
  closed: number;
  frames: number;
  canvases: number;
  svgText: number;
}

/** A page cut at the node limit: what the line of the page says of it, and the banner's two lines. */
export const CUT = {
  detail: (c: Cut) => `${c.nodes} of ~${c.of}`,
  title: (c: Cut) =>
    `Page over ${c.nodes} elements — ${c.nodes} of ~${c.of} compared, the rest is not seen`,
  /** The banner's second line up to the key to press (the portal lays the key out itself). */
  bodyLead:
    "Visible parts and open dialogs come first, then the rest. What did not fit is not compared — look by eye, switching with",
};

/** The line of a page compared in part: «/report compared in part». */
export const partLabel = (page: string): string => `${page} compared in part`;

/** «2 web components», «1 iframe»: one kind of what is not compared, by count. */
const BLIND_NAMES: Record<keyof Blind, (n: number) => string> = {
  closed: (n) => `${n} ${n === 1 ? "web component" : "web components"}`,
  frames: (n) => `${n} iframe`,
  canvases: (n) => `${n} canvas`,
  svgText: (n) => `${n} svg with text`,
};

/** In the frame's order. */
const BLIND_ORDER: Array<keyof Blind> = ["closed", "frames", "canvases", "svgText"];

/** The kinds present (count above zero), in the frame's order. */
export const blindKinds = (u: Blind): Array<keyof Blind> => BLIND_ORDER.filter((k) => u[k] > 0);

/** The same as the row says them: «2 web components», «1 iframe». */
export const blindNames = (u: Blind): string[] => blindKinds(u).map((k) => BLIND_NAMES[k](u[k]));

/** What makes the page one compared in part, as its line says it; null — it is whole. */
export function partDetail(cut: Cut | undefined, blind: Blind | undefined): string | null {
  const said = [...(cut ? [CUT.detail(cut)] : []), ...(blind ? blindNames(blind) : [])];
  return said.length ? said.join(", ") : null;
}

/**
 * Why a response's shape is not compared — the proxy reads JSON up to
 * its limit. «GET /api/report response — too large».
 */
export const tooLargeWhat = (requests: readonly string[]): string =>
  `${requests.join(", ")} ${requests.length === 1 ? "response" : "responses"} — too large`;

/** «Not compared: 2 web components, 1 iframe» — a row closing the page's items. */
export const notComparedRow = (what: string): string =>
  `${UNCOMPARED_WORD.replace(/^./, (c) => c.toUpperCase())}: ${what}`;
