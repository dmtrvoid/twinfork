// Where the person stands on a branch told as changes: which are accepted, which wait for the agent, which are still theirs to
// decide, and what of the diff is in none. The one reading for the readiness (so the head, the list of reviews, `twinfork
// status`, the merge and `feedback.md`) and for the rows of the panel. Pure.
import { spanOf } from "../reasons/span.js";
import type { ReasonsFile } from "../reasons/types.js";
import {
  acceptedChanges,
  changesOf,
  followed,
  notesByChange,
  type Told,
  type ToldChange,
} from "./changes.js";
import { range } from "./note-about.js";
import { holdingNotes, saidOf } from "./notes.js";
import type { ReviewFile, ToldRow, ToldStanding } from "./types.js";

export type Stand = "accepted" | "commented" | "open";

/**
 * How one change stands: `parts` — the keys of its parts. A comment on it, or on each part not accepted, that waits for the agent
 * leaves the person nothing to do on it. Parts accepted one by one do not make it accepted: the last of them brings its own key
 * (`partKeys`); without that key its own code is another since.
 */
export function standOf(
  { key, parts }: { key: string; parts: readonly string[] },
  accepted: ReadonlySet<string>,
  commented: ReadonlySet<string>,
): Stand {
  if (accepted.has(key)) return "accepted";
  if (commented.has(key)) return "commented";
  const settled = parts.every((k) => accepted.has(k) || commented.has(k));
  return settled && parts.some((k) => commented.has(k)) ? "commented" : "open";
}

/** The pieces of the diff no change names. */
export function untoldOf(told: Told): ReasonsFile["fragments"] {
  const named = new Set(told.reasons.flatMap((r) => r.fragments.map((f) => f.id)));
  return told.fragments.filter((f) => !named.has(f.id));
}

/** «package-lock.json:33-35», «src/new.ts (new file)», «src/a.ts:7 (removed)» — of a piece no change names. */
function placeOf(f: ReasonsFile["fragments"][number]): string {
  const s = spanOf(f);
  if (s.is === "new" || (s.is === "file" && s.added)) return `${f.file} (new file)`;
  // No changed line — the file alone says it.
  if (s.is === "file") return f.file;
  return s.is === "lines"
    ? `${f.file}:${range(s.start, s.end)}`
    : `${f.file}:${range(s.oldStart, s.oldEnd)} (removed)`;
}

/** Is this place of a piece no change names (`ToldStanding.untold`) in one of `files`? */
export const isPlaceIn = (place: string, files: readonly string[]): boolean =>
  files.some((f) => place === f || place.startsWith(`${f}:`) || place === `${f} (new file)`);

/** The keys of the changes and parts with a comment the agent has the next word on. */
export function commentedKeys(
  review: Pick<ReviewFile, "branchNotes">,
  changes: readonly ToldChange[],
  rounds: ReviewFile["rounds"],
): Set<string> {
  const by = notesByChange(review.branchNotes ?? [], changes);
  return new Set([...by].filter(([, n]) => saidOf(n, rounds)?.turn === "agent").map(([k]) => k));
}

export function toldStanding(kept: ReviewFile, told: Told): ToldStanding {
  const changes = changesOf(told);
  const review = followed(kept, changes);
  const accepted = acceptedChanges(review);
  const commented = commentedKeys(review, changes, review.rounds);
  const unseen = new Set(
    review.changes?.filter((w) => w.type === "accept" && w.unseen).map((w) => w.key),
  );
  const out: Record<Stand, ToldRow[]> = { accepted: [], commented: [], open: [] };
  for (const c of changes) {
    if (c.part) continue;
    const parts = changes.flatMap((p) => (p.reason === c.reason && p.part ? [p] : []));
    const stand = standOf({ key: c.key, parts: parts.map((p) => p.key) }, accepted, commented);
    const some = parts.filter((p) => accepted.has(p.key)).map((p) => p.part?.name ?? "");
    out[stand].push({
      n: c.n,
      name: c.reason.name,
      ...(stand === "accepted" && [c, ...parts].some((x) => unseen.has(x.key))
        ? { unseen: true as const }
        : {}),
      ...(stand !== "accepted" && some.length ? { parts: some } : {}),
    });
  }
  const held = holdingNotes(review.branchNotes, review.rounds).filter((n) => n.change);
  const here = [...notesByChange(held, changes).values()].flat().length;
  return { ...out, untold: untoldOf(told).map(placeOf), strays: held.length - here };
}
