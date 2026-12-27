// A page the version did not draw (`Broken`): its dev server's error overlay over it, or nothing drawn at all. The
// version's server answered `/` with 200 all the same — that says it is up, not that the page drew (a missing import is
// a 500 of one module and a red overlay, or a white window). Read at every capture; nothing of the page changes.
import type { Broken, OverlayBy, Uncompared } from "../compare/protocol.js";
import { isBrowserNoise, lastError } from "./failing.js";
import { unservedFile } from "./unserved.js";

/** How much of an overlay's or an error's words the snapshot keeps. */
const WORDS_MAX = 240;

const said = (raw: string | null | undefined): string | undefined => {
  const s = (raw ?? "").replace(/\s+/g, " ").trim();
  if (!s) return undefined;
  return s.length > WORDS_MAX ? `${s.slice(0, WORDS_MAX - 1)}…` : s;
};

/** On screen: laid out with a box, not hidden by style. */
const shown = (el: Element | null | undefined): el is Element => {
  if (!el?.isConnected || !el.getClientRects().length) return false;
  const cs = getComputedStyle(el);
  return cs.display !== "none" && cs.visibility !== "hidden";
};

/**
 * The error overlay of a dev server over the page, and its first words. Vite: the `vite-error-overlay` element (an open
 * shadow root, its message in `.message-body`). Webpack and rspack (webpack-dev-server's client): the frame
 * `#webpack-dev-server-client-overlay`. Next: a dialog inside `nextjs-portal` — the portal itself is always there in
 * development (its badge), only an open dialog is an error over the page.
 */
export function overlayOn(
  doc: Document = document,
): { by: OverlayBy; message?: string; host: Element } | null {
  const vite = doc.querySelector("vite-error-overlay");
  if (vite?.isConnected) {
    const root = vite.shadowRoot;
    return {
      host: vite,
      by: "vite",
      message: said(root?.querySelector(".message-body")?.textContent ?? root?.textContent),
    };
  }
  const frame = doc.getElementById("webpack-dev-server-client-overlay");
  if (shown(frame)) {
    let words: string | undefined;
    try {
      words = said((frame as HTMLIFrameElement).contentDocument?.body?.textContent);
    } catch {}
    return { host: frame as Element, by: "webpack", message: words };
  }
  for (const portal of doc.querySelectorAll("nextjs-portal")) {
    const root = portal.shadowRoot;
    const dialog = root?.querySelector("[data-nextjs-dialog]");
    if (!root || !dialog) continue;
    const desc = root.querySelector(
      "#nextjs__container_errors_desc, #nextjs__container_build_error_desc, [data-nextjs-dialog-header]",
    );
    return { host: portal, by: "next", message: said((desc ?? dialog).textContent) };
  }
  return null;
}

const SHOWS = new Set([
  "IMG",
  "VIDEO",
  "CANVAS",
  "SVG",
  "PICTURE",
  "IFRAME",
  "INPUT",
  "BUTTON",
  "SELECT",
  "TEXTAREA",
]);

/** Whether the page drew something of its own: an element on screen outside the overlay that shows text, media or a control. */
function drewApart(host: Element, doc: Document): boolean {
  const look = (root: ParentNode): boolean => {
    for (const el of root.querySelectorAll("*")) {
      if (el === host || host.contains(el) || !shown(el)) continue;
      if (SHOWS.has(el.tagName.toUpperCase())) return true;
      for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent?.trim()) return true;
      if (el.shadowRoot && look(el.shadowRoot)) return true;
    }
    return false;
  };
  return look(doc.body ?? doc);
}

const NEEDLE_MIN = 16;
const NEEDLE_MAX = 80;
/** The words of an uncaught error as a page prints them: no «Uncaught », no error name, one line, the start of it. */
const needleOf = (words: string): string =>
  words
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^Uncaught\s+/, "")
    .replace(/^\w*Error:\s*/, "")
    .slice(0, NEEDLE_MAX);

/**
 * The page prints its own uncaught error (`how: "error"`): the page's last uncaught error stands on screen in words
 * (em's red «Uncaught Error: …» bar). What differs from the other version are the bar's close button and what the failed
 * state drew — not the branch's change. The message when it does, else undefined.
 */
function printsItsError(words: string | undefined, doc: Document): string | undefined {
  if (!words) return undefined;
  const needle = needleOf(words);
  if (needle.length < NEEDLE_MIN) return undefined;
  const text = (doc.body?.innerText ?? "").replace(/\s+/g, " ");
  return text.includes(needle) ? said(words) : undefined;
}

/**
 * What the capture found of the page: `drew` — some element on screen shows something (text, media, a control).
 * Frames, canvases and closed web components are drawn by what the capture does not walk: a page of them is not blank.
 * `words` — the page's last uncaught error (a parameter for the test). A sign-in page is not read here: it is a page
 * that draws, and what it is is read off the snapshot (`signInGate`, compare/sign-in.ts).
 */
export function brokenPage(
  drew: boolean,
  uncompared: Uncompared,
  doc: Document = document,
  wordsSaid: string | undefined = lastError(),
  unserved: string | undefined = unservedFile(),
): Broken | undefined {
  // The overlay is an error instead of the page only when the page drew nothing of its own: a page drawn in full under a
  // recoverable error (hydration, a notice) is a page, compared as any other.
  const overlay = overlayOn(doc);
  if (overlay && !uncompared.closed && !drewApart(overlay.host, doc)) {
    const { host: _host, ...found } = overlay;
    return { how: "overlay", ...found };
  }
  const words = isBrowserNoise(wordsSaid) ? undefined : wordsSaid;
  const printed = printsItsError(words, doc);
  if (printed) return { how: "error", message: printed };
  if (drew || uncompared.frames || uncompared.canvases || uncompared.closed) return undefined;
  const message = said(words);
  return { how: "blank", ...(message ? { message } : {}), ...(unserved ? { unserved } : {}) };
}
