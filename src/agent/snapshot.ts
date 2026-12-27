// The page's window as a picture, drawn from inside the page: the lens (src/portal/app/compare/lens-snap.ts) puts it where the
// live frame stood while that frame is moved into the lens. The portal cannot read a frame's pixels; the page can draw itself:
// its visible elements copied with their computed styles into an SVG `foreignObject`, the SVG onto a canvas, the canvas to a
// JPEG. Only what can be on screen is copied (a page of 2 600 elements drawn whole took 716 ms, its window ~140 ms); the copy's
// animations and transitions are off (a row fading in would start over and be drawn invisible); what a control holds (a
// box ticked, an option chosen, a field's text) is carried over; Twinfork's own overlay is left out — the picture is the page.
// The fonts the page has loaded go with it: the picture has no way to the page's own (`fontsOf`).
// What cannot be drawn this way is left blank: a canvas another origin tainted, a video, a frame inside the page, an image its
// server does not give again. Measured on the demo and two projects: 50–150 ms, 70–150 KB.
import { OVERLAY_ID } from "./capture.js";

/**
 * How long a file of the page (an image, a font, a font service's sheet) is waited for: past it the picture is drawn without that
 * file. The drawing itself has no limit — a page that is slow to draw is not one that cannot be drawn: until 2026-12-26 a
 * picture not ready in 1500 ms was thrown away for good. How long the lens waits is the portal's (lens-snap.ts).
 */
const FILE_LIMIT_MS = 1500;

/** The page's fetch before the agent watches it (network.ts): what the picture asks for is no request of the page's. */
const nativeFetch = typeof window === "undefined" ? undefined : window.fetch.bind(window);
const fetchFile = (url: string, credentials: RequestCredentials): Promise<Response> =>
  (nativeFetch ?? fetch)(url, { credentials, signal: AbortSignal.timeout(FILE_LIMIT_MS) });

const SKIP = new Set(["script", "noscript", "template"]);

/** The data address of the image at `url`, as the page gets it; none — it cannot be had again. */
async function dataOf(url: string, credentials: RequestCredentials = "include"): Promise<string> {
  try {
    const blob = await (await fetchFile(url, credentials)).blob();
    return await new Promise<string>((ok) => {
      const r = new FileReader();
      r.onload = () => ok(typeof r.result === "string" ? r.result : "");
      r.onerror = () => ok("");
      r.readAsDataURL(blob);
    });
  } catch {
    return "";
  }
}

type Face = { rule: CSSFontFaceRule; base: string };

/** Sheets of another origin already asked for, by address. */
const farSheets = new Map<string, Promise<CSSStyleSheet | null>>();

/** A sheet the page may not read (a font service's), asked for again as text: null — its server does not let it be had so. */
function farSheet(href: string): Promise<CSSStyleSheet | null> {
  const had = farSheets.get(href);
  if (had) return had;
  const asked = (async () => {
    try {
      const r = await fetchFile(href, "omit");
      if (!r.ok) return null;
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(await r.text());
      return sheet;
    } catch {
      // Not had this time (its server is slow, the network is away): the next picture asks again.
      farSheets.delete(href);
      return null;
    }
  })();
  farSheets.set(href, asked);
  return asked;
}

/** Every `@font-face` of a sheet, those of the sheets it imports too, with the address its files are named from. */
async function facesOf(rules: CSSRuleList, base: string): Promise<Face[]> {
  const found = Array.from(rules).map(async (r): Promise<Face[]> => {
    if (r instanceof CSSFontFaceRule) return [{ rule: r, base }];
    if (r instanceof CSSImportRule) return r.styleSheet ? facesIn(r.styleSheet) : [];
    return "cssRules" in r ? facesOf(r.cssRules as CSSRuleList, base) : [];
  });
  return (await Promise.all(found)).flat();
}
async function facesIn(sheet: CSSStyleSheet): Promise<Face[]> {
  const base = sheet.href ?? document.baseURI;
  let rules: CSSRuleList | undefined;
  try {
    rules = sheet.cssRules;
  } catch {
    rules = sheet.href ? (await farSheet(sheet.href))?.cssRules : undefined;
  }
  return rules ? facesOf(rules, base) : [];
}

