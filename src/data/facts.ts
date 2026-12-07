// The facts of each version as the compare session collects them: per version, for the document
// it shows now — the React facts of its newest snapshot (from its agent) and the data requests
// the document made (from the pair keeper); for both, when the actions they performed began (task
// 44, from the backend observation). Never compared here: comparing is a function of two
// versions' facts (analyze.ts), so a third version later is one more comparison with base.
import type { RequestWindows } from "../backend/types.js";
import { isSentWrite } from "../http-shape/pairing.js";
import { GIVE_UP_MS } from "../text/rules.js";
import type { Side } from "../types.js";
import type { FrontFacts, RequestFact, RequestOrigin, SideFacts } from "./types.js";

/** Requests of the page to an API on another port: what the panel's banner says. */
export interface ApiElsewhere {
  /** How many, the larger of the two versions' counts. */
  requests: number;
  /** «http://localhost:8080». */
  origins: string[];
}

interface SideState {
  /**
   * Where the current document's requests begin: its epoch — the moment its proxy served it
   * (nothing of the document reaches the proxy earlier); 0 — none yet.
   */
  since: number;
  /** The pair keeper was asked since the document (or its page) changed: requests are current. */
  asked: boolean;
  /**
   * The highest number (`RequestFact.seq`) of the document's answers read: the keeper is asked for
   * what came after it; 0 — none read yet.
   */
  after: number;
  /** The page (path + search) its newest React facts were read on. */
  page: string;
  front: FrontFacts | null;
  /** By method, path, query and body: the latest answer to each. */
  requests: Map<string, RequestFact>;
  /**
   * By the same key: when each answer of a write that went through came (`isSentWrite`) — the times the document sent
   * it (`RequestFact.sent`). Kept apart from `requests`, which holds the latest answer only: a double submit is one key.
   */
  sent: Map<string, Set<number>>;
  /** Requests the page started that no answer will carry: «METHOD path␟t». */
  givenUp: Set<string>;
  /**
   * What the document's own agent saw it ask («METHOD path?query»), over all its React
   * facts — the log keeps the last 200 only. A request the proxy passed in this document's span is
   * the document's only if it is one of these: the next page of an in-app navigation fetches into
   * the same span before its snapshot exists, and another tab can load this version through the same
   * proxy (a screen of a pair whose ports this pair's proxies took).
   */
  own: Set<string>;
  /**
   * Requests the document started, told by its agent one by one
   * (`origin`) since its newest React facts — a request that changed nothing on screen is known
   * before the next snapshot. By `startKey`.
   */
  heard: Map<string, RequestOrigin>;
  /**
   * The page changed inside the document at `at` (an in-app navigation)
   * while the newest React facts were of snapshot `seq`. What the document starts from then on is the
   * next page's: told on its own (`heard`), it is no request of the snapshots on hand — until React
   * facts of a newer snapshot come, not of the page left (`from`: a snapshot taken before
   * the change can tell its facts after it). Null — no change since the newest facts.
   */
  moved: { at: number; seq: number; from: string } | null;
  /**
   * When the page of the newest React facts began in this document, if a later page than its first: the
   * moment the document went there inside itself (`went`). What started earlier is an earlier page's
   * request (`SideFacts.pageFrom`). Absent — the document's first page, from its epoch.
   */
  pageFrom?: number;
  /**
   * The page the document is going to inside itself (`to`), since when (`at`, its agent's clock), and the newest
   * React facts when it set out (`seq`): facts of a newer snapshot on `to` are of that page — it began at `at`.
   * Null — not going anywhere since the newest facts' page began.
   */
  went: { to: string; at: number; seq: number } | null;
}

/** One request as the versions ask it: method, path, query and body. */
export const requestKey = (r: RequestFact): string =>
  `${r.method} ${r.path}?${r.query}␟${r.body ?? ""}`;

/**
 * The keeper says the same of two answers of a request: the noisy places (and marks) next to them, and the write in one
 * version's database the answer may show (`after`).
 */
