// Cookies of the two versions share one host name, so the proxy prefixes their names per
// version (src/proxy/cookies.ts: the one rule of a name in the jar). The app must not notice:
// document.cookie shows this version's cookies only, under their app names, and writes get the
// version's name.
import { appName, jarName } from "../proxy/cookies.js";

/** The jar itself, all of it: taken before a page's `document.cookie` is the version's only. */
const jar =
  typeof Document === "undefined"
    ? undefined
    : Object.getOwnPropertyDescriptor(Document.prototype, "cookie");

/**
 * A mark of Twinfork's own in this browser: a cookie for the browser's session, so it ends no later than the app's own
 * session cookies do and every tab reads it. Its name has no version's prefix: neither the app's scripts nor its server
 * see it (`appName`). The port is in the name: what an app keeps in `localStorage` is of one port, the jar is of them all.
 */
export const browserMark = {
  get: (name: string): boolean =>
    String(jar?.get?.call(document) ?? "")
      .split(/;\s*/)
      .includes(`${ofPort(name)}=1`),
  set(name: string, on: boolean): void {
    jar?.set?.call(document, `${ofPort(name)}=1; Path=/; SameSite=Lax${on ? "" : "; Max-Age=0"}`);
  },
};

const ofPort = (name: string) => `${name}_${location.port}`;

/** document.cookie sees only this version's cookies, under the app's names. */
export function isolateCookies(prefix: string) {
  const desc = Object.getOwnPropertyDescriptor(Document.prototype, "cookie");
  if (!desc?.get || !desc.set) return;
  const { get, set } = desc;
  Object.defineProperty(document, "cookie", {
    configurable: true,
    get() {
      const mine: string[] = [];
      for (const c of String(get.call(document)).split(/;\s*/)) {
        const eq = c.indexOf("=");
        const name = appName(eq < 0 ? c : c.slice(0, eq), prefix);
        if (name !== null) mine.push(name + (eq < 0 ? "" : c.slice(eq)));
      }
      return mine.join("; ");
    },
    set(v: string) {
      const text = String(v).trimStart();
      // The name ends at the first `=` of the pair; a pair without one is all name, as always.
      const end = text.indexOf(";") < 0 ? text.length : text.indexOf(";");
      const eq = text.slice(0, end).indexOf("=");
      const at = eq < 0 ? end : eq;
      set.call(document, jarName(text.slice(0, at), prefix) + text.slice(at));
    },
  });
}
