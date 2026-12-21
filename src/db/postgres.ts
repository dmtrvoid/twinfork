// Implements PgApi (see ./types.ts) against the `embedded-postgres` binaries: own initdb/pg_ctl
// invocations rather than the package's `EmbeddedPostgres` class, whose `stop()` hangs when the
// postmaster already died (https://github.com/leinelissen/embedded-postgres/issues/32)
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { StringDecoder } from "node:string_decoder";
import pgClient from "pg";
import { alive, inspectSync, pathsReadable } from "../lockfile.js";
import { killOnAbort } from "../proc.js";
import { resolveBinaries } from "./binaries.js";
import type { LineSink, PgApi, PgInstance, PgStatus } from "./types.js";

const PG_VERSION_FILE = "PG_VERSION";
const POSTMASTER_PID_FILE = "postmaster.pid";

// ---------------------------------------------------------------------------
// URL helpers
// ---------------------------------------------------------------------------

function parseDatabaseUrl(url: string): { user: string; password: string; database: string } {
  const parsed = new URL(url);
  const user = parsed.username ? decodeURIComponent(parsed.username) : "postgres";
  const password = parsed.password ? decodeURIComponent(parsed.password) : "";
  const path = parsed.pathname.replace(/^\//, "");
  const database = path ? decodeURIComponent(path) : "postgres";
  return { user, password, database };
}

/**
 * The address of the version's own server in the project's spelling (path and query kept): its
 * port on localhost, and the user and password it lets in.
 */
function instanceUrl(projectUrl: string, own: Pick<PgInstance, "port" | "user" | "password">) {
  const parsed = new URL(projectUrl);
  parsed.hostname = "localhost";
  parsed.port = String(own.port);
  parsed.username = encodeURIComponent(own.user);
  parsed.password = encodeURIComponent(own.password);
  return parsed.toString();
}

/**
 * Where the version's own password is kept when the project's address has none: a file beside the
 * cluster (`<side>/pgdata.password`), readable by its owner only. It goes with the cluster (`remove`).
 */
const passwordFile = (dataDir: string) => `${dataDir}.password`;

/**
 * The version's own password, made on first ask. Made only while the folder
 * of the cluster is there: a pair being removed gets no new file — and an empty password, which no
 * server of ours accepts (init/start refuse it).
 */
function ownPassword(dataDir: string): string {
  const file = passwordFile(dataDir);
  const read = () => {
    try {
      return readFileSync(file, "utf8").trim();
    } catch {
      return "";
    }
  };
  const kept = read();
  if (kept || !existsSync(dirname(file))) return kept;
  try {
    // an empty file (cut short) is no password: written over; a missing one only by the first writer
    const flag = existsSync(file) ? "w" : "wx";
    writeFileSync(file, `${randomBytes(24).toString("base64url")}\n`, { mode: 0o600, flag });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  return read(); // whoever wrote first, every reader gets the same one
}

/**
 * Who the version's own server lets in: the project's user and database, and the password of the
 * project's address — or, when it has none (`init` writes none to the config), the version's own.
 */
function access(dataDir: string, projectUrl: string) {
  const project = parseDatabaseUrl(projectUrl);
  return { ...project, password: project.password || ownPassword(dataDir) };
}

// ---------------------------------------------------------------------------
// Process inspection
// ---------------------------------------------------------------------------

interface PostmasterInfo {
  pid: number;
  port: number;
}

/** Reads the postmaster's own pid file. Line 1 is the pid, line 4 the port (Postgres's format). */
function readPostmasterInfo(dataDir: string): PostmasterInfo | null {
  let content: string;
  try {
    content = readFileSync(join(dataDir, POSTMASTER_PID_FILE), "utf8");
  } catch {
    return null;
  }
  const lines = content.split("\n");
  const pid = Number.parseInt(lines[0] ?? "", 10);
  const port = Number.parseInt(lines[3] ?? "", 10);
  return Number.isFinite(pid) ? { pid, port } : null;
}

/** A folder as the file system knows it: links resolved (/var is /private/var), no trailing `/`. */
export function canonical(dir: string): string {
  try {
    return realpathSync(dir);
  } catch {
    return resolve(dir);
  }
}

/**
 * The data folder a postmaster's command line (`ps -o args=`) names, as every reading of it: `ps` joins
 * the arguments with spaces, so the `-D` value of a folder with a space in it may end at any space
 * before the next option — each such end is a candidate, unquoted, as written. Empty when the program
 * (the line up to its first option) is not `postgres`, or there is no `-D`.
 *
 * The one reading of `-D` for Twinfork's own postmasters (`servesDataDir` below) and for the tests'
 * leak check (`postgresUnder`, src/testing.ts): a folder with a space must not be ours to one and a
 * stranger to the other.
 */
export function postmasterDataDirs(command: string): string[] {
  const program = /^\s*(.*?)(?=\s+-|$)/.exec(command)?.[1] ?? "";
  if (!/(^|\/)postgres$/.test(program)) return [];
  const dirs: string[] = [];
  for (const flag of command.matchAll(/\s-D\s+/g)) {
    const rest = command.slice(flag.index + flag[0].length);
    const ends = [...[...rest.matchAll(/\s+-/g)].map((m) => m.index), rest.length];
    for (const end of ends) dirs.push(rest.slice(0, end).replace(/^(["'])(.*)\1$/, "$2"));
  }
  return dirs;
}

/**
 * The command line is that of a postmaster serving `dataDir`: `postgres` with `-D <dataDir>`. The
 * word alone is not enough — a pid left in a postmaster.pid after kill -9 may now belong to a
 * person's own Postgres, to the cluster of a neighbouring pair or to `tail postgres.log`, and
 * `pg_ctl -D <ours> stop` would signal it.
 */
function servesDataDir(args: string, dataDir: string): boolean {
  const want = canonical(dataDir);
  return postmasterDataDirs(args).some((dir) => canonical(dir) === want);
}

/**
 * Confirms the pid is the postmaster of `dataDir`, not some process that got the pid after the
 * postmaster died. Matches on the full command line (not just argv[0]'s basename) because
 * Postgres rewrites its own process title after startup; the postmaster keeps `-D <dataDir>`.
 * (A service of a pair cannot be told this way — `sh -c` replaces itself — hence its start time,
 * src/lockfile.ts; a postmaster can, and keeps no start of its own in Twinfork's state.)
 */
function postmasterOf(pid: number, dataDir: string): "ours" | "not" | "unknown" {
  if (!alive(pid)) return "not";
  // Every byte of the folder as it is and the whole line (`-ww`):
  // in the C locale a folder that is not ASCII came out escaped, and a long one cut — a live server read as dead.
  const args = inspectSync("ps", ["-ww", "-o", "args=", "-p", String(pid)]);
  if (args === null) return alive(pid) ? "unknown" : "not";
  if (servesDataDir(args.trim(), dataDir)) return "ours";
  // Another program on the pid — unless the folder could not be read as it is: then nothing is proven.
  return pathsReadable(dataDir) ? "not" : "unknown";
}

function isRunningPostmaster(pid: number, dataDir: string): boolean {
  return postmasterOf(pid, dataDir) === "ours";
}

/** Something takes connections on `port` of localhost (within a second). */
function portOpen(port: number): Promise<boolean> {
  if (!Number.isInteger(port) || port <= 0) return Promise.resolve(false);
  return new Promise((done) => {
    const socket = net.connect({ port, host: "localhost" });
    const end = (open: boolean) => {
      socket.destroy();
      done(open);
    };
    socket.setTimeout(1_000, () => end(false));
    socket.once("connect", () => end(true));
    socket.once("error", () => end(false));
  });
}

function removePidFile(dataDir: string): void {
  rmSync(join(dataDir, POSTMASTER_PID_FILE), { force: true });
}

// ---------------------------------------------------------------------------
// Child process plumbing
// ---------------------------------------------------------------------------

/**
 * Runs a command to completion, forwarding every output line to `log`. Rejects on nonzero exit. Cut
 * short (`signal`), the command and what it started go as one process group, and it rejects.
 */
function runToCompletion(
  cmd: string,
  args: string[],
  log: LineSink,
  { stdin, signal }: { stdin?: string; signal?: AbortSignal } = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error(`${cmd}: cut short before it started`));
    const child = spawn(cmd, args, {
      stdio: [stdin === undefined ? "ignore" : "pipe", "pipe", "pipe"],
      detached: signal !== undefined,
    });
    const unabort = killOnAbort(child, signal);
    const tail: string[] = [];
    // Said as it comes, a chunk at a time: pg_ctl's «waiting for server to start....» has no end of line until the server is up,
    // and it is the sign the postmaster is on its way. A decoder per stream: a letter cut between two chunks is one letter.
    const said = (decoder: StringDecoder) => (chunk: Buffer) => {
      for (const line of decoder.write(chunk).split("\n")) {
        if (line.length === 0) continue;
        tail.push(line);
        log(line);
      }
    };
    child.stdout?.on("data", said(new StringDecoder("utf8")));
    child.stderr?.on("data", said(new StringDecoder("utf8")));
    child.on("error", reject);
    child.on("close", (code) => {
      unabort();
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${cmd} exited with code ${code}:\n${tail.slice(-20).join("\n")}`));
      }
    });
    if (stdin !== undefined) {
      child.stdin?.write(stdin);
      child.stdin?.end();
    }
  });
}

function tailFile(path: string, maxLines = 20): string {
  try {
    const lines = readFileSync(path, "utf8").split("\n").filter(Boolean);
    return lines.slice(-maxLines).join("\n");
  } catch {
    return "(postgres.log unavailable)";
  }
}

/** `id` as a quoted SQL identifier. */
export function quoteIdent(id: string): string {
  return `"${id.replace(/"/g, '""')}"`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// PgApi
// ---------------------------------------------------------------------------

/**
 * The server of `dataDir`. No postmaster.pid — stopped (a postmaster
 * writes it first thing, removes it at its end, and goes when it is taken away). Its pid the postmaster of this
 * folder — running. Proven stopped only when that pid is gone or another program's AND nothing takes connections on
 * the port the file names; whatever cannot be told — `ps` silent, the folder unreadable, something on the port — is
 * «unknown».
 */
async function status(dataDir: string): Promise<PgStatus> {
  if (!existsSync(join(dataDir, PG_VERSION_FILE))) return "absent";
  const info = readPostmasterInfo(dataDir);
  if (!info) return "stopped";
  const who = postmasterOf(info.pid, dataDir);
  if (who !== "not") return who === "ours" ? "running" : "unknown";
  return (await portOpen(info.port)) ? "unknown" : "stopped";
}

/** Why a start or a stop leaves a server alone: it may be running, and that could not be told. */
const maybeRunning = (dataDir: string, pid: number) =>
  `the Postgres of "${dataDir}" (pid ${pid}) may still be running and it could not be told: it is not touched — stop it by hand, or try again`;

/**
 * Every client of the version's own server proves the password, over TCP and over a socket alike:
 * a process of this machine that does not know it does not get in.
 */
const AUTH = "scram-sha-256";
const HBA = [
  "# Written by Twinfork on every start of this server: every client proves its password.",
  `local all all ${AUTH}`,
  `host all all 127.0.0.1/32 ${AUTH}`,
  `host all all ::1/128 ${AUTH}`,
  "",
].join("\n");

const sqlString = (text: string) => `'${text.replace(/'/g, "''")}'`;

function needsPassword(instance: PgInstance): void {
  if (!instance.password) {
    throw new Error(`the Postgres of "${instance.dataDir}" has no password to let its clients in`);
  }
}

/**
 * `sql` in single-user mode: no postmaster, no authentication — the way into a cluster nobody can log
 * in to yet. A failed statement leaves the exit code 0 there, so the output is read for it;
 * `log_min_error_statement=panic` keeps the statement (and a password in it) out of the output.
 */
async function singleUser(
  dataDir: string,
  sql: string,
  log?: LineSink,
  signal?: AbortSignal,
): Promise<void> {
  const failed: string[] = [];
  const args = ["--single", "-D", dataDir, "-F", "-c", "log_min_error_statement=panic", "postgres"];
  await runToCompletion(
    resolveBinaries().postgres,
    args,
    (line) => {
      if (/\b(ERROR|FATAL|PANIC):/.test(line)) failed.push(line);
      log?.(line);
    },
    { stdin: sql, signal },
  );
  if (failed.length) throw new Error(`postgres --single on "${dataDir}":\n${failed.join("\n")}`);
}

/**
 * Before the server starts: its pg_hba.conf is ours, and the role has the version's password. A
 * cluster made before the password (trust, a role without one) gets both here, as does one whose
 * password changed in the project's address.
 */
async function lockAccess(instance: PgInstance, signal?: AbortSignal): Promise<void> {
  needsPassword(instance);
  writeFileSync(join(instance.dataDir, "pg_hba.conf"), HBA);
  await singleUser(
    instance.dataDir,
    `ALTER ROLE ${quoteIdent(instance.user)} PASSWORD ${sqlString(instance.password)};\n`,
    undefined,
    signal,
  );
}

async function init(instance: PgInstance, log: LineSink, signal?: AbortSignal): Promise<void> {
  const { dataDir, user, password, database } = instance;
  if (existsSync(join(dataDir, PG_VERSION_FILE))) return; // already initialized: no-op
  needsPassword(instance);

  const bin = resolveBinaries();
  const pwFile = join(tmpdir(), `twinfork-pg-pwfile-${randomBytes(8).toString("hex")}`);
  try {
    writeFileSync(pwFile, `${password}\n`, { mode: 0o600 });
    const args = ["-D", dataDir, "-U", user, `--auth=${AUTH}`, `--pwfile=${pwFile}`];
    await runToCompletion(bin.initdb, [...args, "-E", "UTF8", "--locale=C"], log, { signal });

    if (database !== "postgres") {
      // The target database can't be created from within itself: connect single-user to the
      // "postgres" database that initdb already created, and create the real one from there.
      await singleUser(
        dataDir,
        `CREATE DATABASE ${quoteIdent(database)} OWNER ${quoteIdent(user)};\n`,
        log,
        signal,
      );
    }
  } catch (err) {
    // Half-finished init dir (a failure, or a cut) would make a retry see a missing PG_VERSION but a
    // dirty directory that initdb then refuses to reuse — wipe it so the next attempt starts clean.
    rmSync(dataDir, { recursive: true, force: true });
    throw err;
  } finally {
    rmSync(pwFile, { force: true });
  }
}

/** How long a start cut short waits for the postmaster pg_ctl may have forked to say its pid. */
const CUT_START_WAIT_MS = 2_000;

/**
 * A start cut short: pg_ctl starts the postmaster in a session of its own, so the cut that ended
 * pg_ctl did not end it. It writes its pid first thing; once it has, it is stopped — a stopped pair
 * keeps no server coming up behind its back.
 */
async function stopCutStart(dataDir: string, log: LineSink): Promise<void> {
  const until = Date.now() + CUT_START_WAIT_MS;
  while (!readPostmasterInfo(dataDir) && Date.now() < until) await sleep(100);
  await stop(dataDir, log);
}

async function start(instance: PgInstance, log: LineSink, signal?: AbortSignal): Promise<void> {
  const { dataDir, port, clusterName } = instance;
  if (!existsSync(join(dataDir, PG_VERSION_FILE))) {
    throw new Error(
      `cannot start Postgres: "${dataDir}" has not been initialized (call init first)`,
    );
  }

  const info = readPostmasterInfo(dataDir);
  const who = info && postmasterOf(info.pid, dataDir);
  if (info && who === "ours") {
    if (info.port === port) return; // already running on the right port: no-op
    await stop(dataDir, log); // running on a stale port: stop before restarting on the new one
  } else if (info && who === "unknown") {
    // Never its pid file removed, never single-user mode on it: it may be a live server.
    throw new Error(maybeRunning(dataDir, info.pid));
  } else if (info) {
    // Stale postmaster.pid: the process behind it is dead, or isn't postgres anymore.
    removePidFile(dataDir);
  }
  // A server already up keeps what it was started with: the next start locks it (a cluster of the
  // trust days, left running across an upgrade, still lets the password in).
  await lockAccess(instance, signal);

  const bin = resolveBinaries();
  const logFile = join(dataDir, "..", "postgres.log");
  const opts = [
    `-p ${port}`,
    "-c listen_addresses=localhost",
    "-c unix_socket_directories=''",
    `-c cluster_name=${clusterName}`,
    "-c fsync=off",
    "-c synchronous_commit=off",
    "-c full_page_writes=off",
    // Statement counters for the backend observers (src/db/counters.ts). The library must be
    // preloaded, so existing clusters get it on their next start; the extension itself lives in
    // the maintenance database (ensureStatsExtension), never in the app's.
    "-c shared_preload_libraries=pg_stat_statements",
    "-c pg_stat_statements.track=top",
    "-c compute_query_id=on",
  ].join(" ");

  try {
    await runToCompletion(
      bin.pgCtl,
      ["-D", dataDir, "-l", logFile, "-w", "-t", "60", "-o", opts, "start"],
      log,
      { signal },
    );
  } catch (err) {
    if (signal?.aborted) {
      await stopCutStart(dataDir, log);
      throw err;
    }
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(
      `pg_ctl start failed for "${dataDir}": ${message}\n--- postgres.log (tail) ---\n${tailFile(logFile)}`,
    );
  }

  await ensureStatsExtension(instance);
}

/**
 * Creates pg_stat_statements in the maintenance database `postgres`. Its view shows the
 * statements of every database of the cluster, so the app's database stays exactly the
 * project's schema (Twinfork never changes the app's database objects).
 */
async function ensureStatsExtension(instance: PgInstance): Promise<void> {
  await inMaintenance(instance, (client) =>
    client.query("CREATE EXTENSION IF NOT EXISTS pg_stat_statements"),
  );
}

/**
 * `fn` on a connection of the version's own server to its maintenance database `postgres` (never
 * the app's: the statements there are Twinfork's, not the project's), closed after it.
 */
export const inMaintenance = <T>(
  instance: PgInstance,
  fn: (client: pgClient.Client) => Promise<T>,
): Promise<T> => connected(instance, "postgres", fn);

async function connected<T>(
  instance: PgInstance,
  database: string,
  fn: (client: pgClient.Client) => Promise<T>,
): Promise<T> {
  const client = new pgClient.Client({
    host: "localhost",
    port: instance.port,
    user: instance.user,
    password: instance.password,
    database,
    connectionTimeoutMillis: 10_000,
  });
  client.on("error", () => undefined); // a late socket error after end() must not crash the host
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end().catch(() => undefined);
  }
}

/**
 * `inMaintenance` on the version's own server only (rule 3): its data folder is the instance's. Any
 * DROP or CREATE of a database goes through here — a port taken over by the person's own Postgres
 * must never see one.
 */
export const inOwnMaintenance = <T>(
  inst: PgInstance,
  fn: (client: pgClient.Client) => Promise<T>,
): Promise<T> => inOwn(inst, "postgres", fn);

/** The same in the app's own database: the rows a scenario puts there (rows.ts). */
export const inOwnDatabase = <T>(
  inst: PgInstance,
  fn: (client: pgClient.Client) => Promise<T>,
): Promise<T> => inOwn(inst, inst.database, fn);

function inOwn<T>(
  inst: PgInstance,
  database: string,
  fn: (client: pgClient.Client) => Promise<T>,
): Promise<T> {
  return connected(inst, database, async (client) => {
    const { rows } = await client.query<{ data_directory: string }>("SHOW data_directory");
    const dir = rows[0]?.data_directory ?? "";
    if (canonical(dir) !== canonical(inst.dataDir)) {
      throw new Error(
        `localhost:${inst.port} is not this version's Postgres (its data is in ${dir}): its databases are not touched`,
      );
    }
    return fn(client);
  });
}

async function terminate(pid: number, signal: NodeJS.Signals, timeoutMs: number): Promise<void> {
  try {
    process.kill(pid, signal);
  } catch {
    return; // already gone
  }
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!alive(pid)) return;
    await sleep(200);
  }
}

async function stop(dataDir: string, log: LineSink): Promise<void> {
  const info = readPostmasterInfo(dataDir);
  const who = info ? postmasterOf(info.pid, dataDir) : "not";
  if (info && who === "unknown") throw new Error(maybeRunning(dataDir, info.pid));
  if (!info || who === "not") {
    removePidFile(dataDir); // not running: nothing to stop, just tidy up a stale pid file
    return;
  }

  const bin = resolveBinaries();
  try {
    await runToCompletion(bin.pgCtl, ["-D", dataDir, "-m", "fast", "-w", "-t", "20", "stop"], log);
    return;
  } catch (err) {
    log(
      `pg_ctl stop failed, falling back to signals: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  // pg_ctl failed (e.g. it raced a postmaster that was already dying); finish the job by hand.
  // Bounded so this function never hangs much past ~30s in total, on top of pg_ctl's own -t 20.
  // Each signal only while the pid is still the postmaster of this folder: it may be gone by now.
  if (isRunningPostmaster(info.pid, dataDir)) await terminate(info.pid, "SIGTERM", 8_000);
  if (isRunningPostmaster(info.pid, dataDir)) await terminate(info.pid, "SIGKILL", 3_000);
  removePidFile(dataDir);
}

async function remove(dataDir: string, log: LineSink): Promise<void> {
  await stop(dataDir, log);
  rmSync(dataDir, { recursive: true, force: true });
  rmSync(passwordFile(dataDir), { force: true });
}

export const pg: PgApi = {
  parseDatabaseUrl,
  access,
  instanceUrl,
  status,
  init,
  start,
  stop,
  remove,
};

/** Exported for tests only: waits until `port` on localhost accepts a TCP connection. */
export function waitForPort(port: number, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.connect({ host: "localhost", port }, () => {
        socket.end();
        resolve();
      });
      socket.on("error", () => {
        socket.destroy();
        if (Date.now() >= deadline) {
          reject(
            new Error(`nothing accepting connections on localhost:${port} after ${timeoutMs}ms`),
          );
        } else {
          setTimeout(attempt, 100);
        }
      });
    };
    attempt();
  });
}