const sameSaid = (a: RequestFact, b: RequestFact): boolean =>
  JSON.stringify([a.noise ?? [], a.after ?? null]) ===
  JSON.stringify([b.noise ?? [], b.after ?? null]);

/**
 * A request as the agent logs it when it sees the page start one (`RequestOrigin`): method, path
 * and query — what matches a request the proxy passed to the document that asked it.
 */
export const askKey = (r: { method: string; path: string; query: string }): string =>
  `${r.method} ${r.path}?${r.query}`;

/**
 * The window of the actions a moment falls in: how many of them began by `t` (0 — before the
 * first). The same action is the same window in both versions (SideFacts.actions).
 */
export const windowOf = (actions: readonly number[] = [], t: number): number =>
  actions.filter((a) => a <= t).length;

/**
 * The one rule of «not read» (the session and the analysis both ask
 * it): a request the page started (its agent's log) is not read while no answer the pair keeper
 * gave carries it — the same method, path and parameters (`askKey`), answered in the window of the
 * actions it started in or a later one. A request asked again after an action whose old answer is
 * read is not read until its new one is. The page's epoch and giving up are the
 * session's (`FactStore`): the analysis says «not read» as long as it is.
 */
export function unreadStarts<O extends { method: string; path: string; query: string; t: number }>(
  started: readonly O[],
  read: readonly RequestFact[],
  actions?: readonly number[],
): O[] {
  const newest = new Map<string, number>();
  for (const r of read) {
    const k = askKey(r);
    newest.set(k, Math.max(newest.get(k) ?? -1, windowOf(actions, r.t0)));
  }
  return started.filter((o) => (newest.get(askKey(o)) ?? -1) < windowOf(actions, o.t));
}

const fresh = (since = 0): SideState => ({
  since,
  asked: false,
  after: 0,
  page: "",
  front: null,
  requests: new Map(),
  sent: new Map(),
  givenUp: new Set(),
  own: new Set(),
  heard: new Map(),
  moved: null,
  went: null,
});

/** The requests the agent's log keeps (FrontFacts.requests): the last 200. */
const MAX_LOG = 200;

const startKey = (o: { method: string; path: string; query: string; t: number }) =>
  `${askKey(o)}␟${o.t}`;

export class FactStore {
  private sides: Record<Side, SideState> = { base: fresh(), branch: fresh() };
  /**
   * The actions both versions performed, when each began in each version, oldest first —
   * the borders of the windows answers are compared in. Not per document: a window is the same in
   * both versions whichever of them loaded a new document since.
   */
  private actions: Array<Record<Side, number> & { only?: Side }> = [];
  /** Grows with every change of what is known: an analysis of the same revision is the same. */
  revision = 0;

  /**
   * A new document in this version, begun at `since` (its epoch): what the old one showed and
   * fetched is gone — the requests it gave up on too.
   */
  hello(side: Side, since: number): void {
    this.revision++;
    this.sides[side] = fresh(since);
    // An action before both documents began is before every request either has: it moves every
    // window of both by one, which changes no comparison.
    const { base, branch } = this.sides;
    this.actions = this.actions.filter((a) => a.base >= base.since || a.branch >= branch.since);
  }

  /** Both versions performed an action, beginning at these moments. */
  acted(at: Record<Side, number>): void {
    this.revision++;
    this.actions.push(at);
  }

  /**
   * An action done in `side`
   * only, begun at `t` — the other version could not or would not repeat it. A border of both versions'
   * windows like any action, and what either shows or fetches from then on is no longer the same
   * situation: the windows after it are not compared (`oneVersion`). Kept as long as the documents it
   * was done in (`hello`).
   */
  actedIn(side: Side, t: number): void {
    this.revision++;
    this.actions.push({ base: t, branch: t, only: side });
  }

  /**
   * The first action of the documents on screen done in one version only (`actedIn`): the version and
   * when it began; null — none, the windows are compared.
   */
  oneVersion(): { side: Side; at: number } | null {
    let first: { side: Side; at: number } | null = null;
    for (const a of this.actions) {
      if (a.only && (!first || a.base < first.at)) first = { side: a.only, at: a.base };
    }
    return first;
  }

