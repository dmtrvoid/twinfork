// Shared shapes of a review pair: persisted in .twinfork/state/<hash>.json and streamed
// to the portal as-is.

export type Side = "base" | "branch";
export const SIDES: readonly Side[] = ["base", "branch"];
export const otherSide = (s: Side): Side => (s === "base" ? "branch" : "base");

export type StepId = "worktree" | "deps" | "database" | "migrate" | "seed" | "start" | "health";
export const STEP_IDS: readonly StepId[] = [
  "worktree",
  "deps",
  "database",
  "migrate",
  "seed",
  "start",
  "health",
];

export type StepState = "pending" | "running" | "done" | "failed" | "skipped";

export interface Step {
  side: Side;
  id: StepId;
  state: StepState;
  /** What actually ran, shown next to the step. */
  command?: string;
  startedAt?: number;
  finishedAt?: number;
  exitCode?: number;
  /** Last lines of output, newest last. */
  tail: string[];
  /** One-line cause when failed, taken from the real output. */
  error?: string;
  /**
   * What this run of the step said to the person (what a long wait is about, an edit of theirs no version gets), oldest
   * first: the terminal prints each once, also after the step has ended; the tail keeps them too.
   */
  notes?: string[];
  /**
   * While its command runs: the command's process group and when its leader started (`processStart`). It outlives a
   * keeper killed hard; the next keeper ends it by these, only while it is still that command.
   */
  pid?: number;
  pidStart?: string;
}

export interface SideState {
  /** Worktree of this version. */
  dir: string;
  sha: string;
  dbDir: string;
  /** Step logs (`<step>.log`) and service output (`service-<name>.log`). */
  logs: string;
  dbPort: number;
  /** Service name → port. */
  ports: Record<string, number>;
  /**
   * Service name → port of its proxy: the address the compare screen's frames open. The pair's for
   * its whole life, as the ports above; missing in state saved before it.
   */
  proxyPorts?: Record<string, number>;
  /** Service name → process group id while running. */
  pids: Record<string, number>;
  /** Service name → when its process started (`processStart`): tells it from a stranger with the same pid. */
  pidStarts?: Record<string, string>;
  /** Services this version has no folder for (a service added or removed by the branch). */
  absent?: string[];
  /**
   * Service name → whether it answers HTML on «/», as the `health` step of this start heard it: the
   * keeper's proxies take it and do not ask «/» again. A service not here did not answer within the
   * probe's wait (its first page compiles) — it is asked later, by the screen's view.
   */
  html?: Record<string, boolean>;
  /**
   * Service name → the path of the sign-in page its «/» led to (`firstPage`, src/web-service.ts), heard by the same look
   * as `html`. A service not here showed no sign-in form there, or its page was not read. `review` and the notice of an
   * agent's hook say it when both versions are on one and the config names no user (`atSignIn`).
   */
  signIn?: Record<string, string>;
  /**
   * Service name → what its health path still answered when the `health` step of this start stopped waiting: an HTTP 5xx
   * (`status`) — the server runs, its page fails: the health path, or the first of the config's `routes` (404 or 5xx) —
   * the line of its log that names why (`cause`, "" — none) and the log's last lines (`tail`). The
   * version is up all the same: the review opens with the page as it is, and the pair's screen and the CLI say whose page fails.
   */
  failing?: Record<string, { status: number; path: string; cause: string; tail?: string[] }>;
  steps: Step[];
  /** What the packages in this version's folder were installed from (`installStamp`, src/pairs/installed.ts); absent — not known, install. */
  installed?: string;
  /** Seed ran on this database; a reused pair keeps its data and skips it. */
  seeded: boolean;
  /** The database was made and is not whole yet: the user of `login.create` and the «after seeds» point are to come. */
  filling?: boolean;
  /** What the user of `login.create` was made by when the database was filled (`userStamp`); absent — no user was made. */
  loginUser?: string;
  /**
   * The config this version was last brought up under (`configStamp`, src/config/load.ts): another one is a new
   * environment, and a reuse brings both versions up again. Missing in state saved before it — taken as unchanged.
   */
  config?: string;
  /**
   * When this version's database last got its data anew — made and seeded, seeded again, reset to a
   * point (ms). What the person's clicks did before it is gone.
   */
  filledAt?: number;
  /**
   * This version's Postgres was found not running under a running review —
   * `since` the last look that saw it up, `until` the run that brought it up again (absent: still down). What the
   * screen found in between is the dead database's, not the branch's: the review drops it once it is up
   * (src/review/store.ts, `dbRevived`).
   */
  dbDown?: { since: number; until?: number };
  /**
   * The services whose proxy port is new to this version — handed out, or
   * replaced — and whose origin may hold what the browser kept for another version on it. The first page through each
   * clears that origin's storage (`Clear-Site-Data`), and the service leaves the list.
   */
  clearSite?: string[];
}

