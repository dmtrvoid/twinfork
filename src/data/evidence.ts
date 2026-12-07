// The evidence: what a front root stands on — «the server sent the
// same» — and, when it cannot be said, why, with what of the way to the screen was seen. A function
// of request pairs and counts, not of the chain of components: the analysis (analyze.ts) finds which
// requests the root's chain made, this module reads them.
//
// The order of the reasons is the decisions' (evidence-order.test.ts holds it):
// 1. What goes past the proxy hides everything: an API on another port, then realtime channels,
//    then a Service Worker that controls the page (its cache).
// 2. The chain's own requests («tied requests»): an answer nobody read, then — answers
//    of one window only — one answered differently, then one cut to the limits (decision
//    2026-10-20, 01b — strict). One of them asked and answered the same, read in full: evidence.
// 3. Nothing tied to the chain, or none of it the evidence: every request of the page read and the
//    same, none started and not read, none to other hosts — evidence (none at all included). Else
//    the page's answer not read, one cut, one that differs (when nothing is tied), other hosts, a
//    request started and not read, and last «no request the value was drawn from».
import {
  againOnly,
  CUT_WORD,
  NO_EVIDENCE,
  NO_VALUE_WORD,
  requestCount,
} from "../text/data-words.js";
import type { Side } from "../types.js";
import { unreadStarts } from "./facts.js";
import { isCut } from "./normalize.js";
import { asPair, pairName, type RequestPair, requestFact } from "./requests.js";
import type { CrossOrigin, LegFacts, RequestFact, SideFacts, ValuePair } from "./types.js";

/** Why «the server sent the same» cannot be said, and what of the way to the screen was seen. */
export interface Blind {
  /** DataRoot.noEvidence. */
  why: string;
  request: LegFacts;
  response: LegFacts;
}

/** What a version's agent counted past the proxy (FrontFacts); absent — it counted nothing. */
export interface PastProxy {
  crossOrigin?: CrossOrigin;
  channels?: number;
  serviceWorker?: boolean;
}

/** Everything the evidence of one root reads. */
export interface Seen {
  /** The requests tied to the root's chain; [] — none (a production build). */
  chain: RequestPair[];
  /** Every request pair of the page. */
  pairs: RequestPair[];
  /** Each version's requests past the proxy and realtime channels. */
  past: Record<Side, PastProxy | null | undefined>;
  /** Requests the page started that nobody read, the chain's first: «GET /api/x» (`startedUnread`). */
  started: string[];
}

/**
 * A pair that is evidence the server sent the same: asked the same, answered the same,
 * and both answers read in full — what masking cut off is not known.
 */
export const proves = (p: RequestPair): boolean => p.ask === "same" && p.answer === "same";

/**
 * Asked the same and answered differently, both answers read and of one window: what the chain
 * says «same request · different response» of — the role «same ask · new answer» in the chain of a
 * root drawn from the screen.
 */
export const reanswered = (p: RequestPair): boolean =>
  !p.unread && !p.again && p.ask === "same" && p.answer === "differs";

/** What the chain says of a request: «same request · response not read in full». */
export function pairNote(p: RequestPair): string {
  const asked = p.ask === "same" ? "same request" : "different requests";
  if (p.unread) return `${asked} · response not read: ${NO_VALUE_WORD[p.unread]}`;
  if (p.again) return `${asked} · ${againOnly(p.again)}`;
  if (p.ask !== "same") return asked;
  return reanswered(p)
    ? "same request · different response"
    : p.answer === "cut"
      ? `same request · response ${CUT_WORD}`
      : "same request · same response";
}

/**
 * What a front root's input came from: the chain's requests that prove, else — nothing tied to the
 * chain — the page's, all of which must then prove (`blindness`). The strip and the chain name them.
 */
export const fedBy = ({ chain, pairs }: Pick<Seen, "chain" | "pairs">): RequestPair[] =>
  (chain.length ? chain : pairs).filter(proves);

/**
 * Of the root's own requests, the one one version asked again after the action and the
 * other did not, its answers differing: a list that gained or lost rows first (what a row only one
 * version shows came from), then by name — the same root reads the same each time.
 */
export function againOf(own: RequestPair[]): RequestPair | undefined {
  const rows = (p: RequestPair) =>
    Array.isArray(p.base.value) &&
    Array.isArray(p.branch.value) &&
    p.base.value.length !== p.branch.value.length;
  return own
    .filter((p) => p.again && (p.ask !== "same" || p.answer === "differs"))
    .sort((a, b) => Number(rows(b)) - Number(rows(a)) || pairName(a).localeCompare(pairName(b)))[0];
}

/**
 * Requests the page started that the pair keeper gave no answer for (still in flight, not a data
 * request, or never traced) — the one rule of «not read» (`unreadStarts`): «GET /api/x», the
 * ones `files` (the chain's) made first, the branch's before base's.
 */
export function startedUnread(facts: Record<Side, SideFacts>, files: Set<string>): string[] {
  const out = new Map<string, boolean>();
  for (const v of [facts.branch, facts.base]) {
    for (const o of unreadStarts(v.front?.requests ?? [], v.requests, v.actions)) {
      const name = `${o.method} ${o.path}`;
      out.set(name, (out.get(name) ?? false) || o.stack.some((s) => files.has(s.file)));
    }
  }
  return [...out].sort((a, b) => Number(b[1]) - Number(a[1])).map(([name]) => name);
}

