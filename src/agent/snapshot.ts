// The page's window as a picture, drawn from inside the page: the lens (src/portal/app/compare/lens-snap.ts) puts it where the
// live frame stood while that frame is moved into the lens. The portal cannot read a frame's pixels; the page can draw itself:
// its visible elements copied with their computed styles into an SVG `foreignObject`, the SVG onto a canvas, the canvas to a
// JPEG. Only what can be on screen is copied (a page of 2 600 elements drawn whole took 716 ms, its window ~140 ms); the copy's
// animations and transitions are off (a row fading in would start over and be drawn invisible); what a control holds (a
// box ticked, an option chosen, a field's text) is carried over; Twinfork's own overlay is left out — the picture is the page.
// What cannot be drawn this way is left blank: a canvas another origin tainted, a video, a frame inside the page, an image its
// server does not give again. Measured on the demo and two projects: 50–150 ms, 70–150 KB.
import { OVERLAY_ID } from "./capture.js";

/** A picture is no longer worth waiting for after this: the lens goes on without it. */
const DRAW_LIMIT_MS = 1500;

const SKIP = new Set(["script", "noscript", "template"]);

/** The data address of the image at `url`, as the page gets it; none — it cannot be had again. */
async function dataOf(url: string): Promise<string> {
  try {
    const blob = await (await fetch(url, { credentials: "include" })).blob();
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
    let style = "";
    for (let i = 0; i < cs.length; i++) {
      const p = cs[i] as string;
      style += `${p}:${cs.getPropertyValue(p)};`;
    }
    // The page's own scroll is the window's (`draw`).
    const scrolled =
      (el.scrollTop !== 0 || el.scrollLeft !== 0) &&
      el !== document.scrollingElement &&
      el !== document.body &&
      el !== document.documentElement;
    if (scrolled) style += "isolation:isolate;";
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

async function draw(scale: number): Promise<string | null> {
  const w = innerWidth;
  const h = innerHeight;
  const pending: Promise<unknown>[] = [];
  const root = copyOf(document.documentElement, w, h, pending);
  if (!root) return null;
  await Promise.all(pending);
  root.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
  // The scroll as a margin, not a transform: a transform would hold the page's fixed elements (a dialog, a bar) and move them
  // with the content; a margin moves the content only, the fixed ones stay where the window has them.
  const st = (root as HTMLElement).style;
  st.margin = "0";
  st.marginTop = `${-scrollY}px`;
  st.marginLeft = `${-scrollX}px`;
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
  if (!ctx) return null;
  ctx.scale(scale, scale);
  // What the window shows past a page shorter than it: the root's background, the body's if the root has none (the canvas's
  // own colour propagates so on screen, not in a copy) — else the browser's white.
  ctx.fillStyle = backgroundOf();
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0);
  return canvas.toDataURL("image/jpeg", 0.82);
}

/**
 * The window drawn as a JPEG data address at `scale` of its CSS pixels (the portal shows it at that size or smaller); null —
 * it could not be drawn in time or at all, the lens goes on without it.
 */
export async function drawWindow(scale: number): Promise<string | null> {
  let timer = 0;
  const late = new Promise<null>((ok) => {
    timer = window.setTimeout(() => ok(null), DRAW_LIMIT_MS);
  });
  try {
    return await Promise.race([draw(scale).catch(() => null), late]);
  } finally {
    clearTimeout(timer);
  }
}
