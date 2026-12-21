// Where the page on screen shows an edit base has nothing to set beside (`EditSubject.alone`): the elements the edit's lines
// draw on the branch, and nothing else of the page. The rows it stands in, the frame on the site and «Shown here» are read off
// them. Pure: the session gives the snapshot and its React facts.
import type { FrontFacts } from "../data/types.js";
import { isEdit } from "../review/subject.js";
import type { ReviewItem } from "../review/types.js";
import type { SnapNode } from "./protocol.js";

/** An edit's uid → the nodes of the branch's snapshot that show it, none inside another. */
export type Alone = Readonly<Record<string, readonly number[]>>;

export const NOT_ALONE: Alone = {};

export function aloneOn(
  edits: readonly ReviewItem[],
  front: Pick<FrontFacts, "places">,
  nodes: readonly SnapNode[],
  /** The repository's path of a file as the page names it. */
  fileOf: (served: string) => string | undefined,
): Alone {
  const out: Record<string, number[]> = {};
  const files = new Map<string, string | undefined>();
  const pathOf = (served: string) => {
    if (!files.has(served)) files.set(served, fileOf(served));
    return files.get(served);
  };
  for (const { id, subject } of edits) {
    if (!isEdit(subject) || !subject.alone?.length || subject.shown.length) continue;
    const { alone } = subject;
    const on = new Set(
      (front.places ?? []).flatMap((p) => {
        const file = pathOf(p.file);
        return alone.some((l) => l.file === file && l.from <= p.line && p.line <= l.to)
          ? p.nodes
          : [];
      }),
    );
    const tops = [...on].filter((i) => !within(nodes, i, on)).sort((a, b) => a - b);
    if (tops.length) out[id] = tops;
  }
  return Object.keys(out).length ? out : NOT_ALONE;
}

/** The node stands inside another of these. */
function within(nodes: readonly SnapNode[], i: number, of: ReadonlySet<number>): boolean {
  for (let p = nodes[i]?.parent ?? -1; p >= 0; p = nodes[p]?.parent ?? -1)
    if (of.has(p)) return true;
  return false;
}
