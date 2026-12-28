// Review pairs of one repository: create, stop, start, retry, remove, and git-only
// liveness. Lives in the daemon; every change is persisted and emitted so the portal and the
// CLI see real progress, never a fake one.
//
// Order: the requests of one pair go one after another in its turn (`turn`); starts of
// all pairs go one at a time on top of that (`queued`, the limit). Inside a turn the pair's own
// stop and removal are `stopNow`/`removeNow` — never the public ones, whose turn is the one being
// held. A stop or a removal waits for the version runs it cut short to end, and a new run of a
// version waits for the one it replaced: a late word of a run never lands on a pair that is gone
// or on the steps of the run after it.
import { randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import { appendFileSync, existsSync, mkdirSync, rmdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { startOf } from "../branch-start.js";
import type { ProjectCommand } from "../compare/steps.js";
import { allows } from "../config/commands.js";
import { configStamp, loadConfig } from "../config/load.js";
import type { Config } from "../config/schema.js";
import { restorePoint, savePoint } from "../db/points.js";
import { pg } from "../db/postgres.js";
import { putRows } from "../db/rows.js";
import type { PgInstance } from "../db/types.js";
import { buildEnv } from "../env.js";
import { openIn, whereOpen, workSubject } from "../git/branches.js";
import { inMainAlready, mergedInto } from "../git/in-main.js";
import {
  branchTip,
  codeMoved,
  committedAt,
  isAncestor,
  localName,
  mainRef,
  mergeBase,
  notLocalBranch,
  removeWorktree,
  resolveSha,
} from "../git/index.js";
import {
  agentTreeOf,
  type FolderWork,
  SnapshotFailedError,
  snapshotOf,
  workOf,
} from "../git/snapshot.js";
import { HttpError } from "../http-error.js";
import { groupAlive, groupOurs, killGroup } from "../proc.js";
import { untrackLocalFiles } from "../review/commit.js";
import {
  type Decision,
  decide,
  type FollowedPair,
  type KeeperCommand,
  type KeeperEvent,
  type RoundMemory,
} from "../round/round.js";
import { branchHash, deletePairState, loadPairs, pairDir, savePair, sidePaths } from "../state.js";
import { COMMAND_WORDS } from "../text/command-words.js";
import { LIFE_WORDS } from "../text/life-words.js";
import { notBranchCommit } from "../text/older-words.js";
import { defaultPointName, journalReset, journalSaved } from "../text/points-words.js";
import {
  type Behind,
  type DbPoint,
  followsStopped,
  type HeldPort,
  type Liveness,
  type OldestPair,
  opensRounds,
  type Pair,
  reviewedCommit,
  SIDES,
  type Side,
  type SideState,
  STEP_IDS,
  type Step,
  type StepId,
  versionPorts,
  wholePoints,
} from "../types.js";
import { baseMoved, behindOf } from "./behind.js";
import { runCommandStep } from "./command-step.js";
import { notePoint } from "./points.js";
import { PairPorts } from "./ports.js";
import { VersionRuns, within } from "./runs.js";
import {
  deriveStatus,
  freshSteps,
  logToStep,
  markInterrupted,
  markStepInterrupted,
  resetFrom,
  restartFrom,
  runSequence,
} from "./sequence.js";
import {
  type PortNotes,
  pgInstance,
  runtime,
  serviceAlive,
  stopServices,
  versionSteps,
} from "./steps.js";
import { type FolderMemo, lookAtFolder } from "./uncommitted.js";

/** Restarting a stopped pair: the worktree and dependencies are already in place. */
const RESTART_FROM: StepId = "database";

/**
 * Live pairs (not stopped) at most: each holds two Postgres and two sets of services.
 */
export const PAIR_LIMIT = 4;

/**
 * How long a run cut short is waited for — by a stop, a removal, the keeper going down. Its
 * commands go within `killGroup`'s 5 s; one no abort reaches (a hung `git worktree add`, `initdb`)
 * does not hold the pair's turn past this.
 */
export const RUN_END_GRACE_MS = 8_000;

/** Starting one more pair would go over PAIR_LIMIT: the oldest one is the one to stop. */
export class LimitError extends Error {
  constructor(
    readonly oldest: OldestPair,
    readonly live: number,
  ) {
    super(
      `${live} reviews are running — Twinfork keeps no more than ${PAIR_LIMIT}. Stop the oldest review — ${oldest.branch}?`,
    );
  }
}

/**
 * What the keeper read from git once for a look at a pair: main's name and tip, the
 * branch tip. A tick passes it down to everything that would ask again; a caller outside a tick
 * passes nothing and the callee reads.
 */
interface Seen {
  main?: string;
  mainTip?: string;
  tip?: string;
}

export interface CreateRequest {
  branch: string;
  mode: "reuse" | "recreate";
  /** The oldest live pair the person agreed to stop when the limit is reached (its hash). */
  stop?: string;
  /**
   * The round's own move to the branch tip (`perform("move")`), not a person's request: a pair
   * stopped or removed since the round looked is left as it is. Never read from HTTP.
   */
  follow?: boolean;
  /**
   * With `follow`: the pair's stops (`PairManager.stops`) when the round looked. A stop since then — the person's, or
   * one they agreed to for the limit — is their word even for a review marked «follow the branch», whose stop alone
   * does not hold the move off (review of 8303df99). Never read from HTTP.
   */
  stops?: number;
  /**
   * The branch's version goes to this commit of the branch (`main..tip`), not to its tip — the pair holds
   * it (`Pair.older`) until a request without `at`; the tip itself is the same as no `at`.
   */
  at?: string;
  /**
   * «Back to the commit»: the branch's version is its tip as committed, the work not committed in its folder left out
   * (no snapshot).
   */
  committed?: boolean;
  /**
   * Nobody asked to see the newer code (an agent's stop, a second word of it in one turn; `follow` is always so): a version
   * on screen, or on its way there, stays on its code. The line over it offers the newer one, the person moves to it.
   */
  keep?: boolean;
}

/** The key of a version's runs. */
const runKey = (hash: string, side: Side) => `${hash}:${side}`;

/**
 * The commands of steps a keeper killed hard left running (install, migrate, seed run in groups of
 * their own) are ended by the next one — each only while it is still the command that keeper started (`killGroup`:
 * its leader's recorded start, or a process of it working in the version's folder). The step is then marked cut short.
 */
function endOrphans(st: SideState) {
  for (const step of st.steps) {
    if (step.state !== "running" || step.pid === undefined) continue;
    const { pid, pidStart } = step;
    delete step.pid;
    delete step.pidStart;
    // No start recorded: nothing proves the group is still that command's.
    if (!pidStart) continue;
    // Proven, then ended (`killGroup` asks again); the step itself is marked cut short at once by the constructor.
    void groupOurs(pid, pidStart, st.dir).then((ours) => {
      if (!ours) return;
      void killGroup(pid, 5_000, pidStart, st.dir);
      try {
        mkdirSync(st.logs, { recursive: true });
        appendFileSync(join(st.logs, `${step.id}.log`), `${LIFE_WORDS.orphanEnded(pid)}\n`);
      } catch {
        // a journal that cannot be written does not keep the command running
      }
    });
  }
}

/** Without the fields that are not there: what is saved and read back is the same object. */
const plain = <T extends object>(o: T): T => JSON.parse(JSON.stringify(o));

/** Both versions are up, or on their way: a move to other code would take the pages from under the person. */
const onScreen = (p: Pair) =>
  p.desired === "running" && (p.status === "ready" || p.status === "starting");

/** When the pair was last started; pairs saved before `startedAt` existed — their creation. */
const startedOf = (p: Pair) => p.startedAt ?? p.createdAt;

export class PairManager extends EventEmitter<{
  change: [Pair];
  removed: [string];
  /** The branch got a new commit (whatever it changed): the tip seen before it and the new one. */
  tip: [Pair, { from: string; to: string }];
}> {
  private readonly pairs = new Map<string, Pair>();
  /** The ports of the pairs' versions: handed out, checked and let go one change at a time. */
  private readonly ports = new PairPorts(() => this.list());
  /** The step runs of the versions (`runKey`): a new one after the one it replaced has ended. */
  private readonly runs = new VersionRuns();
  /** The commands of scenarios the versions run now (`runKey`). */
  private readonly commands = new VersionRuns();
  /** The tail of each queue (`chain`): a pair's by its hash (8 hex digits), "starts". */
  private readonly turns = new Map<string, Promise<unknown>>();
  /** The keeper is going down (`beginShutdown`): no new start, no new run. */
  private closing = false;
  /** What the round remembers of each pair: the tip last seen, the tip last taken care of. */
  private readonly rounds = new Map<string, RoundMemory>();
  /** The last `behind` worked out for each pair, by the commits it was worked out from. */
  private readonly behinds = new Map<string, { key: string; behind?: Behind }>();
  /** `behind` of each pair as it was last saved and announced (JSON). */
  private readonly said = new Map<string, string>();
  /** Lines for the journal of the next run of a version (`hash:side`), said by the step they are for. */
  private readonly notes = new Map<string, PortNotes>();
  /** How many times each pair was stopped: a round's move compares it with what it counted when it looked. */
  private readonly stops = new Map<string, number>();
  /** Work of another service in the pair's folder (the tests of base' copy) a stop waits for, as it waits for the steps. */
  private readonly stopping: Array<(pair: Pair) => Promise<void>> = [];
  /** Per version (`runKey`), when the keeper last saw its Postgres up. */
  private readonly dbSeen = new Map<string, number>();
  /** When this keeper took the pairs over: what it knows of their Postgres begins here. */
  private readonly bornAt = Date.now();
  /** What the last look saw of each pair's folder (`lookAtFolders`). */
  private readonly folders = new Map<string, FolderMemo>();
  /** The newer code a start left waiting, by pair (`CreateRequest.keep`): the last start's answer. */
  private readonly newer = new Map<string, string>();
  /** A look at the folders is going on: the next one waits for the timer after it. */
  private lookingAtFolders = false;

  constructor(
    readonly mainRoot: string,
    readonly repoName: string,
  ) {
    super();
    for (const p of loadPairs(mainRoot)) {
      // State written before `desired` and `logs` existed.
      p.desired ??= p.status === "stopped" ? "stopped" : "running";
      // Saved while «Always show latest» was there.
      delete (p as { followEdits?: unknown }).followEdits;
      for (const side of SIDES) p.sides[side].logs ??= join(dirname(p.sides[side].dir), "logs");
      for (const side of SIDES) endOrphans(p.sides[side]);
      markInterrupted(p);
      p.status = deriveStatus(p);
      this.pairs.set(p.hash, p);
      this.said.set(p.hash, JSON.stringify(p.behind ?? null));
      // The machine knows these ports are this keeper's again; one another keeper took meanwhile
      // stays its — the pair gets a new one when it starts (freePorts).
      this.ports.adopt([p]);
    }
  }

  list(): Pair[] {
    return [...this.pairs.values()].sort((a, b) => b.createdAt - a.createdAt);
  }

  get(hash: string): Pair | undefined {
    return this.pairs.get(hash);
  }

  runningCount(): number {
    return this.list().filter((p) => p.desired === "running").length;
  }

  /**
   * Create a pair, or bring an existing one up to the branch's current commits. The CLI, the
   * agent adapters and the portal's «Start review» all come here (POST /api/pairs). Starts go
   * one at a time, so the limit counts every pair that was let in before.
   */
  async create(req: CreateRequest): Promise<Pair> {
    this.open();
    const hash = branchHash(req.branch);
    return this.turn(hash, () => this.queued(() => this.createNow(hash, req)));
  }

  private async createNow(hash: string, req: CreateRequest): Promise<Pair> {
    this.open();
    // The round's move waited for its turn: a Stop or a removal that came first is the person's
    // word, and the round does not take it back. Nothing else of this pair
    // changes while the turn is ours.
    // A review marked «follow the branch» is the exception: its stop is only «not now», and the move starts it —
    // unless that stop came after the round looked (`stops`).
    const held = this.pairs.get(hash);
    if (req.follow && !this.following(held)) return this.must(hash);
    if (req.follow && req.stops !== undefined && req.stops !== this.stopsOf(hash)) {
      return this.must(hash);
    }
    // The person stopped the branch on an older commit: the round does not take it away.
    if (req.follow && held?.older) return this.must(hash);
    const main = await mainRef(this.mainRoot);
    if (req.branch === localName(main)) {
      throw new HttpError(400, `“${req.branch}” is the main branch: nothing to compare with`);
    }
    // The config must outlive a switch of branches, and a commit of only `.twinfork/` moves no version. Not done — the
    // review starts all the same; the next start, or Twinfork's next commit into the branch, tries again.
    await untrackLocalFiles(this.mainRoot, req.branch).catch((e: Error) => {
      console.error(`twinfork: ${req.branch}: local files stay in git for now: ${e.message}`);
    });
    // A pair's branch is a local one: a tick reads it by refs/heads alone.
    const tip = await branchTip(this.mainRoot, req.branch);
    if (!tip) throw new HttpError(400, await notLocalBranch(this.mainRoot, req.branch));
    // Merged after the round looked (`liveness` read it active): the merge-base of a merged branch is its own tip, and
    // the move would open a round of the branch against itself. The next look says «merged» (review of 8303df99).
    if (req.follow && held && (await this.mergedAt(held, tip, main))) return held;
    // Work not committed where the branch is open is reviewed too: its
    // snapshot, on top of the tip, is the branch's version.
    const checkout = await whereOpen(this.mainRoot, req.branch);
    const older = await this.olderOf(req, tip, main);
    // Not taken, the work is not in the review: the start fails saying why, it does not go on the tip as if it were
    // not there. A round's move fails the same way and the pair says it.
    const takes = checkout && !older && !req.committed;
    // Read before the snapshot: a change after it reads as newer work («Not committed»), never the other way round.
    const work = takes ? await workOf(checkout.path).catch(() => undefined) : undefined;
    const snap = takes
      ? await snapshotOf(checkout.path).catch((e: Error) => {
          throw new SnapshotFailedError(checkout.path, e.message);
        })
      : undefined;
    const snapshot = snap?.tip === tip ? snap : undefined;
    // What the agent already says of that work: a failure to read it leaves the branch's own files.
    const agent =
      snapshot && checkout ? await agentTreeOf(checkout.path).catch(() => undefined) : undefined;
    // Asked by the person (the round's own move is above): the review would compare the branch with itself. Refused
    // before anything of a review that is there is touched; work not committed is something to compare.
    if (!req.follow && !snapshot && !older && (await this.inMain(held, tip, main))) {
      throw new HttpError(400, inMainAlready(req.branch, localName(main)));
    }
    const branchSha = older ?? snapshot?.sha ?? tip;
    const config = loadConfig(this.mainRoot);
    const stamp = configStamp(config);
    const start = await startOf(this.mainRoot, req.branch, branchSha, main);
    const baseSha = start?.sha ?? (await mergeBase(this.mainRoot, main, branchSha));
    const mainTip = await resolveSha(this.mainRoot, main);

    const existing = this.pairs.get(hash);
    this.newer.delete(hash);
    if (
      existing &&
      req.mode === "reuse" &&
      existing.older === older &&
      (await this.upToDate(existing, {
        base: baseSha,
        branch: branchSha,
        stamp,
      }))
    ) {
      // Nothing moved: the agent stopped again, the person ran `review` twice. The pair stays
      // as it is (no new steps, no new processes), only its place is brought up to date.
      let moved = false;
      // Saved before versions remembered their config: they remember it from here.
      for (const s of SIDES) {
        if (existing.sides[s].config) continue;
        existing.sides[s].config = stamp;
        moved = true;
      }
      if (checkout?.kind === "worktree" && existing.source.kind !== "worktree") {
        existing.source = { kind: "worktree", path: checkout.path };
        moved = true;
      }
      // The same code, and what of it is not committed may be another part: files only saved again, a commit of only
      // `.twinfork/`, or the work itself committed since — all of it, or all but a file left behind.
      const at = existing.snapshot?.at ?? Date.now();
      const now = snapshot && { tip, at, files: snapshot.files, sig: work?.sig, agent };
      if (await this.standsOn(existing, tip, main, now)) moved = true;
      if (moved) this.changed(existing);
      return existing;
    }
    if (existing && req.mode === "reuse" && (req.keep || req.follow) && onScreen(existing)) {
      // What it shows was committed since, and the folder went on: the version is of that commit now.
      const committed =
        !existing.older &&
        existing.sides.base.sha === baseSha &&
        !(await codeMoved(this.mainRoot, existing.sides.branch.sha, tip).catch(() => true));
      if (committed) await this.standsOn(existing, tip, main, undefined);
      if (checkout?.kind === "worktree")
        existing.source = { kind: "worktree", path: checkout.path };
      await this.lookBehind(existing);
      this.newer.set(hash, branchSha);
      this.changed(existing);
      return existing;
    }
    await this.admit(hash, req.stop);

    if (req.mode === "recreate") await this.removeNow(hash);
    let pair = this.pairs.get(hash);
    if (pair) {
      await this.stopNow(pair);
      pair.sides.base.sha = baseSha;
      pair.sides.branch.sha = branchSha;
    } else {
      pair = await this.newPair(hash, req.branch, baseSha, branchSha, Object.keys(config.services));
      this.pairs.set(hash, pair);
    }
    // The review starts now: main's commits after this one are what its base has not seen.
    pair.mainAt ??= mainTip;
    // The tip it starts on is seen: a commit made before the first look (the agent's explanation comes within seconds) is
    // announced from it, or the window that waits for that commit hears nothing.
    this.rounds.set(hash, { seen: tip, ...this.rounds.get(hash) });
    if (start) pair.start = start;
    else delete pair.start;
    pair.subject = await workSubject(this.mainRoot, start?.sha ?? main, tip);
    pair.snapshot =
      snapshot && plain({ tip, at: Date.now(), files: snapshot.files, sig: work?.sig, agent });
    delete pair.committed;
    pair.codeAt = pair.snapshot?.at ?? (await committedAt(this.mainRoot, branchSha));
    // The snapshot shows the folder; anything newer is the next look's to say.
    if (snapshot) delete pair.uncommitted;
    if (older) pair.older = older;
    else delete pair.older;
    pair.source =
      checkout?.kind === "worktree" ? { kind: "worktree", path: checkout.path } : pair.source;
    pair.desired = "running";
    delete pair.mergeStopped;
    pair.startedAt = Date.now();
    for (const s of SIDES) {
      pair.sides[s].steps = freshSteps(s);
      pair.sides[s].config = stamp;
    }
    await this.lookBehind(pair);
    this.changed(pair);
    for (const s of SIDES) void this.run(pair, s, "worktree");
    return pair;
  }

  /** The newer code the last start of this pair left waiting (`CreateRequest.keep`); undefined — it shows what was asked. */
  waiting(hash: string): string | undefined {
    return this.newer.get(hash);
  }

  /**
   * The pair shows the code of `tip` with `snapshot` on top of it (undefined — of the commit alone), nothing is built again: what
   * of it is not committed is brought up to date. True — it was not.
   */
  private async standsOn(
    pair: Pair,
    tip: string,
    main: string,
    snapshot: Pair["snapshot"],
  ): Promise<boolean> {
    if (!pair.snapshot && !snapshot) return false;
    const same = JSON.stringify(pair.snapshot) === JSON.stringify(snapshot && plain(snapshot));
    if (same && !pair.uncommitted) return false;
    if (snapshot) {
      pair.snapshot = plain(snapshot);
      delete pair.committed;
    } else {
      delete pair.snapshot;
      pair.committed = tip;
    }
    delete pair.uncommitted;
    pair.subject = await workSubject(this.mainRoot, pair.start?.sha ?? main, tip);
    await this.lookBehind(pair);
    return true;
  }

  /**
   * The commit `req.at` names, when it is an older commit of the branch — one of `main..tip`, or of what it did since it
   * began on another branch's work (`startOf`); the tip itself
   * (or no `at`) — undefined, the pair follows the tip. Anything else is the person's mistake (400).
   */
  private async olderOf(
    req: CreateRequest,
    tip: string,
    main: string,
  ): Promise<string | undefined> {
    if (req.at === undefined) return undefined;
    const start = await startOf(this.mainRoot, req.branch, tip, main);
    // The three reads at once: they run inside the pair's turn and the start queue.
    const [sha, onTip, before] = await Promise.all([
      resolveSha(this.mainRoot, req.at).catch(() => undefined),
      isAncestor(this.mainRoot, req.at, tip),
      isAncestor(this.mainRoot, req.at, start?.sha ?? main),
    ]);
    if (sha === tip) return undefined;
    if (!sha || !onTip || before)
      throw new HttpError(400, notBranchCommit(req.at, req.branch, start?.from ?? localName(main)));
    return sha;
  }

  /**
   * The pair is wanted and is up or on its way up (its runs are going) under this config, and what it runs is still the
   * code asked for: a commit of only `.twinfork/` moves no version (`codeMoved`). A stopped, failed or interrupted one
   * is not — those restart.
   */
  private async upToDate(
    pair: Pair,
    now: { base: string; branch: string; stamp: string },
  ): Promise<boolean> {
    if (pair.desired !== "running") return false;
    if (pair.sides.base.sha !== now.base) return false;
    if (SIDES.some((s) => (pair.sides[s].config ?? now.stamp) !== now.stamp)) return false;
    const up =
      pair.status === "ready" ||
      (pair.status === "starting" && SIDES.every((s) => this.runs.going(runKey(pair.hash, s))));
    if (!up) return false;
    // What the version runs: work of a snapshot committed since is the same code. A commit git cannot read is a moved one.
    return !(await codeMoved(this.mainRoot, pair.sides.branch.sha, now.branch).catch(() => true));
  }

  /**
   * Re-run one side from `from` on, e.g. after fixing a failed step. Answers once the pair's turn
   * came and the run began: a pair removed before that, or a keeper going down, is the answer. A
   * stopped review is refused: its way back is `start`, which asks the limit
   * of live reviews and brings up both versions — a restart of one step did neither.
   */
  async retry(hash: string, side: Side, from: StepId): Promise<void> {
    this.open();
    this.must(hash);
    await this.turn(hash, async () => {
      const pair = this.pairs.get(hash);
      if (!pair) throw new HttpError(404, `no pair ${hash}: it was removed`);
      this.open();
      if (pair.desired !== "running") throw new HttpError(409, LIFE_WORDS.retryStopped);
      // A Postgres that died comes back with its data: its restart seeds no more than a Start does.
      const down = pair.sides[side].dbDown;
      const revives = from === "database" && down !== undefined && down.until === undefined;
      void this.run(pair, side, from, !revives);
    });
  }

  /** The branch has just got a commit the person waits for: looked at now, not at the next tick. */
  async lookAtTip(hash: string): Promise<void> {
    const pair = this.pairs.get(hash);
    if (pair && !this.closing) await this.followTip(pair);
  }

  /** The review has just merged its branch: merged from now on, not from the next tick. */
  async lookAtMain(hash: string): Promise<void> {
    const pair = this.pairs.get(hash);
    if (!pair || this.closing) return;
    const { main, tip } = await this.readRefs(pair);
    if (!main) return;
    const liveness = await this.liveness(pair, main, tip);
    if (!this.current(pair) || liveness === pair.liveness) return;
    pair.liveness = liveness;
    this.changed(pair);
  }

  /**
   * The review has merged its branch: nothing is left to look at, both versions stop and give back their place under
   * PAIR_LIMIT; the review is over (`Pair.mergeStopped`), and what is done on the branch next comes up when the person asks.
   * Not when the branch has newer code already, nor over a stop of the person's own.
   */
  async stopMerged(hash: string): Promise<void> {
    await this.turn(hash, async () => {
      const pair = this.pairs.get(hash);
      if (pair?.desired !== "running" || this.closing) return;
      const main = await mainRef(this.mainRoot);
      // By refs/heads, not by the review's snapshot: work left out of the merge is in no commit, and stops with the rest.
      const tip = await branchTip(this.mainRoot, pair.branch);
      if (tip && !(await isAncestor(this.mainRoot, tip, main))) return;
      pair.mergeStopped = true;
      await this.stopNow(pair);
    });
  }

  /**
   * Look at the folder of every running review: work not committed that the review does not
   * show goes on the pair as `uncommitted` (said only when it changes, not every look). One `git worktree list` and one
   * `git status` per running review; no snapshot is taken: the version on screen is the person's to move.
   */
  async lookAtFolders(now = Date.now()): Promise<void> {
    if (this.closing || this.lookingAtFolders) return;
    this.lookingAtFolders = true;
    try {
      const live = this.list().filter((p) => p.desired === "running" && !p.older);
      for (const hash of this.folders.keys()) {
        if (!live.some((p) => p.hash === hash)) this.folders.delete(hash);
      }
      if (!live.length) return;
      const open = await openIn(this.mainRoot);
      // One `git status` per review, all at once.
      const works = await Promise.all(
        live.map((p): Promise<FolderWork | undefined> => {
          const dir = open.get(p.branch)?.path;
          return dir ? workOf(dir).catch(() => undefined) : Promise.resolve(undefined);
        }),
      );
      for (const [i, pair] of live.entries()) {
        let work = works[i];
        // Stopped, removed or moved meanwhile: the next look.
        if (!this.current(pair) || pair.desired !== "running" || pair.older) continue;
        // The work is being committed: looked at now, not at the next tick — the line that offers it would go for half a minute,
        // and the person may be waiting to merge what is on screen.
        const { path: dir, head: tip } = open.get(pair.branch) ?? {};
        if (tip && tip !== pair.snapshot?.tip && this.rounds.get(pair.hash)?.seen !== tip) {
          await this.followTip(pair).catch(() => {});
          if (!this.current(pair) || pair.desired !== "running" || pair.older) continue;
          work = dir ? await workOf(dir).catch(() => undefined) : undefined;
        }
        const look = lookAtFolder(work, this.folders.get(pair.hash), pair, now);
        if (look.memo) this.folders.set(pair.hash, look.memo);
        else this.folders.delete(pair.hash);
        if (JSON.stringify(look.uncommitted ?? null) !== JSON.stringify(pair.uncommitted ?? null)) {
          if (look.uncommitted) pair.uncommitted = look.uncommitted;
          else delete pair.uncommitted;
          this.changed(pair);
        }
      }
    } finally {
      this.lookingAtFolders = false;
    }
  }

  /**
   * Mark the review «follow the branch» or take the mark off. Only the mark changes — a stopped
   * review starts on the branch's next new code at the keeper's next look, not now.
   */
  async setAutoFollow(hash: string, on: boolean): Promise<Pair> {
    this.open();
    return this.turn(hash, async () => {
      const pair = this.must(hash);
      if (on) pair.autoFollow = true;
      else delete pair.autoFollow;
      // No note without a retry to promise (`stopNow`).
      if (!this.following(pair)) delete pair.follow;
      this.changed(pair);
      return pair;
    });
  }

  /** Start a stopped pair again; `stop` — as in `create`. */
  async start(hash: string, stop?: string): Promise<Pair> {
    this.open();
    return this.turn(hash, () =>
      this.queued(async () => {
        this.open();
        const pair = this.must(hash);
        // The branch went on while it was stopped: nothing is on screen, so it comes up on the latest at once.
        if (pair.behind?.branch && !pair.older)
          return this.createNow(hash, { branch: pair.branch, mode: "reuse", stop });
        await this.admit(hash, stop);
        pair.desired = "running";
        delete pair.mergeStopped;
        pair.startedAt = Date.now();
        for (const s of SIDES) {
          // A version whose folder is gone (the pair's folder deleted) is made again from its worktree.
          const from = existsSync(pair.sides[s].dir)
            ? restartFrom(pair.sides[s].steps, RESTART_FROM)
            : "worktree";
          void this.run(pair, s, from);
        }
        return pair;
      }),
    );
  }

  /**
   * Save both databases of the pair as a new point, named `name` or «point N». The
   * services stop for the copy (a template copy refuses a database in use) and start again.
   */
  async savePoint(hash: string, name?: string): Promise<DbPoint> {
    const taken = (this.pairs.get(hash)?.points ?? []).filter((p) => !p.auto).length;
    const point = {
      id: `p_${randomBytes(4).toString("hex")}`,
      name: name?.trim() || defaultPointName(taken + 1),
      auto: false,
    };
    await this.onDatabases(hash, async (pair, side, inst) => {
      await savePoint(inst, point.id);
      notePoint(pair, side, point, pair.sides[side].sha);
      return { from: "start", line: journalSaved(point.name) };
    });
    return this.must(hash).points?.find((p) => p.id === point.id) as DbPoint;
  }

  /**
   * A scenario's data step in one version: `rows` into `table` of its own database, the services running. Refused in words the
   * scenario's line shows: the project has no Postgres of Twinfork's, or Postgres did not take the rows.
   */
  async putRows(
    hash: string,
    side: Side,
    table: string,
    rows: readonly Record<string, unknown>[],
  ): Promise<number> {
    const pair = this.must(hash);
    const url = loadConfig(this.mainRoot).database?.url;
    if (!url) throw new HttpError(409, "this project's reviews have no database of their own");
    try {
      const other = side === "base" ? "branch" : "base";
      return await putRows(pgInstance(pair, side, url), table, rows, pgInstance(pair, other, url));
    } catch (e) {
      throw new HttpError(422, (e as Error).message);
    }
  }

  /**
   * A scenario's command step in one version, its services running. Only a command the person allowed; one version runs one at a
   * time, and a stop of the pair cuts it short. Refused, or failed, in words the change's card shows.
   */
  async runCommandStep(
    hash: string,
    side: Side,
    command: ProjectCommand,
    /** Nobody waits for it any more: the walk it is a step of was stopped. */
    gone?: AbortSignal,
  ): Promise<void> {
    this.open();
    const pair = this.must(hash);
    const config = loadConfig(this.mainRoot);
    if (!allows(config, command)) throw new HttpError(403, COMMAND_WORDS.notAllowed);
    if (pair.status !== "ready" || pair.desired !== "running")
      throw new HttpError(409, `the review is ${pair.status}, not up`);
    const { mainRoot } = this;
    let done = false;
    let failed: unknown;
    await this.commands.start(runKey(hash, side), async (cut) => {
      const signal = gone ? AbortSignal.any([cut, gone]) : cut;
      try {
        await runCommandStep({ mainRoot, config, pair, side, command, signal });
        done = true;
      } catch (e) {
        failed = e;
      }
    });
    if (failed) throw failed;
    if (!done) throw new HttpError(409, COMMAND_WORDS.cut);
  }

  /**
   * Reset both databases of the pair to point `id` and start both versions on them
   * again. A version whose commit moved since its copy was made runs its migrations on it first.
   */
  async resetTo(hash: string, id: string): Promise<DbPoint> {
    const point = wholePoints(this.must(hash)).find((p) => p.id === id);
    if (!point) throw new HttpError(404, `no point ${id} in both versions`);
    await this.onDatabases(hash, async (pair, side, inst) => {
      await restorePoint(inst, id);
      pair.onPoint = id;
      pair.sides[side].filledAt = Date.now();
      const moved = point.sides[side]?.sha !== pair.sides[side].sha;
      return { from: moved ? "migrate" : "start", line: journalReset(point.name) };
    });
    return point;
  }

  /**
   * Both versions' services down, `act` on each version's own database, the versions started again
   * from the step `act` names (its journal says what happened). In the pair's turn while the
   * databases change; the answer waits for both versions to be up, outside the turn — a Stop meanwhile
   * is the person's word, said as the reason. A pair not up is refused: its services are not there.
   */
  private async onDatabases(
    hash: string,
    act: (pair: Pair, side: Side, inst: PgInstance) => Promise<{ from: StepId; line: string }>,
  ): Promise<void> {
    this.open();
    this.must(hash);
    const { pair, runs, failed } = await this.turn(hash, async () => {
      const pair = this.pairs.get(hash);
      if (!pair) throw new HttpError(404, `no pair ${hash}: it was removed`);
      this.open();
      if (pair.status !== "ready") {
        throw new HttpError(
          409,
          `the review is ${pair.status}, not up: its databases are not touched`,
        );
      }
      const config = loadConfig(this.mainRoot);
      if (!config.database) throw new HttpError(409, "this project has no database");
      const url = config.database.url;
      const done = await Promise.allSettled(
        SIDES.map(async (side) => {
          await stopServices(pair, side);
          // A command still at work would write on into the copy put in place.
          await this.commands.end([runKey(hash, side)]);
          const t0 = Date.now();
          const r = await act(pair, side, pgInstance(pair, side, url));
          // How long the copy took: what a bigger database costs is read off the journal.
          return { ...r, line: `${r.line} (${Date.now() - t0} ms)` };
        }),
      );
      const runs = SIDES.map((side, i) => {
        const r = done[i];
        // A version whose database was not touched comes back as it was.
        const { from, line } =
          r?.status === "fulfilled" ? r.value : { from: "start" as const, line: undefined };
        if (line) this.notes.set(runKey(hash, side), { [from]: [line] });
        return this.run(pair, side, from);
      });
      const failed = done.find((r) => r.status === "rejected");
      return { pair, runs, failed };
    });
    await Promise.all(runs);
    if (failed) throw failed.reason;
    if (!this.current(pair) || pair.status !== "ready") {
      const step = SIDES.flatMap((s) => pair.sides[s].steps).find((s) => s.state === "failed");
      throw new HttpError(
        409,
        step
          ? `the ${step.side} version did not come back: ${step.id} — ${step.error ?? "failed"}`
          : `the review is ${pair.status} now`,
      );
    }
  }

  /**
   * The keeper is going down: from now on a start, a retry or a new run is refused (503), so the
   * runs `interruptRuns` waits for are all there are.
   */
  beginShutdown() {
    this.closing = true;
    this.runs.close();
    this.commands.close();
  }

  private open() {
    if (this.closing) throw new HttpError(503, "Twinfork is restarting: try again in a moment");
  }

  /** `fn` after everything queued before it under `key`, in the order they came. */
  private chain<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const next = (this.turns.get(key) ?? Promise.resolve()).then(fn);
    const tail = next.catch(() => {});
    this.turns.set(key, tail);
    void tail.then(() => {
      if (this.turns.get(key) === tail) this.turns.delete(key);
    });
    return next;
  }

  /** The requests of pair `hash` one after another. */
  private turn<T>(hash: string, fn: () => Promise<T>): Promise<T> {
    return this.chain(hash, fn);
  }

  /** One start at a time: the limit check and the new pair's place in the list go together. */
  private queued<T>(fn: () => Promise<T>): Promise<T> {
    return this.chain("starts", fn);
  }

  /**
   * Room for pair `hash` under PAIR_LIMIT. Full: the oldest live pair is stopped if the person
   * agreed to stop exactly that one (`stop`), otherwise a LimitError names it. Nothing is ever
   * stopped silently. That pair is stopped outside its turn: its turn may be held by its own
   * start, waiting in `queued` behind this one.
   */
  private async admit(hash: string, stop: string | undefined) {
    let now = this.liveOthers(hash);
    const first = now[0];
    if (now.length >= PAIR_LIMIT && first && stop === first.hash) {
      await this.stopNow(first);
      now = this.liveOthers(hash);
    }
    const full = this.limitFor(now);
    if (full) throw full;
  }

  /** The live reviews other than `hash`, the oldest first. */
  private liveOthers(hash: string): Pair[] {
    return this.list()
      .filter((p) => p.hash !== hash && p.desired === "running")
      .sort((a, b) => startedOf(a) - startedOf(b));
  }

  /** The refusal a start of one more review meets with `now` live: none while there is room. */
  private limitFor(now: Pair[]): LimitError | undefined {
    const oldest = now[0];
    if (now.length < PAIR_LIMIT || !oldest) return;
    return new LimitError(
      { hash: oldest.hash, branch: oldest.branch, startedAt: startedOf(oldest) },
      now.length,
    );
  }

  /**
   * `work` is waited for by every stop of a pair — and so by a removal, a merge, a discard and `clean`, which stop it first —
   * before its services and Postgres go and before its folder is touched (the runner of the tests of base: its copy).
   */
  beforeStop(work: (pair: Pair) => Promise<void>): void {
    this.stopping.push(work);
  }

  /** Stop services and Postgres; keep worktrees and data. A pair already gone — nothing to do. */
  stop(hash: string): Promise<void> {
    return this.turn(hash, async () => {
      const pair = this.pairs.get(hash);
      if (pair) await this.stopNow(pair);
    });
  }

  /**
   * Stop the pair; false — a run cut short has not ended within RUN_END_GRACE_MS. The pair is
   * stopped all the same, and once that run does end, whatever it brought up meanwhile goes too.
   */
  private async stopNow(pair: Pair): Promise<boolean> {
    // The keeper looks at a version's Postgres once a tick, and a Stop
    // with a Start inside that tick brought a dead database back with nobody having seen it down — what the screen found
    // against it («200 → 500») stayed in the review. The stop takes the tick's own look first: a Postgres found dead
    // here is noted (`dbDown.since`), and the Start that brings it up closes the window and the review drops those items.
    for (const side of SIDES) await this.dbExited(pair, side);
    pair.desired = "stopped";
    this.stops.set(pair.hash, this.stopsOf(pair.hash) + 1);
    // A stopped pair follows no commit (unless the person marked it): the note of a failed move would promise a retry.
    if (!this.following(pair)) delete pair.follow;
    // The runs end first: a step in the middle of starting a service or Postgres would bring it up
    // after the stop, and a command cut short is still writing to the pair's folder (so is the tests' copy).
    const late = Promise.all([
      this.runs.end(SIDES.map((side) => runKey(pair.hash, side))),
      this.commands.end(SIDES.map((side) => runKey(pair.hash, side))),
      ...this.stopping.map((work) =>
        work(pair).catch((e) =>
          console.error(`twinfork: ${pair.branch}: before the stop: ${(e as Error).message}`),
        ),
      ),
    ]);
    const ended = await within(late, RUN_END_GRACE_MS);
    await this.halt(pair);
    if (!ended) {
      console.error(`twinfork: ${pair.branch}: ${this.stuck(pair)}; stopped without it`);
      void late.then(() =>
        this.turn(pair.hash, async () => {
          if (this.current(pair) && pair.desired === "stopped") await this.halt(pair);
        }),
      );
    }
    return ended;
  }

  /** What a run cut short is still doing: its running steps, and how long it has been given. */
  private stuck(pair: Pair): string {
    const steps = SIDES.flatMap((side) =>
      this.runs.going(runKey(pair.hash, side))
        ? pair.sides[side].steps
            .filter((s) => s.state === "running")
            .map((s) => `${s.id} of ${side}${s.command ? ` (${s.command})` : ""}`)
        : [],
    );
    const what = steps.length ? `the step ${steps.join(", ")}` : "a step";
    return `${what} has not ended ${RUN_END_GRACE_MS / 1000} s after it was stopped`;
  }

  /** Services and Postgres of both versions down; worktrees and data stay. */
  private async halt(pair: Pair) {
    for (const side of SIDES) {
      await stopServices(pair, side);
      const st = pair.sides[side];
      if (existsSync(st.dbDir)) await pg.stop(st.dbDir, () => {}).catch(() => {});
      // Nothing runs any more: whatever the start said is no longer true.
      resetFrom(st.steps, "start");
    }
    this.changed(pair);
  }

  /**
   * Stop and delete everything of the pair: processes, Postgres data, worktrees, state, what the
   * round remembers of it. A pair already gone — nothing to do.
   */
  remove(hash: string): Promise<void> {
    return this.turn(hash, () => this.removeNow(hash));
  }

  private async removeNow(hash: string) {
    const pair = this.pairs.get(hash);
    if (!pair) return;
    // Its folder is never removed under a live command: the person is told why, not kept waiting.
    if (!(await this.stopNow(pair))) {
      throw new HttpError(
        409,
        `${this.stuck(pair)}: the review is stopped, delete it again once that command is gone`,
      );
    }
    for (const side of SIDES) {
      const st = pair.sides[side];
      await pg.remove(st.dbDir, () => {}).catch(() => {});
      await removeWorktree(this.mainRoot, st.dir);
    }
    rmSync(pair.dir, { recursive: true, force: true });
    try {
      rmdirSync(dirname(pair.dir)); // the repo folder, once its last pair is gone
    } catch {
      // other pairs remain
    }
    deletePairState(this.mainRoot, hash);
    this.pairs.delete(hash);
    this.behinds.delete(hash);
    this.said.delete(hash);
    for (const side of SIDES) this.notes.delete(runKey(hash, side));
    // A review of the same branch later is a new pair to the round, not a second round of this one.
    this.rounds.delete(hash);
    this.stops.delete(hash);
    this.ports.release(pair);
    this.emit("removed", hash);
  }

  /**
   * Look at the branch tip: what to do about it is the round's decision (src/round/round.ts); the
   * keeper asks git what a commit changed and carries the commands out — announces `tip`, brings
   * the pair to the new commits (`create(reuse)`), says on the pair why a move failed. Then what
   * the review has not seen, announced only when it changed.
   */
  private async followTip(pair: Pair, seen?: Seen) {
    seen ??= await this.readRefs(pair);
    const tip = seen.tip;
    if (!tip) return;
    // A stop from here on is the person's word to the move this look may make.
    const stops = this.stopsOf(pair.hash);
    // Worked out first: a change the round announces anyway carries it.
    await this.lookBehind(pair, seen);
    let event: KeeperEvent | undefined = { type: "look", tip, pair: this.followedPair(pair) };
    // Removed meanwhile: nothing more to say about it, nor to remember.
    while (event && this.current(pair)) {
      const { memory, commands }: Decision<KeeperCommand> = decide(
        this.rounds.get(pair.hash) ?? {},
        event,
      );
      this.rounds.set(pair.hash, memory);
      event = undefined;
      for (const c of commands) event = (await this.perform(pair, c, stops, seen)) ?? event;
    }
    await this.lookBehind(pair, seen);
    if (JSON.stringify(pair.behind ?? null) !== this.said.get(pair.hash)) this.changed(pair);
  }

  /**
   * What the review has not seen, on `pair.behind` (not announced here). Worked out again
   * only when a commit it depends on moved: the pair's, the branch tip, main's tip. A pair saved
   * before `mainAt` existed starts counting main from now.
   */
  private async lookBehind(pair: Pair, seen?: Seen): Promise<void> {
    const root = this.mainRoot;
    const { tip, main, mainTip } = seen ?? (await this.readRefs(pair));
    if (!tip || !main || !mainTip) return;
    if (!pair.mainAt) {
      pair.mainAt = mainTip;
      if (this.current(pair)) savePair(root, pair);
    }
    const at = pair.sides.branch.sha;
    const base = pair.sides.base.sha;
    const key = [at, base, tip, pair.mainAt, mainTip].join(" ");
    let memo = this.behinds.get(pair.hash);
    if (memo?.key !== key) {
      const journal = (line: string) => console.error(`twinfork: ${pair.branch}: ${line}`);
      try {
        memo = {
          key,
          behind: await behindOf(
            { root, branch: pair.branch, at, base, tip, main, mainTip, mainAt: pair.mainAt },
            journal,
          ),
        };
      } catch (e) {
        journal(`what the review has not seen is unknown: ${(e as Error).message}`);
        return;
      }
      this.behinds.set(pair.hash, memo);
    }
    if (memo.behind) pair.behind = memo.behind;
    else delete pair.behind;
  }

  /** One command of the round; a question to git or a move answers with the next event. */
  private async perform(
    pair: Pair,
    c: KeeperCommand,
    stops: number,
    seen?: Seen,
  ): Promise<KeeperEvent | undefined> {
    const failed = (tip: string, e: unknown): KeeperEvent => ({
      type: "failed",
      tip,
      error: (e as Error).message,
      pair: this.followedPair(pair),
    });
    switch (c.type) {
      case "announce":
        this.emit("tip", pair, { from: c.from, to: c.to });
        return;
      case "classify":
        try {
          // A snapshot is measured from the commit it was taken on: against the snapshot itself the
          // work in it would read as code the new tip removed, and our own `.twinfork/` commit would move it.
          const snap = pair.snapshot;
          const from = snap && c.from === pair.sides.branch.sha ? snap.tip : c.from;
          const code = await codeMoved(this.mainRoot, from, c.to);
          // Rule 4: base is the merge-base with main. A branch that took main in keeping its own
          // lines has the same tree and another base.
          const rebased = await baseMoved({
            root: this.mainRoot,
            branch: pair.branch,
            at: from,
            base: pair.sides.base.sha,
            tip: c.to,
            main: seen?.main,
          });
          return {
            type: "classified",
            tip: c.to,
            code,
            baseMoved: rebased,
            pair: this.followedPair(pair),
          };
        } catch (e) {
          return failed(c.to, e);
        }
      case "move":
        try {
          await this.create({ branch: pair.branch, mode: "reuse", follow: true, stops });
        } catch (e) {
          // A stopped review marked «follow the branch» says why it did not start (the limit of live reviews, say).
          return this.current(pair) && this.following(pair) ? failed(c.tip, e) : undefined;
        }
        // Stopped or removed before the move's turn came: the tip is not taken care of, the next
        // look (or the person's start) decides again. (`wanted`, not `following`: a move that went through left the
        // pair running, a marked one included.)
        if (!this.wanted(pair)) return;
        if (this.waiting(pair.hash))
          return { type: "kept", tip: c.tip, pair: this.followedPair(pair) };
        // On the new commits: the change that says the move carries what is still unseen.
        await this.lookBehind(pair, seen);
        return { type: "moved", tip: c.tip, pair: this.followedPair(pair) };
      case "note":
        // Stopped, or the switch turned off, while git was asked: no retry to promise (review of 8303df99).
        if (!this.current(pair) || !this.following(pair)) return;
        console.error(`twinfork: ${pair.branch} @ ${c.tip.slice(0, 7)} not taken up: ${c.error}`);
        pair.follow = { tip: c.tip, error: c.error };
        this.changed(pair);
        return;
      case "clear-note":
        delete pair.follow;
        this.changed(pair);
        return;
    }
  }

  /** Git-only signals about the agent's work, and services that died on their own. */
  async refreshLiveness() {
    // The ports a keeper replaced by this one still held at our start (it was on its way out, task
    // 08) are taken now that it is gone; ours already are ours.
    this.ports.adopt(this.list());
    // Read once per tick: main's name and tip, and per pair the branch tip. A commit the
    // agent makes while this pair is being looked at is taken up by the next tick, 30 s later.
    const mainRefs = await this.readMain();
    for (const pair of this.list()) {
      const seen: Seen = { ...mainRefs, tip: await this.readTip(pair) };
      // Read before the pair follows the tip: a branch merged into main has its own tip for the merge-base — that
      // is no «the branch took main in», and a round on a comparison of the branch with itself is none. The
      // agent's next commit makes it active again, and the same look follows it.
      const liveness = seen.main ? await this.liveness(pair, seen.main, seen.tip) : pair.liveness;
      // The branch is there and not in main: followed — also when the agent removed its worktree after its last commit.
      // Merged, reset to main or deleted: not — the agent's next commit makes the branch active again.
      const followed = liveness === "active" || liveness === "worktree-gone";
      if (followed) await this.followTip(pair, seen).catch(() => {});
      let died = false;
      for (const side of SIDES) {
        const st = pair.sides[side];
        for (const name of Object.keys(st.pids)) {
          // Proven gone only: what `ps` / `lsof` could not tell keeps its pid, and its group, till the next look.
          if (await serviceAlive(st, name)) continue;
          const pid = st.pids[name] as number;
          // Its group lives on, none of it in the version's folder: not proven ours, so not signalled.
          if (groupAlive(pid)) {
            console.error(
              `twinfork: ${pair.branch}: ${name} of ${side} exited; what is left of its process group ${pid} works outside ${st.dir} and is left alone`,
            );
          }
          delete st.pids[name];
          delete st.pidStarts?.[name];
          died = true;
          const health = st.steps.find((s) => s.id === "health");
          if (health?.state === "done") {
            health.state = "failed";
            health.error = `${name} exited`;
          }
        }
        if (await this.dbExited(pair, side)) died = true;
      }
      // A branch merged or deleted is not followed: nothing to be behind.
      let stale = !followed && !!pair.behind;
      if (stale) delete pair.behind;
      // The work the branch began on is in main now: the same base, and nothing goes before this branch's own merge.
      if (pair.start && seen.main && (await isAncestor(this.mainRoot, pair.start.sha, seen.main))) {
        delete pair.start;
        stale = true;
      }
      if (liveness !== pair.liveness || died || stale) {
        pair.liveness = liveness;
        this.changed(pair);
      }
    }
  }

  /**
   * The version's Postgres under a running review, watched as its services
   * are — once a tick, by its process (`pg.status`: the cluster is there, and no postmaster of its folder, as its
   * postmaster.pid and `ps` say). Found down, the `database` step fails naming it (the review is no longer «ready»,
   * the screen says which database fell), and `dbDown` says since when what the screen finds is the dead database's.
   * A version whose steps are running is the run's; a stopped review's Postgres is down by design. True — it was found
   * down now.
   */
  private async dbExited(pair: Pair, side: Side): Promise<boolean> {
    const key = runKey(pair.hash, side);
    const st = pair.sides[side];
    const watched = () =>
      this.current(pair) &&
      pair.desired === "running" &&
      !this.runs.going(key) &&
      st.steps.find((s) => s.id === "database")?.state === "done";
    if (!watched()) return false;
    const now = Date.now();
    const status = await pg.status(st.dbDir);
    if (status === "running") {
      this.dbSeen.set(key, now);
      return false;
    }
    // Proven stopped only (`pg.status`): no cluster at all (the pair's folder deleted by hand) is not a server that
    // died — its next start makes it anew; one that could not be told («unknown») is never called dead.
    if (status !== "stopped") return false;
    // A run, a stop or a removal may have begun while `ps` was asked.
    const step = st.steps.find((s) => s.id === "database");
    if (!watched() || !step) return false;
    const since = Math.max(this.dbSeen.get(key) ?? this.bornAt, step.finishedAt ?? 0);
    Object.assign(step, {
      state: "failed",
      error: LIFE_WORDS.dbExited(st.dbPort),
      finishedAt: now,
    });
    st.dbDown = { since };
    try {
      mkdirSync(st.logs, { recursive: true });
      logToStep(step, st.logs, LIFE_WORDS.dbExitedJournal(since));
    } catch {
      // the step says it all the same
    }
    console.error(`twinfork: ${pair.branch}: Postgres of ${side} exited`);
    return true;
  }

  /**
   * The proxy of `service` of the version is about to answer a page — true
   * once if its port is new to the version (`clearSite`, src/pairs/ports.ts): that answer clears what the browser kept
   * for the origin. Saved at once: a keeper after this one does not clear it again.
   */
  clearSite(hash: string, side: Side, service: string): boolean {
    const pair = this.pairs.get(hash);
    const st = pair?.sides[side];
    if (!pair || !st?.clearSite?.includes(service)) return false;
    st.clearSite = st.clearSite.filter((s) => s !== service);
    if (!st.clearSite.length) delete st.clearSite;
    savePair(this.mainRoot, pair);
    return true;
  }

  /**
   * `.twinfork/state/` went (`git clean -fdx`) while the keeper lives — the
   * pairs are written again from what it holds, so the next command finds them and no second keeper takes them.
   */
  rewriteState(): void {
    for (const pair of this.pairs.values()) savePair(this.mainRoot, pair);
  }

  /** `tip`: the branch's, read by `readTip` — none means the local branch is gone. */
  private async liveness(pair: Pair, main: string, tip: string | undefined): Promise<Liveness> {
    if (!tip) return "branch-gone";
    // The tip in main is git's «merged»; the review's is only the commit it looked at being there too. A branch set back
    // to a main that moved on has its tip in main and not that commit.
    if (await this.mergedAt(pair, tip, main)) {
      return (await isAncestor(this.mainRoot, reviewedCommit(pair), main)) ? "merged" : "reset";
    }
    if (pair.source.kind === "worktree" && !existsSync(pair.source.path)) return "worktree-gone";
    return "active";
  }

  /**
   * The branch at `tip` is in main: what `liveness` calls merged. A branch with no commits of its own (its tip is the
   * pair's base) is not.
   */
  private async mergedAt(pair: Pair, tip: string, main: string): Promise<boolean> {
    return tip !== pair.sides.base.sha && isAncestor(this.mainRoot, tip, main);
  }

  /** Merged into main: a pair that knew the branch tells a fast-forward too, git alone only a merge commit. */
  private async inMain(held: Pair | undefined, tip: string, main: string): Promise<boolean> {
    if (held && (await this.liveness(held, main, tip)) === "merged") return true;
    return mergedInto(this.mainRoot, tip, main);
  }

  private stopsOf(hash: string): number {
    return this.stops.get(hash) ?? 0;
  }

  /** Main's name and tip: one reading for everything a tick asks about main. */
  private async readMain(): Promise<Pick<Seen, "main" | "mainTip">> {
    const main = await mainRef(this.mainRoot).catch(() => undefined);
    const mainTip = main && (await resolveSha(this.mainRoot, main).catch(() => undefined));
    return { main, mainTip };
  }

  /**
   * The branch tip, by refs/heads alone: undefined — the local branch is gone. A snapshot stands for
   * the tip it was taken on: a tick takes no new one (the work may be halfway through a turn).
   */
  private async readTip(pair: Pair): Promise<string | undefined> {
    const tip = await branchTip(this.mainRoot, pair.branch);
    return tip && pair.snapshot?.tip === tip ? pair.sides.branch.sha : tip;
  }

  /** All of `Seen`, read now: for the callers outside a tick. */
  private async readRefs(pair: Pair): Promise<Seen> {
    return { ...(await this.readMain()), tip: await this.readTip(pair) };
  }

  /** The pair is the one the keeper holds now: not removed, not made anew (`recreate`) since. */
  private current(pair: Pair): boolean {
    return this.pairs.get(pair.hash) === pair;
  }

  /** The round may move this pair: wanted up, or a stopped one that starts on the branch's new code. */
  private following(pair: Pair | undefined): boolean {
    return pair !== undefined && opensRounds(pair);
  }

  /**
   * The pair as the round's decision reads it. A stopped review that follows the branch (`followsStopped`) counts as running only
   * while there is room to start it: at the limit the move would only fail in `admit`, after the git questions that
   * come before it, every 30 s — the next look finds room for free.
   */
  private followedPair(p: Pair): FollowedPair {
    // A running pair needs no room; a stopped one is not in the count, so `runningCount` is the others.
    const full =
      p.desired === "stopped" && followsStopped(p)
        ? this.limitFor(this.liveOthers(p.hash))
        : undefined;
    return {
      sha: p.sides.branch.sha,
      running: p.desired === "running" || (followsStopped(p) && !full),
      full: full?.message,
      starting: p.status === "starting",
      held: onScreen(p),
      note: p.follow,
      older: p.older !== undefined,
    };
  }

  /** The pair is still the one the keeper holds, and wanted up. */
  private wanted(pair: Pair): boolean {
    return this.current(pair) && pair.desired === "running";
  }

  /** Save and announce the pair — only while it is current: a late word about a gone one is lost. */
  private changed(pair: Pair) {
    if (!this.current(pair)) return;
    pair.status = deriveStatus(pair);
    this.said.set(pair.hash, JSON.stringify(pair.behind ?? null));
    savePair(this.mainRoot, pair);
    this.emit("change", pair);
  }

  private must(hash: string): Pair {
    const p = this.pairs.get(hash);
    if (!p) throw new Error(`no pair ${hash}`);
    return p;
  }

  private async newPair(
    hash: string,
    branch: string,
    baseSha: string,
    branchSha: string,
    services: string[],
  ): Promise<Pair> {
    const dir = pairDir(this.mainRoot, this.repoName, hash);
    const ports = await this.ports.fresh(services);
    const side = (s: Side, sha: string): SideState => {
      const paths = sidePaths(dir, this.repoName, s);
      return {
        dir: paths.app,
        sha,
        dbDir: paths.pgdata,
        logs: paths.logs,
        ...ports[s],
        pids: {},
        steps: [],
        seeded: false,
      };
    };
    return {
      hash,
      dir,
      branch,
      subject: "",
      source: { kind: "branch" },
      liveness: "active",
      desired: "running",
      status: "starting",
      createdAt: Date.now(),
      sides: { base: side("base", baseSha), branch: side("branch", branchSha) },
    };
  }

  /**
   * A service added to the config after the pair was made has no port yet (its env would say
   * "undefined"), an older saved pair has no proxy ports: give the missing ones fresh
   * ports on both sides. Ports change one at a time, so the same service never gets two.
   */
  private async ensurePorts(pair: Pair, services: string[]): Promise<void> {
    if (await this.ports.fill(pair, services)) this.changed(pair);
  }

  /**
   * The port of the proxy of `service` on `side` — the address the compare screen's frames open.
   * The pair's for its whole life, as its other ports: reserved for the machine from
   * the pair's making to its removal, the same across stops, new rounds and restarts of the
   * keeper, so another pair's screen never gets it and a tab left open never loads another
   * pair's app. Asked by the proxy right before it listens: a pair saved before has none — given
   * now; a stranger took the saved one meanwhile — a new one, said in the journal of the
   * version's `start`, as a taken service port is. The running services whose environment named
   * the old one (a CORS origin, an absolute URL of the app) restart with the new one.
   */
  async proxyPort(hash: string, side: Side, service: string): Promise<number> {
    const pair = this.must(hash);
    const st = pair.sides[side];
    const saved = st.proxyPorts?.[service];
    if (saved === undefined) {
      await this.ensurePorts(pair, [service]);
      return st.proxyPorts?.[service] as number;
    }
    // Read again in the port book's turn: another screen's view may have just moved it.
    const [moved] = await this.ports.claim(st, [{ role: "proxy", name: service }]);
    if (!moved) return st.proxyPorts?.[service] as number;
    const old = moved.slot.port;
    const lines = [moved.line];
    const named = await this.namingProxy(pair, side, service, old);
    if (named.length) {
      lines.push(
        `${named.join(", ")} named the proxy at :${old} — the services of this version restart with :${moved.to}`,
      );
      // Said by the restart's own `start`: its journal begins anew.
      this.notes.set(runKey(hash, side), { start: lines });
      void this.turn(hash, async () => {
        if (this.wanted(pair)) void this.run(pair, side, "start");
      });
    } else {
      const start = st.steps.find((s) => s.id === "start");
      if (start) {
        mkdirSync(st.logs, { recursive: true });
        for (const line of lines) logToStep(start, st.logs, line);
      }
    }
    this.changed(pair);
    return moved.to;
  }

  /**
   * The variables of the version's running services that the move of `service`'s proxy from `old`
   * changes: what their environment named the browser's address by (src/env.ts). None when no
   * service runs.
   */
  private async namingProxy(
    pair: Pair,
    side: Side,
    service: string,
    old: number,
  ): Promise<string[]> {
    const st = pair.sides[side];
    const running: string[] = [];
    for (const name of Object.keys(st.pids)) if (await serviceAlive(st, name)) running.push(name);
    if (!running.length) return [];
    let config: Config;
    try {
      config = loadConfig(this.mainRoot);
    } catch {
      return []; // a broken config is said by the next run
    }
    const now = runtime(pair, side, config);
    const before = { ...now, proxyPorts: { ...now.proxyPorts, [service]: old } };
    const keys = new Set<string>();
    for (const name of running) {
      const was = buildEnv(this.mainRoot, config, before, name);
      const will = buildEnv(this.mainRoot, config, now, name);
      for (const k of Object.keys(will)) if (was[k] !== will[k]) keys.add(k);
    }
    return [...keys].sort();
  }

  /**
   * The ports this run is about to bind, checked first: a stopped pair keeps its ports for days,
   * and meanwhile the tutorial, a test, another repository's keeper or any program may have taken
   * one. A taken one is replaced, and the step that binds it says so in its journal — not a start
   * that fails on «Address already in use». Ports our own live processes hold are not touched.
   */
  private async freePorts(
    pair: Pair,
    side: Side,
    from: StepId,
    config: Config,
  ): Promise<PortNotes> {
    const st = pair.sides[side];
    const before = (id: StepId) => STEP_IDS.indexOf(from) <= STEP_IDS.indexOf(id);
    // Proven down only: a server that may be up (`unknown`) keeps its port, as a service that may be running does.
    const pgDown =
      !!config.database &&
      before("database") &&
      ["stopped", "absent"].includes(await pg.status(st.dbDir));
    const gone = new Set<string>();
    for (const name of Object.keys(st.ports)) if (!(await serviceAlive(st, name))) gone.add(name);
    // The step that binds each port says what became of it.
    const binds = (h: HeldPort): StepId | undefined => {
      if (h.role === "postgres") return pgDown ? "database" : undefined;
      if (h.role === "service" && before("start") && gone.has(h.name)) return "start";
      return undefined; // a proxy is checked right before it listens (proxyPort)
    };
    const moved = await this.ports.claim(st, versionPorts(st).filter(binds));
    const notes: PortNotes = {};
    for (const m of moved) {
      const step = binds(m.slot) as StepId;
      notes[step] = [...(notes[step] ?? []), m.line];
    }
    if (moved.length) this.changed(pair);
    return notes;
  }

  /**
   * The keeper is going down: end the commands of the step runs it started (install, migrate,
   * seed run in groups of their own and would outlive it) and mark the step they cut short as
   * failed, the way a crash would have left it. Services and Postgres are not touched: they
   * outlive the keeper by design.
   */
  async interruptRuns(graceMs = RUN_END_GRACE_MS): Promise<void> {
    const cut: Array<{ pair: Pair; step: Step }> = [];
    for (const pair of this.pairs.values()) {
      for (const side of SIDES) {
        if (!this.runs.going(runKey(pair.hash, side))) continue;
        for (const step of pair.sides[side].steps) {
          if (step.state === "running") cut.push({ pair, step });
        }
      }
    }
    await Promise.all([this.runs.endAll(graceMs), this.commands.endAll(graceMs)]);
    for (const { pair, step } of cut) {
      markStepInterrupted(step);
      this.changed(pair);
    }
  }

  /**
   * Run one version's steps from `from`; a new run of the same version replaces the old one — it
   * begins once the old one has ended, so the old one's last word never lands on its steps. None
   * while the keeper is going down.
   */
  private run(pair: Pair, side: Side, from: StepId, explicit = false): Promise<void> {
    return this.runs.start(runKey(pair.hash, side), (signal) =>
      this.runSteps(pair, side, from, explicit, signal),
    );
  }

  private async runSteps(
    pair: Pair,
    side: Side,
    from: StepId,
    explicit: boolean,
    signal: AbortSignal,
  ) {
    const logDir = pair.sides[side].logs;
    const onChange = (stateChanged: boolean) => {
      if (stateChanged) this.changed(pair);
      else if (this.current(pair)) this.emit("change", pair);
    };
    try {
      const config = loadConfig(this.mainRoot);
      // The person's retry runs the config as it is now; a start or a reset of the databases skips steps of the old one.
      if (explicit) pair.sides[side].config = configStamp(config);
      await this.ensurePorts(pair, Object.keys(config.services));
      const ports = await this.freePorts(pair, side, from, config);
      const key = runKey(pair.hash, side);
      for (const [step, lines] of Object.entries(this.notes.get(key) ?? {}) as Array<
        [StepId, string[]]
      >) {
        ports[step] = [...lines, ...(ports[step] ?? [])];
      }
      this.notes.delete(key);
      await runSequence({
        steps: pair.sides[side].steps,
        from,
        logDir,
        signal,
        exec: versionSteps({
          mainRoot: this.mainRoot,
          pair,
          side,
          config,
          logDir,
          explicit,
          ports,
        }),
        onChange,
      });
    } catch (e) {
      // The config itself is broken: show it on the step that was about to run.
      const step = pair.sides[side].steps.find((s) => s.id === from);
      if (step)
        Object.assign(step, {
          state: "failed",
          error: (e as Error).message,
          finishedAt: Date.now(),
        });
      this.changed(pair);
    }
  }
}