const unseen = (facts: ValuePair[] = []): LegFacts => ({ state: "unknown", facts });
/** An answer as read: its reason when it was not. */
const answerWord = (r: RequestFact) => (r.noValue ? NO_VALUE_WORD[r.noValue] : "read");
/** Asked the same — that much was seen; what came back was not. */
const asked = (p: RequestPair): LegFacts =>
  p.ask === "same" ? { state: "same", facts: [requestFact(p)] } : unseen(p.asked);

function unreadAnswer(p: RequestPair): Blind {
  return {
    why: NO_EVIDENCE.answer(pairName(p), p.unread ?? "unread"),
    request: asked(p),
    response: unseen([
      { what: pairName(p), base: answerWord(p.base), branch: answerWord(p.branch) },
    ]),
  };
}

/** A list of the answer cut at the limit, for the «Server response» stretch («first 100 of N rows»). */
export const rowsOf = (p: RequestPair): Pick<LegFacts, "cutRows"> =>
  p.cutRows ? { cutRows: p.cutRows } : {};

/** An answer cut to the limits: the same as far as it was kept. */
function cutAnswer(p: RequestPair): Blind {
  const kept = (r: RequestFact) => (r.value !== undefined && isCut(r.value) ? CUT_WORD : "read");
  return {
    why: NO_EVIDENCE.cut(pairName(p)),
    request: asked(p),
    response: {
      ...unseen([{ what: pairName(p), base: kept(p.base), branch: kept(p.branch) }]),
      ...rowsOf(p),
    },
  };
}

/**
 * A request of the chain above the root's own file answered differently: what it brought may be
 * the value — which request fed it, and so the way, is not known.
 */
function differsAnswer(p: RequestPair): Blind {
  return {
    why: NO_EVIDENCE.differs(pairName(p)),
    request: unseen(p.ask === "same" ? [requestFact(p)] : p.asked),
    response: { ...unseen(p.answered.map((l) => asPair(l))), ...rowsOf(p) },
  };
}

/**
 * Requests past the proxy of `kind` (to this machine or elsewhere): the larger of the two
 * versions' counts — one page, one app — and what the way shows of them.
 */
function past(seen: Seen, kind: "local" | "remote"): { n: number; request: LegFacts } {
  const none: CrossOrigin = { local: 0, remote: 0, origins: [] };
  const b = seen.past.base?.crossOrigin ?? none;
  const r = seen.past.branch?.crossOrigin ?? none;
  const origins = kind === "local" ? [...new Set([...r.origins, ...b.origins])].join(", ") : "";
  const what = origins || (kind === "local" ? "API on another port" : "other hosts");
  return {
    n: Math.max(b[kind], r[kind]),
    request: unseen([{ what, base: requestCount(b[kind]), branch: requestCount(r[kind]) }]),
  };
}

/**
 * Why «the server sent the same» cannot be said of a root's input (null — it can): the order of
 * the head of this file. `excused` — the chain's requests answered differently that do not forbid it.
 */
export function blindness(seen: Seen, excused: readonly RequestPair[] = []): Blind | null {
  const { chain, pairs, started } = seen;
  const local = past(seen, "local");
  if (local.n) {
    return { why: NO_EVIDENCE.elsewhere(local.n), request: local.request, response: unseen() };
  }
  const channels = Math.max(seen.past.base?.channels ?? 0, seen.past.branch?.channels ?? 0);
  if (channels)
    return { why: NO_EVIDENCE.channels(channels), request: unseen(), response: unseen() };
  if (seen.past.base?.serviceWorker || seen.past.branch?.serviceWorker)
    return { why: NO_EVIDENCE.serviceWorker, request: unseen(), response: unseen() };
  const tied = chain.find((p) => p.answer === "unread");
  if (tied) return unreadAnswer(tied);
  // Answers of one window only. The root's own requests answered differently never get
  // here: they are its «backend» or «input» — these are the chain's above it.
  const now = chain.filter((p) => !p.again);
  // One the caller excused (asked the same, the branch changed the root's own file) was read in full —
  // what changed in it is an item of its own; the verdict it leaves is probable (analyze.ts `answeredAbove`).
  const answered = now.find((p) => p.answer === "differs" && !excused.includes(p));
  if (answered) return differsAnswer(answered);
  const cutInChain = now.find((p) => p.answer === "cut");
  if (cutInChain) return cutAnswer(cutInChain);
  if (chain.some((p) => proves(p) || excused.includes(p))) return null;
  const remote = past(seen, "remote");
  const blind = pairs.find((p) => p.answer === "unread");
  if (!remote.n && !blind && !started.length && pairs.every(proves)) return null;
  if (blind) return unreadAnswer(blind);
  // The same as far as it was read — what was cut off is not known.
  const cut = pairs.find((p) => p.ask === "same" && p.answer === "cut");
  if (cut) return cutAnswer(cut);
  const differs = chain.length ? undefined : pairs.find((p) => !proves(p));
  if (differs) {
    return {
      why: NO_EVIDENCE.untied(pairName(differs)),
      request: unseen(pairs.map(requestFact)),
      response: unseen(),
    };
  }
  if (remote.n) {
    return { why: NO_EVIDENCE.remote(remote.n), request: remote.request, response: unseen() };
  }
  if (started.length) {
    return {
      why: NO_EVIDENCE.unread(started[0] as string, started.length - 1),
      request: unseen(
        started.map((what) => ({ what, base: NO_VALUE_WORD.unread, branch: NO_VALUE_WORD.unread })),
      ),
      response: unseen(),
    };
  }
  return { why: NO_EVIDENCE.untraced, request: unseen(chain.map(requestFact)), response: unseen() };
}
