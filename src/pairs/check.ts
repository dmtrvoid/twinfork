// `twinfork init --check`: does the config start the project? One version of main's code is brought up by the very steps
// a review brings its base up with (`versionSteps`), asked for its page, and taken away again — its processes, its
// Postgres, its worktree. No keeper and no pair: the review of the first branch meets a config that has started once.
//
// What a check cut short by SIGKILL left behind is in the check's own folder, and the next check ends it first; `clean
// --all` sweeps the folder as one no pair owns.
import { existsSync, readdirSync, rmdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Config } from "../config/schema.js";
import { pg } from "../db/postgres.js";
import { type AddressProblem, DatabaseAddressError } from "../db-address.js";
import { OtherDatabaseError } from "../detect/other-db.js";
import { SheetsServerError } from "../detect/sheets-server.js";
import { localName, mainRef, type RepoInfo, removeWorktree, resolveSha } from "../git/index.js";
import { selfHolder, take } from "../lockfile.js";
import { allocatePorts, releasePorts } from "../ports.js";
import { tailFile } from "../proc.js";
import {
  branchHash,
  ensureTwinforkDir,
  loadPairs,
  pairDir,
  sidePaths,
  stateFile,
} from "../state.js";
import { type Pair, pairPorts, type Side, type SideState, type Step } from "../types.js";
import { endStraysIn } from "./orphans.js";
import { freshSteps, runSequence } from "./sequence.js";
import { ServiceFault, type ServiceWhy, serviceLog, stopServices, versionSteps } from "./steps.js";

/** The check's folder among the pairs' ones: named by what no branch is called (a space is not allowed in a ref). */
const CHECK_HASH = branchHash("init --check");
/** How much of a failed step's output is told. */
const TOLD_LINES = 20;

export interface CheckFailure {
  step: Step;
  /** The service the failure is about, and why it did not get ready. */
  service?: { name: string; why: ServiceWhy };
  /** The step ran nothing: an address in its environment could lead to the person's own database. */
  address?: AddressProblem;
  /** The step ran nothing: Twinfork refused — a database that is not Postgres, a server that works with Google Sheets. */
  refused?: boolean;
  /** The end of what the failed command printed; empty — the step was refused before its command. */
  printed: string[];
  /** The log it is the end of: kept until the next check. */
  log: string;
}

export interface CheckResult {
  /** Main's name and the commit that was started. */
  main: string;
  sha: string;
  ms: number;
  /** Absent — the project started. */
  failure?: CheckFailure;
  /** Started, and these services' folders are not in main's code. */
  absent: string[];
  /** Started, and the page of these services fails (`SideState.failing`). */
  failing: NonNullable<SideState["failing"]>;
  /** The folder of the check's logs; there after a check that did not pass, until the next one. */
  logs: string;
  /** Whether a service answered with a page; undefined — not every one was heard. */
  page: boolean | undefined;
  /** Service → the path of the sign-in page it answered with. */
  signIn: Record<string, string>;
  /** Why something of the check could not be taken away; absent — nothing is left. */
  left?: string;
}

/** Another check of this repository is running: its pid. */
export class CheckRunning extends Error {
  constructor(readonly pid: number | undefined) {
    super("another check is running");
  }
}

export interface CheckOptions {
  /** Cuts the check short; what it started is taken away all the same. */
  signal: AbortSignal;
  /** Each change of a step, for a terminal that shows the way. */
  onStep?: (step: Step) => void;
  /** Tests only: shorter waits of the `health` step. */
  healthWaits?: { timeoutMs: number; noteAfterMs: number; upAfterMs: number };
}

/** Undefined — cut short by `signal`. */
export async function checkConfig(
  { mainRoot, name }: Pick<RepoInfo, "mainRoot" | "name">,
  config: Config,
  options: CheckOptions,
): Promise<CheckResult | undefined> {
  const main = await mainRef(mainRoot);
  const sha = await resolveSha(mainRoot, main);
  ensureTwinforkDir(mainRoot);
  const lock = stateFile(mainRoot, "check.lock");
  const held = take(lock, selfHolder());
  if (held !== "taken") throw new CheckRunning(held === "contended" ? undefined : held.pid);
  const dir = pairDir(mainRoot, name, CHECK_HASH);
  const services = Object.keys(config.services);
  let ports: number[] = [];
  try {
    await takeAway(mainRoot, name, dir, false);
    // Its Postgres, and each service with a proxy's port beside it: the environment is a review's to the letter.
    ports = await allocatePorts(1 + 2 * services.length, loadPairs(mainRoot).flatMap(pairPorts));
    const pair = checkPair(dir, name, sha, services, ports);
    let result: CheckResult | undefined;
    let left: Error | undefined;
    try {
      result = await startOnce(mainRoot, localName(main), pair, config, options);
    } finally {
      const logsAreTold = !!result && (!!result.failure || Object.keys(result.failing).length > 0);
      left = await takeAway(mainRoot, name, dir, logsAreTold).then(
        () => undefined,
        (e: Error) => e,
      );
    }
    if (!left) return result;
    // The answer is known whatever became of the folder; with no answer the leftover is all there is to say.
    if (!result) throw left;
    return { ...result, left: left.message };
  } finally {
    releasePorts(ports);
    rmSync(lock, { force: true });
  }
}

