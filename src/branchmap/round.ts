// The branch map's side of the «Round N» tab — the round's diff as the «code touched» rule reads it, and each
// review item's code as the map knows it (its component, its root, its texts, the files credited to it). The rule itself
// is pure (round/touched.ts).
import type { Entry } from "../compare/list.js";
import { isElement } from "../compare/list.js";
import type { RoundFile, TouchItem } from "../round/touched.js";
import { servedFile } from "../text/folders.js";
import type { DiffFile } from "./diff.js";
import { filesOfEntries, textsOf } from "./link.js";
import type { BranchMap } from "./types.js";

/** A file of the round's diff as the rule reads it: its hunks, and its added and removed lines' words. */
export const roundFileOf = (f: DiffFile): RoundFile => ({
  path: f.path,
  hunks: f.hunks,
  lines: [...(f.addedLines ?? []), ...(f.removedLines ?? [])].map((l) => l.text),
});

/**
 * The items of the review the rule judges: elements, data, the API's — not a file of the branch (its accept stands on its
 * changed lines and comes off by itself), a schema change or a test (no code of a page under them), a line of state.
 */
export function touchItemsOf(map: BranchMap, entries: readonly Entry[]): TouchItem[] {
  const credited = filesOfEntries(map);
  return entries.flatMap((e) => {
    if (e.kind === "uncompared" || e.kind === "schema" || e.kind === "test") return [];
    const code = isElement(e) ? e.code : undefined;
    const drew = code ? servedFile(map.files, code.file) : undefined;
    const roots =
      e.kind === "data"
        ? [e.root.code, ...e.root.chain.map((l) => l.code)].flatMap((c) => (c ? [c] : []))
        : [];
    return [
      {
        uid: e.uid,
        ...(code && drew ? { component: { file: drew.path, name: code.name } } : {}),
        ...(roots.length ? { roots } : {}),
        texts: textsOf(e),
        files: credited.get(e.uid) ?? [],
      },
    ];
  });
}
