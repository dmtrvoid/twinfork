// Whether what a hover or a focus shows in one version can be compared with the other now. It can once the
// other version was brought to the same state and had its moment to show what came of it; until then, and where it
// cannot be brought there (no name for the element yet, mirroring off), a state only one version shows is no item.
import type { Side } from "../types.js";

/** The person's pointer or focus: not on the page; repeated in the other version; on the page and not repeated. */
export type Reach = "off" | "repeated" | "alone";

export class HoverRepeats {
  private pointerAt: Reach = "off";
  private focusAt: Reach = "off";
  /** The versions repeating a move whose page has not had its moment yet. */
  private unsettled = new Set<Side>();

  pointer(reach: Reach) {
    this.pointerAt = reach;
  }

  focus(reach: Reach) {
    this.focusAt = reach;
  }

  /** `side` began repeating a move (false), or is done (true). */
  settled(side: Side, done: boolean) {
    if (done) this.unsettled.delete(side);
    else this.unsettled.add(side);
  }

  /** A new document in `side`: nothing is under way there; `leading` — the person's pointer and focus are to come anew. */
  hello(side: Side, leading: boolean) {
    this.unsettled.delete(side);
    if (!leading) return;
    this.pointerAt = "off";
    this.focusAt = "off";
  }

  /** Mirroring went off: what the pointer and the focus are on stays in this version. */
  stopped() {
    if (this.pointerAt === "repeated") this.pointerAt = "alone";
    if (this.focusAt === "repeated") this.focusAt = "alone";
    this.unsettled.clear();
  }

  get ready(): boolean {
    return this.pointerAt !== "alone" && this.focusAt !== "alone" && this.unsettled.size === 0;
  }
}