/**
 * Git-only signals about the agent's work; nothing is removed automatically. `merged` — the commit the review looked at
 * is in main; `reset` — the branch's tip is in main but that commit is not (the branch was set back to main after main
 * moved on).
 */
export type Liveness = "active" | "worktree-gone" | "merged" | "reset" | "branch-gone";

/**
 * The branch commit the review stands on: a snapshot's own commit is no commit of the branch, the one it was taken on
 * is.
 */
export const reviewedCommit = (p: Pick<Pair, "snapshot" | "committed" | "sides">): string =>
  p.snapshot?.tip ?? p.committed ?? p.sides.branch.sha;

/** Work not committed in the branch's folder that the review does not show (`Pair.uncommitted`). */
export interface Uncommitted {
  /** The first few paths, as git names them. */
  files: string[];
  /** How many paths in all. */
  count: number;
  /** When the work last changed (ms). */
  at: number;
}

export type PairStatus = "starting" | "ready" | "failed" | "stopped";

/** Postgres `cluster_name` of a version: shows in `ps` and in the portal. */
export const clusterName = (hash: string, side: Side) => `twinfork-${hash}-${side}`;

/** What a port of a version is for: its Postgres, a service, or a service's proxy. */
export type PortSlot = { role: "postgres" } | { role: "service" | "proxy"; name: string };
export type HeldPort = PortSlot & { port: number };

/**
 * Every port a version holds, with what it is for — the one list: the pair's ports for the machine
 * (`pairPorts`) and the keeper's port book (src/pairs/ports.ts) both read it. A new port field of
 * `SideState` goes here, or another pair is given it.
 */
export const versionPorts = (
  st: Pick<SideState, "dbPort" | "ports" | "proxyPorts">,
): HeldPort[] => [
  { role: "postgres", port: st.dbPort },
  ...Object.entries(st.ports).map(([name, port]) => ({ role: "service" as const, name, port })),
  ...Object.entries(st.proxyPorts ?? {}).map(([name, port]) => ({
    role: "proxy" as const,
    name,
    port,
  })),
];

/** Ports a pair holds (databases, services and their proxies of both versions), even while stopped. */
export const pairPorts = (p: Pair): number[] =>
  SIDES.flatMap((s) => versionPorts(p.sides[s]).map((h) => h.port));

export interface Pair {
  hash: string;
  /** Folder with both versions: worktrees, Postgres data, logs. */
  dir: string;
  branch: string;
  /** Last commit subject of the branch, to tell pairs apart. */
  subject: string;
  /** Where review was started: an agent worktree (absolute path) or a plain branch. */
  source: { kind: "worktree"; path: string } | { kind: "branch" };
  liveness: Liveness;
  /** The human's intent: only stop and start change it. */
  desired: "running" | "stopped";
  /** Derived from `desired` and the steps; never set by hand. */
  status: PairStatus;
  createdAt: number;
  /** When it was last started (created, brought to new commits, or started after a stop). */
  startedAt?: number;
  /** The branch's newest commit could not be taken up (a new round): which, and why; gone once it is. */
  follow?: { tip: string; error: string };
  /**
   * The tip of main when the review started (the pair was made) — main's commits after
   * it are the ones «base is N commits behind main» counts; missing in state saved before it.
   */
  mainAt?: string;
  /** Code the review has not seen, on either side; missing — neither side is behind. */
  behind?: Behind;
  /** The points both databases can be reset to; missing — none made yet. */
  points?: DbPoint[];
  /** The point both databases were last reset to; missing — they go on from their seed. */
  onPoint?: string;
  /**
   * The branch's version is a snapshot of the work not committed where the branch
   * is open (`sides.branch.sha` is the snapshot commit, on top of `tip`); missing — the branch's commit.
   */
  snapshot?: {
    tip: string;
    at: number;
    files: number;
    /** The folder's work when it was taken (`FolderWork.sig`): the same — nothing newer to show. */
    sig?: string;
    /** The agent's own files as the folder had them, when it has not committed them (a tree, `agentTreeOf`). */
    agent?: string;
  };
  /**
   * The snapshot the branch's version runs was committed since as this commit, the same code to the line: the review
   * stands on it, nothing was built again and no round opened. Missing — the version runs the branch's own commit.
   */
  committed?: string;
  /**
   * Work in the branch's folder the review does not show — not committed, and not the snapshot the branch's version
   * is: the line «Not committed: … changed · N s ago». Missing — the review shows the folder.
   */
  uncommitted?: Uncommitted;
  /**
   * When the code the branch's version shows was made: the commit's time, a snapshot's own. Missing — a review last started before
   * this was kept.
   */
  codeAt?: number;
  /**
   * The older commit of the branch the person stopped its version on (`sides.branch.sha`); the pair does not
   * follow the tip and the review is read-only until it goes back to the tip. Missing — the pair follows the tip.
   */
  older?: string;
  /**
   * The branch began on another branch's work and is compared with that point (`sides.base.sha`). Missing — it is compared
   * with main; gone once main has that work: the same commit is the merge-base then.
   */
  start?: BranchStart;
  /**
   * The person ticked «follow the branch» — a stopped review starts itself on the branch's new
   * code (as a running one is moved), instead of only saying «new commit». One pair per branch: the move replaces the
   * old version, nothing piles up. Missing — off.
   */
  autoFollow?: boolean;
  /**
   * Stopped by the merge made in the review: it is over, and its screen says so when the branch is deleted too. Gone with any
   * start. The branch's new code does not start it again: that takes the person's word, as after a stop of their own.
   */
  mergeStopped?: true;
  sides: Record<Side, SideState>;
}

