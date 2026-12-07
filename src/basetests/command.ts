// The test command and the file it is given. The config's `test.command` is run with the test file's path after it;
// the path is the repository's. A command that starts in another folder — the shape `src/detect` guesses for a package that
// is not the root, `cd apps/api && npm run test --` — reads the path from that folder, as the person's own terminal would.
// Pure.
import { shellQuote } from "../shell.js";

/** The folder a command begins with `cd <dir> && ` — as written in the command; null — it does not. */
export function startsIn(command: string): string | null {
  const m = /^cd\s+(\S+)\s*&&\s/.exec(command);
  const dir = m?.[1]?.replace(/^["']|["']$/g, "").replace(/\/+$/, "");
  return dir && dir !== "." ? dir : null;
}

/** The path of `file` as the command reads it: from the folder it starts in, when the file is under it. */
export function fileFor(command: string, file: string): string {
  const dir = startsIn(command)?.replace(/^\.\//, "");
  return dir && file.startsWith(`${dir}/`) ? file.slice(dir.length + 1) : file;
}

/** The whole command line for one file, ready for a shell. */
export const commandFor = (command: string, file: string): string =>
  `${command} ${shellQuote(fileFor(command, file))}`;
