// What an agent adapter may ask of the core. An adapter knows one agent (how to open the
// review for it, how it learns its branch and folder, how the work goes back); the core knows
// none. A new agent is a new adapter file next to this one.

/** The review of a branch, ready to open. */
export interface ReviewLink {
  branch: string;
  /** The commit of the branch the review compares. */
  tip: string;
  /** The narrow window for an agent's built-in browser: `/review/<branch>?session=<id>`. */
  url: string;
  /** The full portal. */
  portal: string;
}

/** Counters for a status line. */
export interface ReviewStatus {
  branch: string;
  accepted: number;
  total: number;
  /** Of `accepted`, what was never on screen; missing — none. */
  unseen?: number;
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
   * The scheme of the links of its sessions' chats (`AgentSessionInfo.chat`): the keeper keeps and
   * opens a chat link only of the scheme the session's own adapter names. None — its sessions have no chat to go back to.
   */
  chatScheme?: string;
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
   * How to continue the newest ended session that worked on `branch` (`dir` as in `wakeState`),
   * in the permission mode it had; null when there is none or it may not be continued.
   */
  resumable?(dir: string, branch: string): ResumeCommand | null;
  /** How to install the agent's plugin, for `twinfork plugin`; `packageRoot` holds the marketplace. */
  install?(packageRoot: string): string[];
  /**
   * What `npx twinfork` says about the agent on this machine (a first run must
   * not end in silence): what is missing and how to fix it, or that it is ready; empty — the agent
   * is not on this machine.
   */
  check?(packageRoot: string): string[];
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
  /** The review counters of `branch` — by default the one in `cwd`; null when it has no review. */
  status(cwd: string, branch?: string): Promise<ReviewStatus | null>;
  /** The folder the branch of `cwd` is checked out in: the agent may work in a folder inside it. */
  root(cwd: string): Promise<string>;
  /** Folder for an adapter's own small state (`.twinfork/state/adapters/<agent>/`). */
  stateDir(cwd: string, agent: string): Promise<string>;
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
  /** The session ended: a running keeper forgets it; none is started for that. */
  disconnect(cwd: string, sessionId: string): Promise<void>;
}
