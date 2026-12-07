// The reading of a page's requests —
// when to ask the pair keeper for the data requests of the documents on screen, and when they are
// read. It holds both versions' facts (FactStore) and its own clock; the one rule of «not read»
// is facts.ts's `unreadStarts` (the analysis reads it too). A question goes out when the React
// facts of a page whose requests are not read, or not all read, come in, or the agent tells of a
// request it started (its «origin» message); one at a time; one the
// keeper has not answered in REQUESTS_TIMEOUT_MS is given up and asked again; after a failed one,
// or an answer that still leaves a started request unread (a request asked again after an action,
// still in flight), it is asked again after REQUESTS_RETRY_MS. A request no answer
// carries GIVE_UP_MS after its start is given up (FactStore), so the asking ends.
// The compare session is its caller (its `askRequests`, `asking`, `askedAt`, `retryAt` today).
import type { RequestWindows } from "../backend/types.js";
import type { VersionDocument } from "../document.js";
import { REQUESTS_RETRY_MS, REQUESTS_TIMEOUT_MS } from "../text/rules.js";
import type { Side } from "../types.js";
import { FactStore } from "./facts.js";
import type { FrontFacts, RequestFact, RequestOrigin } from "./types.js";

const SIDES: Side[] = ["base", "branch"];

export class RequestReading {
  /** What each version showed and fetched: the analysis reads it. */
  readonly facts = new FactStore();
  /** The page's requests need reading: the next `drain` asks. */
  private wanted = false;
  /** The next question asks for the answers read already too (`anew`). */
  private whole = false;
  /** The question on its way to the pair keeper (its spans); null — none. */
  private asking: RequestWindows | null = null;
  /** When `asking` went out. */
  private askedAt = 0;
  /** The requests are asked again at this time; null — no retry due. */
  private retryAt: number | null = null;

  constructor(private readonly now: () => number) {}

  /** A new document in a version: its requests begin at its epoch (`since`, src/document.ts). */
  hello(side: Side, doc: Pick<VersionDocument, "since">): void {
    this.facts.hello(side, doc.since);
  }

  /** The page changed inside the document: its requests are not known yet. */
  stale(): void {
    this.facts.stale();
  }

  /** A version's document went to `to` at `at` (its agent's clock): see FactStore.left. */
  left(side: Side, to: string, at: number): void {
    this.facts.left(side, to, at);
  }

  /**
   * React facts of a snapshot on `page`; false — an older snapshot's, dropped. A document whose
   * requests are not read, or that started one no answer carried yet, needs them read.
   */
  front(side: Side, facts: FrontFacts, page?: string): boolean {
    if (!this.facts.front(side, facts, page)) return false;
    if (this.pending()) this.wanted = true;
    return true;
  }

  /**
   * A request the document started, told on its own (the agent's «origin» message): it is not read
   * yet, so the page's requests are read — without waiting for a snapshot.
   */
  origin(side: Side, o: RequestOrigin): void {
    this.facts.origin(side, o);
    if (this.pending()) this.wanted = true;
  }

  /**
   * What the pair keeper tells next to the answers changed (the versions' databases parted on
   * a table they read, or came even): the next question asks for every answer of the documents, read already or not.
   */
  anew(): void {
    this.wanted = true;
    this.whole = true;
  }

  /** Not read: the page changed since its requests were read, or it started one not read yet. */
  private pending(): boolean {
    return !this.facts.current || this.facts.unread();
  }

  /** The spans to ask the pair keeper about now; null — nothing to ask, or a question on its way. */
  drain(): RequestWindows | null {
    if (!this.wanted || this.asking) return null;
    this.wanted = false;
    this.retryAt = null;
    this.askedAt = this.now();
    this.asking = this.facts.windows(this.askedAt, this.whole);
    this.whole = false;
    return this.asking;
  }

  /**
   * The pair keeper's answer to `windows` (an action's own reading answers its own spans, not the
   * question): says if any request was new. Something started and still not read — asked again
   * after REQUESTS_RETRY_MS, not only when the next facts come.
   */
  answered(requests: Record<Side, RequestFact[]>, windows: RequestWindows): boolean {
    if (windows === this.asking) this.asking = null;
    let changed = false;
    for (const side of SIDES) {
      if (this.facts.requests(side, requests[side], windows[side].t0, windows[side].t1))
        changed = true;
    }
    if (!this.pending()) this.retryAt = null;
    else if (!this.asking) this.retryAt ??= this.now() + REQUESTS_RETRY_MS;
    return changed;
  }

  /** The pair keeper did not answer `windows`: asked again after REQUESTS_RETRY_MS if still not read. */
  failed(windows: RequestWindows): void {
    if (windows === this.asking) this.asking = null;
    if (this.pending()) this.retryAt ??= this.now() + REQUESTS_RETRY_MS;
  }

  /** The clock: a question unanswered for REQUESTS_TIMEOUT_MS is given up, a retry due is wanted. */
  tick(): void {
    const now = this.now();
    if (this.asking && now - this.askedAt >= REQUESTS_TIMEOUT_MS) {
      this.asking = null;
      this.wanted = true;
    }
    if (this.retryAt !== null && now >= this.retryAt) {
      this.retryAt = null;
      this.wanted = true;
    }
  }

  /** Both versions' requests are read since their page changed, and no question is on its way. */
  get read(): boolean {
    return this.facts.current && !this.asking;
  }
}
