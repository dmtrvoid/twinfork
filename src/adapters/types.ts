// What an agent adapter may ask of the core. An adapter knows one agent (how to open the
// review for it, how it learns its branch and folder, how the work goes back); the core knows
// none. A new agent is a new adapter file next to this one.

/** The review of a branch, ready to open. */
export interface ReviewLink {
  branch: string;
  /** The branch's code now: the commit the review compares, or the newer one it was not moved to (`waiting`). */
  tip: string;
  /** The versions on screen stay on older code: the person moves to the newer. */
  waiting?: true;
  /** The narrow window for an agent's built-in browser: `/review/<branch>?session=<id>`. */
  url: string;
  /** The full portal. */
  portal: string;
  /** The project tells its branches as reasons (`reasons:` of the config, on unless `off`): the agent is asked for them. */
  reasons: boolean;
  /**
   * Both versions stop at a sign-in page and the config names no user (`atSignIn`): what the pair remembers of its last
   * start. Empty on a first start still under way too: nothing is known yet, which is not «no sign-in».
   */
  signIn: SignInStop[];
}

/** What a chat changed that Twinfork could show. */
export interface Showable {
  /** The first files that change what a screen shows; empty — nothing to show. */
  files: string[];
  /** The folder as it was looked at: the next look counts from it. */
  now: FolderState;
  /** The main branch, when the folder is on it: the work needs a branch before a review. */
  onMain?: string;
}

/** Counters for a status line; with what is left to the person, told apart (`Left`): each missing — none. */
export interface ReviewStatus extends Left {
  branch: string;
  accepted: number;
  total: number;
  /** Answers the agent has yet to give: open remarks and open objections it has not answered (`unanswered`). */
  waiting: number;
  /** Of `waiting`: the open remarks. */
  comments: number;
  /** Of `waiting`: the objections to an Effect the agent has not answered. */
  objections: number;
  /** Accepted items the going round has not seen (`Readiness.recheck`): each holds the merge. */
  recheck: number;
  /** A merge without --force would go (src/review/readiness.ts, review/reviewed-code.ts). */
  ready: boolean;
  /**
   * The word of what a merge would answer instead — «merged», «commit first», «stopped»
   * (`MERGE_HOLD`); missing — none of these.
   */
  held?: string;
  /** Why the agent's copy of the review in the branch does not read: its answers are not in these counts. */
  agentFileUnreadable?: Unreadable;
}

/**
 * The pair keeper holds as many live reviews as it may: `ensureReview` does not start another one
 * and never stops one itself. The person decides in the portal; an adapter does not hold the agent's turn
 * for it.
 */
export class ReviewLimitError extends Error {
  constructor(
    message: string,
    /** How many reviews are live. */
    readonly live: number,
    /** The review the person would stop first: the one that has not been started for longest. */
    readonly oldestBranch: string,
    /** Where to stop it: the portal's «Branches» screen. */
    readonly portal: string,
  ) {
    super(message);
    this.name = "ReviewLimitError";
  }
}

/**
 * The review did not come up because the snapshot of the work not committed in the folder was not taken: the message is
 * the reason, with the way on (commit the work, or fix the cause and start again). A hook tells the agent (decision
 * 2026-11-15); `ensureReview` throws it for this reason alone, other failures stay silence.
 */
export class ReviewSnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReviewSnapshotError";
  }
}

export interface AgentSessionInfo {
  /** The agent's own session id. */
  id: string;
  /** «claude-code», «generic». */
  agent: string;
  /**
   * A link that opens this session's chat in the agent's own app, the cursor where the person types (decision
   * 2026-11-20, «↩ Chat»); the adapter builds it, the core only opens it. None — the agent has no such app
   * (a terminal, say): the review shows no «↩ Chat».
   */
  chat?: string;
}

/** What the pair keeper knows of a session: its branch, for the narrow window's warning. */
export interface AgentSession extends AgentSessionInfo {
  dir: string;
  branch: string;
  seenAt: number;
}

/** A session's turn: a prompt began it; a stop was held, the agent goes on; it ended. */
export type TurnState = "began" | "goes-on" | "ended";

