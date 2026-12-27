// The one rule of «ready to merge»: the merge without --force, the head of the panel, its card and its dialog, the list of
// reviews, `twinfork status` and the status line all read `readiness` and keep no condition of their own. What only the
// compare screen knows — its page is being compared now, the comparison is paused, a conflict with main — is added in one
// place there (portal/app/compare/review/merge-standing.ts). What the branch's code forbids is review/reviewed-code.ts. Pure.

import { HOLD_WORDS } from "../text/hold-words.js";
import { acceptRefusal } from "./by-eye.js";
import { changesOf, followed, type Told } from "./changes.js";
import { roundChecked } from "./checked.js";
import {
  fileWaitOf,
  leftWithoutVerdict,
  noFileWaits,
  partPagesOf,
  rootsOf,
  waitingIn,
} from "./counting.js";
import { countDecisions, entriesOf, type HeldItem, stepCausesOf } from "./decisions.js";
import { holdingNotes, isAnswered } from "./notes.js";
import { type Piles, pileOf, pilesOf } from "./piles.js";
import {
  acceptOf,
  counts,
  objectionsByEdit,
  openObjections,
  owed,
  roundOf,
  uncheckedIn,
  verdictOf,
} from "./thread.js";
import { toldStanding, withoutAsks } from "./told.js";
import type {
  BranchNote,
  DecisionCount,
  MergeHold,
  Readiness,
  ReviewFile,
  ReviewItem,
  ToldStanding,
} from "./types.js";
import { beyondFilesOf, openBeyond, unshownFilesOf } from "./unshown-rows.js";

/**
 * Ready to merge — nothing holds it (`holds`): the going round was compared and its screen opened; every counted item is
 * accepted, no objection to an Effect is open (an accepted root with one is still open), none accepted earlier waits to be
 * seen in this round (`recheck`), no comment on the whole branch waits; no place the screen cannot prove waits for the
 * person's «I checked these myself» (`unproven`); what cannot be shown is read (`unread`). A round compared and opened with no
 * items is ready.
 *
 * `told` — what the branch is told as (reasons/telling.ts); null — nobody told it. Told, the changes are what the person decides
 * (`ofChanges`). Every caller that has the pair passes it: without it the count is of a list the person does not decide by.
 */
export function readiness(kept: ReviewFile, told: Told | null = null): Readiness {
  const review = followed(kept, changesOf(told));
  const piles = pilesOf(review, told);
  const own = ofItems(review, holding(review, told, piles));
  const counted = told ? ofChanges(review, own, told, piles) : own;
  const { same, reads } = piles;
  const toRead = reads.filter((r) => !r.read).length;
  const holds = [...counted.holds, ...(toRead ? ["unread" as const] : [])];
  return {
    ...counted,
    ready: holds.length === 0,
    holds,
    decisions: { ...counted.decisions, toRead },
    same,
    reads,
  };
}

/** The readiness but for what cannot be shown and the blocks of the panel: both are read off the piles. */
type Counted = Omit<Readiness, "same" | "reads" | "ready">;

/**
 * The comments on the whole branch and on its changes that hold the merge. Not an ask to show a change. Nor one answered in words
 * on a change that cannot be shown: there is no accept to settle it with, the person reads the answer (`unread` until then).
 */
function holding(review: ReviewFile, told: Told | null, { reads }: Piles): BranchNote[] {
  const read = new Set(reads.map((r) => r.id));
  const changes = changesOf(told);
  const whole = new Map(changes.flatMap((c) => (c.part ? [] : [[c.reason, c.key]])));
  const readOnly = new Set(
    changes.filter((c) => read.has(whole.get(c.reason) ?? "")).map((c) => c.key),
  );
  return holdingNotes(withoutAsks(review).branchNotes, review.rounds).filter(
    (n) => n.reason === undefined || !readOnly.has(n.reason) || !isAnswered(n),
  );
}

/** The person's comment on it is the agent's to answer. An ask to show it is one only where there is something to accept. */
const waitsForAgent = (i: ReviewItem): boolean => {
  const { remark } = owed(i);
  return !!remark && !(remark.ask && isReadOnly(i));
};

/** Read, never accepted: it cannot be shown. One that left the branch lives by its comment alone. */
const isReadOnly = (i: ReviewItem): boolean => i.gone === undefined && pileOf(i)?.pile === "read";

