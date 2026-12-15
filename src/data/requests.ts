// The network leg of the data comparison: the data requests of two versions, paired. «The same request» is
// Method and path template) plus the sorted query and the
// canonical body on top; what came back is compared value by value — and,
// only as answers of one window of the actions both versions performed.
import { requestKey as groupKey, pairRequests } from "../http-shape/pairing.js";
import { ABSENT } from "../text/data-words.js";
import { templateOf } from "../text/ids.js";
import type { Side } from "../types.js";
import { requestKey, windowOf } from "./facts.js";
import { placeOf } from "./json.js";
import { withoutValueNoise } from "./noise.js";
import { cutRows, isCut } from "./normalize.js";
import type { CutRows, Json, NoisePlace, NoValue, RequestFact, ValuePair } from "./types.js";
import { type Leaf, leafPairs, sameValue } from "./values.js";
import { shortValue } from "./words.js";

/** How two versions asked one request: the same parameters and body, or not. */
export type Ask = "same" | "differs";

/**
 * How the two answers of a pair compare — one state, the first that holds:
 * - `unread` — one version's answer had a body nobody read: evidence of nothing, neither «answered
 *   the same» nor «answered differently»;
 * - `differs` — the values differ (within what was kept, if one was cut);
 * - `cut` — the same as far as read, one cut to the limits of masking (`isCut`): what was left out
 *   is not known, so no evidence the server sent the same;
 * - `same` — equal as values (structure included), both read in full; two empty answers (204, 304,
 *   HEAD) with one status too.
 */
export type Answer = "unread" | "differs" | "cut" | "same";

/** One request both versions made, as a pair of facts. */
export interface RequestPair {
  method: string;
  /** Path template, ids of the page's own address too: «/api/projects/:id/expenses». */
  template: string;
  /** The template without a trailing «/:id»: a list and its item are one resource. */
  resource: string;
  base: RequestFact;
  branch: RequestFact;
  /** How the versions asked: the same parameters and body, or not (what differs — `asked`). */
  ask: Ask;
  /** What was asked differently: «status» (absent → approved), «body.amount» … */
  asked: ValuePair[];
  /** What was asked differently at a field a person marked «always differs»: no difference of the versions. */
  sentNoise: ValuePair[];
  /** How the answers compare (`Answer`); whether they are of one window — `again`. */
  answer: Answer;
  /** Values of the answer that differ (shared structure only), places of noise left out. */
  answered: Leaf[];
  /**
   * The request as the pair keeper names it — method and path template, «GET /api/stats»: the
   * marks of noise (`.twinfork/noise.json`) and the noise book name it so.
   */
  request: string;
  /**
   * Values that differ at a place of noise (`RequestFact.noise`): base answers them differently
   * itself — no evidence of either version, compared apart.
   */
  noisy: NoisyLeaf[];
  /** Places a person chose «Compare it» for (`NoisePlace.compare`): never said to be made anew by the server. */
  compared?: string[];
  /**
   * Why an answer was not read (`answer` is "unread"): one version's answer had a body Twinfork
   * did not read, the branch's reason first; null — both were read (or both empty).
   */
  unread: NoValue | null;
  /**
   * The version whose answer is of a later window — it asked again after an action both
   * performed, and the other did not, so the other's answer is from before that action. Answers of
   * two windows are not «the server answered differently»; null — one window.
   */
  again: Side | null;
  /**
   * A list of an answer cut at the limit: rows compared of rows sent, the longer version's.
   * Absent — no list of either answer was cut.
   */
  cutRows?: CutRows;
}

/** A value that differs at a place of noise: the place and what base said there twice, if known. */
export type NoisyLeaf = Leaf &
  Omit<NoisePlace, "place"> & {
    place: string;
    /** Not base's noise: the server made the value anew (src/data/server-made.ts). */
    minted?: true;
  };

/**
 * A value a request sent as the marks of noise name it, apart from a place of its answer: «request: body.aid»,
 * «request: t» — list indexes out, as in an answer's place (`placeOf`).
 */
const SENT = "request: ";
export const sentField = (what: string): string => SENT + placeOf(what);

/**
 * The places of noise of a pair: what either version's fact carries, the one place once. A place only a person's
 * «Compare it» names is no noise: it is compared (`compared`).
 */
function noiseOf(
  b: RequestFact,
  r: RequestFact,
): { noise: Map<string, NoisePlace>; compared: string[] } {
  const all = new Map<string, NoisePlace>();
  for (const p of [...(b.noise ?? []), ...(r.noise ?? [])]) {
    all.set(p.place, { ...all.get(p.place), ...p });
  }
  const noise = new Map<string, NoisePlace>();
  const compared: string[] = [];
  for (const [place, { compare, ...rest }] of all) {
    if (compare) compared.push(place);
    if (rest.marked || rest.seen !== undefined || !compare) noise.set(place, rest);
  }
  return { noise, compared };
}

/** A pair as the root names it: «GET /api/projects/:id». */
export const pairName = (p: RequestPair): string => groupKey(p);

