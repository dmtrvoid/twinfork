// The rows of the two blocks under the cards, as a tab lists them. What stands in them is the keeper's word (the review's
// readiness); in a branch told as reasons its rows are the agent's changes, none of them an edit of this list. Pure.
import type { ReadRow, SameRow } from "../../../../review/types.js";
import {
  type ItemFilter,
  markIn,
  matchesMark,
  type ReviewView,
  waitsForAgent,
} from "../review/state";
import { type ToTake, taking } from "./pile-lines";

export interface EditBlocks {
  same: Array<SameRow & ToTake>;
  reads: ReadRow[];
  /** Every edit of a block, whatever the tab: it has no card. */
  ids: ReadonlySet<string>;
}

const NO_BLOCKS: EditBlocks = { same: [], reads: [], ids: new Set() };

/**
 * «Decide» — what the one accept is still to take, and every row to read, those read too: a row does not go from under the person as it is
 * read, and one the agent was asked about is still theirs to read. «Comments» and the rest list a row by its mark.
 */
export function blocksIn(view: ReviewView | null, filter: ItemFilter): EditBlocks {
  if (!view?.edits) return NO_BLOCKS;
  const isEdit = ({ id }: { id: string }) => view.byId.has(id);
  const same = view.readiness.same
    .filter(isEdit)
    .map((r) => ({ ...r, waits: waitsForAgent(view.byId.get(r.id)) }));
  const reads = view.readiness.reads.filter(isEdit);
  const listed = ({ id }: { id: string }) => matchesMark(filter, markIn(view, id));
  const decide = filter === "unseen";
  return {
    same: decide ? taking(same) : same.filter(listed),
    reads: decide ? reads : reads.filter(listed),
    ids: new Set([...same, ...reads].map((r) => r.id)),
  };
}
