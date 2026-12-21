// Words said to a screen reader alone: a live region nobody sees (`SnapNode.announces`) — a router says the name of the page a
// link led to, a list «3 items selected». It is no state of the page but the last thing said, which stays until the next one or
// goes by a clock of its own: two versions that say the same words differ whenever one of them is a step behind. So the region
// is compared by what each version has said since its document began, not by what stands there now: words both have said — the
// name of a page among them, it is what a router says — are no difference. Words one version never said are, as any text.
import { otherSide, SIDES, type Side } from "../types.js";
import type { SnapNode, Snapshot } from "./protocol.js";
import { endOf } from "./rework-words.js";
import type { DiffItem } from "./types.js";

/** Remembered of one document: the oldest go first. */
const MAX_HEARD = 1000;

const plain = (text: string, tail = "") => `${text.replace(/\s+/g, " ").trim()}\u0000${tail}`;
const wordsOf = (n: SnapNode) => plain(n.text, n.tail);
const SILENT = plain("");

export class Announced {
  private heard: Record<Side, Set<string>> = { base: new Set(), branch: new Set() };

  /** The version's new snapshot, or null: a new document, which has said nothing yet. */
  hear(side: Side, snapshot: Snapshot | null) {
    const heard = this.heard[side];
    if (!snapshot) return heard.clear();
    if (snapshot.title) heard.add(plain(snapshot.title));
    for (const n of snapshot.nodes) if (n.announces || n.tag === "h1") heard.add(wordsOf(n));
    for (const old of heard) {
      if (heard.size <= MAX_HEARD) break;
      heard.delete(old);
    }
  }

  /** The item is of such a region and of nothing but its words, and each version has said the other's too. */
  saidByBoth(item: DiffItem, nodes: Record<Side, readonly SnapNode[]>): boolean {
    if (item.changes.some((c) => c.field !== "text")) return false;
    const roots = (side: Side) =>
      (item.repeat?.[side] ?? [item[side]]).filter((i) => i !== undefined);
    if (SIDES.some((side) => roots(side).some((i) => !nodes[side][i]?.announces))) return false;
    const of = (side: Side) =>
      roots(side).flatMap((i) => nodes[side].slice(i, endOf({ n: nodes[side] }, i)));
    const said = { base: of("base"), branch: of("branch") };
    const all = [...said.base, ...said.branch];
    if (!all.every((n) => n.announces) || all.every((n) => wordsOf(n) === SILENT)) return false;
    return SIDES.every((side) =>
      said[side].every((n) => {
        const words = wordsOf(n);
        return words === SILENT || this.heard[otherSide(side)].has(words);
      }),
    );
  }
}
