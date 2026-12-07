// Which elements of the branch read a
// data file the branch changed. The branch is opened once more out of sight on its probe port, walked to the state on screen and
// snapped, once per way the file's values move (src/data/perturb.ts): `same` (the file as it is), `rotate`, `shrink`, and a
// move of each top-level key alone. An element of the page on screen that differs from its probe under `rotate` or `shrink` and
// not under `same` moves with the file: it depends on it. Under `same` it may differ too — a clock, a random value, an animation:
// that is noise of the page, never the file's. Which top-level keys move it — the keys whose move alone moves it.
// A leaf: snapshots in, element keys out; no DOM, no timers. On a real project
// the method found 27 of 82 items depending on one data file, where `same` gave none.
import type { SwapVariant } from "../data/perturb.js";

import { AnchorIndex, anchorKey, effectKey } from "./anchor.js";
import { diffSnapshots } from "./diff.js";
import type { SnapNode, Snapshot } from "./protocol.js";
import type { DiffItem } from "./types.js";

/** The moves of one top-level key alone (both ways: a key's move one way may leave an element as it was). */
export const keyVariants = (key: string): SwapVariant[] => [
  { kind: "key", key, move: "rotate" },
  { kind: "key", key, move: "shrink" },
];

/** The nodes of the page on screen (the diff's «base» side) an item of a probe says differ there. */
function nodesOf(it: DiffItem): number[] {
  if (it.kind === "added") return [];
  return it.repeat?.base ?? (it.base === undefined ? [] : [it.base]);
}

/** Where a node stands in its tree: the tag and the place among same-tag siblings, from the root down. */
function placesOf(nodes: readonly SnapNode[]): string[] {
  const out: string[] = [];
  const seen = new Map<string, number>();
  for (const n of nodes) {
    const up = n.parent < 0 ? "" : (out[n.parent] ?? "?");
    const slot = `${up}/${n.tag}`;
    const k = seen.get(slot) ?? 0;
    seen.set(slot, k + 1);
    out.push(`${slot}:${k}`);
  }
  return out;
}

/**
 * What an element shows of itself (`SnapNode`'s own fields): a value the file gives changes one of these — its place and size follow,
 * not compared (so not `printNode` of compared.ts, which prints them coarsely); a field added to `SnapNode` that a value can change
 * belongs here.
 */
const shown = (n: SnapNode): string =>
  JSON.stringify([n.text, n.tail ?? "", n.attrs, n.classes, n.visible, n.state ?? {}]);

/**
 * The nodes of `normal` the probe shows otherwise at the same place. The page is the same code with other values: values that
 * go round among siblings put the same texts at other places, and a diff that pairs elements by their text sees them as they
 * were (chapter 31: the form's labels). At its place each one shows another text.
 */
function movedInPlace(normal: Snapshot, probe: Snapshot): number[] {
  const places = placesOf(probe.nodes);
  const there = new Map(probe.nodes.map((n, i) => [places[i] as string, n]));
  const out: number[] = [];
  placesOf(normal.nodes).forEach((place, i) => {
    const was = normal.nodes[i] as SnapNode;
    const now = there.get(place);
    if (!now || shown(now) !== shown(was)) out.push(i);
  });
  return out;
}

/** «branch␟anchor key» of each element of `normal` that a probe snapshot shows otherwise — as a list entry's `keys` say it. */
export function movedKeys(normal: Snapshot, probe: Snapshot): Set<string> {
  const nodes = new Set([
    ...diffSnapshots(normal, probe).items.flatMap(nodesOf),
    ...movedInPlace(normal, probe),
  ]);
  // One index for the page: a node in place may be every node of it.
  const index = new AnchorIndex(normal.nodes);
  return new Set([...nodes].map((node) => effectKey("branch", anchorKey(index.anchorOf(node)))));
}

/** What one state's probe found: the elements that move with the file, and the top-level keys that move each. */
export interface DataDeps {
  /** The data files the probe moved (repository paths). */
  files: string[];
  /** «branch␟anchor key» of each element that depends, with the top-level keys whose move alone moves it ([] — not told). */
  elements: Map<string, string[]>;
  /** Elements that differ under `same`: noise of the page, judged by nothing here. */
  noise: Set<string>;
}

/** The elements of `normal` that move with the file, from its `same`, `rotate` and `shrink` probes. */
export function dependents(
  files: string[],
  normal: Snapshot,
  probes: { same: Snapshot; rotate: Snapshot; shrink: Snapshot },
): DataDeps {
  const noise = movedKeys(normal, probes.same);
  const elements = new Map<string, string[]>();
  for (const probe of [probes.rotate, probes.shrink])
    for (const k of movedKeys(normal, probe)) if (!noise.has(k)) elements.set(k, []);
  return { files, elements, noise };
}

/** `deps` with the keys each element moves with, from the probes of one key alone (both moves of that key). */
export function withKeys(
  deps: DataDeps,
  normal: Snapshot,
  byKey: Map<string, Snapshot[]>,
): DataDeps {
  const elements = new Map([...deps.elements].map(([k]) => [k, [] as string[]]));
  for (const [key, probes] of byKey) {
    const moved = new Set(probes.flatMap((p) => [...movedKeys(normal, p)]));
    for (const [el, keys] of elements) if (moved.has(el) && !deps.noise.has(el)) keys.push(key);
  }
  return { ...deps, elements };
}
