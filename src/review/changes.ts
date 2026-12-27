// The changes of a branch told as reasons (`.twinfork/reasons.json`) as subjects of the review: which change a comment is on
// now, the person's last word on each — accepted, or taken back —, and what one word does to another. An item of the list is
// said to by say.ts; a change has no item, its words are kept by its key (`ReviewFile.changes`, `BranchNote.reason`). The
// keeper and the portal read the same rules here. Pure.
import { keysBefore, keysOfParts, reasonKey } from "../reasons/key.js";
import type { Reason, ReasonPart, ReasonsFile } from "../reasons/types.js";
import { settleNotes } from "./notes.js";
import type { BranchNote, ChangeWord, ReviewFile } from "./types.js";

/** What the branch is told as: of `ReasonsFile` only what the review reads. */
export type Told = Pick<ReasonsFile, "fragments" | "reasons">;

/** A change of the list, or a part of one, under the key the person's words on it are kept by. */
export interface ToldChange {
  key: string;
  /** The key it had before 2026-12-24, when it was another: a word said by it is of this change (`followed`). */
  was?: string;
  /** The number of the change in the list, from 1. */
  n: number;
  reason: Reason;
  /** Absent — the change whole. */
  part?: ReasonPart;
}

const CHANGES = new WeakMap<Told, ToldChange[]>();

/** The changes in the order of the list, each before its parts. Each key is a hash of the code: made once a telling. */
export function changesOf(told: Told | null): readonly ToldChange[] {
  if (!told) return [];
  const changes = CHANGES.get(told) ?? changesIn(told);
  CHANGES.set(told, changes);
  return changes;
}

const changesIn = (told: Told): ToldChange[] =>
  told.reasons.flatMap((reason, i) => {
    const n = i + 1;
    const keys = keysOfParts(reason, told.fragments);
    const before = keysBefore(reason, told.fragments);
    const named = (key: string, had: string | undefined) => ({
      key,
      ...(had !== undefined && had !== key ? { was: had } : {}),
    });
    return [
      { ...named(reasonKey(reason, told.fragments), before.whole), n, reason },
      ...(reason.parts ?? []).map((part, j) => ({
        ...named(keys[j] ?? "", before.parts[j]),
        n,
        reason,
        part,
      })),
    ];
  });

/** How a change is named by a word on it: by the key it had then; `change` — the names it was told by, when they were kept. */
export interface ChangeNamed {
  reason?: string;
  change?: { name?: string; part?: string };
}

/**
 * The change a comment is on now. By its key while the code is the one the person spoke of. The branch's new commit makes the
 * code another and the key too: then by the name the change was told by — and its part of the same name, else the change. A
 * change taken out, or one of two of a name — none: which is meant is not known.
 */
export function changeOf(
  { reason: key, change }: ChangeNamed,
  changes: readonly ToldChange[],
): ToldChange | undefined {
  if (key === undefined) return undefined;
  // Not one's alone: a change of one part and no code of its own has its part's key, two changes may name the same lines.
  const same = changes.filter((c) => c.key === key || c.was === key);
  const parts = same.filter((c) => c.part?.name === change?.part);
  const [first] = parts.length ? parts : same;
  if (first) return parts.find((c) => c.reason.name === change?.name) ?? first;
  if (change?.name === undefined) return undefined;
  const [whole, twin] = changes.filter((c) => !c.part && c.reason.name === change.name);
  if (!whole || twin) return undefined;
  const part = changes.find((c) => c.reason === whole.reason && c.part?.name === change.part);
  return part ?? whole;
}

/** The comments by the key of the change, or of the part, they are on now. Those of no change are in none. */
export function notesByChange<N extends BranchNote>(
  notes: readonly N[],
  changes: readonly ToldChange[],
): Map<string, N[]> {
  const out = new Map<string, N[]>();
  for (const n of notes) {
    const key = changeOf(n, changes)?.key;
    if (key !== undefined) out.set(key, [...(out.get(key) ?? []), n]);
  }
  return out;
}

/** The words on the changes, those said by a key of before 2026-12-24 under the key of now; two on one change — the later. */
function wordsNow(words: readonly ChangeWord[], changes: readonly ToldChange[]): ChangeWord[] {
  const now = new Map(changes.flatMap((c) => (c.was === undefined ? [] : [[c.was, c.key]])));
  return latest(words.map((w) => ({ ...w, key: now.get(w.key) ?? w.key })));
}

/**
 * The review with each comment, and each word on a change, under the key its change has now. Every word on a change takes this
 * step first, so that what is said of one change is known by one key — to readers that have no telling of the branch at hand too
 * (`holdingNotes`, `feedback.md`).
 */
export function followed(review: ReviewFile, changes: readonly ToldChange[]): ReviewFile {
  let moved = false;
  const branchNotes = review.branchNotes?.map((n) => {
    const key = changeOf(n, changes)?.key;
    if (key === undefined || key === n.reason) return n;
    moved = true;
    return { ...n, reason: key };
  });
  const old = new Set(changes.map((c) => c.was));
  const words = review.changes;
  const rekeyed = words?.some((w) => old.has(w.key)) ? wordsNow(words, changes) : undefined;
  if (!moved && !rekeyed) return review;
  return {
    ...review,
    ...(moved ? { branchNotes } : {}),
    ...(rekeyed ? { changes: rekeyed } : {}),
  };
}

