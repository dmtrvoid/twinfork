// Child processes. Every command runs through /bin/sh in its own process group, so a
// stop kills the whole tree (npm → node → next …) and nothing of the user's is touched.
import { spawn, spawnSync } from "node:child_process";
import {
  closeSync,
  existsSync,
  openSync,
  readdirSync,
  readlinkSync,
  readSync,
  realpathSync,
  statSync,
} from "node:fs";
import { resolve } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { alive, inspect, inspectSync, pathsReadable, processStart } from "./lockfile.js";
import { stripAnsi } from "./text/ansi.js";

// Who a pid is — alive, started when — lives in the leaf src/lockfile.ts (the demo stand's lock
// and the port reservations ask the same); every user of a process here finds it where it was.
export { alive, processStart, stillOurs } from "./lockfile.js";

export type Env = Record<string, string | undefined>;

/**
 * Open a link in the app that owns it — the browser for the portal's address, the agent's app for its chat («↩ Chat»).
 * Resolves true once the opener started, false when it could not; never throws, never waits for the app.
 */
export function openUrl(url: string): Promise<boolean> {
  const cmd = process.platform === "darwin" ? "open" : "xdg-open";
  return new Promise((done) => {
    spawn(cmd, [url], { stdio: "ignore", detached: true })
      .on("error", () => done(false))
      .on("spawn", () => done(true))
      .unref();
  });
}

export interface CommandResult {
  code: number;
  signal?: NodeJS.Signals;
}

/**
 * Split a stream of chunks into lines. One decoder for the stream: a letter of several bytes cut between two chunks is
 * one letter, not two «�» (here for the output of a command).
 */
export function lineSplitter(onLine: (line: string) => void) {
  const decoder = new StringDecoder("utf8");
  let rest = "";
  return {
    push(chunk: Buffer | string) {
      const text = rest + (typeof chunk === "string" ? chunk : decoder.write(chunk));
      const lines = text.split(/\r?\n/);
      rest = lines.pop() ?? "";
      for (const l of lines) onLine(stripAnsi(l));
    },
    flush() {
      rest += decoder.end();
      if (rest) onLine(stripAnsi(rest));
      rest = "";
    },
  };
}

/**
 * An abort of `signal` ends the child's whole process group (`killGroup`; the child must be spawned
 * `detached`). Returns the function that takes the listener off — the caller calls it at the moment
 * the child is done, so a late abort kills nothing.
 */
export function killOnAbort(child: { pid?: number }, signal: AbortSignal | undefined): () => void {
  const abort = () => child.pid && void killGroup(child.pid);
  // Aborted before the child began: a listener on it would never fire, the child would run unbounded.
  if (signal?.aborted) abort();
  else signal?.addEventListener("abort", abort, { once: true });
  return () => signal?.removeEventListener("abort", abort);
}

/**
 * Run a finite command (install, migrate, seed) and stream its output. `onSpawn` is told the pid of its group at once:
 * the command outlives a keeper killed hard, and the next one ends it by that pid.
 */
