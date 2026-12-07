// «↩ Chat»: from the review back to the chat of the
// agent that works on the branch, to give it the next task. The adapter says the link of a session's chat
// (`AgentSession.chat`); the keeper opens it on this machine (`openUrl`). Not the page: the browser pane of the Claude
// desktop app does not follow a `claude://` link (checked 2026-11-20: neither a link nor `location.href` switched the
// session), and the keeper runs where the agent's app does — `open` from a shell switched it.

import { findAdapter } from "../adapters/registry.js";
import type { AgentSession } from "../adapters/types.js";

/**
 * The link a session brought, if it is of the scheme its own adapter names (`AgentAdapter.chatScheme`); anything else —
 * none. An allowlist, not a denylist: the keeper hands the link to the system's opener, so a scheme nobody declared
 * (`javascript:`, `file:`, a web page) never gets there.
 */
export function appLink(agent: string, raw: unknown): string | undefined {
  const scheme = findAdapter(agent)?.chatScheme;
  if (!scheme || typeof raw !== "string" || raw.length > 2048) return undefined;
  return raw.startsWith(`${scheme}://`) && /^\S+$/.test(raw) ? raw : undefined;
}

/** The chat to go back to: of the session on the branch the keeper heard last, among those that have one. */
export function chatOf(sessions: Iterable<AgentSession>, branch: string): string | null {
  let last: AgentSession | null = null;
  for (const s of sessions) {
    if (s.branch === branch && s.chat && (!last || s.seenAt > last.seenAt)) last = s;
  }
  return last?.chat ?? null;
}
