// This machine by name: the one table, and what every reader makes of it. A leaf, no imports:
// the browser agent reads it too (src/agent/react.ts), so the portal, the guard of the database
// address (src/db-address.ts), the environment of a version (src/env.ts), `init`
// (src/detect/env/) and the proxy (src/proxy/index.ts) agree on what "local" means.

interface Form {
  /** A pattern of the host as a URL or an address spells it: `localhost`, `[::1]`. */
  source: string;
  /**
   * `loopback`: a name of the loopback interface (or the any-address a client takes for it, 0.0.0.0).
   * `any`: the IPv6 any-address — a server may listen on it, no page is opened at it.
   * `container`: the hosts a container uses to reach its host. The last two are this machine for
   * the guard of the database only.
   */
  kind: "loopback" | "any" | "container";
  /** An address a client can connect to as it stands; the rest are spelled `localhost` when rewritten. */
  literal: boolean;
}

const FORMS: Form[] = [
  { source: "localhost", kind: "loopback", literal: true },
  { source: "127(?:\\.\\d{1,3}){3}", kind: "loopback", literal: true },
  { source: "\\[::1\\]", kind: "loopback", literal: true },
  { source: "0\\.0\\.0\\.0", kind: "loopback", literal: false },
  { source: "(?:[a-z0-9-]+\\.)+localhost", kind: "loopback", literal: false },
  { source: "\\[::\\]", kind: "any", literal: false },
  { source: "host\\.docker\\.internal", kind: "container", literal: false },
  { source: "gateway\\.docker\\.internal", kind: "container", literal: false },
];

const alternation = (pick: (f: Form) => boolean) =>
  FORMS.filter(pick)
    .map((f) => f.source)
    .join("|");

/** The pattern of a host that is the loopback interface, for a larger expression (no anchors, no groups kept). */
export const LOOPBACK_SOURCE = `(?:${alternation((f) => f.kind === "loopback")})`;

/** A host a server may listen on: the loopback ones and the IPv6 any-address. */
export const LISTEN_HOST_SOURCE = `(?:${alternation((f) => f.kind !== "container")})`;

/** This machine as a browser or a service sees it: localhost, 127.x.x.x, [::1], 0.0.0.0, *.localhost. */
export const LOOPBACK = new RegExp(`^${LOOPBACK_SOURCE}$`, "i");

const LITERAL = new RegExp(`^(?:${alternation((f) => f.literal)})$`, "i");
const THIS_MACHINE = new RegExp(`^(?:${alternation(() => true)})$`, "i");

/**
 * This machine under any name a database address may use: the loopback ones, the IPv6
 * any-address, the docker hosts, an empty host (libpq: this machine), a socket directory.
 * IPv6 without brackets (`::1`, `::`) is the same address.
 */
export function isThisMachine(host: string): boolean {
  if (host === "" || host.startsWith("/")) return true;
  const bare = /^[0-9a-f:]*:[0-9a-f:]*$/i.test(host) ? `[${host}]` : host;
  return THIS_MACHINE.test(bare);
}

/** The host as a client may connect to it: `localhost`, 127.x.x.x, [::1] as they are, any other name of this machine as `localhost`. */
export function connectableHost(host: string): string {
  return LITERAL.test(host) ? host : "localhost";
}
