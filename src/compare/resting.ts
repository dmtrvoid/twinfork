// Whether a version's page is at rest: the step just done may have sent it on, and what is on it now is then the page it leaves.
// A run does the next step, and ends, only on a page at rest (`Runner.advance`).
import { PAGE_LOAD_MAX_MS } from "../text/rules.js";
import type { Side } from "../types.js";
import type { Snapshot } from "./protocol.js";

export class Resting {
  /** When the version's document began to be replaced (`leaving`); null — it stays. */
  private left: Record<Side, number | null> = { base: null, branch: null };

  leaving(side: Side, now: number) {
    this.left[side] = now;
  }

  /** The next document is here. */
  hello(side: Side) {
    this.left[side] = null;
  }

  /** The version's document is being replaced, and the next one has not come. */
  going(side: Side, now: number): boolean {
    const left = this.left[side];
    return left !== null && now - left < PAGE_LOAD_MAX_MS;
  }

  /** No document yet, another one on its way, or this one still draws or waits for what it asked. A download replaces nothing: no longer than a page may load. */
  restless(side: Side, s: Pick<Snapshot, "loading" | "unanswered"> | null, now: number): boolean {
    return !s || !!s.loading || !!s.unanswered || this.going(side, now);
  }
}
