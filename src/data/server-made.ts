// A value the server makes anew, and the requests that carry it on (a game's room code): «create» posts the
// same body in both versions, each server answers a code of its own (`random.choices`), and the page asks with it next
// (`?t=KTFL`, `{"t":"KTFL"}`). The asking is no front's doing, the next answers no server's: they carry the value the
// first answer gave — one root, not three (`carriers`). And that first answer is noise said by itself only when nothing
// else could have made it differ (`serverMade`): the branch did not touch a file the server may run, every request
// before it went alike, nothing but this one value differs, and the two values are of one kind. Any doubt — the person
// decides («Always differs — don't compare»). A leaf: the pairs, the branch map's files, the facts' requests.
import type { MapFile } from "../branchmap/types.js";
import { TELLING_NUMBER_MIN, TELLING_STRING_MIN } from "../text/rules.js";
import { placeOf } from "./json.js";
import type { NoisyLeaf, RequestPair } from "./requests.js";
import type { Json, RequestFact } from "./types.js";

/** A value as a request or an answer says it, as text: «KTFL», `"KTFL"` (a body's JSON) and KTFL are one. */
function said(v: Json | string): string | null {
  let x: unknown = v;
  if (typeof v === "string") {
    try {
      x = JSON.parse(v);
    } catch {
      x = v;
    }
  }
  if (typeof x === "string") return x;
  if (typeof x === "number") return String(x);
  return null;
}

/** A value that tells by itself: not a flag, not a small count. */
const telling = (s: string): boolean =>
  /^-?\d+(\.\d+)?$/.test(s)
    ? Math.abs(Number(s)) >= TELLING_NUMBER_MIN
    : s.length >= TELLING_STRING_MIN;

/** The key of two versions' values, or null — one of them tells nothing by itself. */
function key(base: Json | string, branch: Json | string): string | null {
  const [b, r] = [said(base), said(branch)];
  return b !== null && r !== null && b !== r && telling(b) && telling(r) ? `${b}␟${r}` : null;
}

const byTime = (pairs: readonly RequestPair[]) =>
  [...pairs].sort((x, y) => Math.min(x.base.t0, x.branch.t0) - Math.min(y.base.t0, y.branch.t0));

/**
 * The pairs that only carry a value an earlier answer gave differently to the same request — every value they asked
 * differently and every value they answered differently is one of those — mapped to that answer's pair. Not roots of
 * their own: what differs in them is the first answer's.
 */
export function carriers(pairs: readonly RequestPair[]): Map<RequestPair, RequestPair> {
  const given = new Map<string, RequestPair>();
  const out = new Map<RequestPair, RequestPair>();
  for (const p of byTime(pairs)) {
    if (p.again || p.answer === "unread") continue;
    const keys = [
      ...p.asked.map((a) => key(a.base, a.branch)),
      ...p.answered.map((l) => key(l.base, l.branch)),
    ];
    const source =
      keys.length && keys.every((k) => k && given.has(k))
        ? given.get(keys[0] as string)
        : undefined;
    if (source) {
      out.set(p, source);
      continue;
    }
    if (p.ask !== "same") continue;
    // Noise is the server's saying too: a marked or learned place carried on is carried all the same.
    for (const l of [...p.answered, ...p.noisy]) {
      const k = key(l.base, l.branch);
      if (k && !given.has(k)) given.set(k, p);
    }
  }
  return out;
}

/** What a value is made of: digits, small and capital letters, anything else. */
const madeOf = (s: string): string =>
  [/\p{N}/u, /\p{Ll}/u, /\p{Lu}/u, /[^\p{N}\p{L}]/u].map((r) => (r.test(s) ? "1" : "0")).join("");

/** Two values of one kind: strings of one length, made of the same kinds of characters. */
const oneKind = (a: Json, b: Json): a is string =>
  typeof a === "string" &&
  typeof b === "string" &&
  a !== b &&
  a.length >= TELLING_STRING_MIN &&
  a.length === b.length &&
  madeOf(a) === madeOf(b);

const READS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Two answers alike but for values the server made the same way as `leaf`: strings under a key of the leaf's own name,
 * of its length and its kinds of characters (a list of rooms says the codes each server gave before — a game's
 * `GET /api/tables`). Anything else that differs — another key, another shape, a number, a list of another length — no.
 */
