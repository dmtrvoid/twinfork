// The person opens a change from the page: a click on its number, or ⌘ + click (Ctrl off a Mac) on what is outlined. Any other
// click is the site's: the number and the ⌘ click are taken before the page's code, the recorder and the mirror hear them.
import { eventElement } from "./dom.js";
import type { Overlay } from "./overlay.js";

const PRESS = ["pointerdown", "mousedown", "pointerup", "mouseup", "click"] as const;

/** The key that is held for «open», not «press»: Ctrl + click is a Mac's context menu. */
const held = (e: MouseEvent): boolean =>
  !e.altKey && !e.shiftKey && (/Mac/.test(navigator.platform) ? e.metaKey : e.ctrlKey);

/** `pick` — the node of the mark the person asked for. Registered before every other listener of the agent's. */
export function watchPicks(overlay: Overlay, pick: (i: number) => void) {
  // What the press began on: its click is that one's, or nobody's — the page must not hear the end of a press it had no start of.
  let taken: { i: number } | null = null;
  const at = (e: MouseEvent): number | null =>
    e.button !== 0
      ? null
      : (overlay.pinAt(e.clientX, e.clientY) ??
        (held(e) ? overlay.markedAt(eventElement(e)) : null));
  for (const type of PRESS)
    addEventListener(
      type,
      (ev) => {
        const e = ev as MouseEvent;
        if (!e.isTrusted) return;
        if (type === "pointerdown") {
          const i = at(e);
          taken = i === null ? null : { i };
          // A press kept from the page does not give its frame the focus, and the portal hears a pick only from the frame with it.
          if (taken) window.focus();
        }
        if (!taken) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (type !== "click") return;
        const { i } = taken;
        taken = null;
        if (at(e) === i) pick(i);
      },
      { capture: true },
    );
  // The hand over a number: only then the number is there for the pointer (`Overlay.point`).
  addEventListener("pointermove", (e) => e.isTrusted && overlay.point(e.clientX, e.clientY), {
    capture: true,
    passive: true,
  });
}
