// The Claude Code adapter: the only place that knows the hook and status line protocols of
// Claude Code. Everything about the review itself is behind AdapterContext. These functions
// never throw: a hook that crashes would break the agent's session, so any failure is silence —
// the limit of live reviews included: it is the person's to lift, an agent's turn is never held for it.

import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { UPDATE } from "../text/update-words.js";
import { updateAvailable } from "../update/check.js";
import { packageVersion } from "../version.js";
import { openSessions, resumableSession } from "./claude-code-resume.js";
import {
  rememberTold,
  sessionFile,
  waitForFeedback,
  wakeStateOf,
  watching,
} from "./claude-code-watch.js";
import { statusLineText } from "./status-text.js";
import {
  type AdapterContext,
  type AdapterIo,
  type AgentAdapter,
  type ReviewLink,
  ReviewSnapshotError,
} from "./types.js";

const AGENT = "claude-code";

function parseObject(raw: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function str(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

/** What the hook remembers of a session: the tip it asked about, and the snapshot failure it has already said. */
interface Remembered {
  tip: string | null;
  failure: string | null;
}

async function remembered(file: string): Promise<Remembered> {
  try {
    const state = parseObject(await readFile(file, "utf8"));
    return { tip: str(state?.tip), failure: str(state?.failure) };
  } catch {
    return { tip: null, failure: null };
  }
}

/** Change some fields of a session's file and keep the rest; a null value removes the field. */
async function note(
  dir: string,
  file: string,
  patch: Record<string, string | number | null>,
): Promise<void> {
  await mkdir(dir, { recursive: true });
  let body: Record<string, unknown> = {};
  try {
    body = parseObject(await readFile(file, "utf8")) ?? {};
  } catch {
    // no file yet
  }
  for (const [key, value] of Object.entries(patch)) {
    if (value === null || value === "") delete body[key];
    else body[key] = value;
  }
  await writeFile(file, `${JSON.stringify(body)}\n`);
}

const remember = (dir: string, file: string, state: Remembered) =>
  note(dir, file, { tip: state.tip, failure: state.failure, limit: null });

/**
 * What continuing the session later needs (src/adapters/claude-code-resume.ts): where it worked,
 * on which branch, in which permission mode. Every Stop refreshes it; the session is alive again.
 */
const facts = (sessionId: string, cwd: string, branch: string, input: Record<string, unknown>) => ({
  id: sessionId,
  cwd,
  branch,
  mode: str(input.permission_mode),
  endedAt: null,
  at: Date.now(),
});

/**
 * A session of the Claude desktop app is opened by its link — the app knows it by the
 * host's id, not by Claude Code's own `session_id`. Its hooks run with both in the environment; a session in a terminal
 * (or one the keeper continued with `claude -p`) has no app to open, so no link.
 */
export function chatLinkOf(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const host = env.CLAUDE_CODE_HOST_SESSION_ID;
  if (env.CLAUDE_CODE_ENTRYPOINT !== "claude-desktop" || !host) return undefined;
  return /^local_[A-Za-z0-9-]+$/.test(host) ? `claude://claude.ai/epitaxy/${host}` : undefined;
}

/** The session as the keeper is told it: its id, this agent, and the link of its chat when it has one. */
const sessionOf = (id: string) => ({ id, agent: AGENT, chat: chatLinkOf() });

/** The command of the watcher the agent starts in the background (see claude-code-watch.ts). */
const watchCommand = (sessionId: string) =>
  `npx --no-install twinfork adapter claude-code wait-feedback ${sessionId}`;

/**
 * The agent knows, when it writes the code, how to reach an edit that shows only
 * after an action — the review asks it then, at each new commit, for a scenario of each (the format is the review block's,
 * src/adapters/agents-block.ts). Twinfork replays it in both versions; one that reaches no change is an item «no change».
 */
export const SCENARIO_ASK = [
  "If an edit of this commit shows only after an action (a dialog, a tab, a form step, typing) and `.twinfork/scenarios/`",
  'has no scenario that reaches it, first write one per such edit (`"source": "agent"`, the scenario format of the review',
  "block) and commit it: the review plays it by itself when it opens and stands on its last step — end it on the edit;",
  "a scenario that reaches no change is said as such.",
].join("\n");

/**
 * The person may take the next step in the chat, not only from the
 * review — a small edit, then another, all on this branch, each a new round of the same review. So the agent is no longer
 * told to wait for `feedback.md` alone, and after the first round of the session it is not sent to open the review again:
 * the window is open, the round tab shows the new change by itself.
 */
export const NEXT_WORD = [
  "Then tell the person in one line that the change is in the review, and stop: change no code on your own.",
  "Their next word comes from the review (comments arrive in .twinfork/feedback.md) or right here in the chat:",
  "a request in the chat is the next step on this same branch, and the review shows it as a new round.",
].join("\n");

function blockReason(
  link: ReviewLink,
  sessionId: string,
  watcherLive: boolean,
  shown: boolean,
): string {
  return [
    SCENARIO_ASK,
    ...(shown
      ? [
          `The review of ${link.branch} now shows this change as a new round: ${link.url}`,
          "It is open already; call preview_start with this URL again only if the person closed it.",
        ]
      : [
          `Branch ${link.branch} is ready for review: open ${link.url} in the built-in browser.`,
          "In the Claude desktop app this is the Browser pane: call preview_start with this URL.",
          "Elsewhere, just show the link to the person.",
          `Full portal: ${link.portal}`,
        ]),
    ...(watcherLive
      ? []
      : [
          `Run \`${watchCommand(sessionId)}\` as a background task (run_in_background) and do not wait for it:`,
          "when the person sends comments back from the review, it ends and wakes you.",
        ]),
    NEXT_WORD,
  ].join("\n");
}

/** The review is not up because the snapshot of uncommitted work failed: the reason as it is, and the two ways on. */
const snapshotReason = (why: string): string =>
  [
    "Twinfork's review is NOT up: the work you have not committed could not be put in it.",
    `Reason: ${why}`,
    "Do what the reason says (the review compares commits), then finish again.",
  ].join("\n");

/** The failure of the snapshot, said once per reason: a repeat with the same words lets the agent stop (no loop). */
async function sayFailure(
  ctx: AdapterContext,
  cwd: string,
  sessionId: string,
  why: string,
): Promise<string> {
  const dir = await ctx.stateDir(cwd, AGENT);
  const file = sessionFile(dir, sessionId, "json");
  if ((await remembered(file)).failure === why) return "";
  await note(dir, file, { failure: why });
  return JSON.stringify({ decision: "block", reason: snapshotReason(why) });
}

/**
 * The Stop hook. Once per new tip of the branch it makes the model tell the person where to
 * accept the work; otherwise it stays silent so it never gets in the way.
 */
export async function stopHook(stdin: string, ctx: AdapterContext): Promise<string> {
  try {
    const input = parseObject(stdin);
    if (!input || input.stop_hook_active === true) return "";
    // An agent the keeper continued by itself (portal/wake.ts) has no one to show a review window to.
    if (process.env.TWINFORK_HEADLESS) return "";
    const sessionId = str(input.session_id);
    const cwd = str(input.cwd);
    if (!sessionId || !cwd) return "";

    // A failure is silence, the full limit of live reviews (`ReviewLimitError`) too: the
    // README says the hook «stays silent» there; holding the agent's stop over a limit the person lifts was a block.
    // The one exception: the snapshot of uncommitted work not taken — without the work the review
    // would show something other than what the agent did, so the agent hears the reason, once.
    const link = await ctx.ensureReview(cwd, sessionOf(sessionId)).catch((e: unknown) => {
      if (e instanceof ReviewSnapshotError) return e;
      throw e;
    });
    if (link instanceof ReviewSnapshotError)
      return await sayFailure(ctx, cwd, sessionId, link.message);
    if (!link) return "";

    const dir = await ctx.stateDir(cwd, AGENT);
    const file = sessionFile(dir, sessionId, "json");
    await note(dir, file, facts(sessionId, cwd, link.branch, input));
    const was = await remembered(file);
    if (was.tip === link.tip) {
      if (was.failure) await note(dir, file, { failure: null });
      return "";
    }

    // A review that came up closes the failure: the same reason later is news again.
    await remember(dir, file, { tip: link.tip, failure: null });
    // The session showed the review at an earlier tip: the window is open, the new round is news, not a new window.
    const reason = blockReason(link, sessionId, watching(dir, sessionId), was.tip !== null);
    return JSON.stringify({ decision: "block", reason });
  } catch {
    return "";
  }
}

/** The status line: one line of review counters, empty when the branch has no review. */
export async function statusLine(stdin: string, ctx: AdapterContext): Promise<string> {
  try {
    const input = parseObject(stdin);
    if (!input) return "";
    const workspace = input.workspace;
    const fromWorkspace =
      typeof workspace === "object" && workspace !== null
        ? str((workspace as Record<string, unknown>).current_dir)
        : null;
    const cwd = fromWorkspace ?? str(input.cwd);
    if (!cwd) return "";
    const status = await ctx.status(cwd);
    return status ? statusLineText(status) : "";
  } catch {
    return "";
  }
}

/**
 * The SessionStart hook: in a repository reviewed in Twinfork the session gets the block for the
 * agent as its context — nobody pastes it into CLAUDE.md — and «Branches» shows the session on its
 * branch before any change. Elsewhere silence.
 */
export async function sessionStart(stdin: string, ctx: AdapterContext): Promise<string> {
  try {
    const input = parseObject(stdin);
    const cwd = str(input?.cwd);
    const guide = cwd ? await ctx.guide(cwd) : null;
    if (!cwd || !guide) return "";
    const sessionId = str(input?.session_id);
    if (sessionId) {
      await ctx.connect(cwd, sessionOf(sessionId)).catch(() => {});
      await endedAt(ctx, cwd, sessionId, null);
      await told(ctx, cwd, sessionId);
    }
    const context = [guide, await updateParagraph()].filter(Boolean).join("\n\n");
    return JSON.stringify({
      hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: context },
    });
  } catch {
    return "";
  }
}

/**
 * A newer Twinfork than this one, as a paragraph for the agent to put to the person; empty when there is none.
 * The hook reads the day's cache and never waits for the network (`updateAvailable` in the background).
 */
async function updateParagraph(): Promise<string> {
  try {
    const installed = packageVersion();
    const latest = await updateAvailable({ installed, background: true });
    return latest ? UPDATE.forAgent(installed, latest) : "";
  } catch {
    return "";
  }
}

/** Mark the session's file ended (or alive again) — only a session that has one, i.e. that was reviewed. */
async function endedAt(
  ctx: AdapterContext,
  cwd: string,
  sessionId: string,
  at: number | null,
): Promise<void> {
  try {
    const dir = await ctx.stateDir(cwd, AGENT);
    const file = sessionFile(dir, sessionId, "json");
    if (existsSync(file)) await note(dir, file, { endedAt: at, at: Date.now() });
  } catch {
    // the memory is a convenience; a hook never fails the session
  }
}

/** The comments there as the session starts are the ones it needs no waking for (`rememberTold`). */
async function told(ctx: AdapterContext, cwd: string, sessionId: string): Promise<void> {
  try {
    const dir = await ctx.stateDir(cwd, AGENT);
    await rememberTold(await ctx.root(cwd), dir, sessionId, !!process.env.TWINFORK_HEADLESS);
  } catch {
    // the memory is a convenience; a hook never fails the session
  }
}

/** The SessionEnd hook: the session leaves «Branches». Says nothing. */
export async function sessionEnd(stdin: string, ctx: AdapterContext): Promise<string> {
  try {
    const input = parseObject(stdin);
    const cwd = str(input?.cwd);
    const sessionId = str(input?.session_id);
    if (cwd && sessionId) {
      await ctx.disconnect(cwd, sessionId);
      await endedAt(ctx, cwd, sessionId, Date.now());
    }
  } catch {
    // a keeper gone or never started: nothing to forget
  }
  return "";
}

const EVENTS: Record<string, (stdin: string, ctx: AdapterContext) => Promise<string>> = {
  stop: stopHook,
  statusline: statusLine,
  "session-start": sessionStart,
  "session-end": sessionEnd,
};

/**
 * `twinfork adapter claude-code wait-feedback <session id>`: the agent runs it in the background
 * (no hook input here, the folder is the process's own); it ends when comments arrive.
 */
async function waitFeedback(
  sessionId: string | undefined,
  ctx: AdapterContext,
  io: AdapterIo,
): Promise<number> {
  if (!sessionId) {
    io.out("wait-feedback needs the session id: wait-feedback <session id>.\n");
    return 1;
  }
  const cwd = process.cwd();
  const dir = await ctx.stateDir(cwd, AGENT);
  io.out(`${await waitForFeedback(await ctx.root(cwd), dir, sessionId)}\n`);
  return 0;
}

/** `twinfork adapter claude-code <stop|statusline|session-start|session-end|wait-feedback>`: returns the exit code. */
export async function runClaudeCode(
  event: string,
  ctx: AdapterContext,
  io: AdapterIo,
  args: readonly string[] = [],
): Promise<number> {
  if (event === "wait-feedback") return await waitFeedback(args[0], ctx, io);
  const handler = Object.hasOwn(EVENTS, event) ? EVENTS[event] : undefined;
  if (!handler) {
    io.out(
      `Unknown event “${event}” of the claude-code adapter: expected stop, statusline, session-start, session-end or wait-feedback.\n`,
    );
    return 1;
  }
  let stdin = "";
  try {
    stdin = await io.stdin();
  } catch {
    // no input: the handlers answer with silence
  }
  const text = await handler(stdin, ctx);
  if (text) io.out(`${text}\n`);
  return 0;
}

/** A program on PATH, as a shell would find it. */
const onPath = (name: string, path = process.env.PATH ?? "") =>
  path.split(delimiter).some((dir) => dir && existsSync(join(dir, name)));

/**
 * Claude Code on this machine: the plugin installed (its record in `~/.claude/plugins`), and
 * `twinfork` where the plugin's hooks find it (`npx --no-install` — a global install or `npm link`).
 * Without either the agent never shows up in the portal, and nothing says why.
 */
export function checkClaudeCode(
  packageRoot: string,
  o: { path?: string; plugins?: string } = {},
): string[] {
  if (!onPath("claude", o.path)) return [];
  const record = o.plugins ?? join(homedir(), ".claude", "plugins", "installed_plugins.json");
  let installed = false;
  try {
    installed = readFileSync(record, "utf8").includes('"twinfork@');
  } catch {
    // no plugin installed at all
  }
  const lines: string[] = [];
  if (!installed) {
    lines.push(
      "Claude Code: the twinfork plugin is not installed — agents will not show up here. Run:",
      ...installLines(packageRoot).slice(1),
    );
  }
  if (!onPath("twinfork", o.path)) {
    lines.push(
      "Claude Code: the plugin's hooks call `npx --no-install twinfork`, and twinfork is not installed for them. Either way finds it:",
      `  npm install -g twinfork@${packageVersion()}   (from npm: the exact version, a pre-release is not picked by \`twinfork\` alone)`,
      `  npm link   (from a clone: run it in ${packageRoot.replace(/\/$/, "")} after \`npm ci && npm run build\`)`,
    );
  }
  if (!lines.length) {
    lines.push(
      "Claude Code: ready — an agent session in this repository shows on «Branches», its work after each turn.",
    );
  } else {
    lines.push(
      "Then start the agent's session anew: Claude Code reads plugins when a session starts.",
    );
  }
  return lines;
}

const installLines = (packageRoot: string) => [
  "Twinfork plugin for Claude Code — run:",
  `  claude plugin marketplace add ${packageRoot.replace(/\/$/, "")}`,
  "  claude plugin install twinfork@twinfork",
];

export const claudeCodeAdapter: AgentAdapter = {
  name: AGENT,
  // A session of Claude Code (CLAUDECODE=1, a messaging socket and its token, CLAUDE_CODE_*, …).
  sessionEnv: /^(CLAUDECODE$|CLAUDE_)/,
  chatScheme: "claude",
  run: runClaudeCode,
  wakeState: wakeStateOf,
  openSessions,
  resumable: resumableSession,
  install: installLines,
  check: (packageRoot) => checkClaudeCode(packageRoot),
};
