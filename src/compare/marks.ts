// What each agent draws, from the diff ("mirror": every version marks what it has).
// base: removed (tinted red) and the old look of changed/moved/reworked elements.
// branch: added (tinted), the new look of changed elements, moved ones with a seam at the
// old place, reworked ones outlined with dots on the changed parts, repeats as small dots.

import type { NodePair } from "../data/analyze.js";
import type { ItemKind, Mark, MarkStyle, Seam, Snapshot } from "./protocol.js";
import type { DiffItem, PageDiff, SideMarks } from "./types.js";

const STYLE: Record<ItemKind, MarkStyle> = {
  removed: "tint",
  added: "tint",
  changed: "glow",
  moved: "glow",
  resized: "glow",
  shifted: "glow",
  reworked: "outline",
};

/** A line on branch where a moved element stood on base: next to its old neighbours. */
function seamFor(
  item: DiffItem,
  base: Snapshot,
  branch: Snapshot | null,
  b2r: Map<number, number>,
): Seam | null {
  const self = item.base !== undefined ? base.nodes[item.base] : undefined;
  if (!self) return null;
  const now = item.branch !== undefined ? branch?.nodes[item.branch] : undefined;
  // Along a line, up or down would not be so.
  const along = now && Math.abs(now.rect.y - self.rect.y) < 1 && now.rect.x !== self.rect.x;
  const arrow = along
    ? now.rect.x < self.rect.x
      ? "←"
      : "→"
    : now && now.rect.y < self.rect.y
      ? "↑"
      : "↓";
  const label = `${arrow} ${item.label} moved`;
  const siblings = base.nodes.filter((n) => n.parent === self.parent && n.i !== self.i);
  for (const n of siblings.filter((n) => n.i < self.i).reverse()) {
    const r = b2r.get(n.i);
    if (r !== undefined) return { after: r, kind: "moved", label };
  }
  for (const n of siblings.filter((n) => n.i > self.i)) {
    const r = b2r.get(n.i);
    if (r !== undefined) return { before: r, kind: "moved", label };
  }
  return null;
}

/**
 * What came into a reworked element or left it is filled with its colour; a part that changed in
 * place keeps its dot. No words over the fill — what it is, the item's card and
 * the lens's rows say.
 */
function fillChildren(it: DiffItem, add: (side: "base" | "branch", m: Mark) => void) {
  for (const c of it.children ?? []) {
    if (c.kind === "removed" && c.base !== undefined) {
      add("base", { i: c.base, kind: "removed", style: "fill" });
    } else if (c.kind === "added" && c.branch !== undefined) {
      add("branch", { i: c.branch, kind: "added", style: "fill" });
    } else if (c.branch !== undefined && c.branch !== it.branch) {
      add("branch", { i: c.branch, kind: c.kind, style: "dot" });
    }
  }
}

export function marksFor(
  diff: PageDiff,
  base: Snapshot | null,
  branch: Snapshot | null = null,
): { base: SideMarks; branch: SideMarks } {
  const out = {
    base: { marks: [] as Mark[], seams: [] as Seam[] },
    branch: { marks: [] as Mark[], seams: [] as Seam[] },
  };
  const b2r = new Map(diff.pairs);
  const add = (side: "base" | "branch", m: Mark) => out[side].marks.push(m);
  for (const it of diff.items) {
    if (it.repeat) {
      for (const i of it.repeat.base)
        add("base", { i, kind: it.kind, style: it.kind === "removed" ? "tint" : "dot" });
      for (const i of it.repeat.branch) add("branch", { i, kind: it.kind, style: "dot" });
      // A fold of reworked rows fills what came and left in each.
      fillChildren(it, add);
      for (const i of it.repeat.fills?.base ?? [])
        add("base", { i, kind: "removed", style: "fill" });
      for (const i of it.repeat.fills?.branch ?? [])
        add("branch", { i, kind: "added", style: "fill" });
      continue;
    }
    // Each version marks the element it has; removed exists only on base, added only on branch.
    const style = STYLE[it.kind];
    if (it.base !== undefined) add("base", { i: it.base, kind: it.kind, style });
    if (it.branch !== undefined) add("branch", { i: it.branch, kind: it.kind, style });
    if (it.kind === "moved" && base) {
      const seam = seamFor(it, base, branch, b2r);
      if (seam) out.branch.seams.push(seam);
    }
    fillChildren(it, add);
  }
  return out;
}

/** The nodes of an item in one version: itself, its parts, its repeats. */
export function nodesOf(item: DiffItem, side: "base" | "branch"): number[] {
  const own = item[side];
  return [
    ...(own === undefined ? [] : [own]),
    ...(item.repeat?.[side] ?? []),
    ...(item.children ?? []).flatMap((c) => nodesOf(c, side)),
  ];
}

/** The places a data root draws in one version: its headline and its other own elements (root), and its echo. */
export function dataNodes(
  at: { root: NodePair | null; own?: NodePair[]; echo: NodePair[] },
  side: "base" | "branch",
): Array<{ i: number; data: "root" | "echo" }> {
  const out: Array<{ i: number; data: "root" | "echo" }> = [];
  for (const [pairs, data] of [
    [[at.root, ...(at.own ?? [])], "root"],
    [at.echo, "echo"],
  ] as const)
    for (const pair of pairs) {
      const i = pair?.[side];
      if (i !== undefined) out.push({ i, data });
    }
  return out;
}

/**
 * A data root's marks in one version — its headline element and the others it draws itself
 * with the root's number and verdict, its echo with the root's number to follow («↳N»); an element
 * the diff already marks takes the data look instead.
 */
export function dataMarks(
  marks: Mark[],
  at: { root: NodePair | null; own?: NodePair[]; echo: NodePair[] },
  side: "base" | "branch",
  head: Pick<Mark, "n" | "verdict" | "question" | "agent">,
): void {
  const byNode = new Map(marks.map((m) => [m.i, m]));
  for (const { i, data } of dataNodes(at, side)) {
    const have = byNode.get(i);
    const mark: Mark = {
      i,
      kind: "changed",
      style: "outline",
      data,
      ...(data === "root" ? head : head.n === undefined ? {} : { effectOf: head.n }),
    };
    if (!have) {
      marks.push(mark);
      byNode.set(i, mark);
    } else if (have.data !== "root") Object.assign(have, mark);
  }
}
