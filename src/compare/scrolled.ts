// A box of the page that stands scrolled to different places in the two versions: a menu one version alone moves to its open row. The
// list compares where an element stands in its parent with the parent's scroll taken out, so it says nothing of this; the person sees
// other rows. Asked only of a change whose code nothing else on the page was made by. Pure.
import { SCROLLED_APART_PX } from "../text/rules.js";
import type { Anchor } from "./anchor.js";
import { inside } from "./differs-there.js";
import type { SnapNode } from "./protocol.js";

/** `ByCode.entry` of such a box: it is no item of the list, and is found by its anchor. */
export const SCROLLED = "scrolled";

export interface Scrolled {
  base: readonly SnapNode[];
  branch: readonly SnapNode[];
  /** Base's node the comparison pairs the branch's with; null — none. */
  mate: (branch: number) => number | null;
  /** The changed file whose component draws the branch's node; undefined — none does. */
  drawnBy: (branch: number) => string | undefined;
}

const seen = (n: SnapNode | undefined): n is SnapNode =>
  !!n?.visible && n.rect.w > 0 && n.rect.h > 0;

/** How far the box of `child`'s parent is scrolled: where the child is seen against where it stands. */
function scrollBy(child: SnapNode, nodes: readonly SnapNode[]) {
  const box = nodes[child.parent];
  if (!seen(box) || !child.place) return null;
  return {
    x: child.place.x - (child.rect.x - box.rect.x),
    y: child.place.y - (child.rect.y - box.rect.y),
  };
}

/** A box scrolled differently, by its node in each version; `sure` — no other change's file draws it. */
export interface ScrolledBox {
  base: number;
  branch: number;
  sure: boolean;
}

/**
 * The boxes that are scrolled differently, down the page, where a file of the change (`own`) draws the box or what stands right in it:
 * a page's frame is scrolled by all that is on the page. `others` — the files of the other changes.
 */
export function scrolledApart(
  { base, branch, mate, drawnBy }: Scrolled,
  own: ReadonlySet<string>,
  others: ReadonlySet<string>,
): ScrolledBox[] {
  const apart = new Map<number, ScrolledBox>();
  for (const child of branch) {
    if (!child.place || apart.has(child.parent)) continue;
    const files = [drawnBy(child.parent), drawnBy(child.i)].filter((f) => f !== undefined);
    if (!files.some((f) => own.has(f))) continue;
    const twin = base[mate(child.i) ?? -1];
    // Moved to another box, a child says nothing of how this one is scrolled.
    if (!twin || twin.parent !== mate(child.parent)) continue;
    const [here, there] = [scrollBy(child, branch), scrollBy(twin, base)];
    if (!here || !there) continue;
    if (Math.max(Math.abs(here.x - there.x), Math.abs(here.y - there.y)) >= SCROLLED_APART_PX)
      apart.set(child.parent, {
        base: twin.parent,
        branch: child.parent,
        sure: !files.some((f) => others.has(f)),
      });
  }
  const at = (i: number) => branch[i]?.rect ?? { x: 0, y: 0 };
  return [...apart.values()].sort(
    (a, b) => at(a.branch).y - at(b.branch).y || at(a.branch).x - at(b.branch).x,
  );
}

const plain = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/** Something in the box answers to the words a change is told by: an element of that role whose words hold them. */
export function holdsWords(box: number, nodes: readonly SnapNode[], look: Anchor): boolean {
  const words = plain(look.text ?? "");
  if (!words) return false;
  return nodes.some(
    (n) =>
      (!look.role || n.role === look.role) &&
      plain(`${n.label} ${n.text}`).includes(words) &&
      inside(n.i, box, nodes),
  );
}
