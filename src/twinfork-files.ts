// Twinfork's own files in a reviewed repository's `.twinfork/` — one table, from which both «not the project's code» and
// «never brought into main by a merge» are read, so the two cannot drift apart. Leaf: no imports, read by git (what a
// commit of code is), the branch map (the files «Off the page» shows) and the merge (what it takes back out).
//
// Only these are Twinfork's. Everything else under `.twinfork/`
// is the project's — `config.yml` says what Twinfork runs, a new file there may be what it runs: a change of it is code,
// reviewed «Off the page» and held by the merge like any other file. A path
// that is «not code» opens no round and makes no item, so a merge that brought it into main would bring it unseen —
// every path here is dropped by the merge, the keeper's as well as the review's, `--force` or not.

/** The review as the agent has it: answers and verdicts. */
export const STATE_PATH = ".twinfork/state.json";
/** The remarks of a round, for the agent (`review/feedback.ts`, `FEEDBACK`). */
export const FEEDBACK_PATH = ".twinfork/feedback.md";
/** The imported tasks, for the agent (`review/feedback.ts`, `TASKS`). */
export const TASKS_PATH = ".twinfork/tasks.md";
/** The branch's intent. */
export const INTENT_PATH = ".twinfork/intent.md";
/**
 * The empty template that `init` used to write into the main folder (until 2026-11-20). It was never in git, and the
 * first branch that committed its own `intent.md` ran into it: the merge refused over a file nobody had written. `init`
 * writes nothing there now; a copy left by an older `init` is no one's note — the merge takes it away, the intent
 * is read as «none» where it stands.
 */
export const INTENT_TEMPLATE_V1 = `# Branch intent

<!-- Filled in by the agent: what changes in this branch and why, and what must NOT change.
     Twinfork checks the differences it finds against this text. Without the file the intent
     is taken from the commit messages. -->

## What changes

## What must not change
`;
/** The agent's recorded scenarios (`scenarios/dirs.ts`). */
export const AGENT_SCENARIOS = ".twinfork/scenarios";

/**
 * Whose a path is: the review's (written into the branch, two agents' branches would
 * conflict on them, main's next branches would inherit another branch's intent) or the keeper's (its local drafts, pairs,
 * archives — git-ignored — and the ignore file it writes; a branch has no business committing them). A merge takes the
 * review's back out, so a conflict in them alone is no conflict (`review/merge.ts`).
 */
const OWN: Readonly<Record<string, "review" | "keeper">> = {
  [STATE_PATH]: "review",
  [FEEDBACK_PATH]: "review",
  [TASKS_PATH]: "review",
  [INTENT_PATH]: "review",
  [AGENT_SCENARIOS]: "review",
  ".twinfork/state": "keeper",
  ".twinfork/.gitignore": "keeper",
};

/**
 * Repo paths (files or folders) that are Twinfork's own: not code (no round, no item) and never brought into main — a
 * merge puts them back as main has them, and a conflict in them alone is no conflict.
 */
export const OWN_FILES: readonly string[] = Object.keys(OWN);

/** The one of `OWN_FILES` that `path` is or is under; undefined — the project's. */
const ownOf = (path: string) => OWN_FILES.find((p) => path === p || path.startsWith(`${p}/`));

/** A repo path that is Twinfork's own (the review's or the keeper's), not the project's code. */
export const isTwinforkOwn = (path: string): boolean => ownOf(path) !== undefined;

/** A path the keeper keeps for itself in the main folder (drafts, pairs): a branch that commits one is in error. */
export const isKeeperFile = (path: string): boolean => {
  const own = ownOf(path);
  return own !== undefined && OWN[own] === "keeper";
};

/** The git pathspec of the project's code: the whole tree but Twinfork's own files. */
export const CODE_PATHSPEC = [".", ...OWN_FILES.map((p) => `:(exclude)${p}`)];
