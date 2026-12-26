// Continuing a closed session of Claude Code (the fallback of «Send back to
// agent»): when nobody listens and the session that worked on the branch has ended, Twinfork runs
// `claude --resume` for it, in the folder it worked in, in the permission mode that session had —
// never a wider one, and never a guess: a session whose mode is not known is not continued. Nor is
// one in a mode that asks the person before it edits (`default`, `plan`): a run without a terminal
// cannot be asked, every edit would be refused, and the agent would wake up and do nothing.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { sessionFile } from "./claude-code-watch.js";
import type { ResumeCommand } from "./types.js";

const PROMPT =
  "The person sent comments back on this branch after reviewing it in Twinfork. They are in .twinfork/feedback.md: work through them (the /twinfork-feedback command does this), then stop.";

/** What the hooks know of a session, as the state file keeps it. */
interface SessionNote {
  id: string;
  branch: string;
  cwd?: string;
  mode?: string;
  /** When it ended; undefined — it has not said so: it may be open. */
  endedAt?: number;
  /** When a hook last heard of it. */
  heardAt: number;
}

export function noteOf(file: string): SessionNote | null {
  try {
    const raw: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (typeof raw !== "object" || raw === null) return null;
    const { id, branch, cwd, mode, endedAt, at } = raw as Record<string, unknown>;
    if (typeof id !== "string" || typeof branch !== "string") return null;
    const ended = typeof endedAt === "number" ? endedAt : undefined;
    return {
      id,
      branch,
      ...(typeof cwd === "string" ? { cwd } : {}),
      ...(typeof mode === "string" ? { mode } : {}),
      ...(ended === undefined ? {} : { endedAt: ended }),
      heardAt: Math.max(ended ?? 0, typeof at === "number" ? at : 0),
    };
  } catch {
    return null;
  }
}

/** The sessions that worked on `branch`, the one heard of last first. */
function notesOf(dir: string, branch: string): SessionNote[] {
  let files: string[];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith(".json") && !f.endsWith(".watch.json"));
  } catch {
    return [];
  }
  return files
    .map((f) => noteOf(join(dir, f)))
    .filter((n): n is SessionNote => n?.branch === branch)
    .sort((a, b) => b.heardAt - a.heardAt);
}

/**
 * The sessions of `branch` that have not said they ended — on the disk, so also after a restart of the keeper, whose own
 * list starts empty. One that was killed stays here: it listens only while its watcher beats.
 */
export const openSessions = (dir: string, branch: string): string[] =>
  notesOf(dir, branch)
    .filter((n) => n.endedAt === undefined)
    .map((n) => n.id);

const onPath = (name: string, path = process.env.PATH ?? "") =>
  path.split(delimiter).some((dir) => dir && existsSync(join(dir, name)));

/** Modes in which an edit waits for the person's yes; a headless run would be refused every one. */
const ASKS_FIRST = new Set(["default", "plan"]);

/** A session that has not said it ended is taken for open this long after a hook last heard of it: it may be killed. */
const MAY_BE_OPEN_MS = 12 * 60 * 60 * 1000;

/**
 * The newest ended session of `branch` that may be continued, as a command; null — none, or another session of the branch
 * may be open: two writers in one branch are worse than one more step for the person.
 */
export function resumableSession(
  dir: string,
  branch: string,
  path?: string,
  now = Date.now(),
): ResumeCommand | null {
  if (!onPath("claude", path)) return null;
  const notes = notesOf(dir, branch);
  if (notes.some((n) => n.endedAt === undefined && now - n.heardAt < MAY_BE_OPEN_MS)) return null;
  const ended = notes.find(
    (n): n is SessionNote & { cwd: string; mode: string } =>
      n.endedAt !== undefined &&
      n.cwd !== undefined &&
      n.mode !== undefined &&
      !ASKS_FIRST.has(n.mode) &&
      existsSync(n.cwd),
  );
  if (!ended) return null;
  return {
    cwd: ended.cwd,
    command: "claude",
    args: ["-p", "--resume", ended.id, "--permission-mode", ended.mode, PROMPT],
    log: sessionFile(dir, ended.id, "resume.log"),
  };
}
