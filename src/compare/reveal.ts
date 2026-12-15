// The way to a change in hidden content: an element hidden on the page (a closed tab, a popover,
// a dialog, a closed <details>) is opened by clicks on what opens it — `SnapNode.opener`, found by the agent
// (src/agent/opener.ts); an opener hidden itself has its own. Pure: the chain, its steps and its words.

import { clip } from "../text/labels.js";
import { anchorName, anchorOf, wordsOf } from "./anchor.js";
import type { SnapNode } from "./protocol.js";
import type { TrailStep } from "./steps.js";

/** Openers in a row at most: a tab in a menu in a dialog is three. */
const MAX_CHAIN = 4;

/**
 * What opens node `i`, outermost first: click them in order and it shows. Null — `i` is visible (nothing to open);
 * [] — hidden, and nothing known opens it.
 */
export function revealPath(nodes: readonly SnapNode[], i: number): number[] | null {
  const n = nodes[i];
  if (!n || n.visible) return null;
  const path: number[] = [];
  for (let k = n.opener; k !== undefined && path.length < MAX_CHAIN; ) {
    if (path.includes(k) || k === i) break;
    path.unshift(k);
    const o = nodes[k];
    if (!o || o.visible) break;
    k = o.opener;
  }
  // The outermost opener must be on the page to be clicked: else nothing known opens it.
  const first = path[0] === undefined ? undefined : nodes[path[0]];
  return first?.visible ? path : [];
}

/** The clicks of a way, each on its opener as the snapshot names it. */
export function revealSteps(nodes: SnapNode[], path: readonly number[]): TrailStep[] {
  return path.map((k) => ({ step: { type: "click", target: anchorOf(nodes, k) }, urlAfter: "" }));
}

/** One opener in words, as the person reads it on the page: «tab “Privacy”», «“SQL {}”» (its anchor may hold only an id). */
function openerWords(nodes: SnapNode[], k: number): string {
  const n = nodes[k];
  const said = n ? wordsOf(n) : null;
  const name = said ? `“${clip(said)}”` : anchorName(anchorOf(nodes, k));
  return n?.role === "tab" ? `tab ${name}` : name;
}

/** The way in words, as the item's chip says it: «tab “Privacy”», «“More” → “Delete”». */
export function revealWords(nodes: SnapNode[], path: readonly number[]): string {
  return path.map((k) => openerWords(nodes, k)).join(" → ");
}
