// How much of a request's answer the comparison has: said by the pair's observer, read by the branch map (an API file is seen by
// answers read in full) — types of their own, so that neither imports the other's. A leaf.

/** A list of an answer cut at the limit: the rows compared (`kept`) of the rows sent (`of`). */
export interface CutRows {
  kept: number;
  of: number;
}

/** An answer not read in full; `rows` — a list of it was cut. */
export interface PartRead {
  rows?: CutRows;
}

/**
 * How much of an answer the comparison has: all of it (an answer without a body, too); a part — cut at the limits of masking
 * or too large; none — given up, cut off on its way, set by a scenario, or its value is no longer kept.
 */
export type AnswerRead = { read: "full" } | ({ read: "part" } & PartRead) | { read: "none" };
