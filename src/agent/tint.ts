// The colour a phone's browser paints its status bar with for this page — what the portal's device frame fills its
// status bar with (src/portal/app/compare/DeviceFrame.tsx). As Safari and Chrome do: the page's `theme-color` (the one
// whose `media` matches), else the background at the page's top edge — the first painted one up from the element under
// the top middle, then the root's and the body's, then white.

/** A colour normalized to `#rrggbb` or `rgba(…)`; null — not a colour, or a transparent one. */
function normalize(css: string): { color: string; rgb: [number, number, number] } | null {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#010203";
  ctx.fillStyle = css;
  const out = String(ctx.fillStyle);
  // An invalid colour leaves the sentinel (and the sentinel itself is no page's colour worth telling apart).
  if (out === "#010203" && css.trim().toLowerCase() !== "#010203") return null;
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(out);
  if (hex)
    return {
      color: out,
      rgb: [1, 2, 3].map((i) => Number.parseInt(hex[i] as string, 16)) as [number, number, number],
    };
  const m = /^rgba?\(([^)]+)\)$/.exec(out);
  if (!m) return null;
  const [r, g, b, a] = (m[1] as string).split(",").map((v) => Number.parseFloat(v));
  if (a !== undefined && a < 0.5) return null;
  return { color: `rgb(${r}, ${g}, ${b})`, rgb: [r ?? 0, g ?? 0, b ?? 0] };
}

function themeColor(): string | null {
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const media = meta.getAttribute("media");
    if (media && !matchMedia(media).matches) continue;
    const c = meta.getAttribute("content");
    if (c) return c;
  }
  return null;
}

function topBackground(): string | null {
  const seen: Element[] = [];
  let el: Element | null = document.elementFromPoint(innerWidth / 2, 1);
  for (; el; el = el.parentElement) seen.push(el);
  for (const e of [...seen, document.documentElement, document.body]) {
    if (!e) continue;
    const bg = getComputedStyle(e).backgroundColor;
    if (normalize(bg)) return bg;
  }
  return null;
}

/** The status bar's colour for this page now, and whether light text reads on it. */
export function pageTint(): { color: string; dark: boolean } {
  const c =
    normalize(themeColor() ?? "") ?? normalize(topBackground() ?? "") ?? normalize("#ffffff");
  const [r, g, b] = c?.rgb ?? [255, 255, 255];
  // Relative luminance, sRGB: light text on a colour darker than the middle grey.
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return { color: c?.color ?? "#ffffff", dark: lum < 0.18 };
}
