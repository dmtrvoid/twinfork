// How a page drew what its document reports (`HowDrawn`, src/branchmap/types.ts). «Drawn, and nothing differs» is a proof only
// of what both versions have: an element with nothing of it in base — a row the branch added, a screen only the branch
// reaches — was drawn, and compared with nothing. Read off the diff of the snapshots on hand and the React facts of the same
// snapshot. Pure.
import type { HowDrawn } from "../branchmap/types.js";
import { type FrontFacts, MAX_PLACE_NODES } from "../data/types.js";
import type { Side } from "../types.js";
import type { DrawnComponent, DrawnElement, SnapNode } from "./protocol.js";
import type { PageDiff } from "./types.js";

export interface DrawnReport {
  components: readonly DrawnComponent[];
  elements: readonly DrawnElement[];
}

/** What is known of the screen the report is read on. */
export interface DrawnOn {
  side: Side;
  diff: PageDiff;
  /** The version's snapshot and what its page said of the code behind it; null — not come, or of another snapshot. */
  nodes: readonly SnapNode[];
  front: Pick<FrontFacts, "seq" | "comps" | "owner" | "places"> | null;
  /** The person went on from something the branch added: base is not where the branch is. */
  beyond: boolean;
}

/** Of a block on two different screens, the share of it paired by chance at most. */
const BY_CHANCE = 0.5;

export function howDrawn(report: DrawnReport, on: DrawnOn): Array<{ how: HowDrawn } & DrawnReport> {
  const { side, diff, nodes, front, beyond } = on;
  const apart = diff.state === "rewritten";
  // Nothing is told of the element itself: the screen says it for all it drew. A page base has not is the branch's own.
  const own = (apart && beyond) || diff.state === "new-page";
  const screen: HowDrawn =
    diff.state === "normal" ? "kept" : own && side === "branch" ? "alone" : "passing";
  const known = front && front.seq === diff.seq[side] && (apart || diff.state === "normal");
  const block = known ? blocks(nodes, diff, side) : null;

  const of = (tops: readonly number[]): HowDrawn => {
    if (!block || !tops.length) return screen;
    // Not every drawing is told: of one that base has too nothing would say.
    if (!apart && tops.length >= MAX_PLACE_NODES && tops.every((t) => !block(t).paired))
      return "passing";
    const drawn = tops.map(block);
    if (apart)
      return screen === "alone" && drawn.every((b) => b.paired > BY_CHANCE) ? "passing" : screen;
    if (drawn.some((b) => b.paired > 0 || !b.said)) return "kept";
    // Base has nothing of it; what the branch has nothing of left it.
    return side === "branch" ? "alone" : "passing";
  };
  const elementTops = new Map(
    (known && front.places ? front.places : []).map((p) => [placeKey(p), p.nodes] as const),
  );
  const tops = known ? componentTops(front, nodes) : null;

  const out = new Map<HowDrawn, { components: DrawnComponent[]; elements: DrawnElement[] }>();
  const at = (how: HowDrawn) => {
    const had = out.get(how) ?? { components: [], elements: [] };
    out.set(how, had);
    return had;
  };
  for (const c of report.components) at(of(tops?.(c) ?? [])).components.push(c);
  for (const e of report.elements) at(of(elementTops.get(placeKey(e)) ?? [])).elements.push(e);
  // A page that drew nothing of the app says so.
  if (!out.size) at(screen);
  return [...out].map(([how, r]) => ({ how, ...r }));
}

const placeKey = (p: DrawnElement): string => `${p.file}:${p.line}:${p.column ?? ""}`;

/** A block by its top node: the share of it the other version has too, and whether anything in it is told to a person. */
function blocks(nodes: readonly SnapNode[], diff: PageDiff, side: Side) {
  const paired = new Set(diff.pairs.map(([a, b]) => (side === "base" ? a : b)));
  const kids = new Map<number, number[]>();
  nodes.forEach((n, i) => {
    const of = kids.get(n.parent) ?? [];
    if (!of.length) kids.set(n.parent, of);
    of.push(i);
  });
  const known = new Map<number, { paired: number; said: boolean }>();
  return (top: number) => {
    const had = known.get(top);
    if (had) return had;
    const under = [top];
    for (let k = 0; k < under.length; k++) under.push(...(kids.get(under[k] as number) ?? []));
    const told = {
      paired: under.filter((i) => paired.has(i)).length / under.length,
      said: under.some((i) => nodes[i]?.meaningful),
    };
    known.set(top, told);
    return told;
  };
}

/** Where each drawing of a component begins on the page: the first node it, or a component inside it, owns. */
function componentTops(
  front: Pick<FrontFacts, "comps" | "owner">,
  nodes: readonly SnapNode[],
): (c: DrawnComponent) => number[] {
  const { comps, owner } = front;
  const first = new Map<number, number>();
  owner.forEach((c, i) => {
    if (!nodes[i]?.visible) return;
    for (let at = c, steps = 0; at >= 0 && steps <= comps.length; steps++) {
      if (first.has(at)) break;
      first.set(at, i);
      at = comps[at]?.parent ?? -1;
    }
  });
  return ({ file, name, line }) =>
    comps.flatMap((c, i) => {
      const node = first.get(i);
      const there = file ? c.src?.file === file : !c.src?.file.startsWith("/");
      const same = c.name === name && there && (line === undefined || c.src?.line === line);
      return same && node !== undefined ? [node] : [];
    });
}
