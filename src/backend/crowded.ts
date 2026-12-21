// Which of the person's requests ran beside pages opened out of sight (src/places/): those pages ask both versions' servers at
// once, and what a request waited for them is not the branch's slowness. Pure.
import { MIN_SLOWER_MS } from "../text/rules.js";
import type { Span } from "./counter-timeline.js";
import type { Trace } from "./types.js";

/**
 * The requests whose time may be the hidden pages'. A request waits for work beside it no longer than that work lasted: less
 * than the least difference «slower» is said of cannot make one. So a page let go as the person clicked (`HiddenFrames.yield`,
 * 11 ms recorded) does not cost the click its time.
 */
export function crowdedBy(traces: readonly Trace[], hidden: readonly Span[]): Set<Trace> {
  return new Set(traces.filter((t) => besideMs(t, hidden) >= MIN_SLOWER_MS));
}

/** How long of the request something hidden was in flight: two at once are one time. */
function besideMs({ t0, ms }: Trace, hidden: readonly Span[]): number {
  let [sum, upTo] = [0, t0];
  const beside = hidden.filter((s) => s.t0 < t0 + ms && s.end > t0);
  for (const s of beside.sort((a, b) => a.t0 - b.t0)) {
    const [from, to] = [Math.max(s.t0, upTo), Math.min(s.end, t0 + ms)];
    if (to <= from) continue;
    sum += to - from;
    upTo = to;
  }
  return sum;
}
