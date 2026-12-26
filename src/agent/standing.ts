// Where the place of the open change stands, for the card the portal draws at it: said with each word of the portal that names
// the place, and again when the overlay draws anew — a scroll, a resize, a change of the page — and it has moved. Nothing is
// looked at in between: the card moves with the frame, and by what moves the frame.
import type { AgentMessage } from "../compare/protocol.js";

export class Standing {
  private of: { el: Element; seq: number; i: number } | null = null;
  private said = "";

  constructor(private post: (m: AgentMessage) => void) {}

  /** The node the portal stands at now; null — at none. */
  follow(of: { el: Element; seq: number; i: number } | null) {
    this.of = of;
    this.said = "";
    this.look();
  }

  /** Say it if it has moved. Drawn anew by the app, it is named again with the next snapshot: till then it is where it was. */
  look() {
    if (!this.of?.el.isConnected) return;
    const { el, seq, i } = this.of;
    const r = el.getBoundingClientRect();
    const rect = { x: r.x, y: r.y, w: r.width, h: r.height };
    const key = Object.values(rect)
      .map((v) => Math.round(v * 2))
      .join(" ");
    if (key === this.said) return;
    this.said = key;
    this.post({ type: "stands", seq, i, rect });
  }
}
