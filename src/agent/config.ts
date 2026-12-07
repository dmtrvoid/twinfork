// The agent's config as the proxy put it: JSON in the `data-twinfork-config` attribute of
// the agent's own <script> tag, read while that script runs. Not a global and not an inline script:
// a page's `script-src 'self'` stops the second and lets the first through. The test user's
// password is not in it (AGENT_LOGIN_PATH).
import { AGENT_CONFIG_ATTRIBUTE, type AgentConfig } from "../compare/protocol.js";

/** The config on `script` (the currently executing tag); null — none, or not JSON. */
export function readConfig(script: Element | null): AgentConfig | null {
  const raw = script?.getAttribute(AGENT_CONFIG_ATTRIBUTE);
  if (!raw) return null;
  try {
    const cfg: unknown = JSON.parse(raw);
    return cfg && typeof cfg === "object" ? (cfg as AgentConfig) : null;
  } catch {
    return null;
  }
}
