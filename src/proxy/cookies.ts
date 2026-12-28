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

/** The name of a mark of Twinfork's own in the jar: of one port, for the jar is of them all (`browserMark`, src/agent/cookies.ts). */
export const ofPort = (name: string, port: number | string): string => `${name}_${port}`;

/** The path a `Set-Cookie` names; null — it names none, or one the browser does not take. */
const pathOf = (cookie: string): string | null =>
  /;\s*path\s*=\s*(\/[^;]*)/i.exec(cookie)?.[1]?.trim() ?? null;

/**
 * Where a version's cookies are kept: a cookie is let go only at the path it was set for, and a request names no paths. What the
 * proxy handed on is remembered; of the others — an app's script set them, or another run of the keeper — the root is taken.
 */
export class CookiePaths {
  private readonly at = new Map<string, Set<string>>();

  /** `cookie` — as it goes to the browser, `url` — the answer it goes with: the path of a cookie that names none is that one's folder. */
  handed(cookie: string, url: string) {
    const name = split(cookie.split(";")[0] ?? "")[0].trim();
    const path = pathOf(cookie) ?? (/^(\/.*)\/[^/]*$/.exec(url.split(/[?#]/)[0] ?? "")?.[1] || "/");
    const paths = this.at.get(name);
    if (paths) paths.add(path);
    else this.at.set(name, new Set([path]));
  }

  /** The `Set-Cookie`s that let go of all the version (`prefix`, on `port`) has in the jar; `header` — a request's `Cookie`. */
  gone(header: string, prefix: string, port: number): string[] {
    const here = header
      .split(";")
      .map((c) => split(c.trim())[0])
      .filter(
        (name) =>
          appName(name, prefix) !== null ||
          (name.startsWith("__twinfork") && name.endsWith(ofPort("", port))),
      );
    // Of the login mode this is asked in: the other one's cookies are its own.
    const known = [...this.at.keys()].filter((name) => appName(name, prefix) !== null);
    return [...new Set([...here, ...known])].flatMap((name) =>
      [...new Set(["/", ...(this.at.get(name) ?? [])])].map(
        (path) => `${name}=; Path=${path}; Max-Age=0${CHECKED.test(name) ? "; Secure" : ""}`,
      ),
    );
  }
}
