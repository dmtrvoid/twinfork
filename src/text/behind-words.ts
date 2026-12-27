// The words of the line «N commits behind» under the compare screen's toolbar, as the
// product words say them («Send back to agent», «review», no «pair»).
// A leaf: plain strings and functions over strings and numbers; the screen (BehindLine.tsx) decides
// which state the line is in and renders the pieces — `code` in the monospace font.
import { moment } from "./clock.js";
import { counted } from "./labels.js";
import type { Piece } from "./unavailable-words.js";

/** «1 commit», «3 commits». */
export const commits = (n: number) => counted(n, "commit", "commits");
const files = (n: number) => counted(n, "file", "files");

/** After the bold version name: «base is 3 commits behind main», «branch is 2 commits behind its tip». */
export const behindBase = (n: number, main: string) => `is ${commits(n)} behind ${main}`;
export const behindBranch = (n: number) => `is ${commits(n)} behind its tip`;
/** The branch was reset: `n` commits on screen are not on it any more. */
export const wentBack = (n: number) => `went back by ${commits(n)}`;
/** What the version on screen lacks: commits of the branch, files not committed in its folder. */
export interface Newer {
  commits: number;
  files: number;
  /** Commits of the version on screen the branch no longer has: it went back, nothing is newer (`Behind.branch.back`). */
  back?: number;
}
const newerWhat = ({ commits: n, files: f, back }: Newer) =>
  [n ? commits(n) : "", back ? `${commits(back)} taken off` : "", f ? `${files(f)} changed` : ""]
    .filter(Boolean)
    .join(", ") || "main merged in";
const versionAt = (at: number | undefined) => (at === undefined ? "" : ` (${moment(at)})`);
/** «2 commits after the version you see (12:41)», «1 commit of the version you see (12:41) is no longer on it». */
const against = (n: Newer, seen: number | undefined) =>
  n.back
    ? `${commits(n.back)} of the version you see${versionAt(seen)} ${n.back === 1 ? "is" : "are"} no longer on it${n.files ? `, ${files(n.files)} changed` : ""}`
    : `${newerWhat(n)} after the version you see${versionAt(seen)}`;

/**
 * The branch has newer code and the version on screen stays: the person moves to it (BehindLine.tsx). `at` — when the code on
 * screen was made (`Pair.codeAt`).
 */
export const NEWER = {
  /** The work goes on, or it is not known to be over. */
  previous: (at: number | undefined) =>
    `You are on the previous version${at === undefined ? "" : `, ${moment(at)}`}`,
  working: (agent: string, n: Newer) => `${agent} is still working, ${newerWhat(n)}`,
  /** Not committed, and no agent known to have finished: it is said, no more. */
  edits: (n: Newer) => `${newerWhat(n)}, not committed`,
  ready: (n: Newer) => (n.back ? "The branch went back" : "A newer version is ready"),
  finished: (agent: string, at: number, n: Newer, seen: number | undefined) =>
    `${agent} finished at ${moment(at)}, ${against(n, seen)}`,
  after: against,
  show: "Show latest",
  showAnyway: "Show latest anyway",
  /** `twinfork review` of an agent whose word has moved the versions in this turn already. */
  kept: (seen: number | undefined) =>
    `The review stays on the version the person sees${versionAt(seen)}: it was brought to your code once in this turn. A line over the pages offers them the newer code, they move to it with “Show latest”.`,
  /** `twinfork replay --reasons` over newer work than the review shows. */
  replay: (seen: number | undefined) =>
    `The review shows an older version of your work${versionAt(seen)}: the steps are played on that one. \`npx --no-install twinfork review\` brings it to your code once a turn; after that the person moves to it with “Show latest”.`,
} as const;

/** The narrow window's short form: «base −3 · branch −2». */
export const behindShort = (side: string, n: number) => `${side} −${n}`;

/** The muted tail of the line, by its state. */
export const reviewingTail = (at: string, tip: string): Piece[] => [
  "reviewing ",
  { code: at },
  " · tip ",
  { code: tip },
];
export const mainTail = (conflicts: number | undefined) =>
  `the branch does not have them${conflicts ? ` · a merge would conflict in ${files(conflicts)}` : ""}`;
export const STOPPED_TAIL = "review stopped";
export const failedTail = (tip: string, error: string): Piece[] => [
  { code: tip },
  ` was not picked up: ${error} · retried every 30 s`,
];

export const BEHIND_BUTTON = {
  details: "Details",
  start: "Start on the new tip",
  update: (main: string) => `Ask the agent to update from ${main}`,
  tryNow: "Try now",
  status: "Environment status",
} as const;

/** «Details»: the heading of each side's commits. */
export const detailsBranch = (branch: string, n: number, at: string): Piece[] => [
  "branch ",
  { code: branch },
  ` · ${commits(n)} the review has not seen (reviewing `,
  { code: at },
  ")",
];
/** The same of a branch that went back: the commits listed are the ones it left. */
export const detailsBack = (branch: string, n: number, at: string): Piece[] => [
  "branch ",
  { code: branch },
  ` · ${commits(n)} no longer on it (reviewing `,
  { code: at },
  ")",
];
export const detailsMain = (main: string, n: number) =>
  `${main} · ${commits(n)} since this review started — the branch does not have them`;
/** The tag of a commit in «Details»: it counts, or it is the review's notes only. */
export const COMMIT_TAG = { code: "code", notes: "notes only · not counted" } as const;
/** The list shows the newest commits; the rest of the range is counted. */
export const moreCommits = (n: number) => `and ${n} more`;

/** Whether a merge into main would conflict now, as «Details» says it (and the bold part of it). */
export const conflictSaid = (main: string, conflicts: string[]): { warn: string; rest: Piece[] } =>
  conflicts.length
    ? {
        warn: `A merge into ${main} now would conflict in ${files(conflicts.length)}`,
        rest: [
          " (",
          ...conflicts.flatMap((f, i): Piece[] => (i ? [", ", { code: f }] : [{ code: f }])),
          ") — checked without touching any folder.",
        ],
      }
    : {
        warn: "",
        rest: [
          `A merge into ${main} now would not conflict — checked without touching any folder.`,
        ],
      };

/** «Send back to agent» asked by «Ask the agent to update from main»: what else goes out. */
export const updateAsked = (main: string, n: number | undefined, conflicts: number | undefined) =>
  `It is also asked to update the branch from ${main}${n ? ` — ${commits(n)} of code it does not have` : ""}${conflicts ? `; a merge now would conflict in ${files(conflicts)}` : ""}.`;