// --- accepted, taken back ------------------------------------------------------------------------------------------------

/** One an earlier Twinfork took without a look is worth «read» (piles.ts): it accepts nothing. */
const isAccept = (w: ChangeWord): boolean => w.type === "accept" && !w.unseen;

/**
 * The keys of the changes, and of their parts, the person has accepted. Whether the proof of those accepted with «Nothing
 * differs» still holds is not asked here: told.ts `acceptedNow`.
 */
export const acceptedChanges = (review: Pick<ReviewFile, "changes">): Set<string> =>
  new Set(review.changes?.filter(isAccept).map((w) => w.key));

/**
 * The newest accept still standing: the change it is of, and the keys that press took — of a change whose part was accepted before,
 * the rest of it. Of what the branch is told as now: an accept of a change it no longer has is no one's to take back. null — none.
 */
export function newestAccept(
  review: Pick<ReviewFile, "changes">,
  changes: readonly ToldChange[],
): { change: ToldChange; keys: string[] } | null {
  const at = new Map(review.changes?.filter(isAccept).map((w) => [w.key, w.at]));
  const standing = changes.filter((c) => at.has(c.key));
  const [first, ...rest] = standing;
  if (!first) return null;
  const when = (c: ToldChange) => at.get(c.key) ?? "";
  const change = rest.reduce((top, c) => (when(c) > when(top) ? c : top), first);
  const taken = standing.filter((c) => c.reason === change.reason && when(c) === when(change));
  return { change, keys: [...new Set(taken.map((c) => c.key))] };
}

/**
 * `type` said of `keys` at `at`. One that stands so already keeps the time it was said at; nothing was accepted — nothing is taken
 * back. An accept of what was shown takes the place of one that stood on a proof alone.
 */
function withWord(
  review: ReviewFile,
  keys: readonly string[],
  type: ChangeWord["type"],
  at: string,
): ReviewFile {
  const had = acceptedChanges({
    changes: review.changes?.filter((w) => type === "unaccept" || !w.proof),
  });
  const fresh = new Set(keys.filter((k) => had.has(k) !== (type === "accept")));
  if (!fresh.size) return review;
  const rest = (review.changes ?? []).filter((w) => !fresh.has(w.key));
  return {
    ...review,
    changes: [...rest, ...[...fresh].map((key) => ({ key, type, at }))],
  };
}

/**
 * The person accepted the changes of these keys (`on`), or took the accept back. It is the last word on them: the comments on
 * them, on the code as it was before too, are settled with it — and stand again when it is taken back (`settleNotes`).
 */
export function acceptChanges(
  review: ReviewFile,
  keys: readonly string[],
  on: boolean,
  at: string,
  told: Told | null,
): ReviewFile {
  const own = followed(review, changesOf(told));
  return settleNotes(withWord(own, keys, on ? "accept" : "unaccept", at), keys, on, at);
}

/** The keys a comment on `on` takes the accept back from: of a part — the part and its change; of a change — all of it. */
export const reopenedBy = (on: ToldChange, changes: readonly ToldChange[]): string[] =>
  changes
    .filter((c) => c.reason === on.reason && (!on.part || !c.part || c.part === on.part))
    .map((c) => c.key);

/**
 * The review as a comment on `on` finds it: the comment is the last word now, an accept of the change made before it is taken
 * back. What that accept had settled stays settled: only «Undo accept» brings it back.
 */
export function reopened(
  review: ReviewFile,
  on: ToldChange,
  changes: readonly ToldChange[],
  at: string,
): ReviewFile {
  return withWord(followed(review, changes), reopenedBy(on, changes), "unaccept", at);
}

// --- two copies of a review ----------------------------------------------------------------------------------------------

/**
 * The words on the changes of two copies: of each key the later one, so that an accept is neither lost with an old copy nor
 * brought back by one that has not heard it was taken back. Said at the same time — mine. The field only when there are any.
 */
export function mergedChanges(
  mine: Pick<ReviewFile, "changes">,
  theirs: Pick<ReviewFile, "changes">,
): Pick<ReviewFile, "changes"> {
  const changes = latest([...(mine.changes ?? []), ...(theirs.changes ?? [])]);
  return changes.length ? { changes } : {};
}

/** The marks «read» of two copies, by the same rule. */
export function mergedReads(
  mine: Pick<ReviewFile, "reads">,
  theirs: Pick<ReviewFile, "reads">,
): Pick<ReviewFile, "reads"> {
  const reads = latest([...(mine.reads ?? []), ...(theirs.reads ?? [])]);
  return reads.length ? { reads } : {};
}

/** Of each key the later word; said at the same time — the first. */
function latest<W extends { key: string; at: string }>(words: readonly W[]): W[] {
  const last = new Map<string, W>();
  for (const w of words) {
    const have = last.get(w.key);
    if (!have || w.at > have.at) last.set(w.key, w);
  }
  return [...last.values()];
}
