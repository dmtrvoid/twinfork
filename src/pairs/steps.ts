// What each start-up step does for one version on this machine: git worktree, dependencies,
// its own Postgres, migrations, seed, services, and the HTTP check that they answer.
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative } from "node:path";
import { parseNameStatus } from "../basetests/select.js";
import type { Config, ServiceConfig } from "../config/schema.js";
import { dropCopy, offerCopy, takeCopy } from "../db/cluster-copy.js";
import { savePoint } from "../db/points.js";
import { pg } from "../db/postgres.js";
import type { PgInstance } from "../db/types.js";
import {
  type DatabaseStep,
  OtherDatabaseError,
  otherDatabases,
  otherDatabaseWords,
} from "../detect/other-db.js";
import { SheetsServerError, sheetsServerRefusal } from "../detect/sheets-server.js";
import { fsProject } from "../detect/types.js";
import {
  buildEnv,
  databaseService,
  dotenvsOutside,
  foldersOf,
  type SideRuntime,
  uncommittedDotenvs,
} from "../env.js";
import { fileEventsSettled } from "../fs-settled.js";
import { addWorktree, fileAt, git, OWN_LOCK, orphanedWorktree } from "../git/index.js";
import { dropSession, readSession, sessionFile } from "../login-session.js";
import { portFree } from "../ports.js";
import {
  groupAlive,
  groupOwner,
  killGroup,
  leaderExit,
  processStart,
  runCommand,
  startDetached,
  tailFile,
} from "../proc.js";
import { cacheRoot } from "../state.js";
import { pagesFolder, serviceCommand, serviceLabel } from "../static-site/index.js";
import { HELD_PORT_WORDS, heldPortOf } from "../text/held-port-words.js";
import { causeAndNext, causeNext, LIFE_WORDS, signalOf } from "../text/life-words.js";
import {
  AFTER_SEEDS,
  BEFORE_USER,
  journalAuto,
  journalAutoFailed,
  journalGuest,
  journalGuestFailed,
} from "../text/points-words.js";
import { SAME_DATA_WORDS } from "../text/same-data-words.js";
import { SESSION_ENV, SESSION_WORDS } from "../text/session-words.js";
import {
  clusterName,
  type Pair,
  SIDES,
  type Side,
  type SideState,
  type Step,
  type StepId,
  versionPorts,
} from "../types.js";
import { firstPage, pageMark, pageStatus, webMismatch } from "../web-service.js";
import { installStamp } from "./installed.js";
import { bringUserFiles, userStamp } from "./login-user.js";
import { pnpmFolder, withPnpm } from "./pnpm.js";
import { notePoint } from "./points.js";
import { ownData } from "./same-data.js";
import type { StepExecutor, StepIO } from "./sequence.js";

const HEALTH_TIMEOUT_MS = 180_000;
/** A wait for the disk's file events shorter than this is not worth a line in the journal. */
const SETTLE_NOTE_MS = 1_000;
/** A service that has answered HTTP 5xx this long is told about, not waited for in silence. */
const HEALTH_NOTE_AFTER_MS = 30_000;
/**
 * A service that still answers HTTP 5xx this long into the wait is up: its server runs, its page fails. The review opens
 * with that page as it is — a branch that breaks its page is what the person must see and throw away — instead of failing
 * the step at the timeout. Shorter waits are a start-up of its own (an app may make its tables first, then answer 200).
 */
const HEALTH_UP_FAILING_MS = 60_000;
/** How often `health` asks `ps` whether a service's pid is still the process Twinfork started. */
export const IDENTITY_CHECK_MS = 5_000;

/** A command of one version met a git lock the other version's command held: how often and how long it waits. */
const GIT_LOCK_RETRIES = 3;
const GIT_LOCK_WAIT_MS = 1_500;
const GIT_LOCK_BUSY = /could not lock config file|Unable to create '[^']*\.lock': File exists/;
export const gitLockBusy = (lines: string[]) => lines.some((l) => GIT_LOCK_BUSY.test(l));

export interface VersionContext {
  mainRoot: string;
  pair: Pair;
  side: Side;
  config: Config;
  logDir: string;
  /** A human asked for this run (retry): the seed runs even on kept data. */
  explicit: boolean;
  /**
   * This version is started with no other beside it (`init --check`): no copy of its database is made for a branch, and a
   * port somebody holds is not waited out till the other version is up.
   */
  alone?: boolean;
  /** Tests only: shorter waits of the `health` step. */
  healthWaits?: { timeoutMs: number; noteAfterMs: number; upAfterMs: number };
  /** Ports found taken before the run and replaced: said by the step that binds them. */
  ports?: PortNotes;
}

/** Lines for the journal of a step, per step. */
export type PortNotes = Partial<Record<StepId, string[]>>;

export const serviceLog = (logDir: string, name: string) => join(logDir, `service-${name}.log`);

export function runtime(pair: Pair, side: Side, config: Config): SideRuntime {
  const st = pair.sides[side];
  return {
    dir: st.dir,
    ports: st.ports,
    proxyPorts: st.proxyPorts,
    // Before the services start no probe can tell which serve pages; their folder can.
    web: Object.entries(config.services)
      .filter(([, s]) => pageMark(join(st.dir, pagesFolder(s))) !== null)
      .map(([name]) => name),
    dbPort: config.database ? st.dbPort : undefined,
    dbUrl: config.database
      ? pg.instanceUrl(config.database.url, pgInstance(pair, side, config.database.url))
      : undefined,
    tag: `${pair.hash}-${side}`,
  };
}