/** What a pair asked, as the way shows it: «GET /api/x», «?status=approved» or «no parameters». */
export const requestFact = (p: RequestPair): ValuePair => ({
  what: pairName(p),
  base: p.base.query ? `?${p.base.query}` : "no parameters",
  branch: p.branch.query ? `?${p.branch.query}` : "no parameters",
});

/** A differing value (of an answer or of props) as the way shows it: «Website · spentCents». */
export const asPair = (
  l: Leaf,
  what = l.entity ? `${l.entity} · ${l.field}` : l.field,
): ValuePair => ({
  what,
  base: shortValue(l.base),
  branch: shortValue(l.branch),
});

/** «/api/projects/:id» → «/api/projects»: the resource a list and its items share. */
export const resourceOf = (template: string): string => template.replace(/\/:id$/, "") || "/";

function params(query: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const [k, v] of new URLSearchParams(query)) m.set(k, m.has(k) ? `${m.get(k)},${v}` : v);
  return m;
}

/** What two requests asked differently: parameters, then the body. */
export function askedDiff(a: RequestFact, b: RequestFact): ValuePair[] {
  const out: ValuePair[] = [];
  const [pa, pb] = [params(a.query), params(b.query)];
  for (const k of [...new Set([...pa.keys(), ...pb.keys()])].sort()) {
    const [x, y] = [pa.get(k), pb.get(k)];
    if (x !== y) out.push({ what: k, base: x ?? ABSENT, branch: y ?? ABSENT });
  }
  if (a.body !== b.body) {
    let leaves: Leaf[] | null = null;
    try {
      leaves = leafPairs(
        JSON.parse(a.body ?? "null") as Json,
        JSON.parse(b.body ?? "null") as Json,
      );
    } catch {
      leaves = null;
    }
    if (leaves?.length) {
      for (const l of leaves) {
        out.push({
          what: `body.${l.path}`,
          base: JSON.stringify(l.base),
          branch: JSON.stringify(l.branch),
        });
      }
    } else out.push({ what: "body", base: a.body ?? ABSENT, branch: b.body ?? ABSENT });
  }
  return out;
}

const sameAsk = (a: RequestFact, b: RequestFact) => a.query === b.query && a.body === b.body;

/** No body to read (204, 304, HEAD): two empty answers with one status are the same answer. */
const empty = (r: RequestFact) => r.value === undefined && !r.noValue;

/** The newest answer per method, path, query and body (a page often asks twice: StrictMode). */
function latest(list: RequestFact[]): RequestFact[] {
  const m = new Map<string, RequestFact>();
  for (const r of list) {
    const key = requestKey(r);
    const have = m.get(key);
    if (!have || have.t0 <= r.t0) m.set(key, r);
  }
  return [...m.values()];
}

/**
 * The requests of two versions on one page, paired: by template, then the same raw path,
 * query and body, then the same query and body (ids that differ between the versions' databases);
 * what is left of a template is paired newest with newest, as one request asked differently.
 * Requests only one version made are not pairs. `actions` —
 * when the actions both performed began in each version: a pair's answers of different
 * windows say which version asked again (`again`).
 */
export function pairFacts(
  base: RequestFact[],
  branch: RequestFact[],
  page: string,
  actions: Partial<Record<Side, readonly number[]>> = {},
): RequestPair[] {
  const pairs = pairedOnce(base, branch, page, actions);
  const carried = carriedBy(pairs);
  return carried.size ? pairedOnce(base, branch, page, actions, carried) : pairs;
}

/** A value short enough to stand somewhere by chance is not followed from a marked field to other requests. */
const CARRIED_MIN = 4;

/**
 * The values each version got or made up at a field a person marked «always differs» — the branch's → base's. The same
 * value in another request or answer of the page (a room's code the server gave, asked for by the next request) is that
 * field's, not a difference of its own.
 */
function carriedBy(pairs: readonly RequestPair[]): Map<string, string> {
  const out = new Map<string, string>();
  const add = (base: Json, branch: Json) => {
    if (typeof base !== "string" || typeof branch !== "string" || base === branch) return;
    if (Math.min(base.length, branch.length) >= CARRIED_MIN) out.set(branch, base);
  };
  for (const p of pairs) {
    for (const l of p.noisy) if (l.marked) add(l.base, l.branch);
    for (const a of p.sentNoise) add(unquoted(a.base), unquoted(a.branch));
  }
  return out;
}

/** A value of a body as `askedDiff` writes it (JSON), read back; a parameter — as it is. */
const unquoted = (s: string): string => (/^".*"$/.test(s) ? (JSON.parse(s) as string) : s);

/** The text with the branch's carried values as base's. */
function asBase(s: string, carried: ReadonlyMap<string, string>): string {
  let out = s;
  for (const [branch, base] of carried) out = out.replaceAll(branch, base);
  return out;
}