function alikeButMade(a: Json | undefined, b: Json | undefined, leaf: NoisyLeaf): boolean {
  const name = leaf.field.split(".").at(-1);
  const like = leaf.branch as string;
  const made = (x: string, y: string) =>
    oneKind(x, y) && x.length === like.length && madeOf(x) === madeOf(like);
  const walk = (x: Json | undefined, y: Json | undefined, key: string | null): boolean => {
    if (x === y) return true;
    if (typeof x === "string" && typeof y === "string") return key === name && made(x, y);
    if (Array.isArray(x) && Array.isArray(y))
      return x.length === y.length && x.every((v, i) => walk(v, y[i], key));
    if (
      x &&
      y &&
      typeof x === "object" &&
      typeof y === "object" &&
      !Array.isArray(x) &&
      !Array.isArray(y)
    ) {
      const [kx, ky] = [Object.keys(x).sort(), Object.keys(y).sort()];
      return kx.join("␟") === ky.join("␟") && kx.every((k) => walk(x[k], y[k], k));
    }
    return false;
  };
  return a !== undefined && b !== undefined && walk(a, b, null);
}

/** Extensions of code a server may run: such a file the map could not place may be the server's. */
const CODE =
  /\.(py|js|mjs|cjs|ts|mts|cts|jsx|tsx|go|rb|php|java|kt|kts|scala|rs|cs|ex|exs|erl|clj|swift|sql|prisma|pl|lua|dart)$/i;

/** The branch changed nothing a server may run: no server or schema file, no code file the map could not place. */
export function serverUntouched(files: readonly MapFile[]): boolean {
  return !files.some(
    (f) =>
      f.status !== "deleted" &&
      f.hunks.some((h) => h.lines > 0) &&
      (f.layer === "backend" || f.layer === "schema" || (f.layer === "other" && CODE.test(f.path))),
  );
}

/**
 * The answers the server made anew: per pair, its one differing value — a noisy leaf with `minted`. Each condition
 * is a reason the difference could be the branch's: a server file changed; a person said «Compare it»; another value
 * of the answer differs too; the two values differ in kind (an edit of the form); the branch's changed lines say the
 * new value; a request before it went otherwise, or one version wrote what the other did not (the databases may have
 * parted).
 */
export function serverMade(
  pairs: readonly RequestPair[],
  carried: ReadonlyMap<RequestPair, RequestPair>,
  files: readonly MapFile[],
  requests: { base: readonly RequestFact[]; branch: readonly RequestFact[] },
): Map<RequestPair, NoisyLeaf> {
  const out = new Map<RequestPair, NoisyLeaf>();
  if (!serverUntouched(files)) return out;
  const added = files.flatMap((f) => (f.addedLines ?? []).map((l) => l.text));
  // Writes only: a page polls on its own clock, and a read changes nothing the next answer could say.
  const before = (side: "base" | "branch", t0: number) =>
    requests[side].filter((r) => r.t0 < t0 && !READS.has(r.method)).length;
  for (const p of pairs) {
    if (p.again || p.ask !== "same" || p.answer !== "differs" || carried.has(p)) continue;
    const [leaf, ...more] = p.answered;
    if (!leaf || more.length || !oneKind(leaf.base, leaf.branch)) continue;
    const place = placeOf(leaf.path);
    if (p.compared?.includes(place)) continue;
    const value = leaf.branch as string;
    if (added.some((line) => line.includes(value))) continue;
    if (before("base", p.base.t0) !== before("branch", p.branch.t0)) continue;
    const earlier = pairs.filter((q) => q !== p && q.branch.t0 < p.branch.t0);
    const minted: NoisyLeaf = { ...leaf, place, minted: true };
    // An earlier answer that differs only by values made the same way (codes of rooms made before) is alike too.
    const alike = (q: RequestPair) =>
      !q.again &&
      (carried.has(q) ||
        (q.ask === "same" &&
          (q.answer === "same" ||
            q.answer === "cut" ||
            (q.answer === "differs" && alikeButMade(q.base.value, q.branch.value, minted)))));
    if (!earlier.every(alike)) continue;
    out.set(p, minted);
  }
  return out;
}
