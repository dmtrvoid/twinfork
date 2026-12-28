// The Claude Code adapter: the only place that knows the hook and status line protocols of
// Claude Code. Everything about the review itself is behind AdapterContext. These functions
// never throw: a hook that crashes would break the agent's session, so any failure is silence —
// the limit of live reviews included: it is the person's to lift, an agent's turn is never held for it.

import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import type { FolderState } from "../chat-work.js";
import { offer } from "../text/offer-words.js";
import { signInLines } from "../text/sign-in-words.js";
import { UPDATE } from "../text/update-words.js";
import { updateAvailable } from "../update/check.js";
import { packageVersion } from "../version.js";
import { OPEN_COMMAND_FILE } from "./agents-block.js";
import { knownOf, mergeToTell } from "./claude-code-merged.js";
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
  /** The tip it has already said the parts with no way at. */
  unled: string | null;
  /** The branches whose review the person asked for in this chat: on any other the hooks do nothing. */
  asked: string[];
  /** The one question about Twinfork was put to this chat: before it asked, or since its last review was over. */
  offered: boolean;
  /** The review asked for here is over, and seen so by a hook: `start` and `offered` count from then. */
  over: boolean;
  /** The folder as the chat began: what it changed is told from here. */
  start: FolderState | null;
}

async function remembered(file: string): Promise<Remembered> {
  try {
    const state = parseObject(await readFile(file, "utf8"));
    return {
      tip: str(state?.tip),
      failure: str(state?.failure),
      unled: str(state?.unled),
      asked: Array.isArray(state?.asked) ? state.asked.map(String) : [],
      offered: state?.offered === true,
      over: state?.over === true,
      start: (state?.start as FolderState | undefined) ?? null,
    };
  } catch {
    return {
      tip: null,
      failure: null,
      unled: null,
      asked: [],
      offered: false,
      over: false,
      start: null,
    };
  }
}

