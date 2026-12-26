// The pnpm a project asks for, for the commands of one version. On a machine the `pnpm` on PATH may be another one, or none
// that runs (corepack 0.34 cannot start pnpm 12: it looks for a file the package no longer has), and then every such project
// stopped at its first step. What the project names is run through `npx`, which keeps it in npm's own cache: nothing is
// installed on the machine, nothing written to the project. Its folder goes first on the PATH of the version's commands, so
// a script that calls `pnpm` itself gets the same one.
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { type Env, runCommand } from "../proc.js";
import { Serial } from "../serial.js";
import { shellQuote } from "../shell.js";

/** A version or a range as npm writes them: it goes into a command line, so nothing else is taken. */
const VERSION = /^[\w.^~<>=|*+ -]+$/;
const EXACT = /^\d+\.\d+\.\d+(?:-[\w.]+)?$/;

const text = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);

/** The pnpm the project in `dir` asks for; undefined — it names none, or another package manager. */
export function wantedPnpm(dir: string): string | undefined {
  let pkg: Record<string, unknown>;
  try {
    const read: unknown = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    if (!read || typeof read !== "object") return undefined;
    pkg = read as Record<string, unknown>;
  } catch {
    return undefined; // no package.json, or one the project's own tools will complain of
  }
  const named = text(pkg.packageManager);
  // `pnpm@12.14.0+sha512.…`: the hash is for corepack.
  if (named) return /^pnpm@([^+]+)/.exec(named)?.[1];
  const dev = (pkg.devEngines as { packageManager?: { name?: unknown; version?: unknown } } | null)
    ?.packageManager;
  const wanted =
    dev?.name === "pnpm"
      ? text(dev.version)
      : text((pkg.engines as { pnpm?: unknown } | null)?.pnpm);
  return wanted && VERSION.test(wanted) ? wanted : undefined;
}

const ANSWER_MS = 60_000;
/** The answers among what npm and corepack say beside them («npm notice New major version…»), often after them. */
const VERSION_LINE = /^\d+\.\d+\.\d+\S*$/;
const PNPM_PATH = /^\/.*\/pnpm$/;
/** npm's own words of a failure, past the bare code. */
const NPM_ERROR = /^npm (?:error|ERR!) (?!code |A complete log)(.+)/;

/** Both versions ask at once, and two `npx` filling one folder of npm's cache break each other's files. */
const fetching = new Serial();

interface Answer {
  answer?: string;
  error?: string;
}

/** The line of what `command` prints that has the shape of its answer, or why there is none. */
async function answerOf(
  command: string,
  shape: RegExp,
  opts: { cwd: string; env: Env; signal: AbortSignal },
): Promise<Answer> {
  let answer: string | undefined;
  let error: string | undefined;
  const signal = AbortSignal.any([opts.signal, AbortSignal.timeout(ANSWER_MS)]);
  const onLine = (l: string) => {
    if (shape.test(l.trim())) answer = l.trim();
    error ??= NPM_ERROR.exec(l)?.[1];
  };
  const { code } = await runCommand(command, { ...opts, signal, onLine });
  return code === 0 && answer ? { answer } : { error };
}

/**
 * The folder to put first on PATH so that `pnpm` is the one the project in `dir` asks for; undefined — the machine's own will
 * do. A range is met by any pnpm that runs: one outside it is refused by pnpm itself, in its own words.
 */
export async function pnpmFolder(
  dir: string,
  env: Env,
  signal: AbortSignal,
  log: (line: string) => void,
): Promise<string | undefined> {
  const wanted = wantedPnpm(dir);
  if (!wanted) return undefined;
  const here = (await answerOf("pnpm --version", VERSION_LINE, { cwd: dir, env, signal })).answer;
  if (here && (here === wanted || !EXACT.test(wanted))) return undefined;
  const why = here ? `pnpm here is ${here}` : "pnpm does not run here";
  const command = `npx -y --package ${shellQuote(`pnpm@${wanted}`)} -c 'command -v pnpm'`;
  const got = await fetching.run<Answer>(wanted, async () =>
    // Outside the project: npm refuses to run in a folder whose `devEngines` names another package manager.
    signal.aborted ? {} : answerOf(command, PNPM_PATH, { cwd: tmpdir(), env, signal }),
  );
  if (signal.aborted) return undefined;
  if (!got.answer) {
    log(
      `the project asks for pnpm ${wanted} (${why}), and npx could not get it${got.error ? `: ${got.error}` : ""}`,
    );
    return undefined;
  }
  log(`pnpm ${wanted}, as the project asks, through npx: ${why}`);
  return dirname(got.answer);
}

/** The environment with `folder` (an answer of `pnpmFolder`) first on PATH. */
export const withPnpm = <E extends Env>(env: E, folder: string | undefined): E =>
  folder ? { ...env, PATH: `${folder}${delimiter}${env.PATH ?? ""}` } : env;
