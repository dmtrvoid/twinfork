// Who a local server answers: the one rule of the portal's guard (src/portal/guard.ts) and the
// playground's. A button on those pages runs a branch's code or resets
// the stand, so a request that changes something is taken only from the server's own page — or
// from the command line, which reads the token from a file — and no request at all from a page of
// another site, DNS rebinding included.
//
// A leaf: nothing of src/ is imported, no types of Node's `http` either — the request is the
// four facts the rule needs. So the keeper builds it into dist/, and the playground reads it with
// Node without a build, like src/text/review-words.ts (scripts/import-graph.test.ts keeps it so).
import { randomBytes, timingSafeEqual } from "node:crypto";

/** A token for one run of a server. */
export const newToken = () => randomBytes(32).toString("hex");

/** What the rule looks at in a request; the guard of a server takes them out of its headers. */
export interface RequestFacts {
  /** The HTTP method; absent counts as a read. */
  method?: string;
  host?: string;
  origin?: string;
  /** The value of the token header, when it is a single string. */
  token?: string;
}

/** The `Host` values a server on `port` answers to: `localhost:<port>` and `127.0.0.1:<port>`, nothing else. */
const ownHosts = (port: number) => [`localhost:${port}`, `127.0.0.1:${port}`];

/** Is `host` (the value of the `Host` header) the server's own? The proxy of a version asks it too. */
export const isOwnHost = (host: string | undefined, port: number) =>
  ownHosts(port).includes(host ?? "");

const READS = new Set(["GET", "HEAD", "OPTIONS"]);

function same(given: string, token: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Why the request is refused, or null. `who` is the server's name in the answer
 * («portal», «playground»). Every request: the `Host` is the server's own (`localhost:<port>` or
 * `127.0.0.1:<port>`; a page of another site rebound to 127.0.0.1 reads nothing). A changing one:
 * the `Origin`, when there is one (a browser always sends it on POST), is the server's own, and
 * the token is right (the command line sends no `Origin`, only the token).
 */
export function refusal(
  req: RequestFacts,
  port: number,
  token: string,
  who: string,
): string | null {
  if (!isOwnHost(req.host, port)) return `foreign address for the ${who} (Host)`;
  if (READS.has(req.method ?? "GET")) return null;
  if (req.origin !== undefined && !ownHosts(port).some((h) => req.origin === `http://${h}`)) {
    return `request not from a ${who} page (Origin)`;
  }
  if (typeof req.token !== "string" || !same(req.token, token)) return `no ${who} token`;
  return null;
}