import type { FolderState } from "../chat-work.js";
import type { Left } from "../review/commit-words.js";
import type { MergeNews } from "../review/merge-news.js";
import type { Unreadable } from "../review/types.js";
import type { EarlierWork } from "../text/new-branch-words.js";
import type { SignInStop } from "../text/sign-in-words.js";
import type { WakeState } from "../types.js";

export type { WakeState };

/** A command Twinfork runs to continue an agent session that has ended: where, what, where its output goes. */
export interface ResumeCommand {
  cwd: string;
  command: string;
  args: string[];
  log: string;
}

/** What an adapter's command line gets from the process: the hook's stdin and stdout. */
export interface AdapterIo {
  stdin(): Promise<string>;
  out(s: string): void;
}

/**
 * One agent, as the core sees it: the registry (`registry.ts`) lists these, the core never names
 * an agent. Everything else about an agent stays in its adapter file.
 */
export interface AgentAdapter {
  /** `twinfork adapter <name> <event>`; also the `agent` of its sessions. */
  name: string;
  /**
   * The variables the agent's own session puts into the environment of whatever it starts (a
   * socket and its token, say): they describe that session, not the project, so they must not
   * reach the services of a pair when the agent's hook started the pair keeper.
   */
  sessionEnv: RegExp;
  /**
   * The id of the agent's session that started a command, from the command's environment; null — no session of this agent did.
   * The same id as its hooks say: with it the keeper knows whose word `review --reasons-follow` was.
   */
  shellSession?(env: NodeJS.ProcessEnv): string | null;
  /**
   * The scheme of the links of its sessions' chats (`AgentSessionInfo.chat`): the keeper keeps and
   * opens a chat link only of the scheme the session's own adapter names. None — its sessions have no chat to go back to.
   */
  chatScheme?: string;
  /**
   * The person asked, in the chat `sessionId`, for a review of `branch` (the agent ran `twinfork review`, or answers its
   * comments and tasks): from now on that chat follows this review, and no other one does. `dir` as in `wakeState`, `root` —
   * the folder the chat works in. Never throws.
   */
  asked?(dir: string, sessionId: string, branch: string, root: string): Promise<void>;
  /** `twinfork <event>` called by the agent's hooks and status line; returns the exit code. */
  run(event: string, ctx: AdapterContext, io: AdapterIo, args?: readonly string[]): Promise<number>;
  /**
   * Who would pick up comments sent back to the session `sessionId` (the portal says it before the
   * click); `dir` is the adapter's own state folder (`AdapterContext.stateDir`). Without it the
   * portal assumes `none`.
   */
  wakeState?(dir: string, sessionId: string): WakeState;
  /**
   * The sessions the adapter remembers on `branch` that have not ended (`dir` as in `wakeState`): the keeper's own list
   * starts empty after a restart, and a session that listens must not be taken for gone.
   */
  openSessions?(dir: string, branch: string): string[];
  /**
   * The process of the session `sessionId` was found gone at `at`, and no hook of it said so (`dir` as in `wakeState`): the
   * adapter remembers it as ended. Never throws.
   */
  sessionGone?(dir: string, sessionId: string, at: number): void;
  /**
   * How to continue the newest ended session that worked on `branch` (`dir` as in `wakeState`),
   * in the permission mode it had; null when there is none or it may not be continued.
   */
  resumable?(dir: string, branch: string): ResumeCommand | null;
  /** How to install the agent's plugin, for `twinfork plugin`; `packageRoot` holds the marketplace. */
  install?(packageRoot: string): string[];
  /** The commands that take the agent's plugin off this machine, for `twinfork reset` to name; empty — it is not installed. */
  uninstall?(): string[];
  /** The agent on this machine: what `npx twinfork` says about it (a first run must not end in silence). */
  check?(packageRoot: string): AgentCheck;
  /** Nothing lacks, yet no session works on `branch`: how to get one there, for «How to connect an agent». */
  connect?(branch: string): string[];
}

export interface AgentCheck {
  /** Nothing lacks for its sessions to show up. */
  ready: boolean;
  /** What is missing and how to fix it, or that it is ready; empty — the agent is not on this machine. */
  lines: string[];
}

/** The merges Twinfork made in a repository, as a session waiting for one asks of them. */
export interface Merges {
  /** The last merge of `branch`; null — none. One file read: it may be asked every second. */
  last(branch: string): Promise<MergeNews | null>;
  /** The branch the folder is on now; null — on none, or the folder does not say. Asks git. */
  folderBranch(): Promise<string | null>;
}

