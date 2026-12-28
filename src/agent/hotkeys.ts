// Keys forwarded to the portal: focus is inside the iframe, so the portal's own shortcuts would
// otherwise never see them. Only a person's keys: the page's code can dispatch any key event, and
// what it makes up (not trusted) goes nowhere. A key typed into a field is the field's, even in an
// open shadow root (the event path, not the retargeted target). Which keys, and when, is the
// table's (src/compare/keytable.ts).
//
// A field in a CLOSED shadow root is not in the path a listener of the window sees — the
// path begins at the host, which is no field. What tells a command from a key the page took is what the key did there,
// between its keydown and its keyup: text typed (`beforeinput`, composed), a field changed (`input`, composed — a letter
// that picks an option of a select fires no `beforeinput`), or the page handled the key itself (its keydown cancelled —
// a masked field writes the character on its own). So a key waits for its keyup and is forwarded only if it did none of
// that. A page that cancels every keydown (its own handler of shortcuts) keeps them all: Twinfork's keys do not go from
// there. Alt+` alone goes at once: the person's word even in a field, kept from it.
//
// J and K together (compare/chord.ts) are one word, told as the second goes down; neither is told on its own then. Esc is the page's
// while something of its own is open that Esc closes.
import { isChord } from "../compare/chord.js";
import { type SiteKey, siteKey } from "../compare/keytable.js";
import type { AgentMessage } from "../compare/protocol.js";
import { OVERLAY_ID } from "./capture.js";
import { isVisible } from "./dom.js";

/** Something of the page's own that Esc closes is open: a modal, a popover, a menu. */
function opensOwn(): boolean {
  const layers = document.querySelectorAll(
    ":modal, :popover-open, [role=dialog], [role=alertdialog], [role=menu], [role=listbox]",
  );
  return [...layers].some((el) => el.id !== OVERLAY_ID && isVisible(el));
}

export function forwardHotkeys(post: (msg: AgentMessage) => void) {
  /** Both keys of the chord are down: their repeats and releases say nothing. */
  let chord = false;
  /** The key down now and not released yet: forwarded on its keyup, unless it did something in the page meanwhile. */
  let held: { code: string; key: SiteKey; down: KeyboardEvent; at: number } | null = null;
  const release = () => {
    if (held && !held.down.defaultPrevented) post({ type: "hotkey", key: held.key });
    held = null;
  };
  addEventListener(
    "keydown",
    (e) => {
      if (!e.isTrusted || (chord && e.repeat)) return;
      const first = held;
      const hot = siteKey(e);
      if (
        first &&
        hot &&
        !first.down.defaultPrevented &&
        isChord(first, hot.key, performance.now())
      ) {
        held = null;
        chord = true;
        return post({ type: "hotkey", key: "overview" });
      }
      // Down again before it went up (the keyboard's repeat) or another key on top: the one held is told now.
      release();
      if (!hot || (hot.key === "close" && opensOwn())) return;
      if (hot.prevent) {
        e.preventDefault();
        post({ type: "hotkey", key: hot.key });
      } else held = { code: e.code, key: hot.key, down: e, at: performance.now() };
    },
    true,
  );
  // The key put text in, or changed a field: it was the page's.
  const took = (e: Event) => {
    if (e.isTrusted) held = null;
  };
  addEventListener("beforeinput", took, true);
  addEventListener("input", took, true);
  addEventListener(
    "keyup",
    (e) => {
      if (e.isTrusted) chord = false;
      if (e.isTrusted && e.code === held?.code) release();
    },
    true,
  );
  // Its keyup goes elsewhere (the page gave the focus away, the window went to the back): not ours to tell.
  addEventListener("blur", () => {
    held = null;
  });
}
