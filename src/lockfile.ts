// Lock files and the identity of whoever holds them: the one place for what the demo stand's lock
// (e2e/lib/stand.ts), the keeper's start lock (src/daemon.ts), the machine's port reservations
// (src/ports.ts) and the tests' locks (src/testing.ts) share — down to the loop that takes one (`take`).
//
// A leaf: nothing of src/ is imported, only `node:*` — so the tutorial and the playground read it
// with Node, without a build, like src/text/review-words.ts (scripts/import-graph.test.ts keeps
// it so). The files themselves stay as they were, `{"pid":N,…}` first: scripts/with-gate.sh reads
// the stand's lock with `sed`.
//
// - A lock appears whole or not at all (`publish`): a temporary file is written and `link()`ed
//   into place, which fails with EEXIST when the lock is there, and nobody reads half a lock.
// - A holder is a pid and the time that process started (`ps -o lstart=`): a pid is handed out
//   again after its process is gone, and the old lock must not hold the new program.
// - A lock nobody holds is taken away (`sweep`) by one sweeper at a time, under a lock of its own,
//   and only if it is still the dead one: a late sweeper never takes a fresh lock away.
import { execFile, execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  linkSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";

/** Is there a process with this pid (one we may not signal still counts). */
export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/**
 * When the process started, as `ps` prints it (to the second): what a pid is known by. A pid is
 * handed out again after its process is gone, so a pid in the state of a pair is worth acting on
 * only together with this. Null: no such process, or `ps` cannot say.
 *
 * Always with the time in the C locale and UTC: `ps` prints the time in the caller's language and
 * zone, and the process that wrote a start (a keeper raised by a hook or a service manager) and the one that
 * reads it (a terminal with a Russian locale) must read the same line. scripts/with-gate.sh asks the
 * same way: `LC_ALL=C TZ=UTC ps -o lstart=` (`readerEnv` leaves every category but LC_CTYPE C).
 */
export function processStart(pid: number): string | null {
  // `readerEnv`: no LC_ALL, LC_TIME left C, TZ UTC — the line `LC_ALL=C TZ=UTC ps -o lstart=` prints.
  return inspectSync("ps", ["-o", "lstart=", "-p", String(pid)])?.trim() || null;
}

// ---------------------------------------------------------------------------
// Reading the process table: the one way Twinfork runs `ps` and `lsof` for their output
// ---------------------------------------------------------------------------

/**
 * A locale whose character set is UTF-8, in which macOS `ps` and `lsof` print a path as it is. In
 * the C locale — a keeper or a CLI raised from an agent's shell, a hook or a service manager comes without LANG — they print
 * a byte that is not ASCII escaped (`ps`: «M-PM-1», `lsof`: «\xd0\xb1»), and a repository folder named in Cyrillic (or with an
 * emoji) is no longer «this folder» to any comparison. Only LC_CTYPE is set: the other categories stay C (`ps -o lstart`
 * prints its time as `processStart` reads it). macOS always has `UTF-8`; a Linux, `C.UTF-8`
 * or `en_US.UTF-8` if installed. Null — none: what such a command says of a path that is not ASCII cannot be trusted
 * (`pathsReadable`), and a caller then neither signals nor declares dead.
 */
export const READ_LOCALE: string | null = (() => {
  if (process.platform === "darwin") {
    for (const name of ["UTF-8", "en_US.UTF-8", "C.UTF-8"])
      if (existsSync(`/usr/share/locale/${name}/LC_CTYPE`)) return name;
    return null;
  }
  let listed = "";
  try {
    listed = execFileSync("locale", ["-a"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 5_000,
    }).toLowerCase();
  } catch {
    return null;
  }
  const have = new Set(listed.split("\n").map((l) => l.trim().replace("utf-8", "utf8")));
  for (const name of ["C.UTF-8", "en_US.UTF-8"])
    if (have.has(name.toLowerCase().replace("utf-8", "utf8"))) return name;
  return null;
})();

/**
 * What a reading of the process table says of `path` can be trusted: the locale prints it as it is, or it is ASCII and
 * printed as it is in any locale.
 */
export const pathsReadable = (path: string): boolean =>
  READ_LOCALE !== null || /^[\x20-\x7e]*$/.test(path);

/** The environment of a command whose output is read: the caller's, its locale replaced by READ_LOCALE, time in UTC. */
export function readerEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env))
    if (k !== "LANG" && k !== "LANGUAGE" && !k.startsWith("LC_")) env[k] = v;
  if (READ_LOCALE) env.LC_CTYPE = READ_LOCALE;
  env.TZ = "UTC";
  return env;
}

