// A data file the branch changed is a
// Root cause of its own — the items of the page whose elements the branch's probe saw move with the file (src/compare/data-look.ts)
// go under it as its echo («follows»), the way the data roots hold theirs (CompareList.putData). What moved and by which top-level
// key the probe found; this leaf only makes the root of it for the state on screen. A pure leaf.
import type { DataDeps } from "../compare/data-look.js";
import type { DiffItem, PageDiff } from "../compare/types.js";
import type { Found } from "./analyze.js";
import type { NodePair } from "./echo.js";
import type { DataRoot, EchoRef, LegFacts } from "./types.js";

/** The key of a data file's root: stable across visits and rounds, as a place in the code is. */
export const fileRootKey = (path: string): string => `file␟${path}`;

const name = (path: string): string => path.split("/").pop() ?? path;

/** The element of an item in each version, row by row for a repeated one. */
function pairsOf(it: DiffItem): NodePair[] {
  const rows = it.repeat?.branch ?? (it.branch === undefined ? [] : [it.branch]);
  const base = it.repeat?.base ?? (it.base === undefined ? [] : [it.base]);
  return rows.map((branch, k) => ({ branch, ...(base[k] === undefined ? {} : { base: base[k] }) }));
}

/** What the item shows in each version, in short: its first change, or its line. */
function shownOf(it: DiffItem) {
  const c = it.changes[0];
  return { what: it.label, base: c?.before ?? "", branch: c?.after ?? it.detail };
}

const UNSEEN: LegFacts = { state: "unknown", facts: [] };

/**
 * The root of the data files the probe moved, for the state on screen: the items of `diff` (none `others` hold) whose
 * element in the branch moved with the file. `keysOf` names an element as the list's entries do («side␟anchor key»). None — the
 * probe found nothing here, or nothing of it is an item.
 */
export function fileFound(
  deps: DataDeps | undefined,
  page: string,
  diff: PageDiff,
  keysOf: (at: NodePair) => string[],
  others: readonly Found[],
): Found[] {
  const path = deps?.files[0];
  if (!deps || !path || deps.elements.size === 0) return [];
  // An item another root holds stays with it: that root explains it already.
  const taken = new Set(others.flatMap((f) => f.items));
  const byKey = new Map<string, number>();
  const items: Array<{ it: DiffItem; at: NodePair[] }> = [];
  for (const it of diff.items) {
    if (taken.has(it.id) || it.kind === "removed") continue;
    const at = pairsOf(it);
    const moved = at.flatMap((p) =>
      keysOf({ branch: p.branch }).filter((k) => deps.elements.has(k)),
    );
    if (!moved.length) continue;
    items.push({ it, at });
    for (const key of new Set(moved.flatMap((k) => deps.elements.get(k) ?? [])))
      byKey.set(key, (byKey.get(key) ?? 0) + 1);
  }
  if (!items.length) return [];
  const echo: EchoRef[] = items.map(({ it, at }) => ({
    page,
    label: it.label,
    value: shownOf(it),
    keys: at.flatMap(keysOf),
  }));
  const files = deps.files.map(name).join(", ");
  const root: DataRoot = {
    key: fileRootKey(path),
    verdict: "file",
    leg: "screen",
    // No request and no answer is about it: the file reached the page through the code that reads it.
    path: { request: UNSEEN, response: UNSEEN, screen: { state: "differs", facts: [] } },
    sentence: `${items.length} ${items.length === 1 ? "value" : "values"} on this page move with ${files}: Twinfork swapped the file in the branch and these elements moved with it`,
    label: files,
    values: [],
    code: { file: path, line: 1 },
    chain: [],
    echo,
    file: { paths: deps.files, keys: Object.fromEntries(byKey) },
  };
  return [
    {
      root,
      at: null,
      ownAt: [],
      echoAt: items.map(({ at }) => at),
      items: items.map(({ it }) => it.id),
    },
  ];
}
