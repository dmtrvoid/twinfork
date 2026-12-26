// `login.create`: the command that makes the review's own user, in the databases Twinfork makes and only there. Its script
// lives in the project's `.twinfork/`, which is not in a version's folder: the files the command names are brought there.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Config } from "../config/schema.js";

/** `.twinfork/test-user.ts` in a command, however it is quoted or led to (`../../.twinfork/…`). */
const OWN_FILE = /\.twinfork\/[\w.-]+(?:\/[\w.-]+)*/g;

const filesOf = (mainRoot: string, command: string): string[] =>
  [...new Set(command.match(OWN_FILE) ?? [])].filter(
    (f) =>
      !f.split("/").includes("..") &&
      statSync(join(mainRoot, f), { throwIfNoEntry: false })?.isFile(),
  );

/** What the user is made by — the command and its files; undefined — the config makes none. */
export function userStamp(mainRoot: string, config: Pick<Config, "login">): string | undefined {
  const create = config.login?.create;
  if (!create) return undefined;
  const hash = createHash("sha1").update(create);
  for (const f of filesOf(mainRoot, create))
    hash.update(`\0${f}\0`).update(readFileSync(join(mainRoot, f)));
  return hash.digest("hex");
}

/** Bring the files `command` names from the project's `.twinfork/` into the version's folder; the names brought. */
export function bringUserFiles(mainRoot: string, dir: string, command: string): string[] {
  const files = filesOf(mainRoot, command);
  for (const f of files) {
    if (!existsSync(dirname(join(dir, f)))) mkdirSync(dirname(join(dir, f)), { recursive: true });
    cpSync(join(mainRoot, f), join(dir, f));
  }
  return files;
}
