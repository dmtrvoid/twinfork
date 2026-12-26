// The words about the two databases that start as one: the branch's is a copy of base's. In the journal of the steps, and
// the wait's own line on the screen.
export const SAME_DATA_WORDS = {
  waiting: "waiting for base to fill its database: this version starts from a copy of it",
  taken: "the database is a copy of base's: ids, dates and generated values match",
  seedCopied: "the data came with base's database: seed not run",
  own: (why: string) => `${why}: this version fills its own database`,
  noCopy:
    "base has no copy of its database to give (it was filled earlier): this version fills its own",
  offered: (ms: number) => `copied for the branch (${ms} ms)`,
  offerFailed: (why: string) =>
    `the copy for the branch failed (${why}): the branch fills its own database`,
  migrateFailed: (why: string) =>
    `the branch's migrations did not run on base's data (${why}): its database is made anew, filled by its own migrate and seed`,
  /** The person's config makes a user (`login.create`) the kept databases do not have. */
  userLate: (command: string) =>
    `login.create is new or changed, and the databases were made before it. To make them anew with the user in them: ${command}`,
} as const;
