// The agents Twinfork has an adapter for. The core (the CLI, the environment of a pair) asks this
// list and the AgentAdapter interface, and names no agent: a new agent is a new adapter file next
// to claude-code.ts and a line here.
import { claudeCodeAdapter } from "./claude-code.js";
import type { AgentAdapter } from "./types.js";

export const ADAPTERS: readonly AgentAdapter[] = [claudeCodeAdapter];

export function findAdapter(name: string | undefined): AgentAdapter | undefined {
  return ADAPTERS.find((a) => a.name === name);
}

/** The variable belongs to some agent's own session (see AgentAdapter.sessionEnv). */
export function isAgentSessionVar(name: string): boolean {
  return ADAPTERS.some((a) => a.sessionEnv.test(name));
}
