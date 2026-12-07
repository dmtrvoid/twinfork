// What the panel says when the review's decisions were on disk and `.twinfork/state` was removed while no keeper held the
// review (`git clean -fdx`). A keeper that lived writes them back and says nothing.

export const REVIEW_GONE = {
  /** The bold first sentence. */
  lead: "The decisions of this review are gone from disk.",
  /** What follows it, on the same lines. */
  rest: "The folder .twinfork/state was removed (git clean -x does that). Decide again.",
} as const;

/** `/review/<branch>` of a branch that is not in the repository (discarded, merged and deleted, never there). */
export const BRANCH_NOT_FOUND = {
  title: "Branch not found",
  /** The sentence under the title. */
  rest: (branch: string): string =>
    `There is no branch ${branch} in this repository: it was discarded or deleted.`,
} as const;
