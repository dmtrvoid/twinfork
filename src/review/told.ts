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
import { type Piles, pilesOf, proofFell } from "./piles.js";
import type { Pile, ReviewFile, ToldRow, ToldStanding } from "./types.js";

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

/**
 * The keys of the changes, and of their parts, accepted now: of those accepted with «Nothing differs» only while no difference was
 * found since. `review` — with its words under the keys of now (`followed`).
 */
export function acceptedNow(review: ReviewFile, told: Told): Set<string> {
  const accepted = acceptedChanges(review);
  const proven = new Set(review.changes?.filter((w) => w.proof).map((w) => w.key));
  for (const { key, reason } of proven.size ? changesOf(told) : [])
    if (proven.has(key) && proofFell(reason, told, review.items)) accepted.delete(key);
  return accepted;
}

/** Without the asks to show a change: they hold nothing — what is to be shown is not accepted, what is to be read is not read. */
export const withoutAsks = (review: ReviewFile): ReviewFile =>
  review.branchNotes?.some((n) => n.ask)
    ? { ...review, branchNotes: review.branchNotes.filter((n) => !n.ask) }
    : review;

/**
 * Each change in one of the lists: what cannot be shown is read, not decided — unless a comment on it waits for the agent; one
 * that only asks to show it is no such comment there.
 */
export function toldStanding(
  kept: ReviewFile,
  told: Told,
  piles: Piles = pilesOf(kept, told),
): ToldStanding {
  const changes = changesOf(told);
  const review = followed(kept, changes);
  const accepted = acceptedNow(review, told);
  const commented = commentedKeys(review, changes, review.rounds);
  const spoken = commentedKeys(withoutAsks(review), changes, review.rounds);
  const same = new Set(piles.same.map((r) => r.id));
  const reads = new Set(piles.reads.map((r) => r.id));
  const out = {
    accepted: [] as ToldRow[],
    commented: [] as ToldRow[],
    open: [] as ToldRow[],
    read: [] as ToldRow[],
  };
  for (const c of changes) {
    if (c.part) continue;
    const pile: Pile["pile"] = reads.has(c.key) ? "read" : same.has(c.key) ? "same" : "to-show";
    const parts = changes.flatMap((p) => (p.reason === c.reason && p.part ? [p] : []));
    const keys = parts.map((p) => p.key);
    const stand =
      pile === "read"
        ? [c.key, ...keys].some((k) => spoken.has(k))
          ? "commented"
          : "read"
        : standOf({ key: c.key, parts: keys }, accepted, commented);
    const some = parts.filter((p) => accepted.has(p.key)).map((p) => p.part?.name ?? "");
    out[stand].push({
      n: c.n,
      name: c.reason.name,
      ...(stand !== "accepted" && stand !== "read" && some.length ? { parts: some } : {}),
      pile,
    });
  }
  const held = holdingNotes(withoutAsks(review).branchNotes, review.rounds).filter((n) => n.change);
  const here = [...notesByChange(held, changes).values()].flat().length;
  return { ...out, untold: untoldOf(told).map(placeOf), strays: held.length - here };
}