export function pgInstance(pair: Pair, side: Side, databaseUrl: string): PgInstance {
  const st = pair.sides[side];
  return {
    dataDir: st.dbDir,
    port: st.dbPort,
    ...pg.access(st.dbDir, databaseUrl),
    clusterName: clusterName(pair.hash, side),
  };
}

/** Kill the version's services; Postgres and files stay. */
export async function stopServices(pair: Pair, side: Side) {
  const st = pair.sides[side];
  await Promise.all(
    Object.entries(st.pids).map(([name, pid]) =>
      killGroup(pid, undefined, st.pidStarts?.[name], st.dir),
    ),
  );
  st.pids = {};
  st.pidStarts = {};
}

/**
 * The service is still the one Twinfork started: its process group (`groupOurs`) — its leader, not a stranger on a
 * reused pid, or, the leader gone (`npm run dev & sleep 5`), a process of the group working in the version's folder
 * (the group is the service, and a stop ends it).
 */
export async function serviceState(
  st: SideState,
  name: string,
): Promise<"ours" | "not" | "unknown"> {
  const pid = st.pids[name];
  return pid === undefined ? "not" : groupOwner(pid, st.pidStarts?.[name], st.dir);
}

/** The service is not proven gone (`serviceState`): what cannot be told is not called dead. */
export const serviceAlive = async (st: SideState, name: string) =>
  (await serviceState(st, name)) !== "not";

/**
 * The service's check for the `health` step, which asks twice a second for up to HEALTH_TIMEOUT_MS:
 * «is its group there» every time (`kill -0`, free), «is it still our process» through `ps` (a
 * synchronous process of its own) at most once in IDENTITY_CHECK_MS. A stranger on a reused pid is
 * found within that window; the keeper's round and `freePorts` keep the exact `serviceAlive`.
 */
export function serviceWatch(st: SideState, name: string): () => Promise<boolean> {
  let checkedAt = Number.NEGATIVE_INFINITY;
  let checkedPid: number | undefined;
  return async () => {
    const pid = st.pids[name];
    if (pid === undefined || !groupAlive(pid)) return false;
    const now = Date.now();
    if (pid === checkedPid && now - checkedAt < IDENTITY_CHECK_MS) return true;
    checkedAt = now;
    checkedPid = pid;
    return serviceAlive(st, name);
  };
}

/** The ports Twinfork handed this pair (`pairPorts`, of the versions it has). */
const ourPorts = (pair: Pair): Set<number> =>
  new Set(
    SIDES.flatMap((s) => (pair.sides[s] ? versionPorts(pair.sides[s]) : [])).map((h) => h.port),
  );

const otherSide = (side: Side): Side => (side === "base" ? "branch" : "base");
const stepOf = (pair: Pair, side: Side, id: StepId): Step | undefined =>
  pair.sides[side]?.steps?.find((s) => s.id === id);

/** The `health` wait of a service ends here: the service was started again (after the other version), its wait begins anew. */
class StartedAgain extends Error {}

/**
 * What kept a service from getting ready, for a caller that says it in words of its own (`init --check`): `ended` — its
 * process exited; `held` — a port the project fixes is another process's; `deaf` — it runs, nothing listens on its port;
 * `mute` — something listens there and `path` got no usable answer.
 */
export type ServiceWhy =
  | { kind: "ended"; cause: string }
  | { kind: "held"; port: number }
  /** `seconds` — how long it was waited for. */
  | { kind: "deaf" | "mute"; cause: string; seconds: number };

/** The `health` step's failure: the message is the step's error, `service` and `why` — what it is made of. */
export class ServiceFault extends Error {
  constructor(
    message: string,
    readonly service: string,
    readonly why: ServiceWhy,
  ) {
    super(message);
  }
}

/** `waitHttp` gave up: the `health` step adds to it what it knows of the service. */
class NotReady extends Error {
  constructor(
    message: string,
    readonly seconds: number,
  ) {
    super(message);
  }
}

/** Versions waiting for their turn to start again after a port of the project's own (`hash:side`). */
const waiting = new Set<string>();
const IN_TURN_POLL_MS = 250;

/**
 * Resolves once `side` may start its services again after a port the project holds for every version: the other
 * version is not coming up (its `start` or `health` not running — up, failed, or not there yet). Both waiting: base
 * goes first, branch after it. Ends at once on abort.
 */
async function inTurn(pair: Pair, side: Side, signal: AbortSignal): Promise<void> {
  const key = (s: Side) => `${pair.hash}:${s}`;
  const other = otherSide(side);
  waiting.add(key(side));
  try {
    while (!signal.aborted) {
      const coming = (["start", "health"] as const).some(
        (id) => stepOf(pair, other, id)?.state === "running",
      );
      if (!coming || (side === "base" && waiting.has(key(other)))) return;
      await new Promise((r) => setTimeout(r, IN_TURN_POLL_MS));
    }
  } finally {
    waiting.delete(key(side));
  }
}

