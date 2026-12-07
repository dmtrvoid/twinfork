// The one id of an imported task: what its review item, its `feedback.md` heading and its reply command
// are known by. The separator is the one the review ids already use (U+241F), so the id never collides
// with a path or a selector inside the parts. A leaf: nothing is imported.
import type { ImportedTask } from "./types.js";

const SEP = "␟";

/** `task␟<source>␟<sourceId>` — stable across re-imports of the same remark. */
export function taskUid(t: Pick<ImportedTask, "source" | "sourceId">): string {
  return `task${SEP}${t.source}${SEP}${t.sourceId}`;
}
