// An address of a page, as the screen and the branch map read it — a leaf without dependencies.

/** An address without its `?…` and `#…`: «/projects/a?tab=summary» — «/projects/a». */
export const pathname = (address: string): string => address.split(/[?#]/)[0] ?? "";

/** The `#…` of an address ("" — none). A page's key never has it; the way back to the page does (a hash router's route). */
export const fragmentOf = (address: string | undefined): string => {
  const at = address?.indexOf("#") ?? -1;
  return address === undefined || at < 0 ? "" : address.slice(at);
};

/** An address without its `#…` — a page's key. */
export const withoutFragment = (address: string): string => address.split("#")[0] || "/";

/** An own-origin path: one leading slash — «//host/x» is another origin's address (protocol-relative). */
export const isOwnPath = (path: string): boolean => path.startsWith("/") && !path.startsWith("//");

/** The same page: equal addresses, a trailing slash of the path aside («/a/» is «/a»). */
export function samePage(a: string, b: string): boolean {
  const norm = (s: string) => {
    const at = s.search(/[?#]/);
    const path = at < 0 ? s : s.slice(0, at);
    const rest = at < 0 ? "" : s.slice(at);
    return (path.length > 1 ? path.replace(/\/+$/, "") : path) + rest;
  };
  return norm(a) === norm(b);
}

/** At most this many characters of an address said on screen (a row of the panel). */
const ADDRESS_CHARS = 72;
/** A query value this long or longer that is all base64 is read as what it encodes. */
const BASE64_MIN = 24;

/** What a base64 value encodes, as words: the strings of a JSON one, or its text; null — not text. */
function decoded(value: string): string | null {
  if (value.length < BASE64_MIN || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(value)) return null;
  let text: string;
  try {
    const bin = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    text = new TextDecoder("utf-8", { fatal: true }).decode(
      Uint8Array.from(bin, (c) => c.charCodeAt(0)),
    );
  } catch {
    return null;
  }
  // Control characters other than whitespace: binary, not words.
  if ([...text].some((c) => c.charCodeAt(0) < 32 && !"\t\n\v\f\r".includes(c))) return null;
  const strings = (v: unknown): string[] =>
    typeof v === "string"
      ? [v]
      : Array.isArray(v)
        ? v.flatMap(strings)
        : v && typeof v === "object"
          ? Object.values(v).flatMap(strings)
          : [];
  let words = text;
  try {
    const parsed: unknown = JSON.parse(text);
    // The first line of each: a diagram page's «swimlane-beta LR · venn-beta · redux-color» names every diagram of the
    // page — the whole first text would hide the second one past the cut.
    if (parsed && typeof parsed === "object")
      words = strings(parsed)
        .map((s) => s.trim().split("\n")[0] ?? "")
        .filter(Boolean)
        .join(" · ");
  } catch {}
  return words.replace(/\s+/g, " ").trim() || null;
}

/** `s` at most `n` characters: its head, «…», its tail. */
const middleCut = (s: string, n: number): string =>
  s.length <= n
    ? s
    : `${s.slice(0, Math.ceil((n - 1) / 2))}…${s.slice(s.length - Math.floor((n - 1) / 2))}`;

/**
 * An address a person can read in one row: a base64 query value said by what it encodes
 * («/e2e.html?graph=swimlane-beta LR subgraph Intake…»), the whole cut to `ADDRESS_CHARS` — a decoded value at its end
 * (its head names it), a plain one in the middle. The address itself is unchanged elsewhere (the title, the link).
 */
export function readableAddress(address: string): string {
  const { whole, encoded } = readableWhole(address);
  if (whole.length <= ADDRESS_CHARS) return whole;
  return encoded ? `${whole.slice(0, ADDRESS_CHARS - 1)}…` : middleCut(whole, ADDRESS_CHARS);
}

/** Of a cut label that names two pages alike, this much of the head stays; the rest shows where they differ. */
const HEAD_CHARS = 38;

/**
 * `readableAddress` of each, and where two come out alike (the same diagram in two themes, the theme at the far
 * end of the value) — the head, «…», and the stretch where it differs from the others alike.
 */
export function readableAddresses(addresses: readonly string[]): string[] {
  const said = addresses.map(readableAddress);
  const wholes = addresses.map((a) => readableWhole(a).whole);
  return said.map((s, i) => {
    const twins = said.flatMap((t, j) => (j !== i && t === s ? [wholes[j] ?? ""] : []));
    const whole = wholes[i] ?? "";
    if (!twins.length || whole.length <= ADDRESS_CHARS) return s;
    const common = Math.max(...twins.map((t) => commonHead(whole, t)));
    // From the word the difference is in (a label that is the head of another's: its end).
    const target = Math.max(0, Math.min(common, whole.length) - 8);
    const space = whole.lastIndexOf(" ", target);
    const from = Math.max(HEAD_CHARS, space >= 0 && target - space <= 12 ? space + 1 : target);
    const room = ADDRESS_CHARS - HEAD_CHARS - 1;
    const tail =
      whole.length - from <= room ? whole.slice(from) : `${whole.slice(from, from + room - 1)}…`;
    return `${whole.slice(0, HEAD_CHARS)}…${tail}`;
  });
}

const commonHead = (a: string, b: string): number => {
  let n = 0;
  while (n < a.length && a[n] === b[n]) n++;
  return n;
};

/** The address with its base64 query values said by what they encode, uncut; `encoded` — one was. */
function readableWhole(address: string): { whole: string; encoded: boolean } {
  const at = address.indexOf("?");
  if (at < 0) return { whole: address, encoded: false };
  const path = address.slice(0, at);
  let wasEncoded = false;
  const query = address
    .slice(at + 1)
    .split("&")
    .map((pair) => {
      const eq = pair.indexOf("=");
      if (eq < 0) return pair;
      let value = pair.slice(eq + 1);
      try {
        value = decodeURIComponent(value);
      } catch {}
      const words = decoded(value);
      if (words) wasEncoded = true;
      return `${pair.slice(0, eq)}=${words ?? value}`;
    })
    .join("&");
  return { whole: `${path}?${query}`, encoded: wasEncoded };
}

/** An own-origin address without its `#…`; null — another origin's. */
export const ownAddress = (address: string): string | null => {
  const p = address.split("#")[0] ?? "";
  return isOwnPath(p) ? p : null;
};
