// The Claude Code adapter: the only place that knows the hook and status line protocols of
// Claude Code. Everything about the review itself is behind AdapterContext. These functions
// never throw: a hook that crashes would break the agent's session, so any failure is silence —
// the limit of live reviews included: it is the person's to lift, an agent's turn is never held for it.

import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { signInLines } from "../text/sign-in-words.js";
import { UPDATE } from "../text/update-words.js";
import { updateAvailable } from "../update/check.js";
import { packageVersion } from "../version.js";
import { OPEN_COMMAND_FILE } from "./agents-block.js";
import { mergeToTell } from "./claude-code-merged.js";
import { openSessions, resumableSession } from "./claude-code-resume.js";
import {
  rememberTold,
  sessionFile,
  waitForFeedback,
  wakeStateOf,
  watching,
} from "./claude-code-watch.js";
import { followProcess, sessionProcess } from "./session-process.js";
import { statusLineText } from "./status-text.js";
import {
  type AdapterContext,
  type AdapterIo,
  type AgentAdapter,
  type AgentCheck,
  type ReviewLink,
  ReviewSnapshotError,
  type TurnState,
  type WorkOnMain,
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

/** What the hook remembers of a session. */
interface Remembered {
  /** The tip it asked about. */
  tip: string | null;
  /** The snapshot failure it has already said. */
  failure: string | null;
  /** The work not committed on main as the session started: not the session's (`WorkOnMain.work`). */
  mainBefore: string | null;
  /** The work on main it has already told the agent to move. */
  mainSaid: string | null;
}

async function remembered(file: string): Promise<Remembered> {
  try {
    const state = parseObject(await readFile(file, "utf8"));
    return {
      tip: str(state?.tip),
      failure: str(state?.failure),
      mainBefore: str(state?.mainBefore),
      mainSaid: str(state?.mainSaid),
    };
  } catch {
    return { tip: null, failure: null, mainBefore: null, mainSaid: null };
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

/** The usual notice was said at `tip`: whatever was held against the session before it is closed. */
const remember = (dir: string, file: string, tip: string) =>
  note(dir, file, { tip, failure: null, mainSaid: null, limit: null });

/** Was the session's last word from this hook «put it right and finish again» — a snapshot not taken, or work on main? */
async function toldToFinishAgain(ctx: AdapterContext, cwd: string, sessionId: string) {
  const dir = await ctx.stateDir(cwd, AGENT);
  const was = await remembered(sessionFile(dir, sessionId, "json"));
  return was.failure !== null || was.mainSaid !== null;
}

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

/** What tells the watcher from any other command of the session. */
const WATCH = "adapter claude-code wait-feedback";

/** The command of the watcher the agent starts in the background (see claude-code-watch.ts). */
const watchCommand = (sessionId: string) => `npx --no-install twinfork ${WATCH} ${sessionId}`;

/**
 * The agent knows, when it writes the code, how to reach an edit that shows only
 * after an action — the review asks it then, at each new commit, for a scenario of each (the format is the review block's,
 * src/adapters/agents-block.ts). Twinfork replays it in both versions; one that reaches no change is an item «no change».
 */
export const SCENARIO_ASK = [
  "If an edit of this commit shows only after an action (a dialog, a tab, a form step, typing) and `.twinfork/scenarios/`",
  'has no scenario that reaches it, first write one per such edit (`"source": "agent"`, the scenario format of the review',
  "block) and commit it: the review plays it in both versions and stands on its last step — end it on the edit. It plays by",
  "itself on opening only while the branch is not shown by reasons (there from “Play all”); a scenario that reaches no change",
  "is said as such.",
].join("\n");

/**
 * The agent knows why it changed each line and has the app at hand: at each new commit the review asks it to tell the
 * branch as reasons, each with the steps it walked to it (src/reasons/agent.ts; the format is the review block's).
 */
export const REASONS_ASK = [
  "Then bring `.twinfork/reasons.json` up to this commit (the format of the review block): every changed line in a reason,",
  "each reason with the steps you walked to it in the running app, a new feature or a block replaced by another as one reason with parts;",
  "and in its `decisions` what you settled without the person: numbers, limits, defaults, an order, what is gone;",
  "check it with `npx --no-install twinfork replay --reasons`",
  "and fix what it reports, then commit it. Twinfork shows the branch by these reasons.",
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

/** A session's first notice: where the review is, and that the person sees it before the agent goes on. */
export const OPEN_FIRST = (link: Pick<ReviewLink, "branch" | "url">): string[] => [
  `The review of ${link.branch} is getting ready: ${link.url}`,
  "Open it for the person now, before anything below, unless they have it open already: in the Claude desktop app call",
  "preview_start with this URL (the Browser pane); elsewhere show them the link in one line. The page shows what is being",
  "prepared, and how to open the review once it is ready: do not wait for the person, go on.",
];

function blockReason(
  link: ReviewLink,
  sessionId: string,
  watcherLive: boolean,
  window: "new" | "shown" | "headless",
): string {
  return [
    // Before the window: a person sent to it now would see two sign-in pages.
    ...signInLines(link.signIn, OPEN_COMMAND_FILE),
    // The window first: the review's start is taken, and the page shows the person what is being prepared while the agent writes
    // the rest — they waited minutes with nothing on screen, and the check of the reasons had no screen to play on.
    ...(window === "new" ? OPEN_FIRST(link) : []),
    SCENARIO_ASK,
    // The reasons mode off (`reasons: off`): the agent is not asked for `.twinfork/reasons.json`.
    ...(link.reasons ? [REASONS_ASK] : []),
    ...(window === "shown"
      ? [
          `The review of ${link.branch} now shows this change as a new round: ${link.url}`,
          "It is open already; call preview_start with this URL again only if the person closed it.",
        ]
      : []),
    // The keeper continues a headless session itself: a watcher would only keep it from ending.
    ...(watcherLive || window === "headless"
      ? []
      : [
          `Run \`${watchCommand(sessionId)}\` as a background task (run_in_background) and do not wait for it:`,
          "when the person sends comments back from the review or merges the branch, it ends and wakes you: do what it says.",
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
 * The agent worked on the main branch: how to move the work to one of its own. The finish that follows is looked at
 * again (`toldToFinishAgain`), and the review comes up with its usual notice. The hook cannot tell whose an edit made
 * during the session is — the agent can, so the last line is its way out.
 */
const mainReason = (main: string): string =>
  [
    `The uncommitted work in this folder is on ${main}. Twinfork reviews a branch against ${main}, so this work is in no review.`,
    "Move it to a branch: `git switch -c <short-name-of-the-work>`. The uncommitted work moves with the folder, nothing is lost.",
    "Then finish again: Twinfork brings the review of this work up and says what it needs from you.",
    `If these changes are not yours, or the person asked for them to stay on ${main}, leave them as they are and stop.`,
  ].join("\n");

/**
 * The work this session left on main, said once per state of it. What was there as the session started is not its work;
 * a session with nothing remembered speaks of any: it started before the plugin was there, or on a clean folder.
 */
async function sayOnMain(
  ctx: AdapterContext,
  cwd: string,
  sessionId: string,
  { main, work }: WorkOnMain,
): Promise<string> {
  const dir = await ctx.stateDir(cwd, AGENT);
  const file = sessionFile(dir, sessionId, "json");
  const was = await remembered(file);
  if (work === was.mainBefore || work === was.mainSaid) return "";
  await note(dir, file, { mainSaid: work });
  return JSON.stringify({ decision: "block", reason: mainReason(main) });
}

/**
 * Is `tip` the code the session was already asked about? The commit it makes because it was asked (reasons, scenarios,
 * answers: only `.twinfork/`) is not another one. A commit git cannot read is.
 */
async function askedAbout(ctx: AdapterContext, cwd: string, was: string, tip: string) {
  // The usual stop: no commit since. The repository is not asked.
  return was === tip || !(await ctx.codeMoved(cwd, was, tip).catch(() => true));
}

/** The session of a hook's input and its turn, told to the keeper; nothing here fails the session. */
async function sayTurn(stdin: string, ctx: AdapterContext, state: TurnState): Promise<void> {
  const input = parseObject(stdin);
  const cwd = str(input?.cwd);
  const sessionId = str(input?.session_id);
  const waits = state === "ended" && hasWorkOfItsOwn(input);
  if (cwd && sessionId) await ctx.turn(cwd, sessionOf(sessionId), state, waits).catch(() => {});
}

/**
 * Something of the session still goes in the background as it stops, and wakes it: a subagent, a command, a scheduled prompt.
 * Not Twinfork's own watcher, which waits for the person. A version of Claude Code that does not list them says nothing of it.
 */
function hasWorkOfItsOwn(input: Record<string, unknown> | null): boolean {
  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
  const watcher = (task: unknown) =>
    typeof task === "object" &&
    task !== null &&
    "command" in task &&
    String(task.command).includes(WATCH);
  return (
    list(input?.background_tasks).some((task) => !watcher(task)) ||
    list(input?.session_crons).length > 0
  );
}

/**
 * The UserPromptSubmit hook: a turn begins. It runs in the background (`async` in hooks.json) at every prompt of every
 * repository, and says nothing: what it printed would go to the model with the prompt.
 */
export async function promptHook(stdin: string, ctx: AdapterContext): Promise<string> {
  await sayTurn(stdin, ctx, "began");
  return "";
}

/** The Stop hook: its word to the agent, if any. With one the agent goes on; only without is the turn over. */
export async function stopHook(stdin: string, ctx: AdapterContext): Promise<string> {
  const said = await stopWord(stdin, ctx);
  await sayTurn(stdin, ctx, said ? "goes-on" : "ended");
  return said;
}

/**
 * Once per new code of the branch it makes the model tell the person where to
 * accept the work; otherwise it stays silent so it never gets in the way.
 */
async function stopWord(stdin: string, ctx: AdapterContext): Promise<string> {
  try {
    const input = parseObject(stdin);
    if (!input) return "";
    const sessionId = str(input.session_id);
    const cwd = str(input.cwd);
    if (!sessionId || !cwd) return "";
    // The stop that follows a block arrives with `stop_hook_active`. After the usual notice it is the end of the turn:
    // silence, the review is not asked. After a block that told the agent to put the state right and finish again (the
    // snapshot not taken, work on main) it is the finish that was asked for, and the hook looks again. No loop: on such a
    // finish work on main is not said again, a snapshot's failure is said once per reason, the notice once per tip.
    if (input.stop_hook_active === true && !(await toldToFinishAgain(ctx, cwd, sessionId)))
      return "";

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
    // Told once a turn: an agent that edits on and stays on main is not stopped a second time over its newer work.
    if ("work" in link)
      return input.stop_hook_active === true ? "" : await sayOnMain(ctx, cwd, sessionId, link);

    const dir = await ctx.stateDir(cwd, AGENT);
    const file = sessionFile(dir, sessionId, "json");
    await note(dir, file, facts(sessionId, cwd, link.branch, input));
    const was = await remembered(file);
    if (was.tip !== null && (await askedAbout(ctx, cwd, was.tip, link.tip))) {
      if (was.failure || was.mainSaid) await note(dir, file, { failure: null, mainSaid: null });
      return "";
    }

    // A review that came up closes the failure and the work on main: the same later is news again.
    await remember(dir, file, link.tip);
    // An agent the keeper continued by itself (portal/wake.ts) has no one to show a review window to. Otherwise a session
    // that showed the review at an earlier tip has its window open: the new round is news, not a new window.
    const window = process.env.TWINFORK_HEADLESS ? "headless" : was.tip === null ? "new" : "shown";
    const reason = blockReason(link, sessionId, watching(dir, sessionId), window);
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
    let merged = "";
    if (sessionId) {
      await ctx.connect(cwd, sessionOf(sessionId)).catch(() => {});
      await endedAt(ctx, cwd, sessionId, null);
      await told(ctx, cwd, sessionId);
      merged = await mergedMeanwhile(ctx, cwd, sessionId);
      if (NEW_SESSION.has(input?.source)) await rememberMain(ctx, cwd, sessionId);
    }
    const context = [guide, merged, await updateParagraph()].filter(Boolean).join("\n\n");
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
    await markEnded(await ctx.stateDir(cwd, AGENT), sessionId, at);
  } catch {
    // the memory is a convenience; a hook never fails the session
  }
}

async function markEnded(dir: string, sessionId: string, at: number | null): Promise<void> {
  const file = sessionFile(dir, sessionId, "json");
  if (existsSync(file)) await note(dir, file, { endedAt: at, at: Date.now() });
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

/** The branch of the session was merged while no watcher of it was there: the words for its context, once; empty — nothing new. */
async function mergedMeanwhile(
  ctx: AdapterContext,
  cwd: string,
  sessionId: string,
): Promise<string> {
  try {
    const dir = await ctx.stateDir(cwd, AGENT);
    return (await mergeToTell(await ctx.merges(cwd), dir, sessionId, "started")) ?? "";
  } catch {
    return ""; // the memory is a convenience; a hook never fails the session
  }
}

/**
 * The `source` of a SessionStart with no work of the session behind it. After the others (`resume`, `compact`, `fork`)
 * what is not committed may be the session's own, and must not be taken for the person's.
 */
const NEW_SESSION: ReadonlySet<unknown> = new Set(["startup", "clear"]);

/** The work not committed on main before the session's first edit: the Stop hook does not take it for the session's. */
async function rememberMain(ctx: AdapterContext, cwd: string, sessionId: string): Promise<void> {
  try {
    const before = await ctx.workOnMain(cwd);
    if (!before) return;
    const dir = await ctx.stateDir(cwd, AGENT);
    await note(dir, sessionFile(dir, sessionId, "json"), { mainBefore: before.work });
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
    if (cwd && sessionId) await ended(ctx, cwd, sessionId);
  } catch {
    // a keeper gone or never started: nothing to forget
  }
  return "";
}

/** The session is over: the keeper forgets it and its file says when, so that one that can be continued is offered to be. */
async function ended(ctx: AdapterContext, cwd: string, sessionId: string): Promise<void> {
  await ctx.disconnect(cwd, sessionId);
  await endedAt(ctx, cwd, sessionId, Date.now());
}

const EVENTS: Record<string, (stdin: string, ctx: AdapterContext) => Promise<string>> = {
  prompt: promptHook,
  stop: stopHook,
  statusline: statusLine,
  "session-start": sessionStart,
  "session-end": sessionEnd,
};

/** The exit code of a watcher whose session is gone: it ended for no news. */
const SESSION_GONE = 3;

/**
 * `twinfork adapter claude-code wait-feedback <session id>`: the agent runs it in the background
 * (no hook input here, the folder is the process's own); it ends when comments arrive or the branch is merged,
 * and without a word when the session itself is gone.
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
  const host = sessionProcess();
  const cwd = process.cwd();
  const dir = await ctx.stateDir(cwd, AGENT);
  const merges = await ctx.merges(cwd);
  const said = await waitForFeedback(await ctx.root(cwd), dir, sessionId, {
    ...(host === null ? {} : { host: followProcess(host) }),
    merged: (early) => mergeToTell(merges, dir, sessionId, early ? "late" : "waiting"),
  });
  if (!said) {
    // A session that was killed ran no SessionEnd hook: its watcher says the same in its place.
    await ended(ctx, cwd, sessionId).catch(() => {});
    return SESSION_GONE;
  }
  io.out(`${said}\n`);
  return 0;
}

/** `twinfork adapter claude-code <prompt|stop|statusline|session-start|session-end|wait-feedback>`: returns the exit code. */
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
      `Unknown event “${event}” of the claude-code adapter: expected prompt, stop, statusline, session-start, session-end or wait-feedback.\n`,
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

/** The plugin's record in `~/.claude/plugins`; no file — no plugin installed at all. */
function pluginInstalled(
  record = join(homedir(), ".claude", "plugins", "installed_plugins.json"),
): boolean {
  try {
    return readFileSync(record, "utf8").includes('"twinfork@');
  } catch {
    return false;
  }
}

/**
 * Claude Code on this machine: the plugin installed (its record in `~/.claude/plugins`), and
 * `twinfork` where the plugin's hooks find it (`npx --no-install` — a global install or `npm link`).
 * Without either the agent never shows up in the portal, and nothing says why.
 */
export function checkClaudeCode(
  packageRoot: string,
  o: { path?: string; plugins?: string } = {},
): AgentCheck {
  if (!onPath("claude", o.path)) return { ready: false, lines: [] };
  const installed = pluginInstalled(o.plugins);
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
    return {
      ready: true,
      lines: [
        "Claude Code: ready — an agent session in this repository shows on «Branches», its work after each turn.",
      ],
    };
  }
  lines.push(
    "Then start the agent's session anew: Claude Code reads plugins when a session starts.",
  );
  return { ready: false, lines };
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
  // Not by `CLAUDECODE`: an editor's extension sets it in the person's own terminals too.
  shellSession: (env) => env.CLAUDE_CODE_SESSION_ID || null,
  chatScheme: "claude",
  run: runClaudeCode,
  wakeState: wakeStateOf,
  openSessions,
  sessionGone: (dir, id, at) => void markEnded(dir, id, at).catch(() => {}),
  resumable: resumableSession,
  install: installLines,
  uninstall: () => (pluginInstalled() ? ["claude plugin uninstall twinfork@twinfork"] : []),
  check: (packageRoot) => checkClaudeCode(packageRoot),
  connect: (branch) => [
    `Claude Code has the twinfork plugin, but no session of it works on ${branch}.`,
    "Start one in the folder where that branch is checked out: it shows up here by itself.",
  ],
};