/** Change some fields of a session's file and keep the rest; a null value removes the field. */
async function note(dir: string, file: string, patch: Record<string, unknown>): Promise<void> {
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
  note(dir, file, { tip, failure: null });

/** A session the keeper continued by itself (portal/wake.ts) works on the comments of a review: that is what it is for. */
const continued = () => !!process.env.TWINFORK_HEADLESS;

/** The person asked for a review in this chat, of whatever branch: Twinfork is no news to it. */
const knowsReview = (was: Remembered) => continued() || was.asked.length > 0;

/** The person asked for the review of the branch the folder is on, in this very chat. Another chat's review is not this one's. */
const isAsked = (was: Remembered, branch: string | null) =>
  continued() || (branch !== null && was.asked.includes(branch));

/** `AgentAdapter.asked`: the command the agent ran at the person's word says so; the hooks only read it. */
async function rememberAsked(dir: string, sessionId: string, branch: string, root: string) {
  try {
    const file = sessionFile(dir, sessionId, "json");
    const { asked } = await remembered(file);
    // The comments and the merges there now are not news to its watcher, what comes later is.
    await rememberTold(root, dir, sessionId);
    await knownOf(dir, sessionId);
    if (!asked.includes(branch)) await note(dir, file, { asked: [...asked, branch] });
  } catch {
    // the memory is a convenience; the command it came with goes on
  }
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
  "each reason with the steps you walked to it in the running app (its `cannot` only when no step can show it), a new feature or a block replaced by another as one reason with parts;",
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
  "a request in the chat is the next step on this same branch, and the review offers it to the person as a newer version.",
].join("\n");

/** A session's first notice: where the review is, and that the person sees it before the agent goes on. */
export const OPEN_FIRST = (link: Pick<ReviewLink, "branch" | "url">): string[] => [
  `The review of ${link.branch} is getting ready: ${link.url}`,
  "Open it for the person now, before anything below, unless they have it open already: in the Claude desktop app call",
  "preview_start with this URL (the Browser pane); elsewhere show them the link in one line. The page shows what is being",
  "prepared, and how to open the review once it is ready: do not wait for the person, go on.",
];

/** The review was not moved to this code: the way to check the reasons there, and what the person sees. */
const notMoved = (reasons: boolean): string[] => [
  "The review still shows the version the person was looking at; a line over the pages offers them this one, and they move to",
  "it with “Show latest”.",
  ...(reasons
    ? [
        "Before you play your reasons in it, bring it to this code yourself, once a turn: `npx --no-install twinfork review --reasons-follow`.",
      ]
    : []),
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
    ...(link.waiting ? notMoved(link.reasons) : []),
    ...(window === "shown"
      ? [
          link.waiting
            ? `The review of ${link.branch}: ${link.url}`
            : `The review of ${link.branch} now shows this change as a new round: ${link.url}`,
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
 * No review goes on in this chat — none was asked for, or the one asked for is over: nothing is started, and it may be asked once — after a turn that changed what a
 * screen shows. Not while the agent's own work still goes on, nor where nobody sits at the chat (`claude -p`, the SDK).
 */
async function offerOnce(
  ctx: AdapterContext,
  cwd: string,
  file: string,
  was: Remembered,
  input: Record<string, unknown>,
): Promise<string> {
  if (was.offered || hasWorkOfItsOwn(input)) return "";
  if (process.env.CLAUDE_CODE_ENTRYPOINT?.startsWith("sdk")) return "";
  const dir = dirname(file);
  // A session older than the plugin: what it changed before is not known, so it is counted from now.
  if (!was.start) {
    await note(dir, file, { start: await ctx.folder(cwd) });
    return "";
  }
  const showable = await ctx.showable(cwd, was.start);
  if (!showable.files.length) {
    // Looked at once: the next turn is counted from here.
    await note(dir, file, { start: showable.now });
    return "";
  }
  await note(dir, file, { offered: true });
  return JSON.stringify({
    decision: "block",
    reason: offer({ ...showable, again: was.asked.length > 0 }),
  });
}

/**
 * The review this chat asked for is over — merged, stopped, removed: nothing of it goes on by itself. New work may be asked
 * about once more (`offerOnce`), counted from the first hook that finds it over: a prompt, else the stop of the turn it ended in.
 */
async function reviewOver(
  ctx: AdapterContext,
  cwd: string,
  file: string,
  was: Remembered,
): Promise<boolean> {
  if (continued() || !was.asked.length || (await ctx.reviewOpen(cwd, was.asked))) return false;
  // `tip` goes too: the next review is told with its window and its rules, as a first one is.
  if (!was.over) {
    const from = { over: true, offered: false, start: await ctx.folder(cwd), tip: null };
    await note(dirname(file), file, from);
  }
  return true;
}

/**
 * Is `tip` the code the session was already asked about? The commit it makes because it was asked (reasons, scenarios,
 * answers: only `.twinfork/`) is not another one. A commit git cannot read is.
 */
async function askedAbout(ctx: AdapterContext, cwd: string, was: string, tip: string) {
  // The usual stop: no commit since. The repository is not asked.
  return was === tip || !(await ctx.codeMoved(cwd, was, tip).catch(() => true));
}

/** The session of a hook's input and its turn, told to the keeper when the chat asked for a review; nothing here fails the session. */
async function sayTurn(stdin: string, ctx: AdapterContext, state: TurnState): Promise<void> {
  const input = parseObject(stdin);
  const cwd = str(input?.cwd);
  const sessionId = str(input?.session_id);
  if (!cwd || !sessionId) return;
  const dir = await ctx.stateDir(cwd, AGENT).catch(() => null);
  if (!dir || !knowsReview(await remembered(sessionFile(dir, sessionId, "json")))) return;
  const waits = state === "ended" && hasWorkOfItsOwn(input);
  await ctx.turn(cwd, sessionOf(sessionId), state, waits).catch(() => {});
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

/** A prompt of a chat whose review ended since its last turn (`reviewOver`). */
async function lookOver(stdin: string, ctx: AdapterContext): Promise<void> {
  const input = parseObject(stdin);
  const cwd = str(input?.cwd);
  const sessionId = str(input?.session_id);
  if (!cwd || !sessionId) return;
  const file = sessionFile(await ctx.stateDir(cwd, AGENT), sessionId, "json");
  await reviewOver(ctx, cwd, file, await remembered(file));
}

/**
 * The UserPromptSubmit hook: a turn begins. It runs in the background (`async` in hooks.json) at every prompt of every
 * repository, and says nothing: what it printed would go to the model with the prompt.
 */
export async function promptHook(stdin: string, ctx: AdapterContext): Promise<string> {
  // First: what the turn is about to change is counted from the folder as it is now.
  await lookOver(stdin, ctx).catch(() => {});
  await sayTurn(stdin, ctx, "began");
  return "";
}

/** The Stop hook: its word to the agent, if any. With one the agent goes on; only without is the turn over. */
export async function stopHook(stdin: string, ctx: AdapterContext): Promise<string> {
  const said = await stopWord(stdin, ctx);
  await sayTurn(stdin, ctx, said ? "goes-on" : "ended");
  return said;
}

/** To the agent about to finish with parts of its telling the person cannot be brought to. */
export const UNLED = (parts: readonly string[]): string =>
  [
    "Not done yet: in `.twinfork/reasons.json` no steps lead to these parts, and the person cannot be shown them:",
    ...parts.map((p) => `- ${p}`),
    "Give each its `look` on the screen its reason's steps end on, or a `scenario` of its own; `cannot` only when no step can show it.",
    "Check with `npx --no-install twinfork replay --reasons`, commit, and only then tell the person the change is in the review.",
  ].join("\n");

/** The end of a turn whose materials were asked for: every part has a way — silence. Said once per code of the branch. */
async function sayUnled(
  ctx: AdapterContext,
  cwd: string,
  file: string,
  { tip, unled }: Remembered,
): Promise<string> {
  if (tip === null || tip === unled) return "";
  const parts = await ctx.partsWithoutWay(cwd);
  if (!parts.length) return "";
  await note(dirname(file), file, { unled: tip });
  return JSON.stringify({ decision: "block", reason: UNLED(parts) });
}

/**
 * In a chat that asked for a review of this branch: once per new code of the branch it makes the model tell the person where
 * to accept the work. In any other chat it starts nothing (`offerOnce`).
 */
async function stopWord(stdin: string, ctx: AdapterContext): Promise<string> {
  try {
    const input = parseObject(stdin);
    if (!input) return "";
    const sessionId = str(input.session_id);
    const cwd = str(input.cwd);
    if (!sessionId || !cwd) return "";
    const dir = await ctx.stateDir(cwd, AGENT);
    const file = sessionFile(dir, sessionId, "json");
    const was = await remembered(file);
    if (!knowsReview(was)) return await offerOnce(ctx, cwd, file, was, input);
    if (await reviewOver(ctx, cwd, file, was))
      return was.over ? await offerOnce(ctx, cwd, file, was, input) : "";
    if (was.over) await note(dir, file, { over: null });
    if (!isAsked(was, await ctx.branch(cwd))) return "";
    // The stop that follows a block arrives with `stop_hook_active`. After the usual notice it is the end of the turn:
    // silence, the review is not asked. After the question (the person said «Show», no notice yet) and after a block that
    // told the agent to put the snapshot right and finish again the hook looks. No loop: a snapshot's failure is said once
    // per reason, the notice once per tip.
    if (input.stop_hook_active === true && was.tip !== null && was.failure === null)
      return await sayUnled(ctx, cwd, file, was);

    // A failure is silence, the full limit of live reviews (`ReviewLimitError`) too: the
    // README says the hook «stays silent» there; holding the agent's stop over a limit the person lifts was a block.
    // The one exception: the snapshot of uncommitted work not taken — without the work the review
    // would show something other than what the agent did, so the agent hears the reason, once.
    const link = await ctx.followReview(cwd, sessionOf(sessionId)).catch((e: unknown) => {
      if (e instanceof ReviewSnapshotError) return e;
      throw e;
    });
    if (link instanceof ReviewSnapshotError)
      return await sayFailure(ctx, cwd, sessionId, link.message);
    if (!link) return "";

    await note(dir, file, facts(sessionId, cwd, link.branch, input));
    if (was.tip !== null && (await askedAbout(ctx, cwd, was.tip, link.tip))) {
      if (was.failure) await note(dir, file, { failure: null });
      return await sayUnled(ctx, cwd, file, was);
    }

    // A review that came up closes the failure: the same later is news again.
    await remember(dir, file, link.tip);
    // An agent the keeper continued by itself (portal/wake.ts) has no one to show a review window to. Otherwise a session
    // that showed the review at an earlier tip has its window open: the new round is news, not a new window.
    const window = continued() ? "headless" : was.tip === null ? "new" : "shown";
    // The rules of a review come with it: no chat hears them before one is asked for in it.
    const rules = was.tip === null ? await ctx.guide(cwd) : null;
    const notice = blockReason(link, sessionId, watching(dir, sessionId), window);
    const reason = rules ? `${notice}\n\n${rules}` : notice;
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
 * The SessionStart hook. A new chat hears nothing of Twinfork and nothing is started for it: the hook only notes how the
 * folder stands, to tell later what the chat changed. One that goes on (`resume`, `compact`) with a review asked for in it
 * gets the review's rules again, and «Branches» shows it on its branch.
 */
export async function sessionStart(stdin: string, ctx: AdapterContext): Promise<string> {
  try {
    const input = parseObject(stdin);
    const cwd = str(input?.cwd);
    const sessionId = str(input?.session_id);
    const guide = cwd ? await ctx.guide(cwd) : null;
    if (!cwd || !guide || !sessionId) return "";
    const dir = await ctx.stateDir(cwd, AGENT);
    const file = sessionFile(dir, sessionId, "json");
    const was = await remembered(file);
    if (!was.start) await note(dir, file, { start: await ctx.folder(cwd) });
    if (!knowsReview(was)) return "";
    // Its review may be merged and the folder on main by now: the news of that is still this chat's.
    if (isAsked(was, await ctx.branch(cwd)))
      await ctx.connect(cwd, sessionOf(sessionId)).catch(() => {});
    await endedAt(ctx, cwd, sessionId, null);
    await told(ctx, cwd, sessionId);
    const merged = await mergedMeanwhile(ctx, cwd, sessionId);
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
    await rememberTold(await ctx.root(cwd), dir, sessionId, continued());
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
        "Claude Code: ready — ask for a review in a chat (“show it in Twinfork” or /twinfork-open); no other chat is touched.",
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
  asked: rememberAsked,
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