export interface AdapterContext {
  /**
   * Start or reuse the review pair of `branch` — by default the one checked out in `cwd` — without a
   * browser, and tell the pair keeper which session works on it. Null when there is nothing to review:
   * no repository, no config, no main, no branch (detached), the main branch itself, or neither commits
   * ahead of main nor work not committed (its snapshot is reviewed); `nothingToCompare` (context.ts) says which.
   */
  ensureReview(
    cwd: string,
    session?: AgentSessionInfo,
    branch?: string,
  ): Promise<ReviewLink | null>;
  /**
   * The same for a hook, which nobody asked for a review: it follows one that is there and never starts one — null when the
   * branch of `cwd` has none, or the person stopped it (`opensRounds`).
   */
  followReview(cwd: string, session: AgentSessionInfo): Promise<ReviewLink | null>;
  /**
   * Is a review of one of these branches still open: not stopped by the person or by its merge, and not merged past Twinfork
   * (the folder still on the branch — it may have new work). Read from Twinfork's files alone: every stop of a chat that asked asks it.
   */
  reviewOpen(cwd: string, branches: readonly string[]): Promise<boolean>;
  /** The branch of `cwd`; null — on none. */
  branch(cwd: string): Promise<string | null>;
  /** The folder of `cwd` as it is now, for `showable` later. Starts nothing. */
  folder(cwd: string): Promise<FolderState>;
  /** What changed in the folder since `start` that a screen shows. Starts nothing. */
  showable(cwd: string, start: FolderState): Promise<Showable>;
  /**
   * The work the branch of `cwd` already has that main does not: what a new request would be mixed with. Null — none, on main,
   * or a repository not reviewed in Twinfork.
   */
  earlierWork(cwd: string): Promise<EarlierWork | null>;
  /** The review counters of `branch` — by default the one in `cwd`; null when it has no review. */
  status(cwd: string, branch?: string): Promise<ReviewStatus | null>;
  /** The folder the branch of `cwd` is checked out in: the agent may work in a folder inside it. */
  root(cwd: string): Promise<string>;
  /**
   * Folder for an adapter's own small state (`.twinfork/state/adapters/<agent>/`). Fails in a repository with no
   * `.twinfork/config.yml`: hooks run in every repository of the machine, and nothing is written where Twinfork is not used.
   */
  stateDir(cwd: string, agent: string): Promise<string>;
  /** The merges of the repository of `cwd`; the repository is found once, here. */
  merges(cwd: string): Promise<Merges>;
  /** Do the two commits of the repository at `cwd` differ in the project's code (`codeMoved`, src/git)? */
  codeMoved(cwd: string, from: string, to: string): Promise<boolean>;
  /**
   * The parts of changes told in the folder's `.twinfork/reasons.json` that no way leads to (`AgentReasons.unled`); none — the branch
   * has no review, is not told as reasons, or every part has its way. Reads only.
   */
  partsWithoutWay(cwd: string): Promise<string[]>;
  /**
   * The block for the agent's instructions (src/adapters/agents-block.ts) when the repository of
   * `cwd` is reviewed in Twinfork (has `.twinfork/config.yml`); null otherwise. Reads only.
   */
  guide(cwd: string): Promise<string | null>;
  /**
   * The session started on the branch of `cwd`: the keeper is started if needed and shows the
   * session on «Branches» before any change. Nothing when the repository is
   * not reviewed in Twinfork, or `cwd` is on main or on no branch.
   */
  connect(cwd: string, session: AgentSessionInfo): Promise<void>;
  /**
   * Where the session's turn is, told to a running keeper; none is started for that. In a repository not reviewed in
   * Twinfork — nothing, and no process: it is asked at every prompt of every session on the machine. Never fails.
   * With it goes the process of the session the hook runs in, when it can be told (session-process.ts): a turn is not claimed past it.
   * `waits` — it ended with work of the agent's own still going, which wakes it: the agent has not stopped.
   */
  turn(cwd: string, session: AgentSessionInfo, state: TurnState, waits?: boolean): Promise<void>;
  /** The session ended: a running keeper forgets it; none is started for that. */
  disconnect(cwd: string, sessionId: string): Promise<void>;
}