/**
 * The readiness of a branch told as changes: ready — the round was compared, every change is accepted or read, no piece of the
 * code is outside them, and no word of the person's waits. Twinfork's own list is a check under the changes: what nobody spoke
 * on there holds nothing; a comment or an objection of the person's on it does — on what no accept is taken of, until the agent
 * answers.
 */
function ofChanges(review: ReviewFile, own: Counted, told: Told, piles: Piles): Counted {
  const standing = toldStanding(review, told, piles);
  const byId = new Map(review.items.map((i) => [i.id, i]));
  const open = own.open.filter((id) => {
    const i = byId.get(id);
    if (!i) return false;
    const spoken = acceptRefusal(i) ? waitsForAgent(i) : ["remark", "fixed"].includes(verdictOf(i));
    return spoken || openObjections(i).length > 0;
  });
  const left = standing.open.length + standing.commented.length;
  const holds: MergeHold[] = [
    ...own.holds.filter((h) => h === "not-compared"),
    ...(left || open.length || own.objections || own.notes ? ["undecided" as const] : []),
    ...(standing.untold.length ? ["untold" as const] : []),
  ];
  return {
    ...own,
    told: standing,
    holds,
    unproven: [],
    open,
    recheck: [],
    files: { total: 0, accepted: 0, byWait: noFileWaits(), unshownLines: 0, partPages: 0 },
    earlier: 0,
    decisions: toldDecisions(standing, piles),
  };
}

/** The decisions of a branch told as changes: its cards, and the block «Nothing differs» as one. */
function toldDecisions({ accepted, open }: ToldStanding, { cards, same }: Piles): DecisionCount {
  const inBlock = accepted.filter((r) => r.pile === "same").length;
  const block = same.length ? 1 : 0;
  const total = cards.length + block;
  const done = accepted.length - inBlock + (block && inBlock === same.length ? 1 : 0);
  return {
    total,
    accepted: done,
    open: total - done,
    recheck: 0,
    earlier: 0,
    toShow: open.filter((r) => r.pile !== "same").length,
    toAccept: open.some((r) => r.pile === "same") ? 1 : 0,
    toRead: 0,
  };
}