const valueAsBase = (v: Json, carried: ReadonlyMap<string, string>): Json =>
  typeof v === "string"
    ? asBase(v, carried)
    : Array.isArray(v)
      ? v.map((x) => valueAsBase(x, carried))
      : v && typeof v === "object"
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, valueAsBase(x, carried)]))
        : v;

/** What the pair asked differently, the fields marked «always differs» apart; `r` — with base's carried values. */
function askedApart(b: RequestFact, r: RequestFact): { asked: ValuePair[]; noise: ValuePair[] } {
  if (sameAsk(b, r)) return { asked: [], noise: [] };
  const quiet = noiseOf(b, r).noise;
  const asked: ValuePair[] = [];
  const noise: ValuePair[] = [];
  for (const a of askedDiff(b, r)) {
    const both = a.base !== ABSENT && a.branch !== ABSENT;
    (both && quiet.get(sentField(a.what))?.marked ? noise : asked).push(a);
  }
  return { asked, noise };
}

function pairedOnce(
  base: RequestFact[],
  branch: RequestFact[],
  page: string,
  actions: Partial<Record<Side, readonly number[]>>,
  carried: ReadonlyMap<string, string> = new Map(),
): RequestPair[] {
  /** The branch's request as base would have asked it. */
  const read = (r: RequestFact): RequestFact =>
    carried.size
      ? {
          ...r,
          query: asBase(r.query, carried),
          ...(r.body ? { body: asBase(r.body, carried) } : {}),
        }
      : r;
  const out: RequestPair[] = [];
  for (const g of pairRequests(latest(base), latest(branch))) {
    const bs = [...g.base].sort((x, y) => y.t0 - x.t0);
    const rs = [...g.branch].sort((x, y) => y.t0 - x.t0);
    const template = templateOf(g.template, page);
    const pairs: Array<[RequestFact, RequestFact]> = [];
    const left = [...rs];
    let unmatched = bs;
    // The same path first: two slugs asked in either order are not each other's twins.
    for (const twin of [
      (b: RequestFact, r: RequestFact) => b.path === r.path && sameAsk(b, r),
      sameAsk,
      // Asked alike but for a field a person marked «always differs».
      (b: RequestFact, r: RequestFact) =>
        (carried.size > 0 || !!b.noise?.some((n) => n.place.startsWith(SENT))) &&
        !askedApart(b, read(r)).asked.length,
    ]) {
      unmatched = unmatched.filter((b) => {
        const i = left.findIndex((r) => twin(b, r));
        if (i >= 0) pairs.push([b, ...left.splice(i, 1)] as [RequestFact, RequestFact]);
        return i < 0;
      });
    }
    // One request asked differently (the newest of each side that found no twin).
    const [ub, ur] = [unmatched[0], left[0]];
    if (ub && ur) pairs.push([ub, ur]);
    for (const [b, r] of pairs) {
      // A write sent a different number of times (a double submit): «Writes» says it («requests: 1 → 2»), and the
      // latest answers are of different sendings — the second's id is one further, not computed differently.
      if (b.sent && r.sent && b.sent !== r.sent) continue;
      const { asked, noise: sentNoise } = askedApart(b, read(r));
      const [wb, wr] = [windowOf(actions.base, b.t0), windowOf(actions.branch, r.t0)];
      const unread = r.noValue ?? b.noValue ?? null;
      // Places of noise: the answers are compared without them, their differing values kept apart.
      const { noise, compared } = noiseOf(b, r);
      const quiet = new Set(noise.keys());
      const [bv, own] = [b.value, r.value].map((v) =>
        v === undefined ? undefined : withoutValueNoise(v, quiet),
      );
      const rv = own === undefined || !carried.size ? own : valueAsBase(own, carried);
      const sameAnswer = empty(b) && empty(r) ? b.status === r.status : sameValue(bv, rv);
      const cut = [bv, rv].some((v) => v !== undefined && isCut(v));
      const rows = [bv, rv]
        .map((v) => (v === undefined ? undefined : cutRows(v)))
        .reduce<CutRows | undefined>((x, y) => (y && (!x || y.of > x.of) ? y : x), undefined);
      const noisy: NoisyLeaf[] =
        noise.size && b.value !== undefined && r.value !== undefined
          ? leafPairs(b.value, r.value).flatMap((l) => {
              const at = noise.get(placeOf(l.path));
              return at ? [{ ...l, ...at }] : [];
            })
          : [];
      out.push({
        method: g.method,
        template,
        resource: resourceOf(template),
        base: b,
        branch: r,
        ask: asked.length ? "differs" : "same",
        asked,
        sentNoise,
        answer: unread ? "unread" : !sameAnswer ? "differs" : cut ? "cut" : "same",
        answered: bv !== undefined && rv !== undefined ? leafPairs(bv, rv) : [],
        request: `${g.method} ${g.template}`,
        noisy,
        ...(compared.length ? { compared } : {}),
        unread,
        again: wb > wr ? "base" : wr > wb ? "branch" : null,
        ...(rows ? { cutRows: rows } : {}),
      });
    }
  }
  return out;
}
