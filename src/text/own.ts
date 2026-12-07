// The version's own environment in a text or a value. Base and branch run on ports and in
// folders of their own, so a page that prints them — `location.port`, the API's `PORT` in a JSON answer, a
// `redirect_uri` with its own origin encoded, the folder the server runs in — differs between two versions that
// differ in nothing. The keeper knows both (`Own`: what this version listens on and runs in), so the value is taken
// from the version itself, not guessed by its look: a number is masked only when it is exactly one of the version's
// ports, standing as a value of its own — `$41035`, `341035`, `41035.5` are text and stay. The mark is the one
// of the version's address (normalize.ts `ORIGIN_MARK`): no new word. A leaf, no Node: the agent reads it too.
import { ORIGIN_MARK } from "./normalize.js";
import { escapeRe } from "./regex.js";

/** What one version of the pair is made of, as the keeper knows it: the ports it listens on, the folders it runs in. */
export interface Own {
  ports: readonly number[];
  dirs: readonly string[];
}

/** What a port or a folder of the version becomes in a compared text or value. */
export const OWN_MARK = ORIGIN_MARK;

/** The pair's ports come from 41000 up; below this a number is no port of ours (80, 443, 3000 in a text are words). */
const MIN_PORT = 1024;
const MAX_PORT = 65535;

interface Compiled {
  ports: ReadonlySet<number>;
  /** A port as a value of its own; null — the version has none. */
  port: RegExp | null;
  /** A folder of the version, as a path of its own; null — none. */
  dir: RegExp | null;
}

/**
 * Before a port: not a letter, a digit or `_` (inside a word or another number), not a currency sign, `-` `+` `#` `%` `&`
 * `@` `~` `*` `/` (a sign, a ticket, a share, a path segment), and not a digit with `.` or `,` ahead (a decimal, a thousands
 * group). After it: the same, and not `.` `,` with a digit after (a decimal), not `-` with a letter or digit after.
 */
const BEFORE = String.raw`(?<![\p{L}\p{N}_\p{Sc}\-+#%&@~*/]|\d[.,])`;
const AFTER = String.raw`(?![\p{L}\p{N}_\p{Sc}%]|[.,]\d|-[\p{L}\p{N}])`;
/** A folder as a path of its own: not inside a word or another path, not a longer name (`base2`, `base.old`). */
const DIR_BEFORE = String.raw`(?<![\p{L}\p{N}_.~\-])`;
const DIR_AFTER = String.raw`(?![\p{L}\p{N}_\-]|\.[\p{L}\p{N}])`;

// An Own is made once and not changed (the keeper makes a new one when the pair's ports change).
const compiled = new WeakMap<Own, Compiled | null>();

function compile(own: Own): Compiled | null {
  const have = compiled.get(own);
  if (have !== undefined) return have;
  const ports = new Set(
    own.ports.filter((p) => Number.isInteger(p) && p >= MIN_PORT && p <= MAX_PORT),
  );
  const dirs = [...new Set(own.dirs.map((d) => d.replace(/\/+$/, "")).filter((d) => d.length > 3))]
    .sort((a, b) => b.length - a.length)
    .map(escapeRe);
  const out =
    ports.size || dirs.length
      ? {
          ports,
          port: ports.size
            ? new RegExp(`${BEFORE}(?:${[...ports].join("|")})${AFTER}`, "gu")
            : null,
          dir: dirs.length
            ? new RegExp(`${DIR_BEFORE}(?:${dirs.join("|")})${DIR_AFTER}`, "gu")
            : null,
        }
      : null;
  compiled.set(own, out);
  return out;
}

/** Is `n` a port of the version, whole? A number of a JSON value, not a text: `41032.5` is not one. */
export function isOwnPort(n: number, own: Own | undefined): boolean {
  if (!own || !Number.isInteger(n)) return false;
  return compile(own)?.ports.has(n) ?? false;
}

/**
 * A text with the version's own ports (where one stands as a value: `Port: 41035`, `{"port":41035}`, `localhost:41035`)
 * and folders (`/work/pairs/ab/base/apps/api`) as one mark.
 */
export function maskOwn(raw: string, own: Own | undefined): string {
  if (!own || !raw) return raw;
  const c = compile(own);
  if (!c) return raw;
  let s = raw;
  if (c.dir && s.includes("/")) s = s.replace(c.dir, OWN_MARK);
  if (c.port && /\d{4}/.test(s)) s = s.replace(c.port, OWN_MARK);
  return s;
}

/**
 * An address as both versions should see it: what `maskOwn` masks, in the parameters of its query and fragment — read
 * as the URL means them, so a port encoded in `redirect_uri=http%3A%2F%2Flocalhost%3A41035%2Fcallback` is found. A
 * parameter that holds no port of the version is kept as it was written; one that does is written again, encoded.
 */
export function maskOwnUrl(url: string, own: Own | undefined): string {
  if (!own) return url;
  // An absolute address names a port in its authority too (`https://localhost:41011/`: the service's own address in a
  // link); only the authority is read — a port in the path is the segment rules' business.
  const authority = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i.exec(url)?.[0] ?? "";
  const head = authority ? maskOwn(authority, own) : "";
  const rest0 = url.slice(authority.length);
  const cut = rest0.search(/[?#]/);
  if (cut < 0) return head + rest0;
  const rest = rest0.slice(cut).replace(/[^&=?#]+/g, (token) => {
    let plain = token;
    try {
      plain = decodeURIComponent(token);
    } catch {
      // not an encoding: read as written
    }
    const masked = maskOwn(plain, own);
    return masked === plain ? token : encodeURIComponent(masked);
  });
  return head + rest0.slice(0, cut) + rest;
}