/** Brings the version up and stops it again; undefined — cut short. */
async function startOnce(
  mainRoot: string,
  main: string,
  pair: Pair,
  config: Config,
  { signal, onStep, healthWaits }: CheckOptions,
): Promise<CheckResult | undefined> {
  const started = Date.now();
  const st = pair.sides.base;
  let fault: unknown;
  try {
    const steps = versionSteps({
      mainRoot,
      pair,
      side: "base",
      config,
      logDir: st.logs,
      explicit: false,
      alone: true,
      healthWaits,
    });
    await runSequence({
      steps: st.steps,
      from: "worktree",
      logDir: st.logs,
      signal,
      exec: (step, io) =>
        steps(step, io).catch((e) => {
          fault = e;
          throw e;
        }),
      onChange: () => {
        for (const s of st.steps) onStep?.(s);
      },
    });
  } finally {
    await stopServices(pair, "base");
  }
  if (signal.aborted) return undefined;
  const heard = Object.keys(config.services).map((s) => st.html?.[s]);
  return {
    main,
    sha: st.sha,
    ms: Date.now() - started,
    failure: failureOf(st, fault),
    absent: st.absent ?? [],
    failing: st.failing ?? {},
    logs: st.logs,
    page: heard.includes(true) ? true : heard.includes(undefined) ? undefined : false,
    signIn: st.signIn ?? {},
  };
}

function failureOf(st: SideState, fault: unknown): CheckFailure | undefined {
  const step = st.steps.find((s) => s.state === "failed");
  if (!step) return undefined;
  const own = fault instanceof ServiceFault ? fault : undefined;
  const log = own ? serviceLog(st.logs, own.service) : join(st.logs, `${step.id}.log`);
  const address = fault instanceof DatabaseAddressError ? fault.problem : undefined;
  const refused = fault instanceof OtherDatabaseError || fault instanceof SheetsServerError;
  return {
    step,
    ...(own ? { service: { name: own.service, why: own.why } } : {}),
    ...(address ? { address } : {}),
    ...(refused ? { refused } : {}),
    printed: address || refused ? [] : tailFile(log, TOLD_LINES),
    log,
  };
}

/** The pair the steps of a version are written for, with the one version that is started; the other has no folder ever. */
function checkPair(
  dir: string,
  repoName: string,
  sha: string,
  services: string[],
  ports: number[],
): Pair {
  const [dbPort, ...rest] = ports as [number, ...number[]];
  const version = (side: Side): SideState => {
    const paths = sidePaths(dir, repoName, side);
    return {
      dir: paths.app,
      sha,
      dbDir: paths.pgdata,
      logs: paths.logs,
      dbPort,
      ports: Object.fromEntries(services.map((s, i) => [s, rest[2 * i] as number])),
      proxyPorts: Object.fromEntries(services.map((s, i) => [s, rest[2 * i + 1] as number])),
      pids: {},
      steps: freshSteps(side),
      seeded: false,
    };
  };
  return {
    hash: CHECK_HASH,
    dir,
    branch: "init --check",
    subject: "",
    source: { kind: "branch" },
    liveness: "active",
    desired: "running",
    status: "starting",
    createdAt: Date.now(),
    sides: { base: version("base"), branch: version("branch") },
  };
}

/**
 * Everything of the check: the processes working in its folder, its Postgres and data, its worktree, the folder itself —
 * `keepLogs`: but its logs, which the words of a check that did not pass point at.
 */
async function takeAway(mainRoot: string, repoName: string, dir: string, keepLogs: boolean) {
  if (!existsSync(dir)) return;
  const { root, app, pgdata, logs } = sidePaths(dir, repoName, "base");
  if ((await endStraysIn(dir)).unread)
    throw new Error(`the processes in ${dir} could not be read, so it was not removed`);
  if (existsSync(pgdata)) await pg.remove(pgdata, () => {});
  await removeWorktree(mainRoot, app);
  if (keepLogs) {
    for (const f of readdirSync(root))
      if (join(root, f) !== logs) rmSync(join(root, f), { recursive: true, force: true });
    return;
  }
  rmSync(dir, { recursive: true, force: true });
  try {
    rmdirSync(dirname(dir)); // the repository's folder, when no pair is in it
  } catch {
    // pairs are there
  }
}
