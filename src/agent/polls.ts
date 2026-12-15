// A long poll: a request the server answers late on purpose and the page asks again the moment it is answered (a chat, a
// game's room, a notifications bell). The page waits for nothing — what it shows is whole —, so nothing here waits for the
// request either: not the list for its answer, not a step for the network to go quiet. Known by what it does: answered
// after LONG_POLL_MS or more and asked again at once, under the same method and path (its query moves). Kept for the
// version's origin: its next document, which has not seen its poll yet, knows it from the first request.
import { LONG_POLL_AGAIN_MS, LONG_POLL_MS } from "../text/rules.js";

const KEY = "__twinfork_polls";

/** Where the known polls outlive the document; a sandboxed frame has none. */
export interface PollStore {
  get(): string | null;
  set(value: string): void;
}

const browserStore: PollStore = {
  get: () => {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  set: (v) => {
    try {
      localStorage.setItem(KEY, v);
    } catch {
      // no storage here: known until the document goes
    }
  },
};

export class Polls {
  private known: Set<string>;
  /** Of each request that took LONG_POLL_MS or more: when it was answered. */
  private late = new Map<string, number>();

  constructor(private readonly store: PollStore = browserStore) {
    this.known = new Set(this.store.get()?.split("\n").filter(Boolean));
  }

  /** A request starts at `now`: whether it is a poll — known, or just found to be one. */
  asked(key: string, now: number): boolean {
    const at = this.late.get(key);
    this.late.delete(key);
    if (!this.known.has(key) && at !== undefined && now - at <= LONG_POLL_AGAIN_MS) {
      this.known.add(key);
      this.store.set([...this.known].join("\n"));
    }
    return this.known.has(key);
  }

  /** The request started at `since` is answered now. */
  answered(key: string, since: number, now: number): void {
    if (now - since >= LONG_POLL_MS) this.late.set(key, now);
  }
}

/** A request as a poll is known by: its method and path. */
export function pollKey(method: string, url: string): string {
  try {
    const u = new URL(url, location.href);
    return `${method.toUpperCase()} ${u.origin}${u.pathname}`;
  } catch {
    return `${method.toUpperCase()} ${url}`;
  }
}
