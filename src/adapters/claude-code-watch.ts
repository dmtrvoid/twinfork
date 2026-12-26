// The watcher of Claude Code's adapter: a short background task of the agent's session that
// ends when the person sends comments back or merges the branch. Claude Code wakes an idle session when a background
// task ends, so one click in the portal reaches the agent without the session ever being blocked
// (the session stays the person's, Twinfork only adds to it). While it
// waits it leaves a heartbeat file; the portal reads it to say who will pick the comments up. It leaves with the process of
// its session: a background task outlives a session that exits, and there is nobody left to wake.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleepFor } from "node:timers/promises";
import { writeAtomic } from "../fs-atomic.js";
import { alive } from "../lockfile.js";
import { FEEDBACK_PATH } from "../twinfork-files.js";
import type { FollowedProcess } from "./session-process.js";
import type { WakeState } from "./types.js";

const BEAT_MS = 5_000;
const POLL_MS = 1_000;
/** A heartbeat older than this is a watcher that died without saying so. */
export const FRESH_MS = 20_000;
/** The longest a watcher waits; a review may sleep overnight, a process must not stay for ever. */
const LIMIT_MS = 6 * 60 * 60 * 1000;

/** A file of a session in the adapter's folder: a session id becomes a file name, it keeps to harmless characters. */
export const sessionFile = (
  dir: string,
  sessionId: string,
  kind: "json" | "watch.json" | "told" | "merged" | "resume.log",
): string => join(dir, `${sessionId.replace(/[^A-Za-z0-9_-]/g, "_")}.${kind}`);

/** The heartbeat of the watcher of a session. */
export const watchFile = (dir: string, sessionId: string): string =>
  sessionFile(dir, sessionId, "watch.json");

/** Which comments the session has been told of: a file of its own — the hooks write theirs while the watcher runs. */
const toldFile = (dir: string, sessionId: string): string => sessionFile(dir, sessionId, "told");

/** Is a watcher of this session waiting right now: a fresh heartbeat of a living process, its session not known to be gone. */
export function watching(
  dir: string,
  sessionId: string,
  now = Date.now(),
  isAlive: (pid: number) => boolean = alive,
): boolean {
  try {
    const beat: unknown = JSON.parse(readFileSync(watchFile(dir, sessionId), "utf8"));
    if (typeof beat !== "object" || beat === null) return false;
    const { pid, at, host } = beat as { pid?: unknown; at?: unknown; host?: unknown };
    if (typeof host === "number" && !isAlive(host)) return false;
    return (
      typeof pid === "number" && typeof at === "number" && now - at <= FRESH_MS && isAlive(pid)
    );
  } catch {
    return false;
  }
}

/** What the portal tells the person before the click: someone waits, or nobody does. */
export function wakeStateOf(dir: string, sessionId: string, now?: number): WakeState {
  return watching(dir, sessionId, now) ? "waiting" : "none";
}

const textOf = (file: string): Promise<string | null> => readFile(file, "utf8").catch(() => null);

/** The comments in the branch's folder now, as `told` remembers them; "" — none. */
async function feedbackNow(root: string): Promise<string> {
  const text = await textOf(join(root, FEEDBACK_PATH));
  return text === null ? "" : createHash("sha1").update(text).digest("hex");
}

/**
 * The comments that are there as the session starts are not news to it, what comes later is — also what comes while no
 * watcher runs (the agent at work, the watcher not started yet or ended by its limit). A session that goes on keeps what
 * it remembers. `all` — it was started for the comments that are there (src/portal/wake.ts).
 */
export async function rememberTold(
  root: string,
  dir: string,
  sessionId: string,
  all = false,
): Promise<void> {
  const file = toldFile(dir, sessionId);
  if (!all && (await textOf(file)) !== null) return;
  writeAtomic(file, await feedbackNow(root));
}

export interface WatchOptions {
  beatMs?: number;
  pollMs?: number;
  limitMs?: number;
  pid?: number;
  /** The process of the session: the watcher goes when it does. None — not known, the watcher stays to its limit. */
  host?: FollowedProcess;
  /** The words on a merge of the session's branch it has not heard of (claude-code-merged.ts); `early` — it came first. */
  merged?: (early: boolean) => Promise<string | null>;
}

/**
 * Wait until `.twinfork/feedback.md` of `root` — the folder the branch is checked out in, whatever folder of it the agent
 * works in — holds comments the session has not been told of, then say what to do: at once when they came before the
 * watcher did. A merge of the branch ends it the same way; comments go first, the merge stays news. Every beat leaves the heartbeat; it goes when the watcher ends.
 * Empty — the session is gone, nobody is left to tell: comments and merges there stay untold, the next session hears them.
 */
export async function waitForFeedback(
  root: string,
  dir: string,
  sessionId: string,
  o: WatchOptions = {},
): Promise<string> {
  const { beatMs = BEAT_MS, pollMs = POLL_MS, limitMs = LIMIT_MS, pid = process.pid, host } = o;
  const file = watchFile(dir, sessionId);
  await rememberTold(root, dir, sessionId);
  const told = await textOf(toldFile(dir, sessionId));
  const deadline = Date.now() + limitMs;
  let beatAt = 0;
  let early = true;
  try {
    for (;;) {
      if (host && !host.alive()) return "";
      const current = await feedbackNow(root);
      if (current !== "" && current !== told) {
        await rememberTold(root, dir, sessionId, true);
        return early ? cameBefore(root) : cameNow(root);
      }
      const merged = await o.merged?.(early);
      if (merged) return merged;
      early = false;
      const now = Date.now();
      if (now >= deadline) {
        return "No comments came in time. Do nothing: this watcher just ended.";
      }
      if (now - beatAt >= beatMs) {
        await writeFile(file, `${JSON.stringify({ pid, at: now, host: host?.pid })}\n`);
        beatAt = now;
      }
      await sleepFor(pollMs);
    }
  } finally {
    await rm(file, { force: true });
  }
}

const cameNow = (root: string) =>
  `The person sent comments back: they are in ${join(root, FEEDBACK_PATH)}. Work through them now (/twinfork-feedback), then stop.`;

/** They may be the ones the agent was handed by hand (`/twinfork-feedback` typed while nobody listened): only it knows. */
const cameBefore = (root: string) =>
  [
    `The person sent comments back while nothing was waiting for them: they are in ${join(root, FEEDBACK_PATH)}.`,
    "Work through them now (/twinfork-feedback), then stop.",
    "If you have worked through exactly these already, change nothing: run this command again as a background task, so the next comments wake you.",
  ].join("\n");
