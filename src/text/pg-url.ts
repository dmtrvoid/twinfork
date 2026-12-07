// A Postgres URL in its parts: the one parser of every reader — the guard of the database address
// (src/db-address.ts), the user's own port of the database (src/env.ts) and the sample address
// `init` writes (src/init.ts) — and libpq's key/value string, the guard's other shape. Where a URL
// keeps its user and password lives here too, both ways (withSchemeOf, plainScheme). A leaf, no
// imports.

/** `postgres://`, `postgresql://`, `postgis://`, SQLAlchemy's `postgresql+asyncpg://`, JDBC. */
export const POSTGRES_URL = /^(?:jdbc:)?(?:postgres(?:ql)?|postgis|pgsql)(?:\+[a-z0-9_]+)?:\/\//i;

/**
 * Where a Postgres listens by convention: 5432, the next ports a second cluster takes (Debian's
 * pg_createcluster, Postgres.app number theirs on from 5432) and PgBouncer's 6432.
 */
export const isPostgresPort = (port: number) => (port >= 5432 && port <= 5439) || port === 6432;

/** A separator of a list of URLs, where a Postgres URL begins after it (POSTGRES_URL without its `^`). */
const URL_LIST_SEPARATOR = new RegExp(`([,;\\s]+)(?=${POSTGRES_URL.source.slice(1)})`, "i");

/**
 * Several Postgres URLs in one value — `postgres://…/a,postgres://…/b`, separated by commas, semicolons
 * or spaces — as alternating parts: URL, separator, URL, … (joined back, they are the value). A comma
 * of a URL's own host list (`postgres://h1,h2/app`) is no separator: a scheme must follow it.
 * Undefined: not a list of two or more, every part a Postgres URL.
 */
export function splitPgUrls(value: string): string[] | undefined {
  const parts = value.split(URL_LIST_SEPARATOR);
  if (parts.length < 3) return undefined;
  return parts.every((p, i) => i % 2 === 1 || parsePgUrl(p)) ? parts : undefined;
}

export interface PgUrl {
  /** As written, `://` included. */
  scheme: string;
  /** Before the last `@` of the authority; undefined — there is none. */
  userinfo?: string;
  /** `host:port` or several, separated by commas, as written. */
  hosts: string;
  /** From the first `/` after the hosts, or empty. */
  path: string;
  /** The pairs of the query, as written. */
  query: string[];
  /** From `#`, or empty. */
  fragment: string;
}

/**
 * PgJDBC's short forms, `jdbc:postgresql:database` and `jdbc:postgresql:/`: no host, the driver
 * connects to localhost:5432. Read as the long form with an empty host.
 */
const SHORT_JDBC = /^jdbc:postgresql:(?!\/\/)\/?/i;
const JDBC = "jdbc:postgresql://";

/**
 * The authority ends at the first `/`, `?` or `#`; the last `@` of it ends the userinfo (an
 * unencoded `@` of a password stays in it). Undefined: not a Postgres URL.
 */
export function parsePgUrl(url: string): PgUrl | undefined {
  const short = SHORT_JDBC.exec(url)?.[0];
  if (short) return parsePgUrl(`${JDBC}/${url.slice(short.length)}`);
  const scheme = POSTGRES_URL.exec(url)?.[0];
  if (!scheme) return undefined;
  const rest = url.slice(scheme.length);
  const hash = rest.indexOf("#");
  const body = hash < 0 ? rest : rest.slice(0, hash);
  const q = body.indexOf("?");
  const beforeQuery = q < 0 ? body : body.slice(0, q);
  const slash = beforeQuery.indexOf("/");
  const authority = slash < 0 ? beforeQuery : beforeQuery.slice(0, slash);
  const at = authority.lastIndexOf("@");
  return {
    scheme,
    ...(at < 0 ? {} : { userinfo: authority.slice(0, at) }),
    hosts: authority.slice(at + 1),
    path: slash < 0 ? "" : beforeQuery.slice(slash),
    query: q < 0 ? [] : body.slice(q + 1).split("&"),
    fragment: hash < 0 ? "" : rest.slice(hash),
  };
}

export function formatPgUrl(p: PgUrl): string {
  const at = p.userinfo === undefined ? "" : `${p.userinfo}@`;
  const query = p.query.length ? `?${p.query.join("&")}` : "";
  return `${p.scheme}${at}${p.hosts}${p.path}${query}${p.fragment}`;
}

