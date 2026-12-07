// A version's document: where it begins, one rule for the parts that read it).
//
// Two moments, both on the clock of the version's proxy: its page request reached the proxy
// (`asked`), and the page went out with the agent (`doc`, the document's epoch). The proxy stamps
// them on the page (`Epochs`), the agent says them in its hello, the compare session turns the hello
// into one value (`versionDocument`) and each part takes its own moment of it:
// - the observation of a page load from `loadFrom` — the page was
//   asked for: what the app's server asks of itself while it renders the page (SSR through the
//   proxy's Host) is this page's load, not the previous page's;
// - the page's requests from `since` — the epoch: nothing the document's own
//   code asks reaches the proxy earlier. The server's requests to itself are not the page's React
//   code, and one of them at the same address as a request the page starts later would read that
//   request as answered before its own answer came (the one rule of «not read», data/facts.ts).
// The pair keeper's side of the same thing is the page in flight (`PagesInFlight`): asked for and not
// answered yet — the version is between documents.
import { PAGE_LOAD_MAX_MS } from "./text/rules.js";

/** Where a page's document begins, as its proxy stamped it (Date.now() of the proxy). */
export interface DocumentStart {
  /** Its page request reached the proxy: at or before `doc`. */
  asked: number;
  /** The page went out with the agent: the document's epoch. */
  doc: number;
}

/**
 * The proxy's epochs: strictly growing (two pages in one millisecond are still two documents). A page
 * whose request was not tracked counts as asked when it went out.
 */
export class Epochs {
  private last = 0;

  constructor(private readonly now: () => number = Date.now) {}

  /** The page goes out now; `asked` — when its request reached the proxy. */
  start(asked?: number): DocumentStart {
    this.last = Math.max(this.last + 1, this.now());
    return { asked: asked ?? this.last, doc: this.last };
  }
}

/** A version's document as the compare session knows it from its hello. */
export interface VersionDocument {
  /** The page it opened (path and query); null — the address is not a URL. */
  path: string | null;
  /** Where its requests begin — its epoch, or when its hello was heard (no proxy stamped it). */
  since: number;
  /** Where its load began — its page was asked for; null — no proxy stamped the page. */
  loadFrom: number | null;
}

/** The document a version's hello tells of, heard at `heard`. */
export function versionDocument(
  hello: { href: string } & Partial<DocumentStart>,
  heard: number,
): VersionDocument {
  let path: string | null = null;
  try {
    const u = new URL(hello.href);
    path = u.pathname + u.search;
  } catch {}
  return { path, since: hello.doc ?? heard, loadFrom: hello.asked ?? hello.doc ?? null };
}

/** Page requests kept per version — far more than a window can reach back to. */
const PAGES_KEPT = 50;

/**
 * The pair keeper's view of a version's page requests: when each was asked for and when it
 * was answered. Between the two the version is between documents.
 */
export class PagesInFlight {
  private pages: Array<{ t0: number; at: number | null }> = [];

  /** The browser asked the proxy for a page at `t0`. */
  asked(t0: number): void {
    this.pages.push({ t0, at: null });
    if (this.pages.length > PAGES_KEPT) this.pages.shift();
  }

  /** The page asked for at `t0` was answered at `at`. */
  answered(t0: number, at: number): void {
    const p = this.pages.find((x) => x.t0 === t0 && x.at === null);
    if (p) p.at = at;
  }

  /**
   * The version was still waiting for a page at `t` — asked by then, not answered by then; a page
   * asked PAGE_LOAD_MAX_MS earlier is not loading any more.
   */
  waiting(t: number): boolean {
    return this.waitedAt(t) !== undefined;
  }

  /**
   * The page the version was waiting for at `t` (see `waiting`) as it is now: when it was asked, and
   * when it was answered — null, not yet.
   */
  waitedAt(t: number): { t0: number; at: number | null } | undefined {
    const p = this.pages.find(
      (x) => x.t0 <= t && x.t0 >= t - PAGE_LOAD_MAX_MS && (x.at === null || x.at > t),
    );
    return p && { ...p };
  }

  /** When the version asked for its first page after `t` — its next document; undefined, not yet. */
  askedAfter(t: number): number | undefined {
    return this.pages.find((p) => p.t0 > t)?.t0;
  }
}
