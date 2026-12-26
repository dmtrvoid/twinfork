import type { Reason } from "./types.js";

/**
 * The reasons with the way each is opened by: its own, else its first part's. An agent may write the steps with the parts alone, each
 * with its own — the reason then opens on its first part's screen, as its place is the first part's when it names none, and that
 * part shows there: it has no way of its own any more. A part with no steps is on the reason's own screen, and which one that is
 * nobody told: the reason stays without a way, the first part's could end elsewhere.
 */
export function withWays(reasons: readonly Reason[]): Reason[] {
  return reasons.map((r) => {
    const [first, ...rest] = r.parts ?? [];
    if (r.scenario || !first?.scenario || rest.some((p) => !p.scenario)) return r;
    const { scenario, ...part } = first;
    const look = scenario.look ?? part.look;
    const place = part.look ?? scenario.look;
    return {
      ...r,
      scenario: { ...scenario, ...(look ? { look } : {}) },
      parts: [{ ...part, ...(place ? { look: place } : {}) }, ...rest],
    };
  });
}
