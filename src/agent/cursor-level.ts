// How sure the ghost cursor is about the element under the real one, decided by the cursor map
// the portal sends for a snapshot. Pure: nodes and sets in, a verdict out.
import type { CursorLevel, SnapNode } from "../compare/protocol.js";

/** What the portal's cursor map says about a snapshot's nodes. */
export interface CursorMap {
  /** Nodes that have a pair in the other version. */
  paired: ReadonlySet<number>;
  /** Roots of blocks that exist only in this version. */
  only: ReadonlySet<number>;
}

/**
 * Walks from node `i` up through its ancestors to the first one the map knows: "exact" when it
 * is `i` itself and paired, "approx" when it is an ancestor that is, "absent" when it is the
 * root of a block only this version has (at any distance). `null` when nothing up the chain is
 * known.
 */
export function levelOf(
  nodes: readonly SnapNode[],
  map: CursorMap,
  i: number,
): { level: CursorLevel; target: number } | null {
  for (let k = i; k >= 0; k = nodes[k]?.parent ?? -1) {
    if (map.only.has(k)) return { level: "absent", target: k };
    if (map.paired.has(k)) return { level: k === i ? "exact" : "approx", target: k };
  }
  return null;
}
