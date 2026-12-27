// Whether base stands where a way has led it: a place seen in the branch alone is shown only then — on a page base has wandered
// off to there is nothing to set beside it. Where the branch goes from there is its own move: a step led it elsewhere, or the
// page took it on. Pure: the addresses in, by every snapshot.
import { samePage } from "../text/address.js";
import type { Side } from "../types.js";

export class OnePage {
  /** Where base is to stand: what the way opened, where a step led it, where both versions were last together. */
  private at = "";
  private left: Record<Side, string> | null = null;
  private times = 0;

  /** The way opens this page in both. */
  opens(address: string) {
    this.at = address;
    this.left = null;
    this.times = 0;
  }

  /** A step takes base there; from a page it had wandered off to, that is no way back. */
  leads(address: string) {
    if (!this.left) this.at = address;
  }

  look(at: Record<Side, string>) {
    const together = samePage(at.base, at.branch);
    if (together) this.at = at.base;
    const left = together || samePage(at.base, this.at) ? null : at;
    if (left && !this.left) this.times++;
    this.left = left;
  }

  /** Base is on another page, and no step took it there: where each stands; null — it is not. */
  get strayed(): Record<Side, string> | null {
    return this.left;
  }

  /** It has left by itself on this way, if only to come back. */
  get wandered(): boolean {
    return this.times > 0;
  }

  /** It came back and left once more: this page does not keep it, there is nothing to wait for. */
  get forGood(): boolean {
    return this.times > 1;
  }
}