/** Where a branch began, when it began on work main does not have (src/branch-start.ts). */
export interface BranchStart {
  /** The branch it began on. */
  from: string;
  /** The commit: what the review compares the branch with. */
  sha: string;
  /** When it began (ms). */
  at: number;
}

/** The branch's new code starts this review while it is stopped: only when the person marked it so. */
export const followsStopped = (p: Pick<Pair, "autoFollow">): boolean => p.autoFollow === true;

/** The branch's new code shows in this review: it is up and offers it (`BehindLine`), or starts for it (`followsStopped`). */
export const opensRounds = (p: Pick<Pair, "desired" | "autoFollow">): boolean =>
  p.desired === "running" || followsStopped(p);

/**
 * A point of the pair's databases — a copy of the app's database in
 * each version's own Postgres (src/db/points.ts). The pair can be reset to it only once both
 * versions hold their copy.
 */
export interface DbPoint {
  /** Names the copy in each version's Postgres (`pointDatabase`). */
  id: string;
  name: string;
  /** «after seeds»: made by the pair itself right after the seed, not by the person. */
  auto: boolean;
  /** The data before the review's own user was made (`login.create`): what a guest is shown. The pair's own too. */
  guest?: true;
  /** Each version's copy: when it was made, and the version's commit then (whose migrations it has). */
  sides: Partial<Record<Side, { at: number; sha: string }>>;
}

/** The points both versions hold a copy of: the ones the pair can be reset to. */
export const wholePoints = (pair: Pick<Pair, "points">): DbPoint[] =>
  (pair.points ?? []).filter((p) => SIDES.every((side) => p.sides[side]));

/** The point of the databases as they were seeded, for «Start over»; undefined — no database, or no such point. */
export const seededPoint = (pair: Pick<Pair, "points"> | null): DbPoint | undefined =>
  pair ? wholePoints(pair).find((p) => p.auto && !p.guest) : undefined;

/** The point without the review's user; undefined — its script made none, or the user came with the seed. */
export const guestPoint = (pair: Pick<Pair, "points"> | null): DbPoint | undefined =>
  pair ? wholePoints(pair).find((p) => p.guest) : undefined;

/**
 * The life of the pair's databases: when they last got their data anew — made and seeded, seeded
 * again, reset to a point — the later of the two versions'. What the person's clicks wrote before it is gone: the review
 * drops their items (src/review/service.ts), the pair keeper forgets the tables they parted (src/backend/pair-backend.ts);
 * one formula for both. A pair saved before the mark whose database was seeded got it no
 * earlier than the pair was made. Undefined — never (no database).
 */
export const dbLife = (pair: {
  createdAt: Pair["createdAt"];
  sides: Record<Side, Pick<SideState, "filledAt" | "seeded">>;
}): number | undefined =>
  Math.max(
    ...SIDES.map((s) => pair.sides[s].filledAt ?? (pair.sides[s].seeded ? pair.createdAt : 0)),
  ) || undefined;

/**
 * The times a version's Postgres was down under the running review and is up again (`dbDown` with its
 * `until`) — what the screen found in them leaves the review (src/review/store.ts, `dbRevived`).
 */
export const dbDownTimes = (pair: {
  sides: Record<Side, Pick<SideState, "dbDown">>;
}): Array<{ since: number; until: number }> =>
  SIDES.flatMap((s) => {
    const down = pair.sides[s].dbDown;
    return down?.until === undefined ? [] : [{ since: down.since, until: down.until }];
  });

/** A commit the review has not seen; `code` — it changes code outside `.twinfork/` (it counts). */
/** One commit of a branch as the commit pill lists it (`GET /api/pairs/:hash/commits`). */
export interface BranchCommit {
  sha: string;
  subject: string;
  author: string;
  /** Committer time, ms. */
  at: number;
  /** It changes the project's code (outside `.twinfork/`). */
  code: boolean;
}