/** The commands whose output Twinfork reads: the process table and the open files. */
export type Reader = "ps" | "lsof";

/** How long a reading may take: `lsof` on a hung network volume never answers. */
const READ_TIMEOUT_MS = 10_000;

/** `lsof` never waits on the kernel for a file system (`-b`) and says nothing of what it skipped (`-w`). */
const readerArgs = (cmd: Reader, args: string[]) => (cmd === "lsof" ? ["-b", "-w", ...args] : args);

/**
 * `cmd args` run for its output, synchronously; null — it could not run, or did not end in READ_TIMEOUT_MS. `lsof`
 * exits 1 when one of the pids asked about is gone: what it printed of the others counts.
 */
export function inspectSync(cmd: Reader, args: string[]): string | null {
  const r = spawnSync(cmd, readerArgs(cmd, args), {
    encoding: "utf8",
    env: readerEnv(),
    stdio: ["ignore", "pipe", "ignore"],
    timeout: READ_TIMEOUT_MS,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.error || r.signal) return null;
  if (r.status !== 0 && !(cmd === "lsof" && r.status === 1)) return null;
  return r.stdout ?? "";
}

/** `inspectSync`, without holding the caller's loop (the keeper's tick asks `lsof`). */
export function inspect(cmd: Reader, args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(
      cmd,
      readerArgs(cmd, args),
      {
        encoding: "utf8",
        env: readerEnv(),
        timeout: READ_TIMEOUT_MS,
        killSignal: "SIGKILL",
        maxBuffer: 64 * 1024 * 1024,
      },
      (err, stdout) => {
        // An exit status is a number in `code`; a spawn failure a string; a timeout — `killed`.
        const failed = err as { code?: unknown; killed?: boolean } | null;
        if (!failed) resolve(stdout);
        else if (cmd === "lsof" && failed.code === 1 && !failed.killed) resolve(stdout);
        else resolve(null);
      },
    );
  });
}

/**
 * The process we started under `pid` is still there. A pid that exists but started at another
 * time is a stranger that got the number after ours exited: not ours, so not to be signalled.
 * Without a recorded start (state from before they were kept) or when `ps` cannot say, the pid
 * counts as it always did: alive means ours.
 */
export function stillOurs(pid: number, startedAt: string | undefined): boolean {
  if (!alive(pid)) return false;
  if (!startedAt) return true;
  const now = processStart(pid);
  return now === null || now === startedAt;
}

/** What a lock file names: the pid and, since it was added, `ps -o lstart=` of that process. */
export interface Holder {
  pid: number;
  started?: string;
}

/** The holder a lock file's text names; null — it is not a lock (empty, half written, no pid). */
export function parseHolder<T extends Holder = Holder>(raw: string): T | null {
  try {
    const parsed = JSON.parse(raw) as T | null;
    return parsed !== null && typeof parsed === "object" && typeof parsed.pid === "number"
      ? parsed
      : null;
  } catch {
    return null;
  }
}

/**
 * Create `file` holding `holder` (as JSON), whole at the moment it appears; false — it exists
 * already. `replace` puts it over an existing one (a rename, as whole): a process taking again
 * the lock it holds, to say what it does now.
 * Its own temp-and-rename, not `writeAtomic` of src/fs-atomic.ts: this file is a leaf (the tutorial reads
 * it without a build, nothing of src/ may be imported), and the create case is a `link`, which never
 * overwrites.
 */
export function publish(file: string, holder: object, replace = false): boolean {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(holder));
  try {
    // link() fails with EEXIST when the file is there and shows the whole content when it is not:
    // unlike a create followed by a write, nobody reads half a lock
    if (replace) renameSync(tmp, file);
    else linkSync(tmp, file);
    return true;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw e;
  } finally {
    rmSync(tmp, { force: true });
  }
}

let self: Holder | undefined;

/** This process as a lock names it: its pid and its start (read once, it does not change). */
export function selfHolder(): Readonly<Holder> {
  self ??= { pid: process.pid, started: processStart(process.pid) ?? undefined };
  return self;
}

