// What one version has shown on a page of its document, over all its snapshots. A snapshot of the
// other version says what that version has now; this says whether it ever had it: the only thing that tells «one version
// was behind» from «only one version has it» once the element has gone from both.
import { maskIds } from "../text/normalize.js";
import type { SnapNode, Snapshot } from "./protocol.js";

const NO_IDS: ReadonlySet<string> = new Set();

/** What is remembered of one page: a live page says new words every second, the oldest go first. */
export const MAX_SHOWN = 50_000;

/**
 * What an element is and what it says, wherever on the page it stands: the same in two versions when a person would call
 * it the same thing. Generated ids masked, as the diff does: they differ between versions without being a difference.
 */
export const saysOf = (n: SnapNode): string =>
  [
    n.sig,
    n.testid ?? "",
    n.id ?? "",
    n.name ?? "",
    n.label ? maskIds(n.label, NO_IDS) : "",
    n.text ? maskIds(n.text, NO_IDS) : "",
    n.tail ?? "",
  ].join("\u0000");

export class ShownHere {
  private said = new Set<string>();
  private path: string | null = null;
  /** Grows with every new document and every other page. */
  opened = 0;

  /** The version's new snapshot, or null: a new document. True — it shows something this page has not shown before. */
  see(snapshot: Snapshot | null): boolean {
    if (!snapshot || snapshot.path !== this.path) {
      this.said.clear();
      this.path = snapshot?.path ?? null;
      this.opened++;
    }
    const before = this.said.size;
    for (const n of snapshot?.nodes ?? []) this.said.add(saysOf(n));
    const fresh = this.said.size > before;
    for (const old of this.said) {
      if (this.said.size <= MAX_SHOWN) break;
      this.said.delete(old);
    }
    return fresh;
  }

  get size(): number {
    return this.said.size;
  }

  has(says: string): boolean {
    return this.said.has(says);
  }
}
