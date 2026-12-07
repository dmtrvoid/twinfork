// Where the lens wants each version's iframe: the band (or the narrow sheet) says it,
// the stage (stage.tsx) reads it every frame and puts the iframe there — the same iframes, never re-parented (that
// would reload them). One lens per screen, so one function at a time.
import type { Side } from "../../../types.js";
import type { LensTarget } from "./geometry";

type Targets = (side: Side) => LensTarget | null;

let targets: Targets | null = null;

/** The lens says where its slots are; null — it is gone. */
export function setLensTargets(fn: Targets | null) {
  targets = fn;
}

/** Where the version's iframe goes now; null — nowhere (no slot for it on screen). */
export const lensTarget = (side: Side): LensTarget | null => targets?.(side) ?? null;

/** A DOM box in screen coordinates. */
export function screenBox(el: Element | null | undefined): LensTarget["slot"] | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? { x: r.left, y: r.top, w: r.width, h: r.height } : null;
}
