// What an answer's headers say that a person reviewing a branch wants to hear: the cookies it sets and its CORS headers — a backend item; the other headers, the order of requests
// and the late ones are not. Said without knowing who looks at it: the proxy takes the facts off an answer
// (`headerFacts`) and the trace keeps only them, the backend's comparison (src/backend/compare.ts) reads
// `headerChanges` of two sides. A leaf: it needs only the loopback table and the version's `Own` of src/text.
//
// A cookie's value is a secret (a session id, a token): it is never kept. A trace holds the cookie's name and its
// attributes, nothing else of it, so there is nothing to show by mistake.
import { LOOPBACK } from "../text/loopback.js";
import { isOwnPort, type Own } from "../text/own.js";

/** What of an answer's headers the review compares. Absent on a trace — the answer has neither. */
export interface HeaderFacts {
  /** The cookies the answer sets: name and attributes, sorted; the value and the moment of `Expires` are gone. */
  cookies?: Array<{ name: string; attrs: string }>;
  /** The CORS headers (`access-control-*`) by lower-case name, their values normalized. */
  cors?: Record<string, string>;
}

/** An origin of this machine on a port of the version itself: base and branch have their own. */
export const LOCAL_ORIGIN = "a local origin";

/** The attribute as the cookie spells it, by its lower-case name. */
const FLAGS: Record<string, string> = {
  secure: "Secure",
  httponly: "HttpOnly",
  partitioned: "Partitioned",
};

const title = (word: string) => word.slice(0, 1).toUpperCase() + word.slice(1).toLowerCase();

/** `Expires` is a moment that moves: whether it is set, and whether it is behind us (a cookie that is being deleted). */
function expiry(value: string, now: number): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) return "Expires";
  return at < now ? "Expires=past" : "Expires=future";
}

/** One attribute of a cookie in its canonical spelling (`httponly` → `HttpOnly`, `samesite=lax` → `SameSite=Lax`). */
function attribute(raw: string, now: number): string | null {
  const eq = raw.indexOf("=");
  const key = (eq < 0 ? raw : raw.slice(0, eq)).trim();
  const value = eq < 0 ? "" : raw.slice(eq + 1).trim();
  const lower = key.toLowerCase();
  if (!key) return null;
  if (FLAGS[lower]) return FLAGS[lower];
  switch (lower) {
    case "expires":
      return expiry(value, now);
    case "samesite":
      return `SameSite=${title(value)}`;
    case "priority":
      return `Priority=${title(value)}`;
    case "path":
      return `Path=${value}`;
    case "domain":
      return `Domain=${value.replace(/^\./, "").toLowerCase()}`;
    case "max-age":
      return `Max-Age=${value}`;
    default:
      return eq < 0 ? key : `${key}=${value}`;
  }
}

/** One `Set-Cookie` as its name and canonical attributes; the value is dropped here and nowhere else read. */
export function cookieFact(cookie: string, now = Date.now()): { name: string; attrs: string } {
  const [pair = "", ...attrs] = cookie.split(";");
  const eq = pair.indexOf("=");
  const name = (eq < 0 ? pair : pair.slice(0, eq)).trim();
  const canonical = attrs.map((a) => attribute(a, now)).filter((a): a is string => a !== null);
  return { name, attrs: [...new Set(canonical)].sort().join("; ") };
}

/** A value that is a list: its items without case and order, each once. */
const list = (value: string, fold: (s: string) => string) =>
  [
    ...new Set(
      value
        .split(",")
        .map((s) => fold(s.trim()))
        .filter(Boolean),
    ),
  ]
    .sort()
    .join(", ");

/**
 * `Access-Control-Allow-Origin: http://localhost:41002` → «a local origin» when 41002 is a port of this version (taken from the version, not guessed by the look); `http://localhost:5173` is what the app said.
 */
function origin(value: string, own: Own | undefined): string {
  try {
    const url = new URL(value);
    if (
      /^https?:$/.test(url.protocol) &&
      LOOPBACK.test(url.hostname) &&
      isOwnPort(Number(url.port), own)
    )
      return LOCAL_ORIGIN;
  } catch {
    // `*`, `null`: kept as they are.
  }
  return value.trim();
}

