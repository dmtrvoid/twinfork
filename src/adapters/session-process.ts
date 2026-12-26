// The process of the agent's session, found from inside a command the session started: its hooks and its background
// watcher. An agent that is killed says nothing to Twinfork; its process is gone all the same.
import { basename } from "node:path";
import { alive, processStart, processTable, stillOurs } from "../proc.js";

const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh", "fish"]);
const RUNNERS = new Set(["npm", "npx", "pnpm", "pnpx", "yarn", "bun", "bunx"]);

/** Options of a shell up to `-c` (also `-lc`; `-o` takes a word): the shell was started to run one command. */
const ONE_COMMAND = /^\S+(?:\s+(?:[-+]o\s+\w+|--?[\w-]+))*?\s+-\w*c(?:\s|$)/;

type Role = "launcher" | "person" | "session";

/** What an ancestor is to the command `words` (its own arguments): one of its launchers, a person's shell, or the session. */
function roleOf(command: string, words: string): Role {
  // Whatever its name: `node …/twinfork <words>`, the `sh` script a package manager puts in `.bin`, `timeout 60 npx … <words>`.
  if (words && command.endsWith(` ${words}`)) return "launcher";
  // The program's name; a login shell is `-zsh`.
  const name = basename(command.split(/\s/, 1)[0] ?? "").replace(/^-/, "");
  // By name: npm rewrites its command line (`npm exec twinfork … ***`).
  if (RUNNERS.has(name)) return "launcher";
  if (SHELLS.has(name)) return ONE_COMMAND.test(command) ? "launcher" : "person";
  return "session";
}

/**
 * The pid of the process that started this command: from its parent up, past the launchers of the command — a shell run
 * for one command (`-c`), a package manager's runner, anything whose command line ends with this command's own
 * arguments — the first ancestor that is none of them. No agent is named: another agent's process is found the same way.
 *
 * Null — a shell without `-c` comes first (a person typed the command in a terminal), the chain ends (a launcher left
 * behind by its session), or `ps` could not say. One `ps` for each level, a few ms each.
 */
export function sessionProcess(
  words = process.argv.slice(2).join(" "),
  from = process.ppid,
): number | null {
  for (let pid = from; pid > 1; ) {
    const row = processTable(pid)?.find((r) => r.pid === pid);
    if (!row) return null;
    const role = roleOf(row.command, words);
    if (role !== "launcher") return role === "session" ? pid : null;
    pid = row.ppid;
  }
  return null;
}

/** Nobody looked at the pid for this long: it may have been handed out again meanwhile. */
export const UNSEEN_MS = 60_000;

export interface FollowedProcess {
  pid: number;
  alive(): boolean;
}

/**
 * Follow a process by a look every few seconds: one syscall, nothing is spawned. A pid cannot go free and come round to
 * a stranger between two such looks (the system hands out all the others first). After a longer gap — this process was
 * stopped, the machine slept — it could: that look alone asks `ps` whether the process still has its start.
 */
export function followProcess(
  pid: number,
  started = processStart(pid) ?? undefined,
): FollowedProcess {
  let seen = Date.now();
  return {
    pid,
    alive() {
      const gap = Date.now() - seen;
      seen += gap;
      return gap > UNSEEN_MS ? stillOurs(pid, started) : alive(pid);
    },
  };
}
