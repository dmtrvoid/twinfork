// A round of the review is checked once the
// comparison computed it at least once (its branch map gave the review its files: `Round.comparedAt`) AND the person
// opened its compare screen (a portal tab compared the round's page and said so under the portal's token:
// `Round.openedAt`). One rule for every reader of «may it merge»: the merge (`twinfork merge`, the portal's Merge — both
// reach `Reviews.merge`), `twinfork status` and the agents' status line (adapters/context.ts). Pure.
//
// The two stamps are this keeper's own facts — its maps, its screens. A copy of the review that comes from the branch
// (`.twinfork/state.json`: the agent writes it) never brings them: the person's word is taken only from the portal.
import type { Readiness, ReviewFile, Round } from "./types.js";

/**
 * The going round's branch map gave the review its files. Before it
 * the review does not know what the round changed, and no reader may call it ready — `readiness` (thread.ts) asks this,
 * so the screen's head, its Merge button, the list of reviews, `twinfork status` and the status line say one thing:
 * a pair found up with its folder gone, a reader whose wait for the keeper's write ran out, a round whose pair is still
 * coming up on its commit. A review with no round is not compared.
 */
export const roundCompared = (review: Pick<ReviewFile, "rounds">): boolean =>
  review.rounds.at(-1)?.comparedAt !== undefined;

/** The going round was compared and its screen opened; a review with no round is not. */
export function roundChecked(review: Pick<ReviewFile, "rounds">): boolean {
  return roundCompared(review) && review.rounds.at(-1)?.openedAt !== undefined;
}

/**
 * «Ready to merge» as a reader away from the compare screen says it (`twinfork status`, the status line, the list of
 * reviews): ready (`readiness`, thread.ts: every item accepted, the round compared) and the going round's screen opened —
 * what a merge without --force asks. The opening is the merge's alone: the screen's own readiness does not ask it.
 */
export const readyToMerge = (review: Pick<ReviewFile, "rounds">, r: Pick<Readiness, "ready">) =>
  r.ready && roundChecked(review);

/** A round as a copy from the branch may bring it: without this keeper's own stamps (a return is one: without it, not sent). */
export function fromBranch(round: Round): Round {
  const { comparedAt: _c, openedAt: _o, returnedAt: _r, ...rest } = round;
  return rest;
}