/** The value of a CORS header normalized: what is meant, not how it is spelled or where this version is served. */
function corsValue(name: string, value: string, own: Own | undefined): string {
  switch (name) {
    case "access-control-allow-origin":
      return origin(value, own);
    case "access-control-allow-methods":
      return list(value, (s) => s.toUpperCase());
    case "access-control-allow-headers":
    case "access-control-expose-headers":
      return list(value, (s) => s.toLowerCase());
    case "access-control-allow-credentials":
      return value.trim().toLowerCase();
    default:
      return value.trim();
  }
}

/** `access-control-allow-origin` → `Access-Control-Allow-Origin`. */
const headerName = (lower: string): string => lower.split("-").map(title).join("-");

/**
 * The facts of an answer's headers (as the proxy got them from the server); undefined — nothing of interest. `own` — what
 * the answering version holds: an origin on one of its ports is its own address.
 */
export function headerFacts(
  headers: Readonly<Record<string, string | string[] | undefined>>,
  own: Own | undefined,
  now = Date.now(),
): HeaderFacts | undefined {
  const cookies = [headers["set-cookie"] ?? []]
    .flat()
    .map((c) => cookieFact(c, now))
    .filter((c) => c.name !== "")
    .sort((a, b) => `${a.name}\0${a.attrs}`.localeCompare(`${b.name}\0${b.attrs}`));
  const cors: Record<string, string> = {};
  for (const name of Object.keys(headers).sort()) {
    if (!name.startsWith("access-control-")) continue;
    const raw = headers[name];
    if (raw === undefined) continue;
    cors[name] = corsValue(name, [raw].flat().join(", "), own);
  }
  if (!cookies.length && !Object.keys(cors).length) return undefined;
  return {
    ...(cookies.length ? { cookies } : {}),
    ...(Object.keys(cors).length ? { cors } : {}),
  };
}

/** One difference of the two versions' headers: `base` / `branch` — what each said, null — nothing of it. */
export interface HeaderChange {
  /** `cookie` named by its cookie, `cors` by its header's own name. */
  what: "cookie" | "cors";
  /** The cookie's name, or the header's (`Access-Control-Allow-Origin`). */
  name: string;
  /** The cookie's attributes, or the header's value; null — the version does not say it. */
  base: string | null;
  branch: string | null;
}

/** The values a name had on one side, once each: a version may answer one request several times. */
function bySide<T>(
  facts: readonly (HeaderFacts | undefined)[],
  pick: (f: HeaderFacts) => [string, T][],
) {
  const out = new Map<string, Set<T>>();
  for (const f of facts) {
    if (!f) continue;
    for (const [k, v] of pick(f)) out.set(k, (out.get(k) ?? new Set<T>()).add(v));
  }
  return out;
}

/** The sorted values of a set, as one text. */
const said = (values: Set<string> | undefined): string | null =>
  values ? [...values].sort().join(" | ") : null;

/**
 * What the two versions' answers to one request say differently: a cookie set by one and not the other, or set with
 * other attributes; a CORS header added, dropped or changed. Over all the answers of the request a version gave — a
 * cookie it set on any of them counts.
 */
export function headerChanges(
  base: readonly (HeaderFacts | undefined)[],
  branch: readonly (HeaderFacts | undefined)[],
): HeaderChange[] {
  const out: HeaderChange[] = [];
  const kinds = [
    [
      "cookie",
      (f: HeaderFacts) => (f.cookies ?? []).map((c): [string, string] => [c.name, c.attrs]),
    ],
    ["cors", (f: HeaderFacts) => Object.entries(f.cors ?? {})],
  ] as const;
  for (const [what, pick] of kinds) {
    const [a, b] = [bySide(base, pick), bySide(branch, pick)];
    for (const key of [...new Set([...a.keys(), ...b.keys()])].sort()) {
      const [x, y] = [said(a.get(key)), said(b.get(key))];
      if (x !== y)
        out.push({ what, name: what === "cors" ? headerName(key) : key, base: x, branch: y });
    }
  }
  return out;
}
