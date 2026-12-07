// When the browser stopped a form — a field's own check
// (`required`, `pattern`, `min`, `maxlength`, `type` …) found it invalid as the form was sent. A click after which this
// version's form was stopped so did nothing on the page here while the other version answered it: the host ties that
// parting to the field's item (src/compare/diverged.ts). The browser's own hint (`validationMessage`) goes with it — the
// person sees it in the version, the panel says it. Nothing of the page changes; only the moment and the field are noted.

import type { Blocked } from "../compare/protocol.js";
import type { Page } from "./page.js";

interface Stopped {
  t: number;
  el: Element;
  message: string;
}

/** The fields the browser found invalid, in the order it checked them (one check fires one `invalid` per field). */
const stopped: Stopped[] = [];
const KEPT = 20;

/** Listens to the document's `invalid` events (they do not bubble: in the capture phase), before the app's code runs. */
export function watchBlocking(d: Document = document): void {
  d.addEventListener(
    "invalid",
    (e) => {
      const el = e.target;
      if (!(el instanceof Element)) return;
      const message = (el as Partial<HTMLInputElement>).validationMessage ?? "";
      stopped.push({ t: performance.now(), el, message });
      if (stopped.length > KEPT) stopped.shift();
    },
    true,
  );
}

/**
 * The field the browser stopped a form for since `t`, by its anchor in this version's newest capture
 * (the key the list names its element by); null — none, or a field the capture does not keep.
 */
export function blockedIn(page: Pick<Page, "fresh">, t: number): Blocked | null {
  // The first field the browser stopped a form for since `t` (performance time).
  const s = stopped.find((x) => x.t >= t);
  if (!s) return null;
  const now = page.fresh();
  const i = now.meaningfulNodeOf(s.el);
  return i === undefined ? null : { field: now.anchors.anchorOf(i), message: s.message };
}

/** The field the browser stopped the form for, as a message carries it; none — no field. */
export const blockedOf = (b: Blocked | null): { blocked?: Blocked } => (b ? { blocked: b } : {});