/** The lock names this very process: our pid and our start (or no start to tell by). */
export function isSelf(held: Holder): boolean {
  const me = selfHolder();
  return held.pid === me.pid && (!held.started || !me.started || held.started === me.started);
}

/** What a taker does about its own lock, and how long a lock nobody can read is given. */
export interface TakeOptions {
  /**
   * A lock nobody can read (empty, half written, not JSON) younger than this may be in the middle of being
   * written by an older build (one that created the file, then wrote it): waited for until it is this old,
   * then swept. 0 (the default): swept at once.
   */
  unreadableMs?: number;
  /**
   * The lock is already this very process's: "held" (the default) — it holds like anyone's, and is
   * returned; "retake" — `holder` is put over it (it says what the process does now) and it is taken.
   */
  mine?: "held" | "retake";
}

/**
 * Take the lock `file` for `holder`: create it whole, or sweep the lock of a holder that is gone and try
 * again. "taken" — it is ours now; a holder — the live one that has it; "contended" — it kept changing
 * hands while we looked (others take and sweep it at this very moment), nothing was taken.
 *
 * The one loop of every lock of Twinfork's — the demo stand's, the keeper's start lock, the machine's port
 * reservations, the tests' locks: each caller keeps only what it does with the answer (wait, refuse, give up).
 */
export function take<T extends Holder>(
  file: string,
  holder: T,
  { unreadableMs = 0, mine = "held" }: TakeOptions = {},
): "taken" | "contended" | T {
  let waited = 0;
  for (let attempt = 0; attempt < 5; ) {
    if (publish(file, holder)) return "taken";
    let raw: string;
    let age: number;
    try {
      raw = readFileSync(file, "utf8");
      age = Date.now() - statSync(file).mtimeMs;
    } catch {
      attempt++;
      continue; // released while we looked
    }
    const held = parseHolder<T>(raw);
    if (!held) {
      if (age < unreadableMs && waited < unreadableMs) {
        const ms = Math.min(50, unreadableMs - age);
        pause(ms);
        waited += ms;
        continue;
      }
    } else if (isSelf(held)) {
      if (mine === "held") return held;
      publish(file, holder, true);
      return "taken";
    } else if (stillOurs(held.pid, held.started)) {
      return held;
    }
    sweep(file, raw); // its holder is gone (or it is not a lock)
    attempt++;
  }
  return "contended";
}

/** How long a sweeper may hold the sweeping lock before it counts as dead. */
const SWEEP_STALE_MS = 10_000;

const pause = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/**
 * Take away the lock `raw` that nobody holds — only while it is still `raw`.
 *
 * Sweepers go one at a time, under a lock of their own beside the lock (`<file>.sweep`, published
 * as every lock is, stale when its sweeper is gone or it is older than 10 s). Under it the lock is
 * read again and removed only if it is still the very dead one: a sweeper that came late finds
 * the fresh lock of the one who took the file and leaves it alone. (Taking it away by a rename to
 * look at it, and giving it back when it was a fresh one, left a gap in which a third taker
 * published beside it — two holders.) Taking the sweeping lock is awaited for up to `waitMs`;
 * false — it could not be taken, nothing was swept, the caller looks at the lock again.
 */
export function sweep(file: string, raw: string, waitMs = 1000): boolean {
  const guard = `${file}.sweep`;
  const deadline = Date.now() + waitMs;
  for (;;) {
    if (publish(guard, selfHolder())) break;
    dropStaleGuard(guard);
    if (Date.now() >= deadline) return false;
    pause(10);
  }
  try {
    let now: string;
    try {
      now = readFileSync(file, "utf8");
    } catch {
      return true; // swept by someone before us
    }
    if (now === raw) rmSync(file, { force: true });
    return true;
  } finally {
    rmSync(guard, { force: true });
  }
}

/** A sweeping lock whose sweeper died (or hung for good) is taken away. */
function dropStaleGuard(guard: string): void {
  try {
    const holder = parseHolder(readFileSync(guard, "utf8"));
    const age = Date.now() - statSync(guard).mtimeMs;
    if (!holder || !stillOurs(holder.pid, holder.started) || age > SWEEP_STALE_MS) {
      // an unreadable one may be mid-write by a sweeper of an older build: give it a moment
      if (holder || age > 2000) rmSync(guard, { force: true });
    }
  } catch {
    // gone already
  }
}
