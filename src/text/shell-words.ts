// The words of the workspace's canvas when no review is open in it: the portal's start (main's words) and an
// empty list of branches.
import { counted } from "./labels.js";

export const EMPTY_CANVAS = {
  /** Reviews none yet, branches on the left. */
  noReviews:
    "No reviews yet. Branches are on the left: “Start review” starts a review of any of them.",
  /** A review is starting: the canvas opens it once it is up. */
  starting: "Review starting — it opens here once both versions respond.",
  /** No branch to review at all. */
  noBranches: {
    title: "Waiting for an agent",
    text: "Start an agent in a worktree of this repository: with the Claude Code plugin it shows on the left as soon as its session starts, and its work after each turn — committed or not. Or, from a branch’s folder:",
    command: "npx twinfork review",
  },
} as const;

// The review sidebar and the status of a review. Main's words where a thing already
// had one; the rows' right-hand words are the frames' (lower case, except «Ready»).

/** The sidebar: its head, its sections, its rows, its foot. */
export const SIDEBAR = {
  brand: "Twinfork",
  /** The narrow window's list: «Twinfork · branches». */
  branchesPage: "branches",
  shortcuts: "Shortcuts",
  shortcutsLabel: "Keyboard shortcuts",
  navLabel: "Reviews",
  reviews: "Reviews",
  gone: "Reviews without a branch",
  branches: "Branches",
  inWorktrees: "In worktrees",
  otherBranches: "Other branches",
  byDate: "by commit date",
  /** The list could not be read: the keeper's own words stand in its place. */
  noBranches: "No branches yet: an agent’s branch shows here as soon as its session starts.",
  startReview: "Start review",
  starting: "Starting…",
  /** A stopped review's row: the same start, shorter. */
  start: "Start",
} as const;

/** The branches in the middle of the screen while no review is open. */
export const BRANCH_TABLE = {
  title: "Branches to review",
  branch: "Branch",
  commit: "Last commit",
  author: "Author",
  size: "Size",
  files: (n: number) => `${n} ${n === 1 ? "file" : "files"}`,
  /** A worktree's branch with work in it and no commit of its own: main's last commit is not its work. */
  noCommits: "No commits yet",
} as const;

/** A review's right-hand word in a row of the sidebar. */
export const REVIEW_WORD = {
  ready: "Ready",
  failed: "failed",
  stopped: "stopped",
  starting: "starting",
  readyToMerge: (n: number) => `ready to merge · ${n}`,
  accepted: (accepted: number, total: number) => `${accepted}/${total}`,
  /** The branch of a review is gone: the right-hand word, by what became of it. */
  gone: { "branch-gone": "branch deleted", merged: "merged into main", reset: "reset to main" },
  /** Under the branch name: the folder of the branch is gone, the branch is not. */
  worktreeGone: "Branch worktree removed",
  /** Under the branch name: the branch was set back to main, the reviewed commit is not there. */
  reset: (sha: string) => `Reviewed commit ${sha.slice(0, 7)} is not in main`,
  /** Under the branch name: the branch's newest commit was not taken up. */
  followed: (tip: string) => `New commit ${tip} not picked up`,
} as const;

/** The status of a review in the canvas (and on the narrow window's own page). */
export const STATUS_WORD = {
  openReview: "Open review",
  stop: "Stop environments",
  start: "Start environments",
  more: "More",
  remove: "Remove review…",
  notFound: "review not found",
  back: "Back to reviews",
  noOutput: "no output yet",
  fullLog: "Full log",
  restart: (step: string) => `Restart from step “${step}”`,
  /** Under «Stopped»: what stays (the words of the limit dialog). */
  stopped: "Databases, worktrees and item decisions stay; “Start” brings it back.",
  respond: "Both versions respond.",
  startingTitle: "Review starting.",
  startingWithDb:
    "Both versions install dependencies, start Postgres, run migrations and the seed — this takes minutes.",
  startingNoDb: "Both versions install dependencies and start servers — this takes minutes.",
  startingEnd: "The review opens with a button once both versions respond.",
  /**
   * «Follow the branch»: the switch under the title. On, a review of a branch the agent keeps
   * working on is brought to its new code by itself — a running one as ever, a stopped one started — and its old
   * version goes: one pair per branch, nothing piles up.
   */
  follow: {
    label: "Follow the branch",
    on: "When the agent commits new code, this review rebuilds and starts by itself. The old version goes; it never makes a second one.",
    off: "New code of the branch waits for you: “Review the new tip” on the review screen starts it.",
    failed: "Follow the branch failed",
  },
  /** The review's newest commit was not taken up: the keeper's reason, then what happens. */
  followed: (reason: string) =>
    `${reason.replace(/\.$/, "")}. The review stays on the previous commit; it retries at the next branch check.`,
  /** Under a failed step or a failing page: the message with what Twinfork knows, and the two ways it goes to the agent. */
  agent: {
    send: "Send back to agent",
    sending: "Sending…",
    sent: "Sent to the agent",
    copy: "Copy message",
    copied: "Copied",
    whole: "Show the whole message",
    less: "Show less",
    failed: "Send back failed",
  },
  tabs: { versions: "URLs", steps: "Steps", logs: "Logs" },
  logsLoading: "loading…",
  logsEmpty: "log is empty",
} as const;