/** The branch of the pair fills its own database, base makes no copy for it: known to both sides once the branch asked. */
const fillsItsOwn = new WeakSet<Pair>();

/** Resolves once base's database is filled, by this run or an earlier one; a failed base is waited for until it is mended. */
async function baseFilled(pair: Pair, signal: AbortSignal): Promise<void> {
  const filled = () => ["done", "skipped"].includes(stepOf(pair, "base", "seed")?.state ?? "");
  while (!signal.aborted && !filled()) await new Promise((r) => setTimeout(r, IN_TURN_POLL_MS));
}

export function versionSteps(ctx: VersionContext): StepExecutor {
  const { mainRoot, pair, side, config } = ctx;
  const st = pair.sides[side];
  // what the environment did to the project's own values goes to the journal of the step; the
  // runtime is read when the command runs: the worktree step makes the folders it looks into
  const env = (io: StepIO, service?: string) => {
    const built = buildEnv(mainRoot, config, runtime(pair, side, config), service, (line) =>
      io.log(line),
    );
    return withPnpm(built, pnpm);
  };
  /** The folder of the pnpm the project asks for, when the machine's own will not do (`pnpm.ts`). */
  let pnpm: string | undefined;
  let pnpmAsked = false;
  /** Asked once a run, before its first command: by then the version's folder says what it wants. */
  const askPnpm = async (io: StepIO) => {
    if (pnpmAsked) return;
    pnpmAsked = true;
    // What the environment changes is told by the command's own: said here too, it would stand in the journal twice.
    const quiet = env({ ...io, log: () => {} });
    pnpm = await pnpmFolder(st.dir, quiet, io.signal, (line) => io.log(line));
  };
  // install, migrate and seed run in the environment of the service that owns the database
  const dbService = () => databaseService(mainRoot, config, st.dir);
  /** The version has no folder for the service (the branch added it, or removed it). */
  const missing = (svc: { cwd: string }) => !existsSync(join(st.dir, svc.cwd));
  /** The database this run made is a copy of base's, its data with it. */
  let copied = false;
  /**
   * The point «after seeds» — the database as migrations and the seed left it, before any
   * service touched it. A copy that fails is said in the journal; the version still comes up. The
   * database got its data anew either way.
   */
  const afterSeeds = async (io: StepIO) => {
    if (!config.database) return;
    st.filledAt = Date.now();
    delete pair.onPoint;
    try {
      await savePoint(pgInstance(pair, side, config.database.url), AFTER_SEEDS.id);
      notePoint(pair, side, { ...AFTER_SEEDS, auto: true }, st.sha);
      io.log(journalAuto);
    } catch (e) {
      io.log(journalAutoFailed((e as Error).message));
    }
  };

  /**
   * A database other than Postgres: migrate and seed would run in the
   * person's own, so the step stops before its command; it runs no more once the person took it out
   * of the config. The signs come from the main checkout (its .env files reach the commands) and the
   * version (its dependencies run).
   */
  const refuseOtherDatabase = (step: DatabaseStep) => {
    const found = otherDatabases([fsProject(mainRoot), fsProject(st.dir)], config);
    if (found.length) throw new OtherDatabaseError(otherDatabaseWords(found, config, step));
  };

  /** A server that works with the person's Google Sheets would write there from both versions: nothing of the project's runs. */
  const refuseSheetsServer = () => {
    const why = sheetsServerRefusal([fsProject(mainRoot), fsProject(st.dir)], config);
    if (why) throw new SheetsServerError(why);
  };

  /** Start one service of the version, its log new: the `start` step, and a start again after a port the other version held. */
  const launch = (name: string, svc: ServiceConfig, io: StepIO) => {
    const logFile = serviceLog(ctx.logDir, name);
    writeFileSync(logFile, "");
    const pid = startDetached(serviceCommand(svc), {
      cwd: join(st.dir, svc.cwd),
      env: env(io, name),
      logFile,
    });
    st.pids[name] = pid;
    const startedAt = processStart(pid);
    if (startedAt) st.pidStarts = { ...st.pidStarts, [name]: startedAt };
  };

  const shell = async (
    command: string,
    step: Step,
    io: StepIO,
    own?: { service?: string; vars: NodeJS.ProcessEnv },
  ) => {
    io.command(command);
    await askPnpm(io);
    for (let attempt = 1; ; attempt++) {
      const tail: string[] = [];
      const r = await runCommand(command, {
        cwd: st.dir,
        env: { ...env(io, own?.service ?? dbService()), ...own?.vars },
        signal: io.signal,
        onLine: (l) => {
          tail.push(l);
          io.log(l);
        },
        // Saved at once: a keeper killed hard leaves the command running, the next one ends it.
        onSpawn: (pid) => {
          step.pid = pid;
          const started = processStart(pid);
          if (started) step.pidStart = started;
          io.saved();
        },
      }).finally(() => {
        delete step.pid;
        delete step.pidStart;
      });
      step.exitCode = r.code;
      if (r.code === 0 || io.signal.aborted) return;
      // The worktrees of one repository share `.git/config` (and its lock): the other version's command
      // was writing it a moment ago. Not the project's fault; the same command passes a moment later.
      if (attempt <= GIT_LOCK_RETRIES && gitLockBusy(tail.slice(-50))) {
        io.log(
          `git was busy (a lock of the repository held by the other version): again in ${GIT_LOCK_WAIT_MS * attempt} ms`,
        );
        await new Promise((res) => setTimeout(res, GIT_LOCK_WAIT_MS * attempt));
        if (io.signal.aborted) return;
        continue;
      }
      const cause = errorCause(tail.slice(-50));
      const next = causeNext(cause, { command, cwd: st.dir, signal: r.signal });
      throw new Error(
        `exit code ${r.code}${r.signal ? ` (ended by ${r.signal})` : ""}${causeAndNext(cause, next)}`,
      );
    }
  };

  /** Only what Twinfork made in its own cache is its to delete: the folders of this version all lie in it. */
  const inCache = (p: string) => {
    const rel = relative(cacheRoot(), p);
    return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
  };
  const ownsFolders = () => inCache(st.dir) && inCache(st.dbDir) && inCache(st.logs);
  /**
   * The version's worktree points at a git directory that is gone: it, its Postgres data, what was installed in it
   * and the journals of the earlier steps are the earlier clone's — as after `clean`.
   */
  const forgetOrphan = async (io: StepIO) => {
    io.log(`the folder is a worktree of a repository that is gone: made again (${st.dir})`);
    // A failed removal is the step's failure: the worktree and the rest are not touched behind a database that stays.
    await pg.remove(st.dbDir, () => {});
    dropCopy(st.dbDir);
    rmSync(st.dir, { recursive: true, force: true });
    for (const f of existsSync(st.logs) ? readdirSync(st.logs) : []) {
      if (f !== "worktree.log") rmSync(join(st.logs, f), { force: true });
    }
    st.seeded = false;
  };

  /** Why the branch does not start from a copy of base's database; undefined — it does. */
  const whyOwn = async (): Promise<string | undefined> => {
    const base = pair.sides.base.sha;
    const args = ["diff", "--name-status", "-z", "--no-renames", "--diff-filter=AMD", base, st.sha];
    return ownData({
      dir: st.dir,
      config,
      changed: parseNameStatus(await git(mainRoot, args)),
      onBase: (path) => fileAt(mainRoot, base, path),
    });
  };

  /** The branch's new database as a copy of base's, base's own filled first; false — it is to be made here. */
  const fromBase = async (dataDir: string, io: StepIO): Promise<boolean> => {
    const from = pair.sides.base.dbDir;
    const why = await whyOwn();
    if (why) {
      fillsItsOwn.add(pair);
      dropCopy(from);
      io.log(SAME_DATA_WORDS.own(why));
      return false;
    }
    fillsItsOwn.delete(pair);
    if (stepOf(pair, "base", "seed")?.state !== "done") io.note(SAME_DATA_WORDS.waiting);
    await baseFilled(pair, io.signal);
    if (io.signal.aborted) return false;
    const taken = takeCopy(from, dataDir);
    io.log(taken ? SAME_DATA_WORDS.taken : SAME_DATA_WORDS.noCopy);
    return taken;
  };

  /** Base's database, just filled and with no service on it yet, copied for a branch that has none. */
  const offerToBranch = async (databaseUrl: string, io: StepIO) => {
    if (fillsItsOwn.has(pair) || (await pg.status(pair.sides.branch.dbDir)) !== "absent") return;
    const t0 = Date.now();
    try {
      await offerCopy(pgInstance(pair, side, databaseUrl), io.log, io.signal);
      io.log(SAME_DATA_WORDS.offered(Date.now() - t0));
    } catch (e) {
      // The copy is a help, base's own server is not: one that did not come up again fails the step.
      if ((await pg.status(st.dbDir)) !== "running") throw e;
      io.log(SAME_DATA_WORDS.offerFailed((e as Error).message));
    }
  };

  /** A cluster of this version's own, empty, on its port. */
  const makeDatabase = async (databaseUrl: string, io: StepIO) => {
    const inst = pgInstance(pair, side, databaseUrl);
    await pg.init(inst, io.log, io.signal);
    await pg.start(inst, io.log, io.signal);
  };

  /** The database before the review's user is made: a change only a guest sees is shown on it. */
  const beforeUser = async (url: string, io: StepIO) => {
    try {
      await savePoint(pgInstance(pair, side, url), BEFORE_USER.id);
      notePoint(pair, side, { ...BEFORE_USER, auto: true, guest: true }, st.sha);
      io.log(journalGuest);
    } catch (e) {
      io.log(journalGuestFailed((e as Error).message));
    }
  };

  /** The review's own user (`login.create`), in the version's database that is being filled. */
  const makeUser = async (step: Step, io: StepIO) => {
    const create = config.login?.create;
    if (!create) return;
    refuseOtherDatabase("seed");
    for (const f of bringUserFiles(mainRoot, st.dir, create))
      io.log(`${f} brought to this version`);
    // A database seeded over an older one may have the user already.
    if (st.filling && config.database) await beforeUser(config.database.url, io);
    // The session of a user made before is not this one's.
    dropSession(st);
    // It makes what the app itself checks: of an app that is one service it has all that one has, the secret a session is signed by.
    const [service, ...others] = Object.keys(config.services);
    await shell(create, step, io, {
      service: others.length ? undefined : service,
      vars: { [SESSION_ENV]: sessionFile(st) },
    });
    if (io.signal.aborted) return;
    let made = false;
    try {
      made = readSession(sessionFile(st)) !== null;
    } catch (e) {
      throw new Error(SESSION_WORDS.bad((e as Error).message));
    }
    if (made) {
      chmodSync(sessionFile(st), 0o600);
      io.log(SESSION_WORDS.made);
    } else if (config.login?.password === undefined) throw new Error(SESSION_WORDS.none);
  };

  return async (step, io) => {
    for (const line of ctx.ports?.[step.id] ?? []) io.log(line);
    switch (step.id) {
      case "worktree": {
        // Stop cuts git short, a hook it runs included.
        const { signal } = io;
        const short = st.sha.slice(0, 7);
        // A folder of an earlier clone of the repository: not taken over, made again whole.
        if (ownsFolders() && orphanedWorktree(st.dir)) await forgetOrphan(io);
        if (existsSync(join(st.dir, ".git"))) {
          const head = await git(st.dir, ["rev-parse", "HEAD"], { signal });
          if (head === st.sha) {
            io.command(`git worktree add --detach ${short}`);
            io.log(`worktree already at ${short}`);
          } else {
            io.command(`git checkout --detach ${short}`);
            io.log(await git(st.dir, ["checkout", "--detach", "--force", st.sha], { signal }));
          }
          return "done";
        }
        io.command(`git worktree add --detach ${short}`);
        mkdirSync(dirname(st.dir), { recursive: true });
        const reason = `${OWN_LOCK} ${pair.branch} (${side})`;
        await addWorktree(mainRoot, st.dir, st.sha, reason, signal);
        io.log(`${st.dir} @ ${short}`);
        return "done";
      }
      case "deps":
        if (!config.install) return "skipped";
        // A Retry of the person runs it whatever is there: they may be after a broken folder.
        if (!ctx.explicit && st.installed) {
          const now = await installStamp(st.dir, config.install).catch(() => undefined);
          if (now === st.installed) {
            io.command(config.install);
            io.log(
              "not run: the packages are the ones installed last time, their list did not change",
            );
            return "done";
          }
        }
        // Cut short, an install leaves half a folder: known again only once it passed.
        delete st.installed;
        await shell(config.install, step, io);
        if (!io.signal.aborted)
          st.installed = await installStamp(st.dir, config.install).catch(() => undefined);
        return "done";
      case "database": {
        if (!config.database) return "skipped";
        const { url } = config.database;
        const inst = pgInstance(pair, side, url);
        io.command(`postgres 17 on :${st.dbPort} (${inst.clusterName})`);
        // A database this run makes is empty, whatever the state says (the pair's folder deleted).
        if ((await pg.status(inst.dataDir)) === "absent") {
          st.seeded = false;
          delete st.loginUser;
          dropSession(st);
          dropCopy(inst.dataDir);
          copied = side === "branch" && (await fromBase(inst.dataDir, io));
          if (io.signal.aborted) return "done";
          st.filling = true;
          if (copied) {
            st.seeded = pair.sides.base.seeded;
            st.loginUser = pair.sides.base.loginUser;
            // The user came with the data, and the session is of a row there or of a key both versions have.
            const session = sessionFile(pair.sides.base);
            if (existsSync(session)) cpSync(session, sessionFile(st));
            // The point came with the copy, as base's migrations left it: put back, it is migrated by the branch's (`resetTo`).
            const guest = pair.points?.find((p) => p.guest && p.sides.base);
            if (guest) notePoint(pair, side, guest, pair.sides.base.sha);
          }
        }
        await makeDatabase(url, io);
        // Up again after the keeper found it down: what was found meanwhile leaves the review.
        if (st.dbDown && st.dbDown.until === undefined) {
          st.dbDown = { ...st.dbDown, until: Date.now() };
          io.log(LIFE_WORDS.dbUpAgain(st.dbDown.since));
        }
        return "done";
      }
      case "migrate":
        if (!config.migrate) return "skipped";
        refuseOtherDatabase("migrate");
        refuseSheetsServer();
        try {
          await shell(config.migrate, step, io);
        } catch (e) {
          if (!copied || !config.database) throw e;
          // A new column with no default, an order the tool refuses: on an empty database the same migrations may pass.
          io.log(SAME_DATA_WORDS.migrateFailed((e as Error).message));
          copied = false;
          st.seeded = false;
          delete st.loginUser;
          await pg.remove(st.dbDir, io.log);
          await makeDatabase(config.database.url, io);
          await shell(config.migrate, step, io);
        }
        return "done";
      case "seed": {
        if (config.seed) refuseOtherDatabase("seed");
        if (config.seed) refuseSheetsServer();
        const ran = !!config.seed && !copied && (!st.seeded || ctx.explicit);
        if (config.seed && ran) {
          await shell(config.seed, step, io);
          // A seed cut short by Stop left half a database: the next start must seed again.
          if (io.signal.aborted) return "done";
          st.seeded = true;
        } else if (copied) {
          io.command(SAME_DATA_WORDS.seedCopied);
          io.log(SAME_DATA_WORDS.seedCopied);
        } else if (config.seed) {
          io.log("database kept from the previous run: seed skipped");
        }
        if (!config.database || (!ran && !st.filling)) return ran ? "done" : "skipped";
        if (!copied) {
          await makeUser(step, io);
          if (io.signal.aborted) return "done";
          st.loginUser = userStamp(mainRoot, config);
        }
        await afterSeeds(io);
        if (side === "base" && !ctx.alone) await offerToBranch(config.database.url, io);
        if (!io.signal.aborted) delete st.filling;
        return ran || copied || config.login?.create ? "done" : "skipped";
      }
      case "start": {
        await stopServices(pair, side);
        refuseSheetsServer();
        await askPnpm(io);
        // What install, migrate and seed wrote must not reach the services' watchers as edits (src/fs-settled.ts).
        const settled = await fileEventsSettled(dirname(st.dir), { signal: io.signal });
        if (settled.kind !== "not-needed" && settled.ms >= SETTLE_NOTE_MS)
          io.log(
            settled.kind === "settled"
              ? `waited ${Math.round(settled.ms / 1000)} s for macOS to hand out the file events of the install`
              : `macOS had not handed out the file events of the install in ${Math.round(settled.ms / 1000)} s: a service in watch mode may restart once or more`,
          );
        const lines: string[] = [];
        st.absent = [];
        for (const [name, svc] of Object.entries(config.services)) {
          if (missing(svc)) {
            st.absent.push(name);
            lines.push(`${name}: no such service in this version`);
            continue;
          }
          launch(name, svc, io);
          lines.push(`${name}: ${serviceLabel(svc)}  →  :${st.ports[name]}`);
        }
        io.command(lines.join("; "));
        for (const l of lines) io.log(l);
        for (const f of dotenvsOutside(mainRoot, st.dir, foldersOf(config))) {
          io.log(
            `${f} is in the project, not in this version's folder: its variables are passed through the environment; a service that reads the file itself will not find it`,
          );
        }
        // The main checkout is one for both versions, and every start of a pair starts base: said once.
        if (side === "base") {
          const commits = Object.values(pair.sides).map((s) => s.sha);
          for (const { path, own } of uncommittedDotenvs(mainRoot, foldersOf(config), commits)) {
            const instead = own ? `, or put your own values in ${own}` : "";
            io.note(
              `${path} has changes that are not committed: the versions do not get them — commit them${instead}`,
            );
          }
        }
        // Nothing to run in this version: not a failure, nothing happened.
        return st.absent.length === Object.keys(config.services).length ? "skipped" : "done";
      }
      case "health": {
        // What «/» answered on this start: an earlier start's answer says nothing of this one.
        const heard: Record<string, boolean> = {};
        st.html = heard;
        const signIn: Record<string, string> = {};
        st.signIn = signIn;
        const failing: NonNullable<SideState["failing"]> = {};
        st.failing = failing;
        await Promise.all(
          Object.entries(config.services).map(async ([name, svc]) => {
            if (st.absent?.includes(name)) return;
            const url = `http://localhost:${st.ports[name]}${svc.health}`;
            io.log(`waiting for ${name}: GET ${url}`);
            let stillThere = serviceWatch(st, name);
            /**
             * The end of the service's log: its last lines go to the journal. A cause is looked for in more than the
             * part shown — several parallel scripts push it up the log.
             */
            const logTail = () => {
              const tail = tailFile(serviceLog(ctx.logDir, name), CAUSE_LINES);
              for (const l of tail.slice(-SHOWN_LINES)) io.log(`[${name}] ${l}`);
              return tail;
            };
            /** The service started again after the other version (N1): a second taken port is said, not retried. */
            let again = false;
            const wait = () =>
              waitHttp(
                url,
                async () => {
                  if (await stillThere()) return;
                  const tail = logTail();
                  // A port of the project's own that another process holds: the version starts again after the other
                  // one, once; the second time the step says who keeps it.
                  const held = heldPortOf(tail, ourPorts(pair));
                  if (held !== undefined) {
                    const other = otherSide(side);
                    if (!again && !ctx.alone) {
                      again = true;
                      io.note(HELD_PORT_WORDS.waiting(held, name, side, other));
                      await inTurn(pair, side, io.signal);
                      if (io.signal.aborted) return;
                      io.note(HELD_PORT_WORDS.again(name, other));
                      await askPnpm(io);
                      launch(name, svc, io);
                      stillThere = serviceWatch(st, name);
                      // the wait begins anew: the time spent on the other version is not this start's
                      throw new StartedAgain();
                    }
                    throw new ServiceFault(
                      stepOf(pair, other, "health")?.state === "done"
                        ? HELD_PORT_WORDS.sideBySide(held, name, other)
                        : HELD_PORT_WORDS.stranger(held, name),
                      name,
                      { kind: "held", port: held },
                    );
                  }
                  const cause = errorCause(tail);
                  const log = serviceLog(ctx.logDir, name);
                  const signal = signalOf(tail);
                  const next = causeNext(cause, {
                    command: serviceCommand(svc),
                    cwd: join(st.dir, svc.cwd),
                    log,
                    signal,
                  });
                  const left = st.pids[name] === undefined ? undefined : leaderExit(st.pids[name]);
                  throw new ServiceFault(
                    `${name} exited${LIFE_WORDS.exitedHow(left?.code ?? null, left?.signal ?? null)} before answering${causeAndNext(cause || "no output", next)}`,
                    name,
                    { kind: "ended", cause },
                  );
                },
                io.signal,
                {
                  timeoutMs: ctx.healthWaits?.timeoutMs ?? HEALTH_TIMEOUT_MS,
                  noteAfterMs: ctx.healthWaits?.noteAfterMs ?? HEALTH_NOTE_AFTER_MS,
                  upAfterMs: ctx.healthWaits?.upAfterMs ?? HEALTH_UP_FAILING_MS,
                  onRecovered: (status, waited) =>
                    io.note(LIFE_WORDS.healthRecovered(name, status, Math.round(waited / 1000))),
                  onFailing: (status, waited, left) => {
                    const log = serviceLog(ctx.logDir, name);
                    io.note(
                      LIFE_WORDS.healthFails(
                        name,
                        status,
                        Math.round(waited / 1000),
                        errorCause(tailFile(log, CAUSE_LINES)),
                        log,
                        Math.round(left / 1000),
                      ),
                    );
                  },
                },
              );
            /** What the step knows of a service that never got ready; its log's end goes to the journal. */
            const timedOut = async (gaveUp: NotReady) => {
              const tail = logTail();
              const port = st.ports[name] as number;
              const alive = await serviceAlive(st, name);
              const listening = !(await portFree(port));
              const cause = errorCause(tail);
              const words = LIFE_WORDS.healthTimedOut({
                name,
                port,
                portEnv: svc.portEnv,
                path: svc.health,
                alive,
                listening,
                cause,
                command: serviceCommand(svc),
                cwd: join(st.dir, svc.cwd),
                log: serviceLog(ctx.logDir, name),
              });
              const kind = !alive ? "ended" : listening ? "mute" : "deaf";
              return new ServiceFault(
                `${gaveUp.message}. ${words}`,
                name,
                kind === "ended" ? { kind, cause } : { kind, cause, seconds: gaveUp.seconds },
              );
            };
            let status: number | undefined;
            for (;;) {
              try {
                status = await wait();
                break;
              } catch (e) {
                if (e instanceof NotReady) throw await timedOut(e);
                if (!(e instanceof StartedAgain)) throw e;
              }
            }
            const fails = (got: number, path: string, causeOf: (lines: string[]) => string) => {
              const lines = tailFile(serviceLog(ctx.logDir, name), CAUSE_LINES);
              const cause = causeOf(lines);
              failing[name] = { status: got, path, cause, tail: lines.slice(-TAIL_KEPT) };
              io.log(LIFE_WORDS.healthUpFailing(name, got, path, cause));
            };
            if (status !== undefined && status >= 500) fails(status, svc.health, errorCause);
            else io.log(`${name} answers on :${st.ports[name]}`);
            // The environment sent its URLs by the folder; the screen frames it by «/» — and the
            // keeper's proxies take this answer (ProxyRegistry), not asking «/» a second time.
            const port = st.ports[name];
            const page = port === undefined ? null : await firstPage(port);
            const html = page?.html ?? null;
            if (html !== null) heard[name] = html;
            if (page?.signIn !== undefined) signIn[name] = page.signIn;
            const mark = pageMark(join(st.dir, pagesFolder(svc)));
            const odd = webMismatch(name, mark, html);
            if (odd) io.log(odd);
            // `health` may answer while the pages do not (a migration that failed inside the start script): the first
            // page the person will look at is asked too. Not of one service among several with no pages folder: an
            // API's own 404 on «/» (Express answers it in HTML) says nothing about the app's pages.
            const pages = mark !== null || Object.keys(config.services).length === 1;
            const [first] = config.routes;
            if (port === undefined || !html || !pages || first === undefined || failing[name])
              return;
            const got = await pageStatus(port, first, io.signal);
            if (got === null || (got !== 404 && got < 500)) return;
            fails(got, first, (lines) => {
              // The last line of a quiet log is not a cause.
              const said = errorCause(lines);
              return ERROR_WORDS.test(said) || ERROR_STATEMENT.test(said) ? said : "";
            });
          }),
        );
        return "done";
      }
    }
  };
}

