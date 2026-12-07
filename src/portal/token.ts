// The portal's token on the wire: what the page carries and what a changing request sends back
// (guard.ts checks it; the playground's page and guard use the same names). No imports — the
// browser's keeper client and the Node servers share it.

/** The header a changing request carries the token in. */
export const TOKEN_HEADER = "x-twinfork-token";

/** The `<meta name>` the page carries the token in. */
export const TOKEN_META = "twinfork-token";

/** Into the page's `<head>`, for the page's own buttons. */
export const tokenMeta = (token: string) => `<meta name="${TOKEN_META}" content="${token}">`;

/** The `<meta name>` the page carries the repository's root in: whose keeper served it. */
export const ROOT_META = "twinfork-root";

/** The root as the page carries it: percent-encoded, so no quote in a path ends the attribute. */
export const rootMeta = (root: string) =>
  `<meta name="${ROOT_META}" content="${encodeURIComponent(root)}">`;

/** What a page's `<meta name=… content=…>` says, or undefined; the root of `rootMeta` comes back decoded. */
export function metaOf(html: string, name: string): string | undefined {
  const m = new RegExp(`<meta name="${name}" content="([^"]*)">`).exec(html);
  if (!m?.[1]) return undefined;
  if (name !== ROOT_META) return m[1];
  try {
    return decodeURIComponent(m[1]);
  } catch {
    // A value that is no encoded path (broken, or from another kind of keeper): no root, so nobody takes it as its own.
    return undefined;
  }
}