function ofItems(review: ReviewFile, holding: readonly BranchNote[]): Counted {
  const round = roundOf(review);
  const roots = rootsOf(review.items, round);
  const counted = review.items.filter((i) => counts(i, roots));
  // An objection stands on the difference it is about: it holds the edit the difference comes from.
  const objectedIn = roots.byEdit
    ? objectionsByEdit(review.items, roots.ids)
    : new Map<string, number>();
  // A step done in one version stands under its element and is decided with it (step-cause.ts): the panel draws it inside the
  // element's card, never as a row. One nobody said a word on follows the element — a step that came to stand under an
  // accepted element after the accept was never taken by it, and no screen could take it.
  const entries = entriesOf(review.items);
  const causes = stepCausesOf(entries);
  const byId = new Map(counted.map((i) => [i.id, i]));
  const followsElement = (i: ReviewItem): boolean => {
    const cause = causes.get(i.id);
    const element = cause === undefined ? undefined : byId.get(cause);
    return (
      !!element &&
      verdictOf(i) === "unseen" &&
      openObjections(i).length === 0 &&
      verdictOf(element) === "accepted" &&
      openObjections(element).length === 0
    );
  };
  /** What there is to accept: what cannot be shown is read, it is no part of the count. */
  const taken = counted.filter((i) => !isReadOnly(i));
  const accepted = taken.filter((i) => verdictOf(i) === "accepted" || followsElement(i)).length;
  const held = new Map<string, HeldItem>();
  let objections = 0;
  const open: string[] = [];
  const recheck: string[] = [];
  const files = { total: 0, accepted: 0, byWait: noFileWaits(), unshownLines: 0 };
  const partPages = new Set<string>();
  for (const i of counted) {
    if (i.subject.kind === "file") {
      files.total++;
      const wait = fileWaitOf(i.subject, i.subject.path, roots.files, roots.same);
      if (verdictOf(i) === "accepted") files.accepted++;
      else if (wait) {
        files.byWait[wait]++;
        if (wait === "unshown")
          for (const r of i.subject.unshown ?? []) files.unshownLines += r.end - r.line + 1;
        if (wait === "in-part") for (const p of partPagesOf(i.subject)) partPages.add(p);
      }
    }
    const objected = openObjections(i).length + (objectedIn.get(i.id) ?? 0);
    objections += objected;
    if (isReadOnly(i)) {
      if (objected || waitsForAgent(i)) open.push(i.id);
      continue;
    }
    const follows = followsElement(i);
    const isOpen = !follows && (objected > 0 || verdictOf(i) !== "accepted");
    const rechecked = !isOpen && uncheckedIn(i, round);
    if (isOpen) open.push(i.id);
    else if (rechecked) recheck.push(i.id);
    held.set(i.id, {
      accepted: follows || verdictOf(i) === "accepted",
      open: isOpen,
      recheck: rechecked,
      // «Earlier states» shows no row for a step under an element: it is not «left without a verdict» there.
      quiet: leftWithoutVerdict(i) && !causes.has(i.id),
      said: waitsForAgent(i),
    });
  }
  // A difference just found, not tied to its edit yet: what it is of is not known, so nothing is done.
  open.push(...waitingIn(review.items, roots).map((i) => i.id));
  // A comment on the whole branch of the going round
  // holds the branch as a comment on an item does — sent or not, it asks the agent for a commit; the agent's commit after it
  // was sent frees it. A
  // question does not: the agent answers it in words, no round comes, and nothing on screen could free it.
  const notes = holding.length;
  // Touch in Safari, the on-screen keyboard, a timer: the preview cannot run them as they run there, so a look at the screen
  // does not settle them — the person's own check does (an accept by a look, or «checked by the person»). Not a kind of
  // «undecided»: the command line names them and «Merge anyway» stays grey until they are ticked.
  // An accept with «Nothing differs» did not look at them: they still hold.
  const items = new Map(review.items.map((i) => [i.id, i]));
  const unproven = openBeyond(
    [...unshownFilesOf(review.items, round), ...beyondFilesOf(review.items, round)].map((f) => ({
      ...f,
      accepted: f.accepted && !provenOnly(items.get(f.id)),
    })),
  ).map(({ id, path, rows }) => ({ id, path, rows }));
  const holds: MergeHold[] = [
    // The round's files are in the review only once its map was computed (review/checked.ts).
    ...(roundChecked(review) ? [] : ["not-compared" as const]),
    ...(open.length || recheck.length || notes ? ["undecided" as const] : []),
    ...(unproven.length ? ["unproven" as const] : []),
  ];
  const block = new Set(taken.filter((i) => pileOf(i)?.pile === "same").map((i) => i.id));
  return {
    holds,
    unproven,
    accepted,
    total: taken.length,
    open,
    objections,
    recheck,
    notes,
    onChanges: holding.filter((n) => n.change).length,
    files: { ...files, partPages: partPages.size },
    earlier: counted.filter((i) => leftWithoutVerdict(i) && !causes.has(i.id)).length,
    // The same review in decisions — a group is one, the block is one; the list is read from the review's own subjects.
    decisions: countDecisions(entries, held, !roots.byEdit, block),
  };
}

/** Its standing accept was given with «Nothing differs»: by what Twinfork saw, not by the person's own look. */
const provenOnly = (i: ReviewItem | undefined): boolean => !!i && !!acceptOf(i)?.proof;

/** Nothing is left for the person to decide — what still holds the merge, if anything, is not theirs to accept. */
export const decidedAll = (r: Pick<Readiness, "holds">): boolean => !r.holds.includes("undecided");

/** What a hold is about, by name: of `untold` the places of the code, of `unread` the changes not read; else none. */
export function heldNames(r: Pick<Readiness, "reads" | "told">, hold: string): string[] {
  if (hold === "untold") return r.told?.untold ?? [];
  return hold === "unread" ? r.reads.filter((x) => !x.read).map((x) => x.name) : [];
}

/**
 * What is said in place of «ready to merge» once everything is accepted — the head, `twinfork status`, the status line;
 * undefined — ready, or the count itself says what is left.
 */
export function holdWord(r: Pick<Readiness, "holds" | "reads" | "told">): string | undefined {
  if (!decidedAll(r)) return undefined;
  // Places the screen cannot prove stand in files not decided: the count says them, as it says those files.
  const hold = r.holds.find((h) => h !== "undecided" && h !== "unproven");
  return hold ? HOLD_WORDS[hold].head(heldNames(r, hold).length) : undefined;
}
