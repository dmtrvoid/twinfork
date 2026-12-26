// Words of the command line that every command says alike: a folder that is no repository is one sentence, with the
// next step in it — said where the repository is asked for (`git/index.ts` `repoInfo`).

export const NOT_IN_A_REPOSITORY =
  "this folder is not inside a git repository — run it in the project's checkout or in one of its worktrees";

/** A repository just made: nothing to compare yet, whichever command asks. */
export const NO_COMMITS =
  "this repository has no commits yet, and a review compares a branch with main — make the first commit, then run it again";
