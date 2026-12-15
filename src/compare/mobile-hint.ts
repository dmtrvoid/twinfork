// Is this web app a phone's app — one that has no sense on a desktop's width? Two signs of the app's own, read from its
// first page and its manifest: the manifest asks for a portrait orientation («orientation»), or it is an installed app
// (display standalone / fullscreen) whose page also turns the pinch zoom off. A hint only: the screen offers the phone,
// the person decides (src/portal/app/compare/MobileHint.tsx). Not a measure of how the page lays itself out at 1440 and
// at 390 — that is not here, and a site that merely adapts is never taken for a phone's.

export type MobileReason = "orientation" | "app-like";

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

/** The page turns the pinch zoom off (`user-scalable=no`, or a `maximum-scale` of 1). */
export function fixedViewport(html: string): boolean {
  for (const tag of html.match(META) ?? []) {
    if (attr(tag, "name")?.toLowerCase() !== "viewport") continue;
    const content = (attr(tag, "content") ?? "").toLowerCase().replace(/\s+/g, "");
    if (/user-scalable=(no|0)/.test(content) || /maximum-scale=1(\.0+)?(,|$)/.test(content))
      return true;
  }
  return false;
}

/** What the page and its manifest say; `manifest` is the parsed JSON, or null where there is none. */
export function mobileSignal(html: string, manifest: unknown): MobileReason | null {
  const m = (manifest && typeof manifest === "object" ? manifest : {}) as Record<string, unknown>;
  const orientation = typeof m.orientation === "string" ? m.orientation.toLowerCase() : "";
  if (orientation.startsWith("portrait")) return "orientation";
  const display = typeof m.display === "string" ? m.display.toLowerCase() : "";
  if ((display === "standalone" || display === "fullscreen") && fixedViewport(html))
    return "app-like";
  return null;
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
