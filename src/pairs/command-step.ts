// A scenario's command step in one version: a job the app runs by a schedule or from a terminal, run now, so that the person sees
// what the branch changed in it. In the version's own folder and environment, on its own database (rule 3 of the common header:
// `buildEnv` leads to no other). Which commands may run at all is the person's word (src/config/commands.ts).
import { existsSync, statSync } from "node:fs";
import { join, normalize } from "node:path";
import { folderOf, type ProjectCommand } from "../compare/steps.js";
import type { Config } from "../config/schema.js";
import { leadsToPostgres } from "../db-address.js";
import { otherDatabases } from "../detect/other-db.js";
import { hasScriptOf } from "../detect/tasks/package-json.js";
import { fsProject } from "../detect/types.js";
import { buildEnv, databaseService } from "../env.js";
import { HttpError } from "../http-error.js";
import { runCommand } from "../proc.js";
import { COMMAND_WORDS } from "../text/command-words.js";
import { COMMAND_STEP_MS } from "../text/rules.js";
import type { Pair, Side } from "../types.js";
import { pnpmFolder, withPnpm } from "./pnpm.js";
import { errorCause, runtime } from "./steps.js";

const isFile = (path: string) => !!statSync(path, { throwIfNoEntry: false })?.isFile();

/**
 * The version in `dir` has not got the command, and the `other` one has: the folder it runs in, the script it starts or a file
 * it names. The job itself is then what the versions differ in, and there is nothing to run here. What neither has is a slip of
 * the scenario: it runs, and fails in its own words.
 */
export function lacksCommand(command: ProjectCommand, dir: string, other: string): boolean {
  const { run } = command;
  const [here, there] = [join(dir, folderOf(command)), join(other, folderOf(command))];
  if (!existsSync(here)) return existsSync(there);
  if (hasScriptOf(fsProject(here), run) === false && hasScriptOf(fsProject(there), run))
    return true;
  return run
    .split(/\s+/)
    .map((word) => word.replace(/^['"]|['"]$/g, ""))
    .some((word) => /[./]/.test(word) && isFile(join(there, word)) && !isFile(join(here, word)));
}

/** Runs it to its end; throws in words the card shows. A version with no such command has nothing to run. */
export async function runCommandStep(o: {
  mainRoot: string;
  config: Config;
  pair: Pair;
  side: Side;
  command: ProjectCommand;
  signal: AbortSignal;
}): Promise<void> {
  const { mainRoot, config, pair, side, command } = o;
  const { dir } = pair.sides[side];
  const other = pair.sides[side === "base" ? "branch" : "base"].dir;
  // Not a Postgres of Twinfork's: the command would write to the person's own data.
  const [found] = otherDatabases([fsProject(mainRoot), fsProject(dir)], config);
  if (found) throw new HttpError(409, COMMAND_WORDS.otherDatabase(found.database));
  if (lacksCommand(command, dir, other)) return;
  const cwd = folderOf(command);
  // The service of its folder, else the one that owns the database.
  const service =
    Object.entries(config.services).find(([, x]) => cwd !== "." && normalize(x.cwd) === cwd)?.[0] ??
    databaseService(mainRoot, config, dir);
  const own = buildEnv(mainRoot, config, runtime(pair, side, config), service, undefined, cwd);
  // `buildEnv` stops at an address on this machine alone: one elsewhere is the services' to use, not a job's to write to.
  const theirs = Object.entries(own).filter(([k, v]) => process.env[k] !== v);
  if (!config.database && leadsToPostgres(Object.fromEntries(theirs)))
    throw new HttpError(409, COMMAND_WORDS.noCopy);
  const late = AbortSignal.timeout(COMMAND_STEP_MS);
  const signal = AbortSignal.any([o.signal, late]);
  const tail: string[] = [];
  const onLine = (line: string) => {
    tail.push(line);
    if (tail.length > 50) tail.shift();
  };
  const env = withPnpm(own, await pnpmFolder(dir, own, signal, () => {}));
  const { code } = await runCommand(command.run, { cwd: join(dir, cwd), env, signal, onLine });
  if (o.signal.aborted) throw new HttpError(409, COMMAND_WORDS.cut);
  if (late.aborted) throw new HttpError(422, COMMAND_WORDS.late(COMMAND_STEP_MS / 1000));
  if (code !== 0) throw new HttpError(422, COMMAND_WORDS.failed(code, errorCause(tail)));
}
