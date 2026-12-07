// The person's pointer and focus in the leading version, repeated here so the page's own handlers run, as
// a hint on `mouseenter` or a block on `focus` would for a person. The events are untrusted: nothing of the agent takes
// them for the person's. A handler that checks `isTrusted` hears nothing: nothing tells that from a page that draws
// nothing on hover. The browser's real pointer and focus stay where the person is. How long a step takes to go over is
// not touched: this runs in the message of the ghost, and a step's own message waits for nothing of it.
import type { AgentMessage } from "../compare/protocol.js";
import { focusedElement, focusMove, pointerMove } from "./dom.js";
import { hold, standing } from "./stand-in.js";

export interface RepeatHost {
  post(msg: AgentMessage): void;
  /** The pointer or the focus moved here: `done` is to come once the page has had its moment. */
  touched(): void;
}

export class Repeat {
  private hovered: Element | null = null;
  private focused: Element | null = null;
  private settled = true;

  constructor(private host: RepeatHost) {}

  /** The pointer is over `to` here at this point of the viewport; null — it is not on the page. */
  pointer(to: Element | null, point = { x: 0, y: 0 }) {
    if (to === this.hovered) return;
    const from = this.hovered?.isConnected ? this.hovered : null;
    this.hovered = to;
    pointerMove(from, to, point);
    this.moved();
  }

  /** The focus is on `to` here; null — on nothing the leading version has. */
  focus(to: Element | null) {
    if (to === this.focused) return;
    const from = this.focused?.isConnected ? this.focused : null;
    this.focused = to;
    // The real focus is in the other version: the page holds this one, so what it asks of the focus says the same.
    if (standing()) {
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