/** How much of a service's log the cause is looked for in, and how much of it the journal shows. */
const CAUSE_LINES = 80;
const SHOWN_LINES = 20;
/** How much of its log a failing page keeps for the message to the agent. */
const TAIL_KEPT = 15;

const ERROR_WORDS =
  /\b(error|fatal|exception|panic|missing|not found|no such|failed|cannot|can't|denied|refused)\b/i;

/** An error statement: a named error class, a missing module, an error code. What a runtime printed under it is not. */
const ERROR_STATEMENT =
  /\bERR_[A-Z0-9_]+\b|\bCannot find (?:module|package)\b|\b[A-Za-z]*Error:|\bMODULE_NOT_FOUND\b/;
/** What surrounds a cause without being one: stack frames, a script's «Failed», the lifecycle's echo, the source excerpt. */
const NOT_A_CAUSE =
  /^at\s|^\^+$|^[{}\]]+,?$|ELIFECYCLE|^Node\.js v|^Require stack:|^- \/|: Failed$|^Failed$|\bnew \w*Error\(|^throw new \w+\(|^An error occurred while/;
/** A bare code: the words that explain it are on the next lines. */
const BARE_CODE = /^(?:Error:\s*)?ERR_[A-Z0-9_]+$/;
/** A line pnpm 12 broke to the terminal's width: «│ » under the «× » of its message. */
const WRAPPED = /^│\s*/;
/** pnpm's prefix of a script's line in a workspace run: «. dev:registry: », «docs dev:registry: ». */
const SCRIPT_PREFIX = /^(?:\.|[@\w][\w@/.-]*) [\w.-]+(?::[\w.-]+)+: |^\. [\w.-]+: /;
/** The mark a dev server prints in front of an error line (Next: «⨯ ReferenceError: …»). */
const ERROR_MARK = /^[⨯✖]\s+/u;

/**
 * The lines of a wrapped message joined back into the one it was: a break inside a word (a path, after its dash or slash)
 * leaves no space, any other was one.
 */
function unwrapped(lines: string[]): string[] {
  const out: string[] = [];
  let inMessage = false;
  for (const line of lines) {
    const text = line.trim();
    const above = out.at(-1);
    const goesOn: boolean = inMessage && WRAPPED.test(text);
    inMessage = goesOn || text.startsWith("×");
    if (goesOn && above) {
      const rest = text.replace(WRAPPED, "");
      out[out.length - 1] = `${above}${/[-/]$/.test(above) ? "" : " "}${rest}`;
    } else out.push(text);
  }
  return out;
}

/**
 * The line that names the cause: the first error statement, with the words under a bare code; else the first
 * line that says something went wrong; else the last. Lines come without colour codes (`proc.ts` strips them where they are read);
 * pnpm's script prefix and the lines around a cause
 * (stack frames, «Failed», the source excerpt a runtime prints under it) are not part of it.
 */
export function errorCause(lines: string[]): string {
  const meaningful = unwrapped(lines)
    .map((l) => l.trim().replace(SCRIPT_PREFIX, "").replace(ERROR_MARK, "").trim())
    .filter((l) => l.replace(/^\S+\s+error\b:?/i, "").trim());
  const causes = meaningful.filter((l) => !NOT_A_CAUSE.test(l));
  const at = causes.findIndex((l) => ERROR_STATEMENT.test(l));
  if (at >= 0) {
    const line = causes[at] as string;
    const under = BARE_CODE.test(line)
      ? causes.slice(at + 1).find((l) => !ERROR_STATEMENT.test(l))
      : undefined;
    return under ? `${line} — ${under.replace(/^[×│\s]+/, "")}` : line;
  }
  return causes.find((l) => ERROR_WORDS.test(l)) ?? meaningful.at(-1) ?? "";
}

/**
 * Poll until any HTTP answer below 500 — or a 5xx still answered `upAfterMs` into the wait: the server runs, its page fails.
 * Returns the status that ended the wait (undefined — aborted). `check` throws when waiting is pointless. A service that has
 * answered 5xx for `noteAfterMs` is told about once (`onFailing`: the status, how long it has been, how long until it counts
 * as up); a server that does not answer at all fails at the timeout.
 */
export async function waitHttp(
  url: string,
  check: () => Promise<void>,
  signal: AbortSignal,
  waits: {
    timeoutMs: number;
    noteAfterMs: number;
    upAfterMs: number;
    /** `leftMs` — how long until a service still answering 5xx counts as up (its page as it is). */
    onFailing?: (status: number, waitedMs: number, leftMs: number) => void;
    /** The service that was told about (`onFailing`) answers below 500 at last: its status, how long the wait was. */
    onRecovered?: (status: number, waitedMs: number) => void;
  } = {
    timeoutMs: HEALTH_TIMEOUT_MS,
    noteAfterMs: HEALTH_NOTE_AFTER_MS,
    upAfterMs: HEALTH_UP_FAILING_MS,
  },
): Promise<number | undefined> {
  const startedAt = Date.now();
  const deadline = startedAt + waits.timeoutMs;
  // The 5xx the last attempt got. An attempt with no HTTP answer leaves none: what `fetch` throws is Node's text, and
  // what is wrong with the port is said after this refusal (`LIFE_WORDS.healthTimedOut`).
  let answered: number | undefined;
  let noted = false;
  while (Date.now() < deadline) {
    if (signal.aborted) return undefined;
    await check();
    try {
      // A page held open for a minute must not hold the one who stops the start.
      const within = AbortSignal.any([signal, AbortSignal.timeout(60_000)]);
      const res = await fetch(url, { signal: within, redirect: "manual" });
      await res.body?.cancel();
      if (res.status < 500) {
        if (noted) waits.onRecovered?.(res.status, Date.now() - startedAt);
        return res.status;
      }
      answered = res.status;
      const waited = Date.now() - startedAt;
      if (waited >= waits.upAfterMs) return res.status;
      if (!noted && waited >= waits.noteAfterMs) {
        noted = true;
        waits.onFailing?.(
          res.status,
          waited,
          Math.max(0, startedAt + waits.upAfterMs - Date.now()),
        );
      }
    } catch {
      answered = undefined;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  const status = answered === undefined ? "" : ` (HTTP ${answered})`;
  const seconds = waits.timeoutMs / 1000;
  throw new NotReady(`${url}: not ready after ${seconds}s${status}`, seconds);
}
