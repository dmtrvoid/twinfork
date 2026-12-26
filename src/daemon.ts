// The pair keeper: one detached process per repository. It owns the portal and the
// pairs' step runs, and outlives the terminal that started it — pairs live until they are
// stopped or deleted explicitly. Services and Postgres are detached from it as well.
import { spawn } from "node:child_process";
import { closeSync, existsSync, openSync, readFileSync, rmSync } from "node:fs";
import net from "node:net";
import { basename, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { PairBackend } from "./backend/pair-backend.js";
import { loadConfig } from "./config/load.js";
import { writeAtomic } from "./fs-atomic.js";
import {
  type Build,
  buildAt,
  type KeeperIdentity,
  keeperIdentity,
  buildStamp as stampOf,
  whoseBuild,
} from "./keeper-identity.js";
import { selfHolder, sweep, take } from "./lockfile.js";
import { BaseTestsRunner } from "./pairs/basetests.js";
import { PairManager, RUN_END_GRACE_MS } from "./pairs/manager.js";
import { FOLDER_LOOK_MS } from "./pairs/uncommitted.js";
import { newToken } from "./portal/guard.js";
import { createKeeperClient, type KeeperClient } from "./portal/keeper.js";
import { createPortal } from "./portal/server.js";
import { listenLoopbackIn } from "./ports.js";
import {
  alive,
  folderForms,
  type ProcessRow,
  processStart,
  processTable,
  sameStart,
  stillOurs,
} from "./proc.js";
import { type PairLife, ProxyRegistry } from "./proxy/registry.js";
import { ReplayHub } from "./scenarios/replay-hub.js";
import {
  clearDaemon,
  type DaemonInfo,
  ensureTwinforkDir,
  readDaemon,
  stateDir,
  stateFile,
  writeDaemon,
} from "./state.js";
import { CONNECT_ATTEMPT_MS } from "./text/rules.js";

const LIVENESS_EVERY_MS = 30_000;

/** The folder this process's code is read from (dist/ of one checkout or installation). */
const BUILD_DIR = dirname(fileURLToPath(import.meta.url));

/** Newest file time under the build this process runs from (src/keeper-identity.ts). */
export const buildStamp = (dir = BUILD_DIR): number => stampOf(dir);

/** The build this process runs, read now: a rebuild while it lives changes its stamp. */
const ourBuild = () => buildAt(BUILD_DIR);

/**
 * What daemon.json says of the keeper this process is: the pid together with its start (a pid is
 * handed out again — `clean --all` must not SIGTERM whoever got it), the repository it serves
 * (the portal ports are shared by every repository) and the build it runs, with its folder.
 */
export function keeperInfo(mainRoot: string, port: number, token: string): DaemonInfo {
  return {
    pid: process.pid,
    started: processStart(process.pid) ?? undefined,
    root: mainRoot,
    port,
    token,
    build: buildStamp(),
    buildDir: BUILD_DIR,
  };
}

const AGENT_SCRIPT = fileURLToPath(new URL("./agent/agent.js", import.meta.url));

/**
 * What the compare screens of the keeper's pairs stand on: the proxies of the versions and the
 * watching of the traffic behind them. Started by a screen's view; from then on they follow the
 * pair (`ProxyRegistry.follow`), with the config of the repository as it is at each restart.
 */
export function pairCompare(
  manager: PairLife &
    Pick<PairManager, "proxyPort" | "mainRoot" | "list" | "beforeStop"> &
    Partial<Pick<PairManager, "clearSite">>,
  agentScript = AGENT_SCRIPT,
) {
  const backend = new PairBackend();
  backend.follow(manager);
  const basetests = new BaseTestsRunner(manager.mainRoot, basename(manager.mainRoot), () =>
    loadConfig(manager.mainRoot),
  );
  basetests.follow(manager, manager.list());
  const proxies = new ProxyRegistry(
    agentScript,
    (pair, side, service) => manager.proxyPort(pair.hash, side, service),
    backend,
    (hash, side, service) => manager.clearSite?.(hash, side, service) ?? false,
  );
  proxies.follow(manager, () => loadConfig(manager.mainRoot));
  return { proxies, backend, basetests };
}

/**
 * The keeper's own connections to `localhost` — the services' health checks, Postgres counters —
 * give each address the proxy's CONNECT_ATTEMPT_MS, not Node's 250 ms: a server on ::1
 * only was dropped whenever the keeper's loop stalled that long, and 127.0.0.1 refused.
 */
export function keeperNetwork() {
  net.setDefaultAutoSelectFamilyAttemptTimeout(CONNECT_ATTEMPT_MS);
}

/** How often the keeper looks whether its daemon.json is still there (a file's existence: nothing to it). */
const STATE_CHECK_MS = 2_000;

/** How long a `daemon.leaving` says a keeper of the repository is being sent away: its exit, the rest of `stop --all`. */
const LEAVING_FRESH_MS = 60_000;

/**
 * `.twinfork/state/` went while the keeper lives (`git clean -fdx`, a hand
 * `rm -rf`) — without daemon.json the next command would see no keeper and start a second one over the same pairs.
 * The keeper writes it again, with the pairs it holds, from memory — also when the file names a keeper that is gone.
 * Never: into a repository folder that is gone (moved, deleted — it is not made anew; `runDaemon` leaves); over a live
 * keeper the file names; while any keeper of the repository is being sent away (`daemon.leaving`, fresh: `stop --all`
 * and `clean --all` at work — a second keeper must not write back the reviews they remove). True — written.
 */
export function keepState(
  mainRoot: string,
  info: DaemonInfo,
  manager: Pick<PairManager, "rewriteState">,
): boolean {
  if (!existsSync(mainRoot)) return false;
  const file = readDaemon(mainRoot);
  if (file?.pid === info.pid) return false;
  if (file && stillOurs(file.pid, file.started)) return false;
  const leaving = readLeaving(mainRoot);
  if (leaving && Date.now() - leaving.since < LEAVING_FRESH_MS) return false;
  writeDaemon(mainRoot, info);
  manager.rewriteState();
  console.error(`twinfork daemon: ${stateDir(mainRoot)} was gone — written again from memory`);
  return true;
}

export async function runDaemon(mainRoot: string) {
  keeperNetwork();
  const repo = basename(mainRoot);
  const manager = new PairManager(mainRoot, repo);
  const { proxies, backend, basetests } = pairCompare(manager);
  const token = newToken();
  const server = createPortal(
    manager,
    { repo, root: mainRoot },
    { compare: { proxies, backend, basetests }, replays: new ReplayHub(), token },
  );
  // The portal is opened at http://localhost:<port>: both loopback addresses (src/ports.ts).
  const { port, close } = await listenLoopbackIn(server, 40900, 40999);
  writeDaemon(mainRoot, keeperInfo(mainRoot, port, token));
  console.log(`twinfork daemon for ${mainRoot} on http://localhost:${port}`);

  const timer = setInterval(
    () => void manager.refreshLiveness().catch(() => {}),
    LIVENESS_EVERY_MS,
  );
  void manager.refreshLiveness().catch(() => {});
  // Work not committed in a running review's folder: said within seconds.
  const folders = setInterval(() => void manager.lookAtFolders().catch(() => {}), FOLDER_LOOK_MS);
  const info = keeperInfo(mainRoot, port, token);
  // The state folder gone (`git clean -fdx`) while this keeper lives — written again from what it holds. The
  // repository itself gone (moved, deleted): there is nothing to keep — its reviews are stopped and the keeper goes.
  const keep = setInterval(() => {
    if (existsSync(mainRoot)) return void keepState(mainRoot, info, manager);
    clearInterval(keep);
    console.error(
      `twinfork daemon: ${mainRoot} is gone — its reviews are stopped, the keeper leaves`,
    );
    void Promise.allSettled(manager.list().map((p) => manager.stop(p.hash))).then(() => shutdown());
  }, STATE_CHECK_MS);

  let closing = false;
  const shutdown = () => {
    // A second SIGTERM (`stop --all` sends one to every keeper of the repository) changes nothing.
    if (closing) return;
    closing = true;
    // No new start or run from here on: the runs interruptRuns waits for are all there are.
    manager.beginShutdown();
    clearInterval(timer);
    clearInterval(folders);
    clearInterval(keep);
    const current = readDaemon(mainRoot);
    if (current?.pid === process.pid) clearDaemon(mainRoot);
    void close();
    // The commands of running steps (install, migrate, seed) go with the keeper; services stay.
    basetests.close();
    void Promise.allSettled([proxies.closeAll(), manager.interruptRuns()]).finally(() =>
      process.exit(0),
    );
  };
  // The keeper outlives terminals and holds every pair: one stray socket error must not take
  // the portal and all pairs down. Log it loudly and keep serving.
  process.on("uncaughtException", (e) => {
    console.error(`twinfork daemon: uncaught ${(e as Error).stack ?? e}`);
  });
  process.on("SIGTERM", () => {
    console.error("twinfork daemon: SIGTERM, shutting down");
    shutdown();
  });
  process.on("SIGINT", () => {
    console.error("twinfork daemon: SIGINT, shutting down");
    shutdown();
  });
  process.on("exit", (code) => console.error(`twinfork daemon: exit ${code}`));
}

/**
 * daemon.json names the living keeper of this repository: its pid is still the process that
 * started then, and the portal on its port says it serves `mainRoot` (another repository's keeper
 * may have that port now). A keeper from before both were told — no `started` in its file, no
 * `root` in its answer — is taken as it always was: alive and answering means ours.
 */
async function healthy(info: DaemonInfo, mainRoot: string): Promise<boolean> {
  return stillOurs(info.pid, info.started) && (await portalAnswer(info, mainRoot)) === "ours";
}

/**
 * What the portal on daemon.json's port answers: "ours" — it serves `mainRoot`; "other" — it answers, not as this
 * repository's keeper; "silent" — no answer within 2 s (its loop held by a long step's output, stopped by a debugger,
 * its portal closed).
 */
async function portalAnswer(
  info: DaemonInfo,
  mainRoot: string,
): Promise<"ours" | "other" | "silent"> {
  let res: Response;
  try {
    res = await fetch(`http://localhost:${info.port}/api/health`, {
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    return "silent";
  }
  try {
    if (!res.ok) return "other";
    const { root } = (await res.json()) as { root?: unknown };
    return (root === undefined ? info.started === undefined : root === mainRoot) ? "ours" : "other";
  } catch {
    return "other";
  }
}

/** How long a keeper that lives and does not answer is waited for before the caller is told. */
const SILENT_WAIT_MS = 20_000;

/**
 * The keeper of the repository lives and is not answering — daemon.json
 * names it (its pid is the process that started then) and its portal is silent, or daemon.json is gone and the
 * process list shows a keeper of this repository (`keepersOf`) that is not on its way out. Its pid; undefined — none:
 * a keeper may be started. A second keeper is never started beside a live one: it would hold the same pairs.
 */
async function liveSilentKeeper(
  mainRoot: string,
  current: DaemonInfo | undefined,
): Promise<number | undefined> {
  if (current?.started !== undefined && stillOurs(current.pid, current.started)) {
    return (await portalAnswer(current, mainRoot)) === "silent" ? current.pid : undefined;
  }
  // The keeper `stopDaemon` sent away is waited for by `keeperGone`, with its own words.
  const leaving = readLeaving(mainRoot)?.pid;
  return keepersOf(mainRoot).find((p) => p.pid !== leaving && p.pid !== current?.pid)?.pid;
}

/** Why no keeper was started: the living one does not answer. */
const notResponding = (mainRoot: string, pid: number, waitedMs: number) =>
  [
    `twinfork: the pair keeper of ${mainRoot} is not responding (pid ${pid}, ${Math.round(waitedMs / 1000)} s); a second keeper is not started.`,
    `Wait a moment and run again. If it stays silent, stop it — \`kill ${pid}\` (pairs and their services stay) — and run again.`,
  ].join("\n");

/**
 * The command line `startDaemon` gives a keeper, as `ps` joins its argv: a node binary, a script named `cli.js` (the
 * tests' stand-in: `cli.mjs`), `__daemon`, the repository. Read as exactly four parts — a program that merely mentions
 * the words (`watch pgrep -f "__daemon /repo"`, `node -e '…' __daemon /repo`) is not one.
 */
const KEEPER_ARGV = /^(\S+) (\S+) __daemon (.+)$/;

/**
 * The processes that are a keeper of `mainRoot` on this machine, of any build (`KEEPER_ARGV`), its repository written
 * whole and exactly (the keeper of `app-2` is not one of `app`'s). Never this process. A table `ps` could
 * not give: none known.
 */
export function keepersOf(
  mainRoot: string,
  rows: ProcessRow[] = processTable() ?? [],
): ProcessRow[] {
  const roots = folderForms(mainRoot);
  return rows.filter((p) => {
    const argv = KEEPER_ARGV.exec(p.command);
    return (
      p.pid !== process.pid &&
      !!argv &&
      /(^|\/)node$/.test(argv[1] as string) &&
      /(^|\/)cli\.m?js$/.test(argv[2] as string) &&
      roots.includes(argv[3] as string)
    );
  });
}

/**
 * `stop --all` and `clean --all` stop every keeper of the repository, not only the one
 * daemon.json names — a keeper whose daemon.json was lost, or a second one an older build started beside it, holds
 * pairs too. Each is told SIGTERM (its pairs' services and Postgres stay, as with `stopDaemon`) and waited for until
 * KEEPER_EXIT_MS; `except` — a keeper left running (another installation's, named to the person). Those that did not
 * go are returned.
 */
export async function stopKeepers(
  mainRoot: string,
  except?: number,
): Promise<{ stopped: number[]; left: number[] }> {
  const told: number[] = [];
  for (const p of keepersOf(mainRoot)) {
    // Still the process the table showed: its pid may have gone to another program since.
    if (p.pid === except || !sameStart(processStart(p.pid), p.start)) continue;
    try {
      process.kill(p.pid, "SIGTERM");
      told.push(p.pid);
    } catch {
      // gone meanwhile
    }
  }
  const deadline = Date.now() + KEEPER_EXIT_MS;
  while (told.some(alive) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
  return { stopped: told.filter((pid) => !alive(pid)), left: told.filter(alive) };
}

/** The keeper runs the code this process runs: the same build of the same folder. */
const sameBuild = (info: DaemonInfo) => keeperIdentity(info, ourBuild()).build === "same";

/**
 * A living keeper of the repository that is another installation's — of another folder's build,
 * or a newer build of ours: not ours to replace nor to stop.
 * Its message is the refusal of a start; `clean --all` names it in words of its own.
 */
export class ForeignKeeper extends Error {
  readonly keeper: DaemonInfo;
  /** Whose build it runs, in words (`whoseBuild`). */
  readonly whose: string;
  constructor(mainRoot: string, id: KeeperIdentity, ours: Build) {
    const whose = whoseBuild(id, ours);
    const pid = id.info.pid;
    super(
      [
        `twinfork: the pair keeper of ${mainRoot} (pid ${pid}) runs ${whose}, not this one (${ours.dir}); it is left running.`,
        `To go on with this build: stop that keeper — \`kill ${pid}\` (pairs and their services stay), or \`npx twinfork clean --all\` in ${mainRoot} with that build (removes the pairs) — and run again.`,
      ].join("\n"),
    );
    this.keeper = id.info;
    this.whose = whose;
  }
}

/** The living keeper of `mainRoot` when it is another installation's; undefined — none, or ours. */
export async function foreignKeeper(mainRoot: string): Promise<ForeignKeeper | undefined> {
  const current = readDaemon(mainRoot);
  if (!current || !(await healthy(current, mainRoot))) return undefined;
  const ours = ourBuild();
  const id = keeperIdentity(current, ours);
  return id.ours ? undefined : new ForeignKeeper(mainRoot, id, ours);
}

/** The script the keeper runs as (`cli.js __daemon <root>`); tests start a stand-in instead. */
const KEEPER_CLI = fileURLToPath(new URL("./cli.js", import.meta.url));

/** How long a caller waits for another caller's start (and the keeper itself to come up). */
const START_WAIT_MS = 15_000;
/**
 * A start lock nobody can read is given this long, as the demo stand's lock gives it (e2e/lib/
 * stand.ts): it is the `pid\n` of a caller of an older build, which may be in the middle of
 * writing it. Older than this it is swept.
 */
const UNREADABLE_LOCK_MS = 2_000;

const startLockPath = (mainRoot: string) => stateFile(mainRoot, "daemon.start");

/**
 * Running daemon of this repository, starting one if needed. Starts go one at a time: the Stop
 * hooks of several agents and two `npx twinfork` in two terminals all come here at once, and a
 * second keeper would be an orphan holding pairs in its memory. The one that wins the lock
 * starts the keeper; the others wait for its `daemon.json`.
 *
 * The start lock `daemon.start` is taken by `take` of src/lockfile.ts (our pid and start, whole or
 * not at all; a dead caller's swept). A lock of this very process — another call of it is starting
 * the keeper — is waited for like anyone's.
 */
export async function ensureDaemon(
  mainRoot: string,
  cli = KEEPER_CLI,
  silentMs = SILENT_WAIT_MS,
): Promise<DaemonInfo> {
  ensureTwinforkDir(mainRoot);
  const lock = startLockPath(mainRoot);
  const mine = selfHolder();
  // The start this caller waits for may first wait for a replaced keeper to go.
  const waitMs = KEEPER_EXIT_MS + START_WAIT_MS;
  const t0 = Date.now();
  const deadline = t0 + waitMs;
  for (;;) {
    const current = readDaemon(mainRoot);
    if (current && sameBuild(current) && (await healthy(current, mainRoot))) return current;
    // A live keeper that does not answer is waited for, never doubled; one without its daemon.json writes it
    // again within STATE_CHECK_MS.
    const silent = await liveSilentKeeper(mainRoot, current);
    if (silent !== undefined) {
      const waited = Date.now() - t0;
      if (waited > silentMs) throw new Error(notResponding(mainRoot, silent, waited));
      await new Promise((r) => setTimeout(r, 250));
      continue;
    }
    if (take(lock, mine, { unreadableMs: UNREADABLE_LOCK_MS }) === "taken") {
      try {
        return await startDaemon(mainRoot, cli);
      } finally {
        // ours, as published: removed only while it is still that
        sweep(lock, JSON.stringify(mine), 5_000);
      }
    }
    if (Date.now() > deadline) {
      throw new Error(
        `twinfork daemon did not start: another start has not finished in ${waitMs / 1000} s — see ${stateFile(mainRoot, "daemon.log")}`,
      );
    }
    await new Promise((r) => setTimeout(r, 150));
  }
}

/**
 * How long a replaced keeper is given to go: at worst it waits for the runs it cuts short
 * (`interruptRuns`) while its proxies close, then exits. Ours starts only after it is gone:
 * two keepers at once would share the pairs and lose the machine's port reservations.
 */
const KEEPER_EXIT_MS = RUN_END_GRACE_MS + 4_000;

/**
 * Under the start lock: take the living keeper, or replace one of an older build of this very
 * folder, or start the first. A keeper of another folder's build — or a newer one of ours — is
 * not ours to replace: two installations (the playground from one checkout, the CLI of another)
 * would otherwise take turns killing each other's keeper. The caller is told whose it is.
 */
async function startDaemon(mainRoot: string, cli: string): Promise<DaemonInfo> {
  // A keeper sent away earlier (replaced, `clean --all`) has cleared daemon.json and closed its
  // portal while it waits for its runs: it is still there until it exits.
  await keeperGone(mainRoot);
  const current = readDaemon(mainRoot);
  if (current && (await healthy(current, mainRoot))) {
    const ours = ourBuild();
    const id = keeperIdentity(current, ours);
    if (id.build === "same") return current;
    if (!id.ours) throw new ForeignKeeper(mainRoot, id, ours);
    // Stale code: replace it. Pairs and their services are kept on disk and outlive it.
    console.error(`twinfork: the pair keeper runs an older build, replacing it`);
    await stopDaemon(mainRoot);
    await keeperGone(mainRoot);
  }

  const log = openSync(stateFile(mainRoot, "daemon.log"), "a");
  const child = spawn(process.execPath, [cli, "__daemon", mainRoot], {
    cwd: mainRoot,
    detached: true,
    stdio: ["ignore", log, log],
  });
  child.unref();
  closeSync(log);

  const deadline = Date.now() + START_WAIT_MS;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 150));
    const info = readDaemon(mainRoot);
    if (info && info.pid === child.pid && (await healthy(info, mainRoot))) return info;
    if (child.exitCode !== null) break;
  }
  throw new Error(`twinfork daemon did not start — see ${stateFile(mainRoot, "daemon.log")}`);
}

/** The portal's address of a running keeper. */
export const keeperOrigin = (daemon: DaemonInfo) => `http://localhost:${daemon.port}`;

/** The calls to a running keeper, with the token its changing requests need (portal/guard.ts). */
export const keeperOf = (daemon: DaemonInfo): KeeperClient =>
  createKeeperClient({ origin: keeperOrigin(daemon), token: daemon.token });

/** How long a word to the keeper is waited for by those the word is not the point of: the agent's command, its hooks. */
const WORD_MS = 2_000;

/** The same, for a word that may go unheard: a keeper that does not answer holds nobody. */
export const keeperToTell = (daemon: DaemonInfo): KeeperClient =>
  createKeeperClient({
    origin: keeperOrigin(daemon),
    token: daemon.token,
    fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(WORD_MS) }),
  });

