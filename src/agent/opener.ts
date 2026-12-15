// What opens an element hidden on the page (a change in hidden content): a closed tab's panel, a
// popover, a dialog, a closed <details>, a collapsed panel are in the DOM of a server page from the start, and the
// comparison finds a change in them before anyone opens them. The element of the page that shows it is the way to it:
// the tab whose `aria-controls` names the panel, the button with `popovertarget` or `commandfor`, the `summary` of the
// `<details>`, the tab a panel is `aria-labelledby`. The snapshot keeps its index (`SnapNode.opener`); the screen plays a
// click on it as the item's way (src/compare/reveal.ts).
// The page's markup must not change what is read of it (own-dom.ts): a form whose control is named «parentElement» or
// «querySelector» shadows those properties; every element is read through the prototypes, the document directly.
import {
  attr,
  checkVisibilityOf,
  hasAttr,
  holds,
  idOf,
  parentOf,
  queryIn,
  tagOf,
} from "./own-dom.js";

/** Attributes by which an element names what it opens, by id. */
const OPENS = ["aria-controls", "popovertarget", "commandfor"] as const;

const hidden = (el: Element): boolean => checkVisibilityOf(el) === false;
/** A closed <details> shows its summary: it is on the page, what it holds is not. */
const closedDetails = (el: Element): boolean => tagOf(el) === "DETAILS" && !hasAttr(el, "open");

/** The element that opens the hidden `container` (itself an ancestor of a hidden node, or that node); null — none known. */
function openerOfContainer(container: Element): Element | null {
  if (closedDetails(container)) {
    return queryIn(container, ":scope > summary");
  }
  const id = idOf(container);
  if (id) {
    const q = CSS.escape(id);
    const by = document.querySelector(
      OPENS.map((a) => (a === "aria-controls" ? `[${a}~="${q}"]` : `[${a}="${q}"]`)).join(","),
    );
    if (by && by !== container && !holds(container, by)) return by;
  }
  // A tab panel names its tab (`aria-labelledby`) where the tab does not name the panel.
  if (attr(container, "role") === "tabpanel") {
    const label = attr(container, "aria-labelledby")?.split(/\s+/)[0];
    const tab = label ? document.getElementById(label) : null;
    if (tab && attr(tab, "role") === "tab") return tab;
  }
  return null;
}

/**
 * For each hidden element of the snapshot (`visible` false at `i`), the index of the element that opens the nearest hidden
 * container holding it — itself, or an ancestor. The opener may be hidden too (a tab inside a closed menu): its own
 * `opener` is the step before. Nodes the snapshot did not take are no opener. One container is looked up once.
 */
export function openersOf(
  refs: readonly Element[],
  visible: (i: number) => boolean,
): Map<number, number> {
  const index = new Map<Element, number>(refs.map((el, i) => [el, i]));
  const known = new Map<Element, number | null>();
  const out = new Map<number, number>();
  refs.forEach((el, i) => {
    if (visible(i)) return;
    for (let a: Element | null = el; a && a !== document.body; a = parentOf(a)) {
      if (known.has(a)) {
        const k = known.get(a);
        if (k !== null && k !== undefined) out.set(i, k);
        if (k !== null) return;
        continue;
      }
      // Only a container that is hidden itself (or a closed <details>) is the thing to open; a visible ancestor is passed.
      const by = hidden(a) || closedDetails(a) ? openerOfContainer(a) : null;
      const k = by ? (index.get(by) ?? null) : null;
      known.set(a, k);
      if (k !== null && k !== i) {
        out.set(i, k);
        return;
      }
    }
  });
  return out;
}
