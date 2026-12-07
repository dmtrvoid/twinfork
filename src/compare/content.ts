// What an item accepted whole stands on, as a hash: a page that is new on the branch or rewritten past matching, and a block only the branch has — an «added» item.
// Every element of it with what the diff compares of
// it, not where it is drawn or what the person typed in it (`state`). A time of day is a mark in the words
// (src/text/moments.ts): a time the agent moves inside an accepted block does not open it, a date does. Every
// generated id here (`maskIds`, the one classifier of src/text) — a seed or a save names its entities anew, and the
// other version shows no such page or block to keep an id by.
import { hash } from "../review/signature.js";
import { maskIds } from "../text/normalize.js";
import { mapTexts } from "./compared.js";
import type { SnapNode, Snapshot } from "./protocol.js";

const NO_IDS: ReadonlySet<string> = new Set();

/** One element of a whole: what the diff compares of it; `parent` is its parent's place in that whole. */
function facts(n: SnapNode, parent: number): unknown[] {
  const x = mapTexts(n, (t) => maskIds(t, NO_IDS));
  const attrs = Object.entries(x.attrs).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const { tag, role, testid, id, name, label, text, tail, classes } = x;
  return [parent, tag, role, testid, id, name, label, text, tail, attrs, classes];
}

const pages = new WeakMap<Snapshot, string>();

/** The page as it opens (`PageEntry.content`). */
export function pageContent(s: Snapshot): string {
  let content = pages.get(s);
  if (content === undefined) {
    content = hash(JSON.stringify(s.nodes.map((n) => facts(n, n.parent))));
    pages.set(s, content);
  }
  return content;
}

/**
 * The blocks rooted at `roots` (an added item, or each block of one folded ×N), the way the version draws them: the
 * subtree of each, its parents counted from its root — the same block elsewhere on the page is the same content.
 */
export function blockContent(nodes: readonly SnapNode[], roots: readonly number[]): string {
  const blocks = roots.map((r) => {
    // Preorder: a subtree is the run of nodes after its root whose parents are in it.
    const inside = new Set([r]);
    const out = [facts(nodes[r] as SnapNode, -1)];
    for (let i = r + 1; i < nodes.length; i++) {
      const n = nodes[i] as SnapNode;
      if (!inside.has(n.parent)) break;
      inside.add(i);
      out.push(facts(n, n.parent - r));
    }
    return out;
  });
  return hash(JSON.stringify(blocks));
}
