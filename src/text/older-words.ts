// The words of «pick a commit of the branch» —
// the commit pill and its list in the panel's head, the line «Older commit …» over the canvas, the read-only review on
// an older commit and the keeper's refusals. A leaf: plain strings and functions over strings and numbers; the screen
// renders the pieces — `code` in the monospace font.
import { counted } from "./labels.js";
import type { Piece } from "./unavailable-words.js";

/** The short form of a commit everywhere on the screen. */
export const short = (sha: string) => sha.slice(0, 7);

/** The branch version's name on the screen: «branch», or the older commit it stands on. */
export const branchWord = (older: string | undefined) => (older ? short(older) : "branch");

/** The keeper's answer to `at` that is not a commit of the branch. */
export const notBranchCommit = (at: string, branch: string, main: string) =>
  `${at} is not a commit of ${branch} (one of ${main}..${branch})`;

/** The keeper's refusal of a decision while the pair is on an older commit. */
export const olderRefusal = (sha: string) =>
  `the review is on an older commit ${short(sha)}: decisions are made on the latest commit — go back with «To latest»`;

export const PICKER = {
  /** The pill's name for a screen reader and the hint. */
  label: "Commit of the branch",
  heading: (branch: string) => `Commits on ${branch}`,
  against: (main: string) => `each one against base · ${main}`,
  latest: "latest",
  round: (n: number) => `Round ${n}`,
  notesOnly: "only .twinfork/ — the screen is the same as the commit below",
  foot: "An older commit: the branch version restarts on it, base stays as is. Decisions are made on the latest commit.",
  loading: "Reading the commits…",
  failed: (error: string) => `The commits were not read: ${error}`,
  moveFailed: "The branch version did not move to the commit",
} as const;

/** «agent · 14:05» under a commit's subject. */
export const commitSub = (author: string, time: string) => `${author} · ${time}`;

const roundTail = (round: number | null) => (round ? ` · round ${round}` : "");
/** The line over the canvas on an older commit. */
export const olderLine = (sha: string, subject: string, round: number | null): Piece[] => [
  "Older commit ",
  { code: short(sha) },
  ` “${subject}”${roundTail(round)}`,
];
export const aheadTail = (n: number) => `the branch is ${counted(n, "commit", "commits")} ahead`;
export const toLatest = (tip: string | null) => (tip ? `To latest ${short(tip)}` : "To latest");
/** The narrow window's two lines. */
export const olderShort = (sha: string, round: number | null) =>
  `Older commit ${short(sha)}${roundTail(round)}`;

/** At the end of the list on an older commit. */
export const READ_ONLY =
  "Read only: decisions belong to the latest commit. «To latest» — back to the review.";
/** The hint of a switched-off decision. */
export const READ_ONLY_HINT = "On an older commit the review is read only";
