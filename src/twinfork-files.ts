// Twinfork's folder in a reviewed repository, `.twinfork/`: all of it is Twinfork's, none of it the project's code.
// A file there opens no round, restarts no version and makes no item, whatever it is and whoever
// commits it — so a merge brings none of it into main, `--force` or not: main keeps its own. The two are read from this one
// place, so they cannot drift apart. The project is started by the `config.yml` of the main folder; a branch's own copy
// acts on nothing.
//
// Inside the folder there are two kinds. What the review says of a branch lives in the branch and is read from it
// (`REVIEW_FILES`). Everything else — the config, what its commands run, the keeper's state — is local to the main folder
// and out of git: the folder ignores it (`LOCAL_IGNORE`), and a branch that has it in git is freed of it
// (`untrackLocalFiles`, review/commit.ts). A team that shares the config commits it to main itself.
// Leaf: no imports, read by git (what a commit of code is), the branch map and the merge.

const FOLDER = ".twinfork";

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
/** The branch told as reasons by its agent (`reasons/agent.ts`). */
export const AGENT_REASONS = ".twinfork/reasons.json";

/** What the agent says of its branch: read by the review, committed with the work, never brought into main. */
export const AGENT_FILES: readonly string[] = [INTENT_PATH, AGENT_REASONS, AGENT_SCENARIOS];

/**
 * What Twinfork and the agent write into a branch. Never brought into main: two agents' branches would conflict on them,
 * main's next branches would inherit another branch's intent.
 */
const REVIEW_FILES: readonly string[] = [STATE_PATH, FEEDBACK_PATH, TASKS_PATH, ...AGENT_FILES];

const isUnder = (path: string, places: readonly string[]) =>
  places.some((p) => path === p || path.startsWith(`${p}/`));

/**
 * Repo paths that are Twinfork's own, the whole folder: not code (no round, no item) and never brought into main — a merge
 * puts them back as main has them, and a conflict in them alone is no conflict.
 */
export const OWN_FILES: readonly string[] = [FOLDER];

/** A repo path that is Twinfork's own, not the project's code. */
export const isTwinforkOwn = (path: string): boolean => isUnder(path, OWN_FILES);

/**
 * A path of the folder that is not the review's: kept in the main folder (the config, drafts, pairs), so a branch has no
 * business committing it and Twinfork never writes it into one.
 */
export const isKeeperFile = (path: string): boolean =>
  isTwinforkOwn(path) && !isUnder(path, REVIEW_FILES);

/**
 * What `.twinfork/.gitignore` says (`ensureTwinforkDir`): everything of the folder is local, itself too, but for the
 * review's files.
 */
export const LOCAL_IGNORE = `# Twinfork: the files here are local to this folder; only what a review commits with its branch is in git.
/*
${REVIEW_FILES.map((p) => `!${p.slice(FOLDER.length)}`).join("\n")}
`;
/** The ignore file itself. */
export const IGNORE_PATH = `${FOLDER}/.gitignore`;

/** The git pathspec of the project's code: the whole tree but Twinfork's folder. */
export const CODE_PATHSPEC = [".", ...OWN_FILES.map((p) => `:(exclude)${p}`)];