export function runCommand(
  command: string,
  opts: {
    cwd: string;
    env: Env;
    onLine: (line: string) => void;
    signal?: AbortSignal;
    onSpawn?: (pid: number) => void;
  },
): Promise<CommandResult> {
  return new Promise((resolve) => {
    const child = spawn("/bin/sh", ["-c", command], {
      cwd: opts.cwd,
      env: opts.env,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    if (child.pid) opts.onSpawn?.(child.pid);
    const out = lineSplitter(opts.onLine);
    const err = lineSplitter(opts.onLine);
    child.stdout.on("data", (c) => out.push(c));
    child.stderr.on("data", (c) => err.push(c));
    const unabort = killOnAbort(child, opts.signal);
    child.on("error", (e) => {
      opts.onLine(e.message);
      resolve({ code: 127 });
    });
    child.on("close", (code, signal) => {
      unabort();
      out.flush();
      err.flush();
      resolve({ code: code ?? 1, signal: signal ?? undefined });
    });
  });
}

/**
 * Start a long-running service detached from Twinfork: output goes straight to `logFile`,
 * so the service survives a restart of the Twinfork daemon. Returns the process group id.
 */
/** How a service's leader ended, by its pid — known only to the process that started it (a restarted keeper does not know). */
const leaderExits = new Map<number, { code: number | null; signal: string | null }>();
export const leaderExit = (pid: number) => leaderExits.get(pid);

export function startDetached(
  command: string,
  opts: { cwd: string; env: Env; logFile: string },
): number {
  // A version without the service's folder (an older branch, before the app existed): spawn
  // would fail asynchronously with a bare "spawn /bin/sh ENOENT" and take the keeper down.
  if (!existsSync(opts.cwd)) {
    throw new Error(`service folder ${opts.cwd} does not exist in this version`);
  }
  const fd = openSync(opts.logFile, "a");
  try {
    const child = spawn("/bin/sh", ["-c", command], {
      cwd: opts.cwd,
      env: opts.env,
      detached: true,
      stdio: ["ignore", fd, fd],
    });
    // Late spawn failures must not crash the keeper; the health step reports a dead service.
    child.on("error", () => {});
    const pid = child.pid;
    if (pid) child.on("exit", (code, signal) => leaderExits.set(pid, { code, signal }));
    child.unref();
    if (!child.pid) throw new Error(`failed to start: ${command}`);
    leaderExits.delete(child.pid);
    return child.pid;
  } finally {
    closeSync(fd);
  }
}

/** Some process of the group `pgid` is there (one we may not signal still counts). */
export function groupAlive(pgid: number): boolean {
  try {
    process.kill(-pgid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/**
 * A process as `ps` lists it: its parent, its group, its controlling terminal ("??" — none), when it started (as
 * `processStart` says it) and its command line, every byte as it is (`inspectSync`: the UTF-8 locale, `-ww`).
 */
export interface ProcessRow {
  pid: number;
  ppid: number;
  pgid: number;
  tty: string;
  start: string;
  command: string;
}

/** `ps -o lstart`: «Mon Nov 16 10:00:00 2026», always five words (`readerEnv`: LC_TIME is C). */
const LSTART = /\w{3} \w{3} [ \d]\d \d\d:\d\d:\d\d \d{4}/.source;
const ROW = new RegExp(`^\\s*(\\d+)\\s+(\\d+)\\s+(\\d+)\\s+(\\S+)\\s+(${LSTART})\\s+(.*)$`);

/** Every process of the machine — or `pid` alone —, one `ps`; null — `ps` could not say, or there is no `pid`. */
export function processTable(pid?: number): ProcessRow[] | null {
  const which = pid === undefined ? ["-A"] : ["-p", String(pid)];
  const out = inspectSync("ps", [...which, "-ww", "-o", "pid=,ppid=,pgid=,tty=,lstart=,command="]);
  if (out === null) return null;
  const rows: ProcessRow[] = [];
  for (const line of out.split("\n")) {
    const m = ROW.exec(line);
    if (m)
      rows.push({
        pid: Number(m[1]),
        ppid: Number(m[2]),
        pgid: Number(m[3]),
        tty: m[4] as string,
        start: (m[5] as string).replace(/\s+/g, " "),
        command: (m[6] as string).trimEnd(),
      });
  }
  return rows;
}

/** The start `ps -o lstart=` prints for one process, spaced as `processStart` gives it. */
export const sameStart = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.replace(/\s+/g, " ") === b.replace(/\s+/g, " ");

/**
 * The folder each process works in (its current directory), as the system resolves it; a pid it cannot say is left out.
 * `pids` absent — every process of this user (`clean --all` looking for what is left in its folders). Null — it could
 * not be read (`lsof` failed, or did not answer in time: a hung network volume): nothing is known, nothing proven.
 */
export async function workingDirs(pids?: number[]): Promise<Map<number, string> | null> {
  const dirs = new Map<number, string>();
  if (pids?.length === 0) return dirs;
  if (process.platform === "linux") {
    const all =
      pids ??
      readdirSync("/proc")
        .filter((d) => /^\d+$/.test(d))
        .map(Number);
    for (const pid of all) {
      try {
        dirs.set(pid, readlinkSync(`/proc/${pid}/cwd`));
      } catch {
        // gone, or not ours to read
      }
    }
    return dirs;
  }
  const scope = pids ? ["-p", pids.join(",")] : ["-u", String(process.getuid?.() ?? "")];
  const out = await inspect("lsof", ["-nP", "-a", "-d", "cwd", "-Fpn", ...scope]);
  if (out === null) return null;
  let pid = 0;
  for (const line of out.split("\n")) {
    if (line.startsWith("p")) pid = Number(line.slice(1));
    else if (line.startsWith("n") && pid) dirs.set(pid, line.slice(1));
  }
  return dirs;
}

/** The folder and its form with links resolved (`/var` is `/private/var`): what a process's directory is compared with. */
export function folderForms(dir: string): string[] {
  const forms = new Set([resolve(dir)]);
  try {
    forms.add(realpathSync(dir));
  } catch {
    // gone already: only the written form
  }
  return [...forms];
}

/** `path` is the folder of one of `forms` or lies inside it (a path boundary, not a name prefix). */
export const inFolder = (path: string, forms: readonly string[]) =>
  forms.some((f) => path === f || path.startsWith(`${f}/`));

/**
 * Whose the group `pgid` is: "ours" — the one Twinfork started; "not" — proven not (gone, or its pid
 * another program's); "unknown" — it could not be told (`ps` or `lsof` did not answer, or the version's folder is not
 * ASCII and no UTF-8 locale prints it as it is). Its leader is the process started at `startedAt` (no start recorded —
 * alive means ours, as `stillOurs` says); a pid taken by another program means our group is over (a pid is not handed
 * out while a group of that number lives). The leader gone and the group still there (`npm run dev & sleep 5`, npm
 * killed under its node), a process of the group must work in `home` — the version's folder. No `home`: not proven.
 * «Unknown» is neither signalled nor called gone.
 */
export async function groupOwner(
  pgid: number,
  startedAt: string | undefined,
  home?: string,
): Promise<"ours" | "not" | "unknown"> {
  const leader = processStart(pgid);
  if (leader !== null) return !startedAt || sameStart(leader, startedAt) ? "ours" : "not";
  if (alive(pgid)) return startedAt ? "unknown" : "ours"; // there, and `ps` cannot say when it started
  if (!groupAlive(pgid)) return "not";
  if (!home) return "not";
  if (!pathsReadable(home)) return "unknown";
  const table = processTable();
  if (table === null) return "unknown";
  const members = table.filter((p) => p.pgid === pgid).map((p) => p.pid);
  const dirs = await workingDirs(members);
  if (dirs === null) return "unknown";
  const forms = folderForms(home);
  return [...dirs.values()].some((dir) => inFolder(dir, forms)) ? "ours" : "not";
}

/** The group is proven Twinfork's (`groupOwner`). */
export const groupOurs = async (pgid: number, startedAt: string | undefined, home?: string) =>
  (await groupOwner(pgid, startedAt, home)) === "ours";

/**
 * SIGTERM the process group, SIGKILL whatever is left after `graceMs`. With `startedAt` (see
 * `processStart`) the group is signalled only if it is proven still the one we started (`groupOwner`):
 * the pid may have been given to something else since, and that is not ours to kill; a group whose
 * leader is gone is ours only while a process of it works in `home`.
 */
export async function killGroup(
  pgid: number,
  graceMs = 5000,
  startedAt?: string,
  home?: string,
): Promise<void> {
  if (startedAt && !(await groupOurs(pgid, startedAt, home))) return;
  const signal = (s: NodeJS.Signals) => {
    try {
      process.kill(-pgid, s);
    } catch {
      // already gone
    }
  };
  if (!groupAlive(pgid)) return;
  signal("SIGTERM");
  const deadline = Date.now() + graceMs;
  while (Date.now() < deadline) {
    if (!groupAlive(pgid)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  signal("SIGKILL");
}

/** Last `n` lines of a file, reading at most the final 64 KB. */
export function tailFile(path: string, n: number): string[] {
  try {
    const size = statSync(path).size;
    const len = Math.min(size, 64 * 1024);
    const buf = Buffer.alloc(len);
    const fd = openSync(path, "r");
    try {
      readSync(fd, buf, 0, len, size - len);
    } finally {
      closeSync(fd);
    }
    const lines = buf.toString("utf8").split(/\r?\n/);
    if (lines.at(-1) === "") lines.pop();
    return lines.slice(-n).map(stripAnsi);
  } catch {
    return [];
  }
}

/** The text piped into this process; null — stdin is a terminal, nothing is piped in. */
export async function readStdin(): Promise<string | null> {
  if (process.stdin.isTTY) return null;
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

/** What a folder takes on disk, KB (`du -sk`); null — no folder, or `du` gave no answer in 5 s (a size is not worth a wait). */
export function diskUseKb(dir: string): number | null {
  if (!existsSync(dir)) return null;
  const r = spawnSync("du", ["-sk", dir], { encoding: "utf8", timeout: 5000 });
  const kb = Number.parseInt(r.stdout ?? "", 10);
  return r.status === 0 && Number.isFinite(kb) ? kb : null;
}