/** A family's name as the sheet and the browser both have it. */
const familyOf = (s: string) => s.replace(/["']/g, "").trim().toLowerCase();
/** A weight as a number or two, whichever way it is said. */
const weightOf = (s: string) =>
  (s || "400")
    .replace(/normal/g, "400")
    .replace(/bold/g, "700")
    .trim();
const rangeOf = (s: string) => (s || "U+0-10FFFF").replace(/\s+/g, "").toLowerCase();

/** Font files already read, by address: every picture of the page needs the same ones. */
const fontFiles = new Map<string, Promise<string>>();

/** The `@font-face` rules of the fonts the page has loaded, their files inside them. */
async function fontsOf(): Promise<string> {
  const loaded = new Set(
    Array.from(document.fonts)
      .filter((f) => f.status === "loaded")
      .map((f) =>
        [familyOf(f.family), weightOf(f.weight), f.style, rangeOf(f.unicodeRange)].join("|"),
      ),
  );
  if (!loaded.size) return "";
  const sheets = [...Array.from(document.styleSheets), ...document.adoptedStyleSheets];
  const faces = (await Promise.all(sheets.map(facesIn))).flat();
  const rules = faces.map(async ({ rule, base }) => {
    const of = (p: string) => rule.style.getPropertyValue(p);
    const key = [
      familyOf(of("font-family")),
      weightOf(of("font-weight")),
      of("font-style") || "normal",
      rangeOf(of("unicode-range")),
    ].join("|");
    const src = /url\(\s*["']?([^"')]+)["']?\s*\)/.exec(of("src"))?.[1];
    if (!loaded.has(key) || !src) return "";
    const at = new URL(src, base).href;
    const file =
      fontFiles.get(at) ??
      (at.startsWith("data:") ? Promise.resolve(at) : dataOf(at, "same-origin"));
    fontFiles.set(at, file);
    const data = await file;
    if (!data) {
      fontFiles.delete(at);
      return "";
    }
    const rest = ["font-family", "font-weight", "font-style", "font-stretch", "unicode-range"]
      .map((p) => (of(p) ? `${p}:${of(p)};` : ""))
      .join("");
    return `@font-face{${rest}src:url("${data}");}`;
  });
  return (await Promise.all(rules)).join("");
}

const px = (v: string) => Number.parseFloat(v) || 0;

/** A `position: sticky` child held at an edge of the box it scrolls in: it stands there in the copy too, which is not scrolled. */
function stuck(kid: Element, box: Element, cs: CSSStyleDeclaration): boolean {
  const [r, b] = [kid.getBoundingClientRect(), box.getBoundingClientRect()];
  const top = b.top + box.clientTop;
  return (
    (cs.top !== "auto" && r.top - top <= px(cs.top) + 1) ||
    (cs.bottom !== "auto" && top + box.clientHeight - r.bottom <= px(cs.bottom) + 1)
  );
}

/**
 * `copy` of a child of `box`, moved by how far the box is scrolled. A copy cannot be scrolled: drawn as it is, a list the lens
 * brought to its 37th row showed the first ones, and the frames on the picture stood over empty rows (2026-12-19). Each child is
 * moved by itself, so the box keeps its layout; what does not ride the box's scroll stays. A child that was not positioned is
 * now, and still goes under those that were (a header stuck over the rows): the box is a stacking context of its own (`copyOf`).
 */
function scrolledBy(box: Element, kid: Node, copy: Node): Node {
  let [x, y, position] = [-box.scrollLeft, -box.scrollTop, "relative"];
  let moved = copy as HTMLElement;
  let under = true;
  if (kid instanceof Element) {
    const cs = getComputedStyle(kid);
    if (cs.position === "fixed" || (cs.position === "sticky" && stuck(kid, box, cs))) return copy;
    if (cs.position === "absolute") {
      if ((kid as HTMLElement).offsetParent !== box) return copy;
      position = "absolute";
    }
    // The insets of a sticky child are not how far it is moved.
    under = cs.position === "static";
    if (cs.position === "relative" || cs.position === "absolute") {
      x += px(cs.left);
      y += px(cs.top);
    }
  } else {
    if (!copy.textContent?.trim()) return copy;
    moved = document.createElement("span");
    moved.append(copy);
  }
  moved.setAttribute(
    "style",
    `${moved.getAttribute("style") ?? ""}position:${position};left:${x}px;top:${y}px;right:auto;bottom:auto;${under ? "z-index:-1;" : ""}`,
  );
  return moved;
}

/** The browser's own style properties, by name: the same for every element, and first in its computed style. */
let styleNames: string[] | null = null;

/** The element's computed style as a `style` attribute: the names are read once, not of each element. */
function styleOf(cs: CSSStyleDeclaration): string {
  styleNames ??= Array.from(cs).filter((p) => !p.startsWith("--"));
  let style = "";
  for (const p of styleNames) style += `${p}:${cs.getPropertyValue(p)};`;
  // The page's own variables follow; an element may have more of them than another.
  for (let i = styleNames.length; i < cs.length; i++) {
    const p = cs[i] as string;
    style += `${p}:${cs.getPropertyValue(p)};`;
  }
  return style;
}

function copyOf(root: Element, w: number, h: number, pending: Promise<unknown>[]): Element | null {
  const inView = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.bottom >= 0 && r.top <= h && r.right >= 0 && r.left <= w;
  };
  const copy = (node: Node): Node | null => {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent ?? "");
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const el = node as Element;
    const tag = el.localName;
    if (SKIP.has(tag) || el.id === OVERLAY_ID) return null;
    let c: Element;
    if (tag === "canvas") {
      c = document.createElement("img");
      try {
        c.setAttribute("src", (el as HTMLCanvasElement).toDataURL());
      } catch {
        // Tainted by another origin: blank.
      }
    } else if (tag === "iframe" || tag === "video" || tag === "object" || tag === "embed")
      c = document.createElement("div");
    else c = el.cloneNode(false) as Element;
    const cs = getComputedStyle(el);
    let style = styleOf(cs);
    // The page's own scroll is the window's (`draw`).
    const scrolled =
      (el.scrollTop !== 0 || el.scrollLeft !== 0) &&
      el !== document.scrollingElement &&
      el !== document.body &&
      el !== document.documentElement;
    if (scrolled) style += "isolation:isolate;";
    // A cell's limits are in the width it has. Again on top of it they squeeze the column: a table does not hold a width in
    // percent to `max-width`, the usual way to cut a long title, and the copy has that width in pixels.
    if (cs.display === "table-cell") style += "min-width:0;max-width:none;";
    c.setAttribute("style", `${style}animation:none!important;transition:none!important;`);
    if (tag === "img") {
      const src = (el as HTMLImageElement).currentSrc;
      c.removeAttribute("srcset");
      c.removeAttribute("loading");
      if (src && !src.startsWith("data:"))
        pending.push(dataOf(src).then((d) => c.setAttribute("src", d)));
    }
    if (tag === "input") {
      const input = el as HTMLInputElement;
      if (input.checked) c.setAttribute("checked", "");
      else c.removeAttribute("checked");
      if (input.type !== "file") c.setAttribute("value", input.value);
    }
    if (tag === "textarea") c.textContent = (el as HTMLTextAreaElement).value;
    if (tag === "option") {
      if ((el as HTMLOptionElement).selected) c.setAttribute("selected", "");
      else c.removeAttribute("selected");
    }
    const deep =
      c.localName === tag &&
      (el === document.body ||
        el === document.documentElement ||
        cs.position === "fixed" ||
        cs.position === "sticky" ||
        inView(el));
    if (deep)
      for (const kid of Array.from(el.childNodes)) {
        const k = copy(kid);
        if (k) c.append(scrolled ? scrolledBy(el, kid, k) : k);
      }
    return c;
  };
  const out = copy(root);
  return out instanceof Element ? out : null;
}

