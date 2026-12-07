// The words of the line «N commits behind» under the compare screen's toolbar, as the
// product words say them («Send back to agent», «review», no «pair»).
// A leaf: plain strings and functions over strings and numbers; the screen (BehindLine.tsx) decides
// which state the line is in and renders the pieces — `code` in the monospace font.
import { counted } from "./labels.js";
import type { Piece } from "./unavailable-words.js";

/** «1 commit», «3 commits». */
export const commits = (n: number) => counted(n, "commit", "commits");
const files = (n: number) => counted(n, "file", "files");

/** After the bold version name: «base is 3 commits behind main», «branch is 2 commits behind its tip». */
export const behindBase = (n: number, main: string) => `is ${commits(n)} behind ${main}`;
export const behindBranch = (n: number) => `is ${commits(n)} behind its tip`;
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
  review: "Review the new tip",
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
