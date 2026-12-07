// Neighbours that changed places are the branch's doing (src/compare/diff.ts) — unless the network
// gave them that order, and then neither version did anything. Two things show that, each with evidence and not by the
// look of a list, since a sort the branch really changed must stay an item:
// - base itself answers the list in another order when asked once more (the noise by experience, src/backend/noise.ts),
//   and the two versions' answers are the same values in another order, at that place of noise;
// - a list appended as answers come: in each version every element says an answer of its own, they stand in the order
//   those answers came, and in the other version these came in another order.
// Read with the page's requests, so an item of order waits for them as a number does (`valueItems`, ./analyze.ts).
import type { Snapshot } from "../compare/protocol.js";
import type { DiffItem, PageDiff } from "../compare/types.js";
import { fieldPath, itemsPath } from "../http-shape/noise.js";
import type { Version } from "./analyze.js";
import { isObject, isScalar } from "./json.js";
import { pairFacts, type RequestPair } from "./requests.js";
import type { Json, RequestFact } from "./types.js";
import { sameValue } from "./values.js";

type Placed = DiffItem & { base: number; branch: number };

/** The moved items whose element stayed in its parent: its place among its neighbours is what changed. */
export function movedAmongNeighbours(diff: PageDiff, base: Snapshot, branch: Snapshot): Placed[] {
  const moved = diff.items.filter(
    (i): i is Placed => i.kind === "moved" && i.base !== undefined && i.branch !== undefined,
  );
  if (!moved.length) return [];
  const pairs = new Map(diff.pairs);
  return moved.filter((i) => {
    const parent = base.nodes[i.base]?.parent ?? -1;
    return parent >= 0 && pairs.get(parent) === branch.nodes[i.branch]?.parent;
  });
}

/** The scalars of a value at a place of noise («items[]», «rows[].name»), in the order of the answer. */
function valuesAt(value: Json | undefined, place: string): string[] {
  const out: string[] = [];
  const walk = (v: Json, path: string) => {
    if (isScalar(v)) {
      if (path === place) out.push(String(v));
    } else if (Array.isArray(v)) for (const x of v) walk(x, itemsPath(path));
    else if (isObject(v)) for (const [k, x] of Object.entries(v)) walk(x, fieldPath(path, k));
  };
  if (value !== undefined) walk(value, "");
  return out;
}

/** The words of the lists base answers in another order itself and these two answers have in another order. */
function shuffledWords(pair: RequestPair): string[] {
  const noise = [...(pair.base.noise ?? []), ...(pair.branch.noise ?? [])];
  return [...new Set(noise.map((p) => p.place))].flatMap((place) => {
    const a = valuesAt(pair.base.value, place);
    const b = valuesAt(pair.branch.value, place);
    return !sameValue(a, b) && sameValue([...a].sort(), [...b].sort()) ? a : [];
  });
}

/** The texts of an element and of what is inside it. */
function textsIn(s: Snapshot, i: number): string[] {
  const out: string[] = [];
  // Preorder: a node's descendants follow it, the first node outside it has a parent before it.
  for (let k = i; k < s.nodes.length; k++) {
    const n = s.nodes[k];
    if (!n || (k > i && n.parent < i)) break;
    if (n.text) out.push(n.text);
  }
  return out;
}

/** One answer as an element can say it: when it came, and its words. */
interface Said {
  seq: number;
  words: string[];
}

const wordsOf = (v: Json | undefined): string[] => {
  if (v === undefined || v === null) return [];
  if (isScalar(v)) return typeof v === "string" && v ? [v] : [];
  return (Array.isArray(v) ? v : Object.values(v)).flatMap(wordsOf);
};

/**
 * The answers of a version in the order they came, one per what they said: the newest asking of the same is the one a
 * page shows (StrictMode asks twice, and drops the first).
 */
function answersOf(requests: RequestFact[]): Said[] {
  const newest = new Map<string, RequestFact>();
  for (const r of requests) {
    if (r.seq === undefined || r.value === undefined) continue;
    const k = JSON.stringify(r.value);
    const have = newest.get(k);
    if (!have || have.t0 <= r.t0) newest.set(k, r);
  }
  return [...newest.values()]
    .map((r) => ({ seq: r.seq as number, words: wordsOf(r.value) }))
    .sort((p, q) => p.seq - q.seq);
}

/** A text says a value: as whole words, not as a piece of another word. */
function says(text: string, value: string): boolean {
  const at = text.indexOf(value);
  if (at < 0) return false;
  const edge = (c: string | undefined) => c === undefined || !/[\p{L}\p{N}]/u.test(c);
  return edge(text[at - 1]) && edge(text[at + value.length]);
}

/** When the one answer the element says came; undefined — it says none, or several. */
function cameAt(s: Snapshot, i: number, answers: Said[]): number | undefined {
  const texts = textsIn(s, i);
  const hits = answers.filter((a) => a.words.some((w) => texts.some((t) => says(t, w))));
  return hits.length === 1 ? hits[0]?.seq : undefined;
}

/** Every element of `at` says an answer of its own, and they stand in the order those answers came. */
function asTheyCame(s: Snapshot, at: readonly number[], answers: Said[]): boolean {
  if (answers.length < 2) return false;
  let last = -1;
  for (const i of [...at].sort((p, q) => p - q)) {
    const seq = cameAt(s, i, answers);
    if (seq === undefined || seq <= last) return false;
    last = seq;
  }
  return true;
}

/** The children of `parent`. */
const childrenOf = (s: Snapshot, parent: number) =>
  s.nodes.filter((n) => n.parent === parent).map((n) => n.i);

/**
 * The items of `diff` that say a place among neighbours the network gave, by id: no item of the list, nothing either
 * version did. Empty on nearly every page, and then without reading a request.
 */
export function orderOfNetwork(
  diff: PageDiff,
  base: Version,
  branch: Version,
  page: string,
): Set<string> {
  const items = movedAmongNeighbours(diff, base.snapshot, branch.snapshot);
  if (!items.length) return new Set();
  const { requests: ra, actions: aa } = base.facts;
  const { requests: rb, actions: ab } = branch.facts;
  const shuffled = new Set(
    pairFacts(ra, rb, page, { base: aa, branch: ab }).flatMap(shuffledWords),
  );
  const answers = { base: answersOf(ra), branch: answersOf(rb) };
  const fromNetwork = (it: Placed) => {
    const moved = it.repeat?.base ?? [it.base];
    if (moved.every((a) => textsIn(base.snapshot, a).some((t) => shuffled.has(t)))) return true;
    // One parent: answers that come one by one are appended to one list.
    const parent = base.snapshot.nodes[it.base]?.parent ?? -1;
    const other = branch.snapshot.nodes[it.branch]?.parent ?? -1;
    return (
      moved.every((a) => base.snapshot.nodes[a]?.parent === parent) &&
      asTheyCame(base.snapshot, childrenOf(base.snapshot, parent), answers.base) &&
      asTheyCame(branch.snapshot, childrenOf(branch.snapshot, other), answers.branch)
    );
  };
  return new Set(items.filter(fromNetwork).map((i) => i.id));
}