function backgroundOf(): string {
  const clear = (c: string) => c === "transparent" || /rgba\(.*,\s*0\)$/.test(c);
  for (const el of [document.documentElement, document.body]) {
    if (!el) continue;
    const c = getComputedStyle(el).backgroundColor;
    if (c && !clear(c)) return c;
  }
  return "#ffffff";
}

/** The page copied by `copy`, scrolled for it or as it stands (picture-scroll.ts). */
export type Taken = <T>(copy: () => T) => T;

async function draw(scale: number, taken: Taken): Promise<string> {
  const w = innerWidth;
  const h = innerHeight;
  const pending: Promise<unknown>[] = [];
  const { root, x, y } = taken(() => ({
    root: copyOf(document.documentElement, w, h, pending),
    x: scrollX,
    y: scrollY,
  }));
  if (!root) throw new Error("the page has nothing to draw");
  const [fonts] = await Promise.all([fontsOf().catch(() => ""), ...pending]);
  if (fonts) {
    const style = document.createElement("style");
    style.textContent = fonts;
    root.prepend(style);
  }
  root.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
  // The scroll as a margin, not a transform: a transform would hold the page's fixed elements (a dialog, a bar) and move them
  // with the content; a margin moves the content only, the fixed ones stay where the window has them.
  const st = (root as HTMLElement).style;
  st.margin = "0";
  st.marginTop = `${-y}px`;
  st.marginLeft = `${-x}px`;
  const xml = new XMLSerializer().serializeToString(root);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject x="0" y="0" width="${w}" height="${h}">${xml}</foreignObject></svg>`;
  const img = new Image();
  await new Promise<void>((ok, no) => {
    img.onload = () => ok();
    img.onerror = () => no(new Error("the page's picture did not draw"));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("the browser gave no canvas");
  ctx.scale(scale, scale);
  // What the window shows past a page shorter than it: the root's background, the body's if the root has none (the canvas's
  // own colour propagates so on screen, not in a copy) — else the browser's white.
  ctx.fillStyle = backgroundOf();
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0);
  return canvas.toDataURL("image/jpeg", 0.82);
}

/** The window drawn, or why it could not be: the browser's own words. */
export type Drawn = { url: string } | { url: null; why: string };

/** The window drawn as a JPEG data address at `scale` of its CSS pixels (the portal shows it at that size or smaller). */
export async function drawWindow(scale: number, taken: Taken = (copy) => copy()): Promise<Drawn> {
  try {
    return { url: await draw(scale, taken) };
  } catch (e) {
    return { url: null, why: e instanceof Error ? e.message : String(e) };
  }
}
