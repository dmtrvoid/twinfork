// The person's pointer and focus in the leading version, repeated here so the page's own handlers run, as
// a hint on `mouseenter` or a block on `focus` would for a person. The events are untrusted: nothing of the agent takes
// them for the person's. A handler that checks `isTrusted` hears nothing: nothing tells that from a page that draws
// nothing on hover. The browser's real pointer and focus stay where the person is. How long a step takes to go over is
// not touched: this runs in the message of the ghost, and a step's own message waits for nothing of it.
import type { Point } from "../compare/anchor.js";
import type { AgentMessage } from "../compare/protocol.js";
import { focusedElement, focusMove, nodeUnder, pointerMove, pointIn } from "./dom.js";
import { dragging } from "./drag.js";
import { installPseudoStates } from "./pseudo.js";
import { heldFocus, hold, standing } from "./stand-in.js";

export interface RepeatHost {
  post(msg: AgentMessage): void;
  /** The pointer or the focus moved here: `done` is to come once the page has had its moment. */
  touched(): void;
  /** The focus is about to be repeated onto `to`: the page as it is before that (`Page.noteFocusRepeat`). */
  focusing?(to: Element): void;
}

/** The page's pointer in the hands of the portal's steps. */
export interface StepPointer {
  /** A `hover` step puts it over `el` at `at`, and it stays there. */
  hold(el: Element, at?: Point): void;
  /** If a step holds it still, it goes on to the next step's element, as the hand would; null — the page goes. */
  carry(el: Element | null, at?: Point): void;
}

export class Repeat {
  private hovered: Element | null = null;
  private focused: Element | null = null;
  private settled = true;
  /** Where the pointer went while a drag is made here: the drag has the pointer, it goes there after. */
  private after: { to: Element | null; point: { x: number; y: number } } | null = null;

  constructor(private host: RepeatHost) {}

  /** The pointer is over `to` here at this point of the viewport; null — it is not on the page. */
  pointer(to: Element | null, point = { x: 0, y: 0 }) {
    const drag = dragging();
    if (drag) {
      const waits = this.after !== null;
      this.after = { to, point };
      if (!waits) void drag.catch(() => {}).then(() => this.afterDrag());
      return;
    }
    if (to === this.hovered) return;
    this.goTo(to, point);
    this.moved();
  }

  private goTo(to: Element | null, point: { x: number; y: number }) {
    const from = this.hovered?.isConnected ? this.hovered : null;
    this.hovered = to;
    if (from || to) pointerMove(from, to, point);
  }

  /**
   * A step of the portal's put the pointer over `el`, or took it off: what the page draws of that is the step's, no hover's.
   * The node it came over.
   */
  step(el: Element | null, at?: Point): Element | null {
    const point = el ? pointIn(el, at) : { x: 0, y: 0 };
    const to = el && nodeUnder(el, point);
    this.goTo(to, point);
    return to;
  }

  private afterDrag() {
    const last = this.after;
    this.after = null;
    if (last) this.pointer(last.to?.isConnected ? last.to : null, last.point);
  }

  /** The focus is on `to` here; null — on nothing the leading version has. */
  focus(to: Element | null) {
    if (to === this.focused) return;
    const from = this.focused?.isConnected ? this.focused : null;
    this.focused = to;
    if (to) this.host.focusing?.(to);
    // The real focus is in the other version: the page holds this one, so what it asks of the focus says the same.
    if (standing()) {
      // Only the focus the repeat gave is taken back. One the page gave itself since — a menu closing hands it back to its
      // button, here as in the leading version — stays: the leader's focus «left» on the way there (the item it was on is
      // gone), and a blur here closed the button's tooltip that the leader shows (Linkwarden, 2026-12-13).
      if (to === null && heldFocus() !== from) {
        this.moved();
        return;
      }
      hold(to);
      this.moved();
      return;
    }
    // The page's own focus (a field it focused itself) needs no telling, and hears its own blur.
    const real = focusedElement();
    focusMove(from === real ? null : from, to === real ? null : to);
    this.moved();
  }

  private moved() {
    this.host.touched();
    if (this.settled) this.host.post({ type: "repeat", settled: false });
    this.settled = false;
  }

  /** The page had its moment after the last move, and what it shows went out first. */
  done() {
    if (this.settled) return;
    this.settled = true;
    this.host.post({ type: "repeat", settled: true });
  }
}

/** The pointer of a page nobody's hand is on (a probe out of sight): a `hover` step puts it there, and its look with it. */
export function probePointer(): StepPointer {
  const repeat = new Repeat({ post: () => {}, touched: () => {} });
  let held = false;
  const put = (el: Element | null, at?: Point) => {
    held = el !== null;
    installPseudoStates().set({ hover: repeat.step(el, at) });
  };
  return { hold: put, carry: (el, at) => held && put(el, at) };
}