  /**
   * React facts of a snapshot on `page`; an older snapshot's facts arriving late are dropped. A
   * page the requests were not read on (an in-app navigation, a replayed step) needs them read.
   */
  front(side: Side, facts: FrontFacts, page?: string): boolean {
    const s = this.sides[side];
    if (s.front && s.front.seq > facts.seq) return false;
    if (page !== undefined && page !== s.page) {
      s.page = page;
      s.asked = false;
    }
    // Facts of the page the document went to, of a snapshot after it set out: that page began when it went.
    if (s.went && s.went.to === s.page && facts.seq > s.went.seq) {
      s.pageFrom = s.went.at;
      s.went = null;
    }
    s.front = facts;
    // A snapshot after the page changed: its facts are of the next page, and so is what is told after them.
    if (s.moved && facts.seq > s.moved.seq && page !== s.moved.from) s.moved = null;
    for (const o of facts.requests) s.own.add(askKey(o));
    // What the facts carry was told already; what was told after them stays.
    const last = Math.max(-1, ...facts.requests.map((o) => o.t));
    for (const [k, o] of s.heard) if (o.t <= last) s.heard.delete(k);
    this.revision++;
    return true;
  }

  /**
   * The document started a request, and this is the code that made it
   * — told as soon as it is known, not with the next snapshot's facts. An older document's is dropped.
   */
  origin(side: Side, o: RequestOrigin): void {
    const s = this.sides[side];
    if (o.t < s.since) return;
    const k = startKey(o);
    if (s.heard.has(k) || s.front?.requests.some((x) => startKey(x) === k)) return;
    s.heard.set(k, o);
    this.revision++;
  }

  /**
   * What was told since the newest React facts and belongs to the snapshots on hand: all of it, or —
   * the page changed inside the document since those facts (`moved`) — what started before the change.
   */
  private told(s: SideState): RequestOrigin[] {
    const told = [...s.heard.values()];
    const moved = s.moved;
    return moved ? told.filter((o) => o.t < moved.at) : told;
  }

  /**
   * The requests the document started: its React facts' log and what was told since, oldest first.
   * `next` — with what the next page started too (to read: its answers are wanted all the same).
   */
  private log(s: SideState, next = false): RequestOrigin[] {
    const told = next ? [...s.heard.values()] : this.told(s);
    if (!told.length) return s.front?.requests ?? [];
    return [...(s.front?.requests ?? []), ...told].sort((a, b) => a.t - b.t).slice(-MAX_LOG);
  }

  /**
   * Requests from the pair keeper; only those of the current document count. `from` — where the
   * asked span began: an answer to a question about an older document is late and says nothing
   * of this one. Says if any request was new.
   */
  requests(side: Side, list: RequestFact[], from?: number, until?: number): boolean {
    const s = this.sides[side];
    if (from !== undefined && from < s.since) return false;
    // Started long before this answer was asked for and still not in it, nor in one before (an
    // answer past the cursor carries only what came since): it never will be.
    if (until !== undefined) {
      for (const o of this.missing(side, [...s.requests.values(), ...list])) {
        if (o.t + GIVE_UP_MS < until) s.givenUp.add(startKey(o));
      }
    }
    if (!s.asked) this.revision++;
    s.asked = true;
    let changed = false;
    for (const r of list) {
      if (r.seq !== undefined && r.seq > s.after) s.after = r.seq;
      if (r.t0 < s.since) continue;
      const key = requestKey(r);
      if (isSentWrite(r)) {
        const times = s.sent.get(key) ?? new Set<number>();
        s.sent.set(key, times);
        // An older answer counts too, though the fact below stays the latest.
        if (!times.has(r.t0)) {
          times.add(r.t0);
          changed = true;
          this.revision++;
        }
      }
      const have = s.requests.get(key);
      // An older answer, or the same one again — unless the keeper says another thing of it now: the project's noise
      // marks travel next to the answers, and
      // so does a write in one version's database.
      if (have && (have.t0 > r.t0 || (have.t0 === r.t0 && sameSaid(have, r)))) continue;
      s.requests.set(key, r);
      changed = true;
      this.revision++;
    }
    return changed;
  }

