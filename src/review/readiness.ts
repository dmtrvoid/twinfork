// The one rule of «ready to merge»: the merge without --force, the head of the panel, its card and its dialog, the list of
// reviews, `twinfork status` and the status line all read `readiness` and keep no condition of their own. What only the
// compare screen knows — its page is being compared now, the comparison is paused, a conflict with main — is added in one
// place there (portal/app/compare/review/merge-standing.ts). What the branch's code forbids is review/reviewed-code.ts. Pure.

import { HOLD_WORDS } from "../text/hold-words.js";
import { isBlind, withoutViewingOf } from "./by-eye.js";
import type { Told } from "./changes.js";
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
import { holdingNotes } from "./notes.js";
import {
  counts,
  objectionsByEdit,
  openObjections,
  roundOf,
  uncheckedIn,
  verdictOf,
} from "./thread.js";
import { toldStanding } from "./told.js";
import type { MergeHold, Readiness, ReviewFile, ReviewItem } from "./types.js";
import { beyondFilesOf, openBeyond, unshownFilesOf } from "./unshown-rows.js";

/**
 * Ready to merge — nothing holds it (`holds`): the going round was compared and its screen opened; every counted item is
 * accepted, no objection to an Effect is open (an accepted root with one is still open), none accepted earlier waits to be
 * seen in this round (`recheck`), no comment on the whole branch waits; no place the screen cannot prove waits for the
 * person's «I checked these myself» (`unproven`); no file was accepted without viewing. A round compared and opened with no
 * items is ready.
 *
 * `told` — what the branch is told as (reasons/telling.ts); null — nobody told it. Told, the changes are what the person decides
 * (`ofChanges`). Every caller that has the pair passes it: without it the count is of a list the person does not decide by.
 */
export function readiness(review: ReviewFile, told: Told | null = null): Readiness {
  const own = ofItems(review);
  return told ? ofChanges(review, own, told) : own;
}

/**
 * The readiness of a branch told as changes: ready — the round was compared, every change is accepted having been seen, no piece
 * of the code is outside them, and no word of the person's waits. Twinfork's own list is a check under the changes: what nobody
 * spoke on there holds nothing; a comment or an objection of the person's on it does.
 */
function ofChanges(review: ReviewFile, own: Readiness, told: Told): Readiness {
  const standing = toldStanding(review, told);
  const byId = new Map(review.items.map((i) => [i.id, i]));
  const open = own.open.filter((id) => {
    const i = byId.get(id);
    return i && (["remark", "fixed"].includes(verdictOf(i)) || openObjections(i).length > 0);
  });
  const left = standing.open.length + standing.commented.length;
  const unviewed = standing.accepted.filter((r) => r.unseen).map((r) => r.name);
  const holds: MergeHold[] = [
    ...own.holds.filter((h) => h === "not-compared"),
    ...(left || open.length || own.objections || own.notes ? ["undecided" as const] : []),
    ...(standing.untold.length ? ["untold" as const] : []),
    ...(unviewed.length ? ["unviewed" as const] : []),
  ];
  return {
    ...own,
    told: standing,
    ready: holds.length === 0,
    holds,
    unproven: [],
    unviewed,
    open,
    recheck: [],
    files: { total: 0, accepted: 0, byWait: noFileWaits(), unshownLines: 0, partPages: 0 },
    earlier: 0,
    decisions: {
      total: standing.accepted.length + left,
      accepted: standing.accepted.length,
      open: left,
      recheck: 0,
      earlier: 0,
      ...(unviewed.length ? { unseen: unviewed.length } : {}),
    },
  };
}

function ofItems(review: ReviewFile): Readiness {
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
  const accepted = counted.filter((i) => verdictOf(i) === "accepted" || followsElement(i)).length;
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
    });
  }
  // A difference just found, not tied to its edit yet: what it is of is not known, so nothing is done.
  open.push(...waitingIn(review.items, roots).map((i) => i.id));
  // A comment on the whole branch of the going round
  // holds the branch as a comment on an item does — sent or not, it asks the agent for a commit; the agent's commit after it
  // was sent frees it. A
  // question does not: the agent answers it in words, no round comes, and nothing on screen could free it.
  const holding = holdingNotes(review.branchNotes, review.rounds);
  const notes = holding.length;
  const unviewed = withoutViewingOf(review.items, round);
  // Touch in Safari, the on-screen keyboard, a timer: the preview cannot run them as they run there, so a look at the screen
  // does not settle them — the person's own check does (an accept by a look, or «checked by the person»). Not a kind of
  // «undecided»: the command line names them and «Merge anyway» stays grey until they are ticked.
  // An accept without viewing did not look at them: they still hold.
  const items = new Map(review.items.map((i) => [i.id, i]));
  const unproven = openBeyond(
    [...unshownFilesOf(review.items, round), ...beyondFilesOf(review.items, round)].map((f) => ({
      ...f,
      accepted: f.accepted && !isBlind(items.get(f.id)),
    })),
  ).map(({ id, path, rows }) => ({ id, path, rows }));
  const holds: MergeHold[] = [
    // The round's files are in the review only once its map was computed (review/checked.ts).
    ...(roundChecked(review) ? [] : ["not-compared" as const]),
    ...(open.length || recheck.length || notes ? ["undecided" as const] : []),
    ...(unproven.length ? ["unproven" as const] : []),
    ...(unviewed.length ? ["unviewed" as const] : []),
  ];
  return {
    ready: holds.length === 0,
    holds,
    unproven,
    unviewed,
    accepted,
    total: counted.length,
    open,
    objections,
    recheck,
    notes,
    onChanges: holding.filter((n) => n.change).length,
    files: { ...files, partPages: partPages.size },
    earlier: counted.filter((i) => leftWithoutVerdict(i) && !causes.has(i.id)).length,
    // The same review in decisions — a group is one; the list is read from the review's own subjects.
    decisions: {
      ...countDecisions(entries, held, !roots.byEdit),
      ...(unviewed.length ? { unseen: unviewed.length } : {}),
    },
  };
}

/** Nothing is left for the person to decide — what still holds the merge, if anything, is not theirs to accept. */
export const decidedAll = (r: Pick<Readiness, "holds">): boolean => !r.holds.includes("undecided");

/** What a hold is about, by name: of `untold` the places of the code, else what was accepted without seeing it. */
export const heldNames = (r: Pick<Readiness, "unviewed" | "told">, hold: string): string[] =>
  hold === "untold" ? (r.told?.untold ?? []) : r.unviewed;

/**
 * What is said in place of «ready to merge» once everything is accepted — the head, `twinfork status`, the status line;
 * undefined — ready, or the count itself says what is left.
 */
export function holdWord(r: Pick<Readiness, "holds" | "unviewed" | "told">): string | undefined {
  if (!decidedAll(r)) return undefined;
  // Places the screen cannot prove stand in files not decided: the count says them, as it says those files.
  const hold = r.holds.find((h) => h !== "undecided" && h !== "unproven");
  return hold ? HOLD_WORDS[hold].head(heldNames(r, hold).length) : undefined;
}
