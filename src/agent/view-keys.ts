// The zoom of the portal's view, asked from inside the site (beta.3 P7, 2026-12-08 variant A): the focus and the pointer are in
// the iframe, so ⌘ + / ⌘ − / ⌘ 0, the pinch (a wheel with Ctrl — what a trackpad's pinch is in a browser) and ⌘ + wheel never
// reach the portal otherwise — and the browser would zoom the whole tab, the portal with it. They are the portal's: kept
// from the page and the browser, told to the portal. Space held, while the portal says the view can be moved (`pannable`)
// and the focus is on no field, link or button, is the portal's too: it grabs the view (space + drag); its keyup lets go.
//
// Only a person's events (trusted). The page's code can post the same words itself: they only move the portal's view
// (src/compare/inbound.ts), never decide.
import type { AgentMessage } from "../compare/protocol.js";
import { isTypingTarget } from "../compare/typing.js";
import { ZOOM_KEYS } from "../compare/zoom-keys.js";

/** Space on these is theirs (it presses a button, follows a link, ticks a box). */
const ACTIVE = /^(A|BUTTON|SUMMARY|LABEL)$/;

export function forwardView(post: (msg: AgentMessage) => void, pannable: () => boolean) {
  let holding = false;
  addEventListener(
    "keydown",
    (e) => {
      if (!e.isTrusted) return;
      const zoom = ZOOM_KEYS[e.code];
      if (zoom && (e.metaKey || e.ctrlKey) && !e.altKey) {
        e.preventDefault();
        e.stopImmediatePropagation();
        post({ type: "view", zoom });
        return;
      }
      if (e.code !== "Space" || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (holding) {
        // the keyboard's repeat: still held, still the portal's
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (!pannable() || isTypingTarget(e.composedPath(), { roles: false })) return;
      const at = document.activeElement;
      if (at && at !== document.body && at !== document.documentElement && ACTIVE.test(at.tagName))
        return;
      if (at?.getAttribute("role") === "button" || at?.getAttribute("role") === "checkbox") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      holding = true;
      post({ type: "view", pan: "hold" });
    },
    true,
  );
  const letGo = () => {
    if (!holding) return;
    holding = false;
    post({ type: "view", pan: "free" });
  };
  addEventListener(
    "keyup",
    (e) => {
      if (e.isTrusted && e.code === "Space" && holding) {
        e.preventDefault();
        e.stopImmediatePropagation();
        letGo();
      }
    },
    true,
  );
  addEventListener("blur", letGo);
  addEventListener(
    "wheel",
    (e) => {
      if (!e.isTrusted || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      // a line or a page of the wheel in px, as the portal's own wheel reads it
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
      post({ type: "view", wheel: { dy, x: e.clientX, y: e.clientY } });
    },
    { capture: true, passive: false },
  );
}