/** The command that brings an archived review of the branch back; `branch` — the word as a shell takes it. */
export const restoreCommand = (branch: string): string => `npx twinfork review ${branch} --restore`;

/** The dialog over the limit of live reviews, and the one before a review is removed. */
export const REVIEW_DIALOG = {
  limitTitle: "Stop the oldest review",
  limitKept: "Databases, worktrees and item decisions stay; “Start” brings it back.",
  cancel: "Cancel",
  removeTitle: "Remove review",
  removeText:
    "Both versions stop; their databases and worktrees are deleted. The branch itself stays. Item decisions are archived: “Start review” begins without them. To get them back, start the review with",
  /** After the command (`restoreCommand`). */
  removeTextTail: "instead.",
  removeConfirm: "Remove review",
} as const;

/**
 * Work not committed under review: the strip over the
 * review list while the branch's version is a snapshot of the agent's folder, and the agent on «Branches».
 */
export const SNAPSHOT = {
  title: (time: string) => `Not committed · snapshot ${time}`,
  text: (files: number, following: boolean) =>
    `${counted(files, "uncommitted file", "uncommitted files")} of the agent's folder. ${following ? `A new snapshot once edits are quiet for ${QUIET_S} s.` : "A new snapshot comes after each agent turn."}`,
  back: "Back to the commit",
} as const;

/** How long «Always show latest» waits for the edits to be quiet, in seconds (`QUIET_MS`, src/pairs/uncommitted.ts). */
export const QUIET_S = 5;

/** «12 s ago», «3 min ago», «2 h ago». */
export const ago = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return `${Math.floor(s / 3600)} h ago`;
};

const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);
/** The shape of `BrokenWork` (types.ts), restated: this file is a leaf. */
type Broken = { file: string } & (
  | { why: "syntax"; said: string }
  | { why: "file"; from: string }
  | { why: "name"; name: string; from: string }
);
const brokenWhat = (b: Broken): string => {
  const file = fileName(b.file);
  if (b.why === "syntax") return `${file} does not parse: ${b.said.replace(/[.\s]+$/, "")}.`;
  if (b.why === "file") return `${file} imports “${b.from}”, but there is no such file.`;
  return b.name === "default"
    ? `${file} imports the default export of ${fileName(b.from)}, but it has none.`
    : `${file} imports “${b.name}”, but ${fileName(b.from)} does not export it.`;
};

/**
 * The line over the review list while the branch's folder has work the review does not show: what changed and when,
 * and the two ways to see it.
 */
export const UNCOMMITTED = {
  title: (files: string, when: string) => `Not committed: ${files} changed · ${when}`,
  /** One or two paths by name; more — the first and how many more. */
  files: (names: readonly string[], count: number) =>
    count <= 2 ? names.join(", ") : `${names[0]} and ${count - 1} more files`,
  onCommit: "The review shows the last commit. The folder has newer work.",
  onSnapshot: (time: string) =>
    `The review shows the snapshot of ${time}. The folder has newer work.`,
  following: `Always show latest is on: the review takes the edits once they are quiet for ${QUIET_S} s.`,
  brokenTitle: "Edits in progress · the new version is not whole yet",
  /** What is broken, then what the review does about it. */
  broken: (b: Broken) =>
    `${brokenWhat(b)} The review stays on the previous version and takes the next one by itself once this is fixed.`,
  showAnyway: "Show it anyway",
  show: "Show latest",
  taking: "Taking…",
  always: "Always show latest",
  stop: "Stop following",
  failed: "Could not show the latest work",
} as const;

/** The agents an adapter speaks for, by their names (`AgentAdapter.name`). */
export const AGENT_NAME: Record<string, string> = { "claude-code": "Claude Code" };
export const AGENT_MARK = {
  connected: (agent: string) => `${AGENT_NAME[agent] ?? agent} connected`,
  noChanges: "no changes yet",
} as const;