/**
 * `url` (the review database's address, as the config spells it) in the scheme of `source` (the
 * project's own value of the variable): a driver's scheme (`postgresql+asyncpg://`, `jdbc:`) is
 * what the app's library parses, and the config keeps none. JDBC reads no userinfo: the user and
 * the password go to `?user=`/`?password=`. A plain `postgres(ql)://`, a value that is not a
 * Postgres URL or none: `url` as it is.
 */
export function withSchemeOf(url: string, source: string | undefined): string {
  const scheme = source ? parsePgUrl(source)?.scheme : undefined;
  const parts = parsePgUrl(url);
  if (!scheme || !parts || PLAIN.test(scheme)) return url;
  parts.scheme = scheme;
  if (JDBC_SCHEME.test(scheme)) authToQuery(parts);
  return formatPgUrl(parts);
}

/**
 * The way back of withSchemeOf: the plain form of a Postgres URL, as the config keeps it
 * (src/config/schema.ts) and `new URL` reads it (src/db/postgres.ts). A driver's scheme becomes
 * `postgresql://`, the first of several hosts stays (short JDBC has none: the driver's localhost), a
 * `?user=`/`?password=` moves to the userinfo. Not a Postgres URL: as it is.
 */
export function plainScheme(url: string): string {
  const parts = parsePgUrl(url);
  if (!parts) return url;
  if (!PLAIN.test(parts.scheme)) parts.scheme = "postgresql://";
  parts.hosts = parts.hosts.split(",")[0] || "localhost";
  authFromQuery(parts);
  return formatPgUrl(parts);
}

/**
 * `parts` with `user` and `password` (unencoded) for its credentials, whatever it spelled before,
 * where its scheme keeps them (authToQuery).
 */
export function withCredentials(parts: PgUrl, user: string, password: string): PgUrl {
  const out = { ...parts, query: parts.query.filter((p) => !AUTH_KEYS.includes(queryKey(p))) };
  out.userinfo = `${encodeURIComponent(user)}:${encodeURIComponent(password)}`;
  if (JDBC_SCHEME.test(out.scheme)) authToQuery(out);
  return out;
}

/** The user and the password of a URL, decoded; "" for what it does not spell. */
export function credentialsOf(url: string): { user: string; password: string } {
  const info = parsePgUrl(plainScheme(url))?.userinfo ?? "";
  const colon = info.indexOf(":");
  return colon < 0
    ? { user: decoded(info), password: "" }
    : { user: decoded(info.slice(0, colon)), password: decoded(info.slice(colon + 1)) };
}

const PLAIN = /^postgres(?:ql)?:\/\/$/i;
const JDBC_SCHEME = /^jdbc:/i;
const AUTH_KEYS = ["user", "password"];

/**
 * The one rule of where a URL keeps its credentials: JDBC reads no userinfo, the user and the
 * password live in `?user=`/`?password=`; every other scheme takes the userinfo.
 */
function authToQuery(parts: PgUrl): void {
  if (parts.userinfo === undefined) return;
  const colon = parts.userinfo.indexOf(":");
  const user = colon < 0 ? parts.userinfo : parts.userinfo.slice(0, colon);
  const has = (key: string) => parts.query.some((pair) => queryKey(pair) === key);
  if (user && !has("user")) parts.query.push(`user=${user}`);
  if (colon >= 0 && !has("password"))
    parts.query.push(`password=${parts.userinfo.slice(colon + 1)}`);
  parts.userinfo = undefined;
}

/** authToQuery the other way: a `?user=` (and its `?password=`) to the userinfo, when it has none. */
function authFromQuery(parts: PgUrl): void {
  const find = (key: string) => parts.query.find((pair) => queryKey(pair) === key);
  const user = find("user");
  if (parts.userinfo || !user) return;
  const password = find("password");
  const value = (pair: string) => pair.slice(pair.indexOf("=") + 1);
  parts.userinfo = password ? `${value(user)}:${value(password)}` : value(user);
  parts.query = parts.query.filter((pair) => pair !== user && pair !== password);
}

const decoded = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

/** The key of a query pair, decoded and in lower case: `Password` is `password`. */
export const queryKey = (pair: string) => decoded(pair.split("=")[0] ?? "").toLowerCase();

