// The agents Twinfork has an adapter for. The core (the CLI, the environment of a pair) asks this
// list and the AgentAdapter interface, and names no agent: a new agent is a new adapter file next
// to claude-code.ts and a line here.
import { adapterStateDir } from "../state.js";
import { claudeCodeAdapter } from "./claude-code.js";
import type { AgentAdapter } from "./types.js";

export const ADAPTERS: readonly AgentAdapter[] = [claudeCodeAdapter];

export function findAdapter(name: string | undefined): AgentAdapter | undefined {
  return ADAPTERS.find((a) => a.name === name);
}

/** The agent's session whose shell runs this command (`AgentAdapter.shellSession`); null — a person's, or an agent not known. */
export function shellSession(env: NodeJS.ProcessEnv = process.env): string | null {
  for (const a of ADAPTERS) {
    const id = a.shellSession?.(env);
    if (id) return id;
  }
  return null;
}

/**
 * The command that runs now is the agent's answer to a person who asked for the review of `branch` in its chat
 * (`AgentAdapter.asked`): that chat's hooks may follow it. A command of a person's own terminal belongs to no chat.
 */
export async function askedInChat(
  mainRoot: string,
  branch: string,
  root: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  for (const a of ADAPTERS) {
    const id = a.shellSession?.(env);
    if (!id) continue;
    return await a.asked?.(adapterStateDir(mainRoot, a.name), id, branch, root);
  }
}

/** The variable belongs to some agent's own session (see AgentAdapter.sessionEnv). */
export function isAgentSessionVar(name: string): boolean {
  return ADAPTERS.some((a) => a.sessionEnv.test(name));
}

/**
 * «How to connect an agent» of a review no agent works on: what this machine lacks for that; nothing lacks — how to get a
 * session onto `branch`; no known agent here at all — how to install one's plugin.
 */
export function connectLines(
  packageRoot: string,
  branch: string,
  adapters: readonly AgentAdapter[] = ADAPTERS,
): string[] {
  const here = adapters.map((a) => ({ a, check: a.check?.(packageRoot) }));
  const ready = here.flatMap(({ a, check }) => (check?.ready ? (a.connect?.(branch) ?? []) : []));
  if (ready.length) return ready;
  const lacks = here.flatMap(({ check }) => (check?.ready ? [] : (check?.lines ?? [])));
  return lacks.length ? lacks : adapters.flatMap((a) => a.install?.(packageRoot) ?? []);
}
