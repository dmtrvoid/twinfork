// Who would pick up the comments sent back on a branch, and starting the agent when nobody
// listens: asks the adapters (src/adapters). The core names no agent; an adapter without an
// answer is `none`.

import { spawn } from "node:child_process";
import { closeSync, mkdirSync, openSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { ADAPTERS, findAdapter } from "../adapters/registry.js";
import type { AgentSession, ResumeCommand } from "../adapters/types.js";
import type { AgentStart, WakeState } from "../types.js";

/** `stateDirOf(agent)`: where that agent's adapter keeps its small state in this repository. */
type StateDirOf = (agent: string) => string;

/** Set in the environment of an agent the keeper started: its hooks do not ask for a review window. */
export const HEADLESS_ENV = "TWINFORK_HEADLESS";

type SessionRef = Pick<AgentSession, "id" | "agent">;

function listening(sessions: SessionRef[], stateDirOf: StateDirOf): boolean {
  return sessions.some((s) => {
    try {
      return findAdapter(s.agent)?.wakeState?.(stateDirOf(s.agent), s.id) === "waiting";
    } catch {
      return false; // an adapter that cannot tell: nobody is known to listen
    }
  });
}

/** The open sessions of the branch the adapters remember and the keeper does not know of: it was restarted since. */
function remembered(known: AgentSession[], branch: string, stateDirOf: StateDirOf): SessionRef[] {
  const ids = new Set(known.map((s) => s.id));
  return ADAPTERS.flatMap((a) => {
    try {
      const open = a.openSessions?.(stateDirOf(a.name), branch) ?? [];
      return open.filter((id) => !ids.has(id)).map((id) => ({ id, agent: a.name }));
    } catch {
      return []; // an adapter that cannot tell: no one is known
    }
  });
}

/** The first adapter that can continue an ended session of the branch, and how. */
function resumeOf(branch: string, stateDirOf: StateDirOf): ResumeCommand | null {
  for (const a of ADAPTERS) {
    try {
      const found = a.resumable?.(stateDirOf(a.name), branch);
      if (found) return found;
    } catch {
      // an adapter that cannot tell: nothing to start
    }
  }
  return null;
}

/**
 * `waiting` — a session of the branch listens; `start` — no session of the branch is open and one
 * that ended can be continued; `none` — otherwise (an open session that does not listen is left alone:
 * two writers in one branch are worse than one more step for the person).
 */
export function wakeStateOf(
  sessions: Iterable<AgentSession>,
  branch: string,
  stateDirOf: StateDirOf,
): WakeState {
  const known = [...sessions];
  const here = known.filter((s) => s.branch === branch);
  if (listening([...here, ...remembered(known, branch, stateDirOf)], stateDirOf)) return "waiting";
  if (here.length === 0 && resumeOf(branch, stateDirOf)) return "start";
  return "none";
}

/** How long a start is watched: a login that has expired or a session that is gone fails within seconds. */
const WATCH_MS = 5_000;

/** The end of the log, for what the person is told when the start failed. */
function tail(file: string): string {
  try {
    return readFileSync(file, "utf8").trim().slice(-300);
  } catch {
    return "";
  }
}

/**
 * Continue the ended session of the branch; its output goes to the log of the command. Resolves
 * once the start is known: `failed` when the command could not run or ended badly within a few
 * seconds (with the end of its log), `started` when it is still going — it goes on by itself —
 * and null when there is nothing to continue.
 */
export function startAgent(branch: string, stateDirOf: StateDirOf): Promise<AgentStart | null> {
  const cmd = resumeOf(branch, stateDirOf);
  if (!cmd) return Promise.resolve(null);
  return new Promise((resolve) => {
    const failed = (reason: string) => resolve({ state: "failed", reason });
    try {
      mkdirSync(dirname(cmd.log), { recursive: true });
      const out = openSync(cmd.log, "a");
      const child = spawn(cmd.command, cmd.args, {
        cwd: cmd.cwd,
        detached: true,
        stdio: ["ignore", out, out],
        env: { ...process.env, [HEADLESS_ENV]: "1" },
      });
      closeSync(out);
      const timer = setTimeout(() => resolve({ state: "started" }), WATCH_MS);
      child.on("error", (e) => {
        clearTimeout(timer);
        failed(e.message);
      });
      child.on("exit", (code) => {
        clearTimeout(timer);
        if (code === 0) resolve({ state: "started" });
        else failed(tail(cmd.log) || `${cmd.command} ended with code ${code}`);
      });
      child.unref();
    } catch (e) {
      failed((e as Error).message);
    }
  });
}