/** Why no keeper was started: the replaced one is still there. */
const stuckKeeper = (mainRoot: string, pid: number) =>
  [
    `twinfork: the pair keeper of ${mainRoot} (pid ${pid}, an older build) did not exit in ${KEEPER_EXIT_MS / 1000} s after SIGTERM; a second keeper is not started.`,
    `Stop it — \`kill ${pid}\` (pairs and their services stay) — and run again.`,
  ].join("\n");

/**
 * The keeper `stopDaemon` sent away (`daemon.leaving`): its pid and start, and when it was told. It
 * clears daemon.json and closes its portal at once, then waits for its runs: without this file the
 * next caller would see no keeper at all and start a second one beside it.
 */
interface Leaving {
  pid: number;
  started?: string;
  since: number;
}

const leavingFile = (mainRoot: string) => stateFile(mainRoot, "daemon.leaving");

/**
 * The keeper sent away is gone: waited for until KEEPER_EXIT_MS after it was told, then refused —
 * a second keeper is never started beside one that does not exit. Its identity is checked once (a
 * `ps`); the wait itself only asks whether the pid is there.
 */
function readLeaving(mainRoot: string): Leaving | undefined {
  try {
    return JSON.parse(readFileSync(leavingFile(mainRoot), "utf8")) as Leaving;
  } catch {
    return undefined; // none, or not readable: nobody to wait for
  }
}

async function keeperGone(mainRoot: string) {
  const file = leavingFile(mainRoot);
  const leaving = readLeaving(mainRoot);
  if (leaving && stillOurs(leaving.pid, leaving.started)) {
    while (alive(leaving.pid)) {
      if (Date.now() > leaving.since + KEEPER_EXIT_MS)
        throw new Error(stuckKeeper(mainRoot, leaving.pid));
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  rmSync(file, { force: true });
}

/** SIGTERM the keeper daemon.json names — only while its pid is still that keeper. */
export async function stopDaemon(mainRoot: string) {
  const info = readDaemon(mainRoot);
  if (info && stillOurs(info.pid, info.started)) {
    const leaving: Leaving = { pid: info.pid, started: info.started, since: Date.now() };
    writeAtomic(leavingFile(mainRoot), JSON.stringify(leaving));
    try {
      process.kill(info.pid, "SIGTERM");
    } catch {
      // gone meanwhile, or not ours to signal
    }
  }
  clearDaemon(mainRoot);
}