/**
 * The branch's commits, `main..tip`, newest first; `main` — what they are counted from: main's short name, or the branch
 * this one began on (`Pair.start`).
 */
export interface BranchCommits {
  tip: string;
  main: string;
  commits: BranchCommit[];
}

export interface BehindCommit {
  sha: string;
  subject: string;
  code: boolean;
}

/**
 * What moved since the commits the review is on. A side is here
 * only when it holds other code (outside `.twinfork/`, as the merge guard counts): the
 * agent's answers and our own «Send back to agent» commit count for nothing.
 */
export interface Behind {
  /** The branch tip is another change than the one on screen, whichever way the branch went (`branchMoved`, src/pairs/behind.ts). */
  branch?: {
    tip: string;
    /** Commits of code in `<pair's commit>..<tip>`; 0 — the branch went back, or only took main in. */
    count: number;
    /** The newest commits of the range (code or not), newest first; at most BEHIND_LIST. */
    commits: BehindCommit[];
    /** The branch went back (`git reset`): the commits of code on screen it no longer has, counted and listed the same way. */
    back?: { count: number; commits: BehindCommit[] };
  };
  /** Main got commits of code since the review started (`mainAt`) that the branch tip does not have. */
  main?: {
    /** `main`, `master`, … */
    name: string;
    tip: string;
    count: number;
    commits: BehindCommit[];
    /**
     * Would a merge of the branch tip into main conflict now (`git merge-tree --write-tree`): the
     * files, the review's own files left out as the merge leaves them; [] — it would not; missing —
     * not checked (git older than 2.38, or the check failed: said in the keeper's journal).
     */
    conflicts?: string[];
  };
  /**
   * A merge of the branch tip into main would conflict now — whether main moved since the review started or before it. The files, the
   * review's own left out; missing — it would not, or it is not known (git older than 2.38).
   */
  conflict?: { main: string; files: string[] };
}

/** How many commits of each side «Details» lists; the count covers them all. */
export const BEHIND_LIST = 20;

/** The live pair stopped first when the limit of live pairs is reached. */
export interface OldestPair {
  hash: string;
  branch: string;
  startedAt: number;
}

/** Where a branch is checked out (src/git/branches.ts). */
export interface BranchCheckout {
  /** `main` — the person's main folder; `worktree` — a linked worktree. */
  kind: "main" | "worktree";
  path: string;
  /** Uncommitted entries there (`git status --porcelain`): counted, never reviewed. */
  dirty: number;
}

/** How much of the project's code differs: files, lines added and removed. */
export interface CodeSize {
  files: number;
  added: number;
  removed: number;
}

export interface BranchInfo {
  name: string;
  /** Subject of the last commit. */
  subject: string;
  /** Time of the last commit, ms. */
  committedAt: number;
  /** Who made that commit; "" — not known. */
  author: string;
  /** Commits since the branch point with main. */
  ahead: number;
  /** What the branch changed of the project's code since that point; null — no commit of its own, or git could not tell. */
  size: CodeSize | null;
  checkout: BranchCheckout | null;
  /** Agent sessions working on the branch now (SessionStart … SessionEnd of their plugin). */
  agents?: { id: string; agent: string; seenAt: number }[];
}

/**
 * Who picks up the comments the person sends back to an agent: `waiting` — an agent session is
 * listening and wakes by itself; `start` — nobody listens, the session has ended and Twinfork continues
 * it; `none` — nobody listens and nothing can be started.
 */
export type WakeState = "waiting" | "start" | "none";

/** A turn of an agent running on a branch now (src/portal/turns.ts); times in ms. */
export interface AgentTurn {
  since: number;
  /** `review` — it works through what the person sent from the review; `chat` — the person asked in the agent's chat. */
  asked: "review" | "chat";
  /** When it is no longer said to be running, if nothing more is heard of it (`AGENT_TURN_QUIET_MS`). */
  until: number;
}

/**
 * The branch's last turn, known to be over, while none runs (src/portal/turns.ts); times in ms. Said at once: the screen lets
 * `AGENT_STOPPED_AFTER_MS` pass before it says the agent stopped — the next turn may be on its way.
 */
export interface AgentStopped {
  /** `at` — when it ended, or something was last heard of its agent. */
  at: number;
  since: number;
  asked: AgentTurn["asked"];
  /** The adapter's name of its agent. */
  agent: string;
  /** Its session has ended and Twinfork can continue it (`WakeState` `start`). */
  start: boolean;
}

/** What «Send back to agent» did about starting the agent (only when its session had ended). */
export type AgentStart = { state: "started" } | { state: "failed"; reason: string };

/** The answer of «Send back to agent»: the commit, and the start of the agent if there was one. */
export interface Returned {
  sha: string;
  agent?: AgentStart;
}
