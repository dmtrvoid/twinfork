// A round of the review is checked once the
// comparison computed it at least once (its branch map gave the review its files: `Round.comparedAt`) AND the person
// opened its compare screen (a portal tab compared the round's page and said so under the portal's token:
// `Round.openedAt`). `readiness` (review/readiness.ts) asks it, and through it every reader of «may it merge». Pure.
//
// The two stamps are this keeper's own facts — its maps, its screens. A copy of the review that comes from the branch
// (`.twinfork/state.json`: the agent writes it) never brings them: the person's word is taken only from the portal (its
// words on the items — persons-word.ts).
import type { ReviewFile, Round } from "./types.js";

/** The going round's branch map gave the review its files; before it the review does not know what the round changed. */
const roundCompared = (review: Pick<ReviewFile, "rounds">): boolean =>
  review.rounds.at(-1)?.comparedAt !== undefined;

/** The going round was compared and its screen opened; a review with no round is not. */
export function roundChecked(review: Pick<ReviewFile, "rounds">): boolean {
  return roundCompared(review) && review.rounds.at(-1)?.openedAt !== undefined;
}

/** A round as a copy from the branch may bring it: without this keeper's own stamps (a return is one: without it, not sent). */
export function fromBranch(round: Round): Round {
  const { comparedAt: _c, openedAt: _o, returnedAt: _r, ...rest } = round;
  return rest;
}