/** The value of a query pair, decoded (a broken escape stays as written). */
export const queryValue = (pair: string) => {
  const eq = pair.indexOf("=");
  return eq < 0 ? "" : decoded(pair.slice(eq + 1));
};

export interface Hostport {
  host: string;
  /** Undefined: not written, or a variable reference (`${PORT}`). */
  port?: number;
}

/** `host`, `host:5432`, `[::1]:5432`, `:5432`, `host:${PORT}`; undefined when it is not that shape. */
export function parseHostport(part: string): Hostport | undefined {
  const m = /^(\[[^\]]*\]|[^:@/\s]*)(?::(\d*|\$\{[^}]*\}|\$\w+))?$/.exec(part);
  if (!m) return undefined;
  return { host: m[1] ?? "", port: m[2] && /^\d+$/.test(m[2]) ? Number(m[2]) : undefined };
}

export interface ConninfoPair {
  key: string;
  value: string;
}

const SPACE = /\s/;

/**
 * libpq's other spelling, the key/value string (`host=localhost port=5432 dbname=app`), read as
 * libpq reads it: spaces around `=` are allowed, a value is single-quoted or runs to the next
 * space, a backslash takes the next character as it is (`\'`, `\\`). Undefined: not such a
 * string (a word without `=`, an unclosed quote).
 */
export function parseConninfo(text: string): ConninfoPair[] | undefined {
  const out: ConninfoPair[] = [];
  const at = (i: number) => text[i] ?? "";
  let i = 0;
  const skipSpace = () => {
    while (i < text.length && SPACE.test(at(i))) i++;
  };
  for (;;) {
    skipSpace();
    if (i >= text.length) return out;
    const start = i;
    while (i < text.length && !SPACE.test(at(i)) && at(i) !== "=") i++;
    const key = text.slice(start, i);
    skipSpace();
    if (!key || at(i) !== "=") return undefined;
    i++;
    skipSpace();
    let value = "";
    const quoted = at(i) === "'";
    if (quoted) i++;
    for (;;) {
      if (i >= text.length) {
        if (quoted) return undefined;
        break;
      }
      const c = at(i++);
      if (c === "\\") value += at(i++);
      else if (quoted ? c === "'" : SPACE.test(c)) break;
      else value += c;
    }
    out.push({ key, value });
  }
}

/** libpq's connection keywords (the parameter key words of its manual, PostgreSQL 17). */
const LIBPQ_KEYWORDS = new Set(
  (
    "host hostaddr port dbname user password passfile require_auth channel_binding connect_timeout " +
    "client_encoding options application_name fallback_application_name keepalives keepalives_idle " +
    "keepalives_interval keepalives_count tcp_user_timeout replication gssencmode sslmode requiressl " +
    "sslnegotiation sslcompression sslcert sslkey sslpassword sslcertmode sslrootcert sslcrl sslcrldir " +
    "sslsni requirepeer ssl_min_protocol_version ssl_max_protocol_version krbsrvname gsslib " +
    "gssdelegation service target_session_attrs load_balance_hosts"
  ).split(" "),
);

/**
 * A key/value string that can only be libpq's, whatever its variable is called: every key is a
 * keyword of libpq, and it names a database or a user (`port=3000 mode=dev` is not one).
 */
export const isLibpqString = (pairs: ConninfoPair[]) =>
  pairs.every((p) => LIBPQ_KEYWORDS.has(p.key)) &&
  pairs.some((p) => p.key === "dbname" || p.key === "user");

/** Back to a string: a value is quoted when it is empty or holds a space, a quote or a backslash. */
export function formatConninfo(pairs: ConninfoPair[]): string {
  return pairs
    .map(({ key, value }) =>
      value && !/[\s'\\]/.test(value)
        ? `${key}=${value}`
        : `${key}='${value.replace(/[\\']/g, "\\$&")}'`,
    )
    .join(" ");
}

/** The ports a Postgres URL connects to: each host's (5432 when none is written), and `?port=` (libpq's list). */
export function portsOf(url: string): number[] {
  const p = parsePgUrl(url);
  if (!p) return [];
  const ports = p.hosts.split(",").map((h) => parseHostport(h)?.port ?? 5432);
  for (const pair of p.query) {
    if (queryKey(pair) !== "port") continue;
    for (const n of queryValue(pair).split(",")) if (/^\d+$/.test(n)) ports.push(Number(n));
  }
  return [...new Set(ports)];
}
