// Is this web app a phone's app — one that has no sense on a desktop's width? Three signs of the app's own, read from
// its first page and its manifest: the manifest asks for a portrait orientation («orientation»); it is an installed app
// (display standalone / fullscreen) whose page also turns the pinch zoom off («app-like»); or the page itself is made for
// the Home Screen of an iPhone («home-screen»: `apple-mobile-web-app-capable` and `viewport-fit=cover`) — the one sign a
// dev server shows when its manifest is linked only in the build (vite-plugin-pwa). With a sign, the screen shows the
// versions on a phone and the person may go back to desktop (src/portal/app/compare/MobileHint.tsx). Not a measure of
// how the page lays itself out at 1440 and at 390 — that is not here, and a site that merely adapts has none of these
// signs or has rules for a desktop's width (src/agent/wide.ts).

export type MobileReason = "orientation" | "app-like" | "home-screen";

const LINK = /<link\b[^>]*>/gi;
const META = /<meta\b[^>]*>/gi;
const attr = (tag: string, name: string): string | null =>
  new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i")
    .exec(tag)
    ?.slice(1)
    .find((x) => x !== undefined) ?? null;

/** The manifest's address as the page names it (`<link rel="manifest" href>`), or null. */
export function manifestHref(html: string): string | null {
  for (const tag of html.match(LINK) ?? []) {
    if (attr(tag, "rel")?.toLowerCase().split(/\s+/).includes("manifest")) return attr(tag, "href");
  }
  return null;
}

/** The `content` of the page's `<meta name>`, lower-cased and without spaces; "" when it has none. */
function metaContent(html: string, name: string): string {
  for (const tag of html.match(META) ?? []) {
    if (attr(tag, "name")?.toLowerCase() === name)
      return (attr(tag, "content") ?? "").toLowerCase().replace(/\s+/g, "");
  }
  return "";
}

/** The page turns the pinch zoom off (`user-scalable=no`, or a `maximum-scale` of 1). */
export function fixedViewport(html: string): boolean {
  const content = metaContent(html, "viewport");
  return /user-scalable=(no|0)/.test(content) || /maximum-scale=1(\.0+)?(,|$)/.test(content);
}

/** The page is made for an iPhone's Home Screen: it opens there as an app and draws under the notch and the bar. */
function homeScreen(html: string): boolean {
  return (
    metaContent(html, "apple-mobile-web-app-capable") === "yes" &&
    metaContent(html, "viewport").includes("viewport-fit=cover")
  );
}

/** What the page and its manifest say; `manifest` is the parsed JSON, or null where there is none. */
export function mobileSignal(html: string, manifest: unknown): MobileReason | null {
  const m = (manifest && typeof manifest === "object" ? manifest : {}) as Record<string, unknown>;
  const orientation = typeof m.orientation === "string" ? m.orientation.toLowerCase() : "";
  if (orientation.startsWith("portrait")) return "orientation";
  const display = typeof m.display === "string" ? m.display.toLowerCase() : "";
  if ((display === "standalone" || display === "fullscreen") && fixedViewport(html))
    return "app-like";
  return homeScreen(html) ? "home-screen" : null;
}

const MAX_BYTES = 512 * 1024;

async function text(url: URL): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000), headers: { accept: "*/*" } });
    if (!res.ok) return null;
    const body = await res.text();
    return body.length > MAX_BYTES ? null : body;
  } catch {
    return null;
  }
}

/**
 * Ask the service (its own port, never through the proxy: the pair's traces stay as the person's actions made them).
 * The manifest is read only from the same address as the page.
 */
export async function detectMobile(port: number): Promise<MobileReason | null> {
  const root = new URL(`http://localhost:${port}/`);
  const html = await text(root);
  if (html === null) return null;
  let manifest: unknown = null;
  const href = manifestHref(html);
  const at = href === null ? null : URL.parse(href, root.href);
  if (at && at.origin === root.origin) {
    const body = await text(at);
    try {
      manifest = body === null ? null : JSON.parse(body);
    } catch {
      manifest = null;
    }
  }
  return mobileSignal(html, manifest);
}
