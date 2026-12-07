// A version's cookies in the browser. Base and branch share one host name (two ports, one jar), so
// every cookie of a version gets a prefix of the version's in its name — on the wire (the proxy, both
// ways) and in `document.cookie` (the agent, src/agent/cookies.ts). The app never sees it.
//
// A name that starts with `__Host-` or `__Secure-` (any case) is one the browser checks: it refuses
// such a cookie without `Secure`, and a `__Host-` one with a `Domain` or a path other than `/`. The
// version's prefix goes after that part, so the browser still sees it and still checks the cookie as
// it would without Twinfork (with the prefix in front, a session cookie the app's own
// browser refuses lived on in the review; src/agent/cookies.ui.test.ts). Pure: the agent bundles it.

/** The part of a name that makes the browser check the cookie. */
const CHECKED = /^__(?:host|secure)-/i;

/** The name the app's cookie `name` has in the browser's jar. */
export function jarName(name: string, prefix: string): string {
  const checked = CHECKED.exec(name)?.[0] ?? "";
  return checked + prefix + name.slice(checked.length);
}

/** The app's name of a cookie in the jar, or null — not this version's. */
export function appName(name: string, prefix: string): string | null {
  const checked = CHECKED.exec(name)?.[0] ?? "";
  const rest = name.slice(checked.length);
  return rest.startsWith(prefix) ? checked + rest.slice(prefix.length) : null;
}

/** `name=value` → [name, "=value"]; a pair without `=` is all name, as the proxy always took it. */
function split(pair: string): [string, string] {
  const eq = pair.indexOf("=");
  return eq < 0 ? [pair, ""] : [pair.slice(0, eq), pair.slice(eq)];
}

/**
 * `Set-Cookie: sid=1; Domain=x; Path=/` → `Set-Cookie: <prefix>sid=1; Path=/`. `Domain` goes (the
 * app's host is not the proxy's), except on a `__Host-` cookie: there it makes the browser refuse
 * the cookie, as it does without the proxy.
 */
export function prefixSetCookie(cookie: string, prefix: string): string {
  const [pair = "", ...attrs] = cookie.split(";");
  const [name, value] = split(pair.trimStart());
  const host = /^__host-/i.test(name);
  const kept = attrs.filter((a) => host || a.trim().split("=")[0]?.toLowerCase() !== "domain");
  return [jarName(name, prefix) + value, ...kept].join(";");
}

/** A `Cookie` header → this version's cookies only, under their app names; undefined — none. */
export function unprefixCookies(header: string, prefix: string): string | undefined {
  const mine: string[] = [];
  for (const c of header.split(";")) {
    const [name, value] = split(c.trim());
    const own = appName(name, prefix);
    if (own !== null) mine.push(own + value);
  }
  return mine.length ? mine.join("; ") : undefined;
}
