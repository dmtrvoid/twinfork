// The one place git is started from. The environment (no optional locks), the output limit and the shape of a failure are set here and
// nowhere else; the rest of the code asks `runGit` (or `git()` on top of it) and never starts the binary itself.
import { execFileSync, spawn } from "node:child_process";
import { killOnAbort } from "../proc.js";

const MAX_BUFFER = 16 * 1024 * 1024;

/**
 * No optional locks: `git status` refreshes a stale index and writes it under
 * `index.lock` — in an agent's worktree (the branch list counts what is uncommitted there) an
 * agent's commit at that moment failed with «index.lock: File exists». Locks a command needs
 * (commit, worktree add) are taken as ever.
 */
const envOf = (extra?: Record<string, string>) => ({
  ...process.env,
  ...extra,
  GIT_OPTIONAL_LOCKS: "0",
});

export interface RunOptions {
  /** Text for the command's stdin. */
  input?: string;
  /** Added to the environment (a temporary index file). */
  env?: Record<string, string>;
  /** Exit codes that are an answer, not a failure (`merge-tree`: 1 is «conflicts»). */
  okCodes?: number[];
  /** The output is bytes, not text (`cat-file --batch` counts sizes in bytes). */
  binary?: boolean;
  /**
   * Cuts the command short (a step of a pair that is stopped): git and whatever it started — a hook,
   * an alias — go as one process group (`killGroup`); the call fails. Already cut — git is not started.
   */
  signal?: AbortSignal;
}

export interface GitResult<T extends string | Buffer = string> {
  stdout: T;
  stderr: string;
  /** 0, or one of `okCodes`. */
  code: number;
}

/** A failed git command: what it said and how it ended. */
export class GitError extends Error {
  readonly args: string[];
  readonly code: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly stderr: string;
  readonly stdout: string;
  constructor(
    args: string[],
    f: {
      code: number | null;
      signal: NodeJS.Signals | null;
      stderr: string;
      stdout?: string;
      message: string;
      cause?: unknown;
    },
  ) {
    const how = f.signal ? ` (signal ${f.signal})` : f.code !== null ? ` (exit ${f.code})` : "";
    super(`git ${args.join(" ")}: ${(f.stderr || f.message).trim()}${how}`, { cause: f.cause });
    this.name = "GitError";
    this.args = args;
    this.code = f.code;
    this.signal = f.signal;
    this.stderr = f.stderr;
    this.stdout = f.stdout ?? "";
  }
}

interface Raw {
  code?: unknown;
  status?: unknown;
  signal?: NodeJS.Signals | null;
  stdout?: string | Buffer;
  stderr?: string | Buffer;
  message: string;
}

const text = (v: string | Buffer | undefined) => (v === undefined ? "" : v.toString());

function failure(args: string[], e: unknown): GitError {
  const raw = e as Raw;
  const num = typeof raw.code === "number" ? raw.code : raw.status;
  return new GitError(args, {
    code: typeof num === "number" ? num : null,
    signal: raw.signal ?? null,
    stderr: text(raw.stderr),
    stdout: text(raw.stdout),
    message: raw.message,
    cause: e,
  });
}

function answer<T extends string | Buffer>(
  args: string[],
  e: unknown,
  okCodes: number[] | undefined,
  binary: boolean | undefined,
): GitResult<T> {
  const err = failure(args, e);
  if (err.code === null || !okCodes?.includes(err.code)) throw err;
  const raw = (e as Raw).stdout;
  const stdout = binary ? (raw as Buffer) : text(raw);
  return { stdout: stdout as T, stderr: err.stderr, code: err.code };
}

export function runGit(
  cwd: string,
  args: string[],
  o: RunOptions & { binary: true },
): Promise<GitResult<Buffer>>;
export function runGit(cwd: string, args: string[], o?: RunOptions): Promise<GitResult>;
export function runGit(
  cwd: string,
  args: string[],
  o: RunOptions = {},
): Promise<GitResult<string | Buffer>> {
  return new Promise((resolve, reject) => {
    const { signal } = o;
    if (signal?.aborted) {
      return reject(
        new GitError(args, { code: null, signal: null, stderr: "", message: "cut short" }),
      );
    }
    // `spawn`, not `execFile`: only a process group of its own lets an abort end what git started
    // (a hook, an alias) — and a hook that keeps git's output open would hold the call till it ends.
    const child = spawn("git", args, {
      cwd,
      env: envOf(o.env),
      stdio: ["pipe", "pipe", "pipe"],
      detached: signal !== undefined,
    });
    const unabort = killOnAbort(child, signal);
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let size = 0;
    let over: string | undefined;
    const take = (into: Buffer[], name: string) => (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_BUFFER) return void into.push(chunk);
      over ??= `${name} maxBuffer length exceeded`;
      child.kill();
    };
    child.stdout.on("data", take(out, "stdout"));
    child.stderr.on("data", take(err, "stderr"));
    let settled = false;
    /** The call's answer once git has ended (or never started: `failed`), the first time only. */
    const settle = (failed?: Error, code?: number | null, killedBy?: NodeJS.Signals | null) => {
      if (settled) return;
      settled = true;
      unabort();
      const bytes = Buffer.concat(out);
      const stdout = o.binary ? bytes : bytes.toString("utf8");
      const stderr = Buffer.concat(err).toString("utf8");
      if (!failed && !over && code === 0) return resolve({ stdout, stderr, code: 0 });
      const e = Object.assign(
        failed ?? new Error(over ?? `Command failed: git ${args.join(" ")}\n${stderr}`),
        failed || over ? {} : { code, signal: killedBy },
        { stdout, stderr },
      );
      try {
        resolve(answer(args, e, o.okCodes, o.binary));
      } catch (x) {
        reject(x);
      }
    };
    child.on("error", (e) => settle(e));
    child.on("close", (code, killedBy) => settle(undefined, code, killedBy));
    // A command that does not read stdin may close it first: that is not our failure.
    child.stdin.on("error", () => {});
    child.stdin.end(o.input);
  });
}

/** `runGit` for a caller that reads synchronously (the scenarios of a branch, one request). */
export function runGitSync(
  cwd: string,
  args: string[],
  o: RunOptions & { binary: true },
): GitResult<Buffer>;
export function runGitSync(cwd: string, args: string[], o?: RunOptions): GitResult;
export function runGitSync(
  cwd: string,
  args: string[],
  o: RunOptions = {},
): GitResult<string | Buffer> {
  try {
    const stdout = execFileSync("git", args, {
      cwd,
      env: envOf(o.env),
      // `input` is converted with `encoding`, and "buffer" is not one execFileSync accepts there.
      input: o.input === undefined ? undefined : Buffer.from(o.input),
      maxBuffer: MAX_BUFFER,
      encoding: o.binary ? undefined : "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    });
    return { stdout, stderr: "", code: 0 };
  } catch (e) {
    return answer(args, e, o.okCodes, o.binary);
  }
}