  /** The page changed inside the document (an in-app navigation): its requests are not known yet. */
  stale(): void {
    this.revision++;
    this.sides.base.asked = false;
    this.sides.branch.asked = false;
  }

  /**
   * This version's document went to `to` at `at` (its agent's clock, as
   * the requests' starts) without a new document. If its newest React facts are of another page, what
   * it starts from then on is the next page's (`moved`). The same page again (a router writing the
   * address it is at), or facts already of `to`: nothing moved away from the snapshot on hand.
   * Either way but the router's, `to` is a page of its own from `at` on (`went`) — back on the page of the
   * newest facts too, once the document went elsewhere since; going to `to` already, it began then.
   */
  left(side: Side, to: string, at: number): void {
    const s = this.sides[side];
    if (!s.front) return;
    if (s.went ? s.went.to !== to : s.page !== to) {
      s.went = { to, at, seq: s.went?.seq ?? s.front.seq };
    }
    if (s.page === to || s.moved) return;
    s.moved = { at, seq: s.front.seq, from: s.page };
    this.revision++;
  }

  /**
   * Requests the current document started (its React facts' request log) that `list` does not
   * carry (`unreadStarts`), less the ones given up on.
   */
  private missing(side: Side, list: Iterable<RequestFact> = this.sides[side].requests.values()) {
    const s = this.sides[side];
    const started = this.log(s, true).filter((o) => o.t >= s.since && !s.givenUp.has(startKey(o)));
    return unreadStarts(
      started,
      [...list],
      this.actions.map((a) => a[side]),
    );
  }

  /**
   * The page started a request the answers so far did not carry — it was still in flight when they
   * were asked for (requests are traced when their response ends): read them again.
   */
  unread(): boolean {
    return this.missing("base").length > 0 || this.missing("branch").length > 0;
  }

  /** Both versions' requests were read since their page changed. */
  get current(): boolean {
    return this.sides.base.asked && this.sides.branch.asked;
  }

  /**
   * The span to ask the pair keeper about: each version since its document began, past what it read
   * of it (`after`, the keeper's cursor). `whole` — past no cursor: the answers read already come
   * again, with what the keeper says of them now (a noise mark).
   */
  windows(now: number, whole = false): RequestWindows {
    const { base, branch } = this.sides;
    const span = (s: SideState) =>
      whole ? { t0: s.since, t1: now } : { t0: s.since, t1: now, after: s.after };
    return { base: span(base), branch: span(branch) };
  }

  /**
   * The documents on screen asked an API on another port — this machine, past the versions'
   * proxies: the larger count of the two versions and the origins; null — none.
   */
  apiElsewhere(): ApiElsewhere | null {
    const [b, r] = [this.sides.base.front?.crossOrigin, this.sides.branch.front?.crossOrigin];
    const requests = Math.max(b?.local ?? 0, r?.local ?? 0);
    if (!requests) return null;
    return { requests, origins: [...new Set([...(r?.origins ?? []), ...(b?.origins ?? [])])] };
  }

  /**
   * The document's React facts, the requests it asked itself (see SideState.own), when the
   * actions both versions performed began in it, and when the page of these facts began in it.
   */
  get(side: Side): SideFacts {
    const s = this.sides[side];
    const told = this.told(s);
    const own = told.length ? new Set([...s.own, ...told.map(askKey)]) : s.own;
    const requests = [...s.requests.entries()]
      .filter(([, r]) => own.has(askKey(r)))
      .map(([k, r]) => {
        const sent = s.sent.get(k)?.size;
        return sent ? { ...r, sent } : r;
      });
    const sorted = requests.sort((a, b) => a.t0 - b.t0);
    const actions = this.actions.map((a) => a[side]);
    const front = s.front && told.length ? { ...s.front, requests: this.log(s) } : s.front;
    return {
      front,
      requests: sorted,
      ...(actions.length ? { actions } : {}),
      ...(s.pageFrom !== undefined ? { pageFrom: s.pageFrom } : {}),
    };
  }
}
