import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { OPEN_COMMAND_FILE } from "./adapters/agents-block.js";
import { adapterContext, nothingToCompare } from "./adapters/context.js";
import { ADAPTERS, askedInChat, findAdapter, shellSession } from "./adapters/registry.js";
import { sessionProcess } from "./adapters/session-process.js";
import { statusFullText, statusLineText } from "./adapters/status-text.js";
import { draftPath } from "./branch-state.js";
import { atSignIn } from "./compare/answering.js";
import { ConfigError, loadConfig } from "./config/load.js";
import type { Config } from "./config/schema.js";
import {
  ensureDaemon,
  type ForeignKeeper,
  foreignKeeper,
  keeperOf,
  keeperOrigin,
  runDaemon,
  stopDaemon,
  stopKeepers,
} from "./daemon.js";
import type { Answers } from "./detect/index.js";
import { checkoutOf, whereOpen } from "./git/branches.js";
import { inMainAlready, mergedInto } from "./git/in-main.js";
import {
  branchTip,
  fileAt,
  hasCommits,
  localName,
  mainRef,
  notLocalBranch,
  repoInfo,
  runGitSync,
} from "./git/index.js";
import { snapshotOf } from "./git/snapshot.js";
import { init, initQuestions } from "./init.js";
import { beginBranch, compareWhole } from "./new-branch.js";
import { CheckRunning, checkConfig } from "./pairs/check.js";
import { userStamp } from "./pairs/login-user.js";
import { endStrays, repoCache, sweepOrphans } from "./pairs/orphans.js";
import { diskUseKb, openUrl, readStdin, stillOurs } from "./proc.js";
import { byWordsAlone, checkReasons } from "./reasons/check.js";
import { sameCode, workDiff } from "./reasons/work.js";
import { leftBehind, nothingIn, traces, wipe } from "./reset.js";
import {
  type ArchivedReview,
  archivedLines,
  archiveReview,
  restoreReview,
} from "./review/archive.js";
import { replyCommand } from "./review/reply.js";
import { followReplay } from "./scenarios/replay-cli.js";
import { shellQuote } from "./shell.js";
import {
  branchHash,
  cleanLeftovers,
  configPath,
  type DaemonInfo,
  loadPairs,
  pairDir,
  readDaemon,
  repoCacheDir,
  stateDir,
  stateFile,
} from "./state.js";
import { tasksCommand } from "./tasks/import.js";
import { tellAnswered } from "./tell-answered.js";
import { NEWER } from "./text/behind-words.js";
import { CHECK_WORDS, checkLines } from "./text/check-words.js";
import { homeShort, STOP_DISK } from "./text/disk-words.js";
import { NO_COMMITS } from "./text/entry-words.js";
import { FAILING_TAIL, failingLines, failingTitle } from "./text/failing-words.js";
import { NEW_BRANCH } from "./text/new-branch-words.js";
import { failedStartLines, otherPairsLines, pairStateLines, portsLine } from "./text/pair-words.js";
import { resetDone, resetPlan } from "./text/reset-words.js";
import { reviewAddress } from "./text/review-address.js";
import { AGENT_FILE, DISCARD_WORD, END, FOLDER } from "./text/review-words.js";
import { SAME_DATA_WORDS } from "./text/same-data-words.js";
import { signInLines } from "./text/sign-in-words.js";
import { startFault } from "./text/start-fault.js";
import { START_WORDS } from "./text/start-words.js";
import { UPDATE } from "./text/update-words.js";
import { AGENT_REASONS } from "./twinfork-files.js";
import { type Pair, SIDES, type SideState, type Step } from "./types.js";
import { readCache, refresh, skipVersion, updateAvailable } from "./update/check.js";
import { updateCommand } from "./update/command.js";
import { packageVersion } from "./version.js";

export const COMMANDS = [
  {
    name: "init",
    summary:
      "detect the project and propose .twinfork/config.yml (an agent: --questions, --answer=; --check: start the project once from the config that is there and say whether it works)",
  },
  {
    name: "review",
    summary:
      "start base and branch of [branch] and open the portal (--restore: bring back the review `clean` archived; --reasons-follow: an agent's word that its reasons come next)",
  },
  {
    name: "branch",
    summary:
      "<name>: begin a new request on a branch of its own, compared with what is here now (--carry: uncommitted work goes along); no name: what this branch already has; [branch] --whole: compare it with main again",
  },
  {
    name: "replay",
    summary:
      "play every scenario of [branch] in the open compare screen; --reasons: check .twinfork/reasons.json and play its reasons",
  },
  {
    name: "reply",
    summary:
      "<id> taken|done|answer|cannot [text] [--effect <Effect>]: the agent's answer to a remark or an objection; cannot <why> --before --after [--test]: why a change cannot be shown",
  },
  {
    name: "tasks",
    summary: "import [--branch <b>] [<file>|-]: Drawbridge / Agentation tasks into a branch",
  },
  { name: "status", summary: "acceptance of [branch]: accepted, remarks, ready to merge (--line)" },
  { name: "merge", summary: "merge [branch] into main with --no-ff (--force: not all accepted)" },
  { name: "discard", summary: "delete [branch] and its review pair" },
  { name: "plugin", summary: "how to install the plugin of an agent" },
  {
    name: "update",
    summary:
      "replace this install with the latest version (--check: only look, --skip: not this version)",
  },
  { name: "adapter", summary: "<agent> <event>: called by agent adapters (hooks, status line)" },
  {
    name: "stop",
    summary:
      "stop the processes of [branch], or --all: every pair and the keeper; worktrees and data stay",
  },
  {
    name: "clean",
    summary:
      "remove [branch] or --all: processes, Postgres data, worktrees; the review itself is archived, not deleted",
  },
  {
    name: "reset",
    summary:
      "remove Twinfork from this repository: reviews, decisions, config; the next run is a first run (--yes: do not ask)",
  },
] as const;

/**
 * The flags each command knows (an entry ending in `=` takes a value glued to it). A flag outside
 * the list is refused, never skipped: `merge -f` that quietly merged without `--force` would look
 * like a merge that went through. `reply` and `tasks` read their own arguments and say their own
 * usage; the daemon entry takes none.
 */
const FLAGS: Record<string, readonly string[]> = {
  init: ["--yes", "--force", "--questions", "--answer=", "--check"],
  review: ["--recreate", "--url", "--session=", "--restore", "--reasons-follow"],
  branch: ["--carry", "--whole"],
  replay: ["--reasons"],
  status: ["--line"],
  merge: ["--force"],
  discard: [],
  plugin: [],
  update: ["--check", "--skip"],
  adapter: [],
  stop: ["--all"],
  clean: ["--all"],
  reset: ["--yes"],
  __daemon: [],
  "__update-check": [],
};

/**
 * The values of `--answer=<id>=<value>` as answers. The id is up to the first `=`: an `origin:<NAME>` id
 * holds none, and a start command may hold any. A value with no id is refused.
 */
export function parseAnswers(values: readonly string[]): Answers {
  const answers: Answers = {};
  for (const v of values) {
    const eq = v.indexOf("=");
    if (eq <= 0) throw new Error(`--answer takes <id>=<value> (an empty value skips): “${v}”`);
    answers[v.slice(0, eq)] = v.slice(eq + 1);
  }
  return answers;
}

/** The values of every `<flag><value>` argument of a flag that takes one (`--answer=`), in order. */
function flagValues(rest: readonly string[], flag: string): string[] {
  return rest.filter((a) => a.startsWith(flag)).map((a) => a.slice(flag.length));
}

/** The first argument of the command that is a flag it does not know, with the sentence that refuses it. */
function unknownFlag(command: string, rest: readonly string[]): string | undefined {
  const known = FLAGS[command];
  if (!known) return undefined;
  const bad = rest.find(
    (a) =>
      a.length > 1 &&
      a.startsWith("-") &&
      !known.some((k) => (k.endsWith("=") ? a.startsWith(k) : a === k)),
  );
  if (bad === undefined) return undefined;
  const list = known.map((k) => (k.endsWith("=") ? `${k}<value>` : k));
  const takes = list.length ? `${command} takes ${list.join(", ")}` : `${command} takes no flags`;
  return `unknown flag “${bad}” — ${takes}`;
}

export function usage(): string {
  const width = Math.max(...COMMANDS.map((c) => c.name.length));
  const lines = COMMANDS.map((c) => `  ${c.name.padEnd(width)}  ${c.summary}`);
  return [
    "Usage: twinfork <command> [branch]",
    "",
    "Without a command: the portal of the repository — every branch, a review of any of them.",
    "",
    "Commands:",
    ...lines,
    "",
    "Without [branch], the branch of the current checkout is used — run it inside an",
    "agent's worktree to review that worktree.",
    "",
    "twinfork --version: the version of this package.",
  ].join("\n");
}

export async function run(argv: readonly string[]): Promise<number> {
  const [command, ...rest] = argv;
  const flags = new Set(rest.filter((a) => a.startsWith("--")));
  const args = rest.filter((a) => !a.startsWith("--"));
  try {
    const refusal = command ? unknownFlag(command, rest) : undefined;
    if (refusal) throw new Error(refusal);
    switch (command) {
      case "init":
        if (flags.has("--check")) return await check(rest);
        return flags.has("--questions")
          ? await initQuestions(process.cwd())
          : await init(process.cwd(), {
              yes: flags.has("--yes"),
              force: flags.has("--force"),
              answers: parseAnswers(flagValues(rest, "--answer=")),
            });
      case "review":
        if (flags.has("--url")) return await reviewUrl(rest);
        return await review(args[0], {
          recreate: flags.has("--recreate"),
          restore: flags.has("--restore"),
          reasonsFollow: flags.has("--reasons-follow"),
        });
      case "branch":
        return await branchCommand(args[0], {
          carry: flags.has("--carry"),
          whole: flags.has("--whole"),
        });
      case "reply": {
        const code = await replyCommand(process.cwd(), rest, (line) => console.log(line));
        if (code === 0) {
          await tellAnswered(process.cwd());
          await askedHere();
        }
        return code;
      }
      case "tasks":
        return await tasksCommand(process.cwd(), [...rest], (line) => console.log(line));
      case "status":
        return await status(flags.has("--line"), args[0]);
      case "merge":
        return await mergeCommand(args[0], flags.has("--force"));
      case "discard":
        return await discardCommand(args[0]);
      case "plugin":
        return plugin();
      case "update":
        return await update({ check: flags.has("--check"), skip: flags.has("--skip") });
      case "__update-check":
        await refresh();
        return 0;
      case "adapter":
        return await adapter(args[0], args[1], args.slice(2));
      case "replay":
        return flags.has("--reasons") ? await replayReasons(args[0]) : await replay(args[0]);
      case "stop":
        return flags.has("--all") ? await stopAll() : await pairAction("stop", args[0]);
      case "clean":
        return flags.has("--all") ? await cleanAll() : await pairAction("delete", args[0]);
      case "reset":
        return await reset(flags.has("--yes"));
      case "__daemon":
        await runDaemon(resolve(args[0] ?? process.cwd()));
        return -1;
      case "--version":
        console.log(packageVersion());
        return 0;
      case undefined:
        return await portal();
      default:
        console.log(usage());
        return ["help", "--help", "-h"].includes(command) ? 0 : 1;
    }
  } catch (e) {
    console.error(`${command ? `twinfork ${command}` : "twinfork"}: ${(e as Error).message}`);
    return 1;
  }
}

async function targetBranch(arg: string | undefined) {
  const info = await repoInfo(process.cwd());
  const branch = arg ?? info.currentBranch;
  if (!branch) throw new Error("detached HEAD: pass a branch name");
  return { info, branch };
}

/** What a config has that is ignored (an old key, `LEGACY_KEYS`): said on stderr, the command goes on. */
const warn = (warning: string) => console.error(`Warning: ${warning}`);

const noop = () => {};

/**
 * A person is at a terminal. Without one the command is run by an agent or a script: no browser is opened and no screen
 * is waited for.
 */
const atTerminal = (): boolean => process.stdout.isTTY === true;

function openBrowser(url: string) {
  if (atTerminal()) void openUrl(url);
}

/**
 * `npx twinfork`: the keeper and the portal of the repository of this folder (any of its
 * worktrees), started or the one already up; its address printed and opened. No pair starts.
 * Without a config it is the first run: `init` with defaults writes it first.
 */
async function portal(): Promise<number> {
  const info = await repoInfo(process.cwd());
  if (!(await hasCommits(info.mainRoot))) throw new Error(NO_COMMITS);
  if (!existsSync(configPath(info.mainRoot))) {
    // The first run writes the config itself: one command from a bare repository to the portal.
    console.log(`${info.name} has no .twinfork/config.yml yet — detecting the project.`);
    const code = await init(info.mainRoot, { yes: true, firstRun: true });
    if (code !== 0) return code;
  }
  loadConfig(info.mainRoot, warn); // a broken config says so here, not in the portal
  const installed = packageVersion();
  const newer = updateAvailable({ installed }); // asks the registry while the keeper starts
  const daemon = await ensureDaemon(info.mainRoot);
  const url = `${keeperOrigin(daemon)}/`;
  console.log(`Twinfork · ${info.name}: ${url}`);
  const latest = await newer;
  if (latest) console.log(UPDATE.line(installed, latest));
  // What each agent on this machine still lacks to show up here: a first run must not end in silence.
  const root = fileURLToPath(new URL("..", import.meta.url));
  for (const a of ADAPTERS) for (const line of a.check?.(root)?.lines ?? []) console.log(line);
  openBrowser(url);
  return 0;
}

/** `init --check`: the config did not start the project (1 is a check that could not be made). */
const CONFIG_FAILS = 2;
/** The exit code of a command its person or caller cut short (128 + SIGINT). */
const CUT_SHORT = 130;

/**
 * `init --check`: the project started once from the config that is there, and taken away again (src/pairs/check.ts). At a
 * terminal the steps are shown as they go; without one the answer alone is printed, its reason on the first line.
 */
async function check(rest: readonly string[]): Promise<number> {
  if (rest.length > 1) throw new Error(CHECK_WORDS.alone);
  const say = (lines: readonly string[]) => {
    for (const l of lines) console.log(l);
  };
  const info = await repoInfo(process.cwd());
  if (!(await hasCommits(info.mainRoot))) throw new Error(NO_COMMITS);
  if (!existsSync(configPath(info.mainRoot))) {
    say(CHECK_WORDS.noConfig);
    return CONFIG_FAILS;
  }
  let config: Config;
  try {
    config = loadConfig(info.mainRoot, warn);
  } catch (e) {
    if (!(e instanceof ConfigError)) throw e;
    say(CHECK_WORDS.refused(e.message));
    return CONFIG_FAILS;
  }
  const cut = new AbortController();
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
    process.on(signal, () => cut.abort());
  // Thrown where nobody waits for it (a journal's line on a full disk, met by a command's output): the check still ends,
  // and takes away what it started.
  let broke: Error | undefined;
  const crashed = (e: Error) => {
    broke ??= e;
    cut.abort();
  };
  process.on("uncaughtException", crashed);
  const seen = new Map<string, string>();
  const onStep = atTerminal() ? (s: Step) => printStep(seen, s) : undefined;
  const result = await checkConfig(info, config, { signal: cut.signal, onStep })
    .catch((e) => {
      if (e instanceof CheckRunning) throw new Error(CHECK_WORDS.running(e.pid));
      broke ??= e as Error;
      return undefined;
    })
    .finally(() => process.off("uncaughtException", crashed));
  if (broke) {
    say(CHECK_WORDS.broke(broke.message));
    return 1;
  }
  if (!result) {
    console.log(CHECK_WORDS.stopped);
    return CUT_SHORT;
  }
  const { verdict, lines } = checkLines(result, config, {
    guide: OPEN_COMMAND_FILE,
    home: homedir(),
  });
  say(lines);
  return { works: 0, fails: CONFIG_FAILS, unknown: 1 }[verdict];
}

async function review(
  arg: string | undefined,
  opts: { recreate: boolean; restore: boolean; reasonsFollow?: boolean; asked?: boolean },
): Promise<number> {
  const { info, branch } = await targetBranch(arg);
  // Before the config is asked for: with nothing to compare, writing one leads nowhere.
  if (!(await hasCommits(info.mainRoot))) throw new Error(NO_COMMITS);
  const hash = branchHash(branch);
  if (opts.restore) {
    // The archive goes back before any pair starts, so the review opens on what the person had.
    if (loadPairs(info.mainRoot).some((p) => p.hash === hash)) {
      throw new Error(
        `cannot restore: "${branch}" has a review running — \`npx twinfork clean ${branch}\` archives it first`,
      );
    }
    // The keeper would refuse the start after it: the archive stays where it is. Work not committed is the keeper's own
    // answer (`snapshotOf`: Twinfork's files are none); one that could not be read is its to say.
    const [tip, main, open] = await Promise.all([
      branchTip(info.mainRoot, branch),
      mainRef(info.mainRoot).catch(() => undefined),
      whereOpen(info.mainRoot, branch),
    ]);
    if (
      tip &&
      main &&
      (await mergedInto(info.mainRoot, tip, main)) &&
      !(open && (await snapshotOf(open.path).catch(() => true)))
    ) {
      throw new Error(`cannot restore: ${inMainAlready(branch, localName(main))}`);
    }
    const r = restoreReview(info.mainRoot, branch);
    const what = [
      `${r.items} ${r.items === 1 ? "item" : "items"}`,
      ...(r.scenarios ? ["scenarios"] : []),
      ...(r.pagesSeen ? ["pages seen"] : []),
    ];
    console.log(`Restored the archived review of ${branch}: ${what.join(" · ")} (${r.stem}).`);
  }
  const config = loadConfig(info.mainRoot, warn); // fail early with a readable config error
  // A pair's branch is a local one: say so before a keeper is started just to refuse it.
  if (!(await branchTip(info.mainRoot, branch))) {
    throw new Error(await notLocalBranch(info.mainRoot, branch));
  }

  // Whatever comes of the start (the limit, a refusal), it was asked for: this chat's hooks follow the review, no other chat's do.
  await askedInChat(info.mainRoot, branch, info.currentRoot);

  let mode: "reuse" | "recreate" = opts.recreate ? "recreate" : "reuse";
  if (
    !opts.recreate &&
    loadPairs(info.mainRoot).some((p) => p.hash === hash) &&
    process.stdin.isTTY
  ) {
    const a = await ask(
      "This branch already has a review. Reuse databases and worktrees or recreate? (R/c) ",
    );
    if (/^c/i.test(a)) mode = "recreate";
  }

  const daemon = await ensureDaemon(info.mainRoot);
  const keeper = keeperOf(daemon);
  const started = Date.now();
  // The same start as «Start review» in the portal, the limit question included.
  let stop: string | undefined;
  // An agent's shell: its word moves the versions once a turn. A person's terminal is the person's own.
  // `asked` — the person chose what it compares: the versions move whoever ran the command.
  const session = opts.asked ? null : shellSession();
  let stays = false;
  for (;;) {
    const r = await keeper.pairs.create({ branch, mode, stop, ...(session ? { session } : {}) });
    if (r.state === "started") {
      stays = !!r.waiting;
      if (stays) console.log(NEWER.kept(r.pair.codeAt));
      break;
    }
    const question = `Stop the oldest review — ${r.oldest.branch}?`;
    if (!process.stdin.isTTY) {
      console.log(`${r.live} reviews are running — Twinfork keeps no more. ${question}`);
      console.log(`Answer in the portal: ${keeperOrigin(daemon)}/`);
      return 1;
    }
    console.log(`${r.live} reviews are running — Twinfork keeps no more.`);
    if (!/^y/i.test(await ask(`${question} Databases and worktrees stay. (y/N) `))) {
      console.log("Nothing stopped, review not started.");
      return 1;
    }
    stop = r.oldest.hash;
  }
  // Uncommitted work where the branch is open is reviewed as a snapshot: said once the keeper took
  // the start — a start refused («could not take the snapshot») has thrown above, no snapshot is promised then.
  // The portal shows the same count on «Branches». Versions that stayed took no snapshot of it.
  const checkout = stays ? null : await checkoutOf(info.mainRoot, branch);
  if (checkout?.dirty) {
    console.log(
      `${checkout.path} has ${checkout.dirty} uncommitted changes — the review takes them as a snapshot of the folder.`,
    );
  }
  // The databases of a kept review were filled before the config named a user: the sign-in would fail with no word why.
  const kept = mode === "reuse" && loadPairs(info.mainRoot).find((p) => p.hash === hash);
  const user = userStamp(info.mainRoot, config);
  const without = ({ seeded, filling, loginUser }: SideState) =>
    seeded && !filling && loginUser !== user;
  if (kept && user && SIDES.some((s) => without(kept.sides[s]))) {
    console.log(SAME_DATA_WORDS.userLate("npx twinfork review --recreate"));
  }
  // The address of the review itself: what a person is told and what a terminal opens. The page of the environment
  // (`/pair/<hash>`: ports, steps, logs) is not where a review is done, and an agent passed it on as «the review».
  // `--reasons-follow` is the agent's own word, as its code is done: its explanation of the branch comes next. The window
  // that shows the review getting ready must not call it ready before that — no session tells the keeper of a chat that
  // has no plugin. Without the word nobody is waited for: an agent asked only to show a branch explains nothing.
  if (opts.reasonsFollow) {
    // Whose word it is, when the agent's adapter knows its own shell: the window then knows when that agent stops.
    const by = session ? { session, pid: sessionProcess() } : undefined;
    await keeper.pairs.awaitTelling(hash, by).then(noop, noop);
  }
  const url = reviewAddress(keeperOrigin(daemon), branch);
  console.log(`Review: ${url}`);
  openBrowser(url);
  return follow(daemon, info.mainRoot, hash, started, config.login);
}

/** The person sent this chat to the review of `branch` — by default the folder's: its comments are answered, its address is asked. */
async function askedHere(branch?: string): Promise<void> {
  const { mainRoot, currentRoot, currentBranch } = await repoInfo(process.cwd());
  const at = branch ?? currentBranch;
  if (at) await askedInChat(mainRoot, at, currentRoot);
}

/** `branch [name] [--carry | --whole]`: src/new-branch.ts. */
async function branchCommand(
  name: string | undefined,
  { carry, whole }: { carry: boolean; whole: boolean },
): Promise<number> {
  if (whole) {
    const { info, branch } = await targetBranch(name);
    if (!(await branchTip(info.mainRoot, branch)))
      throw new Error(await notLocalBranch(info.mainRoot, branch));
    console.log(await compareWhole(info.mainRoot, branch));
    // A review that is there shows the earlier comparison until it is started on the new one.
    const has = loadPairs(info.mainRoot).some((p) => p.branch === branch);
    return has ? await review(branch, { recreate: false, restore: false, asked: true }) : 0;
  }
  if (name) {
    for (const line of await beginBranch(process.cwd(), name, { carry })) console.log(line);
    return 0;
  }
  const { info, branch } = await targetBranch(undefined);
  const main = localName(await mainRef(info.mainRoot));
  const work = await adapterContext().earlierWork(process.cwd());
  if (branch === main) console.log(NEW_BRANCH.onMain(main));
  else console.log(work ? NEW_BRANCH.ask(work) : NEW_BRANCH.nothing(branch, main));
  return 0;
}

/** One line typed in the terminal, trimmed. */
async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

/**
 * `review --url [branch] [--session=<id>]`: start or reuse the pair of the branch (default: the one of this folder), print
 * the narrow window's link. When there is nothing to compare, the error says which of the reasons it is and the next step.
 */
async function reviewUrl(rest: readonly string[]): Promise<number> {
  const session = rest.find((a) => a.startsWith("--session="))?.slice("--session=".length);
  const branch = rest.find((a) => !a.startsWith("-"));
  const link = await adapterContext().ensureReview(
    process.cwd(),
    session ? { id: session, agent: "generic" } : undefined,
    branch,
  );
  if (!link)
    throw new Error(`nothing to compare: ${await nothingToCompare(process.cwd(), branch)}`);
  await askedHere(link.branch);
  console.log(link.url);
  return 0;
}

/**
 * `status [branch] [--line]`: the review counters of the branch (default: the one of this folder). A branch that is not a
 * local one, or a folder that is not a repository, is an error with its reason — never the answer about another branch
 *  or «no review yet». `--line` is for a status line: it stays empty and exits 0 wherever there is
 * nothing to show.
 */
async function status(line: boolean, arg: string | undefined): Promise<number> {
  // Why there is no repository to speak of is `repoInfo`'s to say: none here, a bare one, git's own failure.
  const info = await repoInfo(process.cwd()).catch((e: Error) => {
    if (line) return null;
    throw e;
  });
  if (!info) return 0;
  const branch = arg ?? info.currentBranch;
  if (!branch) {
    if (line) return 0;
    throw new Error("detached HEAD: pass a branch name");
  }
  if (arg && !(await branchTip(info.mainRoot, arg))) {
    throw new Error(await notLocalBranch(info.mainRoot, arg));
  }
  const s = await adapterContext().status(process.cwd(), arg);
  if (!s) {
    if (!line) {
      // The review's items start with the compare screen's first round; the pair may be up, or failed, long before.
      const hash = branchHash(branch);
      const pair = loadPairs(info.mainRoot).find((p) => p.hash === hash);
      const daemon = pair && readDaemon(info.mainRoot);
      const portal = daemon ? `${keeperOrigin(daemon)}/pair/${hash}` : undefined;
      for (const l of pairStateLines(pair, branch, arg !== undefined, portal)) console.log(l);
      // A checkout on main (or any branch of its own without a pair) beside live pairs of agents' branches: list them.
      if (!pair && arg === undefined) {
        const others = loadPairs(info.mainRoot).filter((p) => p.desired === "running");
        for (const l of otherPairsLines(others)) console.log(l);
      }
    }
    return 0;
  }
  console.log(line ? statusLineText(s) : statusFullText(s));
  if (!line) {
    if (s.agentFileUnreadable) console.log(`  ${AGENT_FILE.status(s.agentFileUnreadable)}`);
    const pair = loadPairs(info.mainRoot).find((p) => p.hash === branchHash(branch));
    const ports = pair?.status === "ready" ? portsLine(pair) : "";
    if (ports) console.log(`  ${ports}`);
  }
  return 0;
}

async function pairKeeper(arg: string | undefined) {
  const { info, branch } = await targetBranch(arg);
  const hash = branchHash(branch);
  const pair = loadPairs(info.mainRoot).find((p) => p.hash === hash);
  if (!pair) throw new Error(`no review pair for "${branch}" — run: twinfork review`);
  const up = pair.desired === "running";
  return { branch, hash, up, keeper: keeperOf(await ensureDaemon(info.mainRoot)) };
}

async function mergeCommand(arg: string | undefined, force: boolean): Promise<number> {
  const { branch, hash, up, keeper } = await pairKeeper(arg);
  const r = await keeper.review.merge(hash, force, {});
  if (r.ok) {
    console.log(`Merged ${branch} into main: ${r.sha.slice(0, 7)}.`);
    console.log(up ? END.merged.stops : END.merged.stopped);
    if (r.stays) {
      const { path, branch, main } = r.stays;
      console.log(FOLDER.cli(path, branch, main, shellQuote(path)));
    }
    return 0;
  }
  console.log(r.reason);
  for (const c of r.conflicts ?? []) console.log(`  ${c}`);
  return 1;
}

async function discardCommand(arg: string | undefined): Promise<number> {
  const { branch, hash, keeper } = await pairKeeper(arg);
  const r = await keeper.review.discard(hash);
  if (r.ok) {
    // The same command as the portal's dialog names.
    console.log(DISCARD_WORD.deleted(branch, shellQuote(branch), r.sha.slice(0, 7)));
    return 0;
  }
  console.log(r.reason);
  if (r.command) console.log(`  ${r.command}`);
  return 1;
}

/** Each adapter says how to install its plugin; the package folder holds their marketplace. */
function plugin(): number {
  const root = fileURLToPath(new URL("..", import.meta.url));
  for (const a of ADAPTERS) for (const line of a.install?.(root) ?? []) console.log(line);
  return 0;
}

/** `twinfork update`: the version check and the install, with the real npm and the repository's reviews. */
async function update(opts: { check: boolean; skip: boolean }): Promise<number> {
  const packageRoot = fileURLToPath(new URL("..", import.meta.url));
  return await updateCommand(opts, {
    log: (line) => console.log(line),
    installed: packageVersion(),
    packageRoot,
    globalRoot: () => spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout?.trim() || null,
    refresh: () => refresh(),
    readCache: () => readCache(),
    skip: (v) => skipVersion(v),
    stopReviews: async () => {
      if (await repoInfo(process.cwd()).catch(() => null)) await stopAll();
    },
    run: (c) =>
      new Promise((done) =>
        spawn(c.command, c.args, { cwd: c.cwd, stdio: "inherit" })
          .on("error", () => done(null))
          .on("close", done),
      ),
  });
}

async function adapter(
  agent: string | undefined,
  event: string | undefined,
  rest: readonly string[],
): Promise<number> {
  const found = findAdapter(agent);
  if (!found) {
    console.error(
      `No adapter “${agent ?? ""}”; available: ${ADAPTERS.map((a) => a.name).join(", ")}.`,
    );
    return 1;
  }
  return found.run(
    event ?? "",
    adapterContext(),
    {
      stdin: async () => (await readStdin()) ?? "",
      out: (s) => process.stdout.write(s),
    },
    rest,
  );
}

/**
 * The keeper's stream ended under `review` — say why and what stays, not a bare «terminated»: the
 * keeper exited (its log names the cause) or only the connection broke; either way the review's servers run on.
 */
function keeperWentAway(daemon: DaemonInfo, mainRoot: string, cause: string): string {
  const log = stateFile(mainRoot, "daemon.log");
  return stillOurs(daemon.pid, daemon.started)
    ? `The connection to the pair keeper (pid ${daemon.pid}) broke (${cause}); the review goes on — its state is in the portal: ${keeperOrigin(daemon)}/`
    : `The pair keeper (pid ${daemon.pid}) exited — why is in ${log}. The review's servers keep running; \`npx twinfork\` brings the portal back.`;
}

/** Print step transitions until both versions answer, a step fails, or the review is stopped or removed. */
async function follow(
  daemon: DaemonInfo,
  mainRoot: string,
  hash: string,
  started: number,
  login: Config["login"],
): Promise<number> {
  const seen = new Map<string, string>();
  const res = await fetch(`http://localhost:${daemon.port}/api/events`);
  if (!res.body) return 1;
  process.on("SIGINT", () => {
    console.log("\nThe review keeps running. Stop it: twinfork stop");
    process.exit(0);
  });
  try {
    const said = await followEvents(
      res.body,
      hash,
      started,
      seen,
      `${keeperOrigin(daemon)}/pair/${hash}`,
      login,
    );
    if (said !== undefined) return said;
    console.log(keeperWentAway(daemon, mainRoot, "the stream ended"));
  } catch (e) {
    const cause = (e as { cause?: { message?: string } }).cause?.message ?? (e as Error).message;
    console.log(keeperWentAway(daemon, mainRoot, cause));
  }
  return 1;
}

/** The events of the keeper's stream for the pair `hash`: the exit code once there is one; undefined — the stream ended. */
async function followEvents(
  body: ReadableStream<Uint8Array>,
  hash: string,
  started: number,
  seen: Map<string, string>,
  portal: string,
  login: Config["login"],
): Promise<number | undefined> {
  const decoder = new TextDecoder();
  let buf = "";
  for await (const chunk of body) {
    buf += decoder.decode(chunk, { stream: true });
    let idx = buf.indexOf("\n\n");
    while (idx >= 0) {
      const block = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      idx = buf.indexOf("\n\n");
      const event = /^event: (.+)$/m.exec(block)?.[1];
      const data = /^data: (.+)$/m.exec(block)?.[1];
      if (!data) continue;
      // Removed or stopped while it started (the portal, another terminal): nothing more to wait for here.
      if (event === "removed" && (JSON.parse(data) as { hash?: string }).hash === hash) {
        console.log("The review was removed.");
        return 1;
      }
      const list: Pair[] =
        event === "pairs" ? JSON.parse(data) : event === "pair" ? [JSON.parse(data)] : [];
      const pair = list.find((p) => p.hash === hash);
      if (!pair) continue;
      if (pair.status === "stopped") {
        console.log("The review was stopped — `twinfork review` starts it again.");
        return 1;
      }
      for (const side of SIDES) {
        for (const s of pair.sides[side].steps) printStep(seen, s);
      }
      const elapsed = Math.round((Date.now() - started) / 1000);
      if (pair.status === "ready") {
        for (const l of readyLines(pair, elapsed)) console.log(l);
        for (const l of signInLines(atSignIn(pair, login), OPEN_COMMAND_FILE))
          console.log(`  ${l}`);
        for (const side of SIDES) {
          const st = pair.sides[side];
          const ports = Object.entries(st.ports).map(([n, p]) => `${n} :${p}`);
          // `database: null` skips the step; its port is only reserved, no server stands on it.
          const hasDb = !st.steps.some((s) => s.id === "database" && s.state === "skipped");
          console.log(
            `  ${side.padEnd(6)} ${ports.join("  ")}${hasDb ? `  pg :${st.dbPort}` : ""}`,
          );
        }
        return 0;
      }
      if (pair.status === "failed") {
        if (startFault(pair.sides)?.whose === "unknown") {
          if (!seen.has("waiting")) console.log(START_WORDS.waiting);
          seen.set("waiting", "said");
          continue;
        }
        for (const l of failedStartLines(pair, pair.branch, portal)) console.log(l);
        return 1;
      }
    }
  }
  return undefined;
}

/** The lines a ready review starts with: who responds, and whose page fails where one does (`SideState.failing`). */
export function readyLines(pair: Pair, elapsed: number): string[] {
  const failing = { base: pair.sides.base.failing, branch: pair.sides.branch.failing };
  const title = failingTitle(failing);
  if (!title) {
    // Asked of every service and none said HTML; one that was not heard in time is not known to serve no page.
    const noPage = SIDES.every((side) => {
      const { html = {}, ports } = pair.sides[side];
      const names = Object.keys(ports);
      return names.length > 0 && names.every((n) => html[n] === false);
    });
    return [`Both versions respond — in ${elapsed} s.`, ...(noPage ? [START_WORDS.noPage] : [])];
  }
  return [
    `${title} — in ${elapsed} s.`,
    ...failingLines(failing).map((l) => `  ${l}`),
    `  ${FAILING_TAIL}`,
  ];
}

function printStep(seen: Map<string, string>, s: Step) {
  if (s.state === "pending") return;
  printState(seen, s);
  // What the step said to the person (a service answering 500 for 30 s): each line once, under its step's line — also
  // of a step that had ended before the terminal listened. A failed step's tail, printed with it, holds them already.
  for (const note of s.notes ?? []) {
    const key = `${s.side}:${s.id}:${note}`;
    if (seen.has(key) || (s.state === "failed" && s.tail.includes(note))) continue;
    seen.set(key, "said");
    console.log(`    ${note}`);
  }
}

/** The line of a step's state, once for each state it is seen in. */
function printState(seen: Map<string, string>, s: Step) {
  const key = `${s.side}:${s.id}`;
  if (seen.get(key) === s.state) return;
  seen.set(key, s.state);
  const time =
    s.startedAt && s.finishedAt ? ` ${((s.finishedAt - s.startedAt) / 1000).toFixed(1)} s` : "";
  const mark = { running: "…", done: "✓", skipped: "–", failed: "✗", pending: "" }[s.state];
  const extra = s.state === "failed" && s.error ? `  ${s.error}` : "";
  console.log(`  ${s.side.padEnd(6)} ${s.id.padEnd(9)} ${mark}${time}${extra}`);
  // The cause is in the lines after the first (pnpm's «wanted/current», postgres.log): the portal shows the whole tail.
  if (s.state === "failed") {
    for (const line of s.tail[0] === s.error ? s.tail.slice(1) : s.tail) console.log(`    ${line}`);
  }
}

/**
 * Play every scenario of the branch in the open compare screen (the engine runs there, the
 * terminal shows the way and the verdict). Exit: 0 all went through, 2 some stopped, 1 error.
 */
async function replay(arg: string | undefined): Promise<number> {
  const { info, branch } = await targetBranch(arg);
  const hash = branchHash(branch);
  const pair = loadPairs(info.mainRoot).find((p) => p.hash === hash);
  if (!pair) throw new Error(`no review pair for "${branch}" — run: twinfork review`);
  if (pair.status !== "ready") {
    throw new Error(`the pair of "${branch}" is ${pair.status}: both versions must be up`);
  }
  const daemon = await ensureDaemon(info.mainRoot);
  const keeper = keeperOf(daemon);
  const scenarios = await keeper.scenarios.list(hash);
  for (const s of scenarios.filter((x) => x.error)) {
    console.log(`Skipping ${s.name}: ${s.error}`);
  }
  const playable = scenarios.filter((s) => !s.error);
  if (!playable.length) {
    console.log("No scenarios: none recorded and none from the agent (.twinfork/scenarios/).");
    return 0;
  }
  const run = await keeper.replay.start(hash);
  return followRun(daemon, hash, run.id, playable.length);
}

/** A run the keeper took, followed to its verdict — or given back when no screen takes it (`followReplay`). */
function followRun(daemon: DaemonInfo, hash: string, id: string, count: number): Promise<number> {
  const keeper = keeperOf(daemon);
  return followReplay({
    count,
    url: `${keeperOrigin(daemon)}/pair/${hash}/compare`,
    log: (line) => console.log(line),
    now: Date.now,
    poll: (maxMs) => keeper.replay.wait(hash, id, maxMs),
    patient: atTerminal(),
    cancel: () => keeper.replay.cancel(hash, id).then(noop, noop),
  });
}

/**
 * `twinfork replay --reasons`: the agent's `.twinfork/reasons.json` where it works (committed or not) against the
 * pair's diff — what it left out, printed — and each reason's steps played in the open review as the review plays them.
 */
async function replayReasons(arg: string | undefined): Promise<number> {
  const { info, branch } = await targetBranch(arg);
  const hash = branchHash(branch);
  const pair = loadPairs(info.mainRoot).find((p) => p.hash === hash);
  if (!pair) throw new Error(`no review pair for "${branch}" — run: twinfork review`);
  if (pair.status !== "ready") {
    throw new Error(`the pair of "${branch}" is ${pair.status}: both versions must be up`);
  }
  const base = pair.sides.base?.sha ?? "";
  const here = process.cwd();
  const top = runGitSync(here, ["rev-parse", "--show-toplevel"]).stdout.toString().trim();
  const path = join(top, AGENT_REASONS);
  const text = existsSync(path) ? readFileSync(path, "utf8") : null;
  // With the work not committed in the folder: the agent checks before it commits.
  const { diff, head, unread } = await workDiff(top, base);
  if (unread) {
    console.log(
      `The work not committed in ${top} could not be read (${unread}): only what is committed is checked below.`,
    );
  }
  const check = checkReasons(
    text,
    diff,
    { branch, base, head },
    await fileAt(top, base, AGENT_REASONS),
  );
  for (const line of check.lines) console.log(line);
  if (!check.items.length) return 2;
  const daemon = await ensureDaemon(info.mainRoot);
  const keeper = keeperOf(daemon);
  // The work went on since the review took it up: a line of it is another line there.
  const shown = pair.sides.branch?.sha;
  const same = !!shown && sameCode(top, shown, head);
  if (!same) console.log(NEWER.replay(pair.codeAt));
  const run = await keeper.replay.start(hash, same ? check.items : byWordsAlone(check.items));
  const played = await followRun(daemon, hash, run.id, check.items.length);
  return check.clean ? played : 2;
}

async function pairAction(action: "stop" | "delete", arg: string | undefined): Promise<number> {
  const { info, branch } = await targetBranch(arg);
  const hash = branchHash(branch);
  const pair = loadPairs(info.mainRoot).find((p) => p.hash === hash);
  if (!pair) throw new Error(`no review pair for "${branch}"`);
  const daemon = await ensureDaemon(info.mainRoot);
  const { pairs } = keeperOf(daemon);
  const done: { ok: true; archived?: ArchivedReview } | undefined = await (action === "stop"
    ? pairs.stop(hash)
    : pairs.remove(hash));
  console.log(
    action === "stop"
      ? `Stopped the review of ${branch}.`
      : `Removed the review of ${branch}: processes, Postgres data, worktrees.`,
  );
  if (action === "stop")
    console.log(STOP_DISK.one(branch, diskUseKb(pair.dir), homeShort(pair.dir, homedir())));
  if (action === "delete" && done?.archived) {
    for (const line of archivedLines(branch, done.archived)) console.log(line);
  }
  if (action === "delete") sayKept(cleanLeftovers(info.mainRoot).kept);
  return 0;
}

/**
 * `stop --all`: every pair's processes stopped and the keeper sent away, nothing deleted — for a repository whose keeper
 * runs with no terminal (a new build to pick up). A keeper of another build is not ours to stop, as in `clean --all`: its
 * pairs are stopped through it and it is named with its pid. No pairs — no keeper is started just to stop nothing.
 */
async function stopAll(): Promise<number> {
  const info = await repoInfo(process.cwd());
  const pairs = loadPairs(info.mainRoot);
  const foreign = await foreignKeeper(info.mainRoot);
  if (pairs.length) {
    const keeper = keeperOf(foreign?.keeper ?? (await ensureDaemon(info.mainRoot)));
    for (const p of pairs) {
      await keeper.pairs.stop(p.hash);
      console.log(`Stopped the review of ${p.branch}.`);
    }
  }
  if (foreign) {
    console.log(leftRunning(info.mainRoot, foreign));
    return 1;
  }
  await stopDaemon(info.mainRoot);
  const left = await stopTheRest(info.mainRoot, info.name);
  console.log("Twinfork stopped; worktrees and data stay.");
  if (pairs.length) {
    const dir = repoCacheDir(info.mainRoot, info.name);
    console.log(STOP_DISK.all(diskUseKb(dir), homeShort(dir, homedir())));
  }
  return left;
}

/**
 * After the keeper daemon.json names, every other keeper of the repository
 * (a lost daemon.json, a second keeper of an older build) and what is left running in its cache folder (`endStrays`) —
 * `stop --all` and `clean --all` stop all of the repository's, never only the pid of one file. Says what it stopped
 * beyond the pairs; 1 — a keeper did not go.
 */
async function stopTheRest(mainRoot: string, repoName: string): Promise<number> {
  const keepers = await stopKeepers(mainRoot);
  const rest = await endStrays(mainRoot, repoName);
  if (keepers.stopped.length) {
    console.log(
      `Also stopped ${keepers.stopped.length === 1 ? "another keeper" : `${keepers.stopped.length} more keepers`} of this repository (pid ${keepers.stopped.join(", ")}).`,
    );
  }
  if (rest.ended || rest.postgres.length) {
    const what = [
      rest.ended && `${rest.ended} ${rest.ended === 1 ? "process" : "processes"}`,
      rest.postgres.length && `Postgres of ${rest.postgres.join(", ")}`,
    ].filter(Boolean);
    console.log(
      `Also stopped what was left running in ${repoCache(mainRoot, repoName)}: ${what.join("; ")}.`,
    );
  }
  if (rest.unread) {
    console.log(
      `The processes left in ${repoCache(mainRoot, repoName)} could not be read as they are (ps or lsof): none was stopped by their folder.`,
    );
  }
  for (const pid of keepers.left) {
    console.log(
      `The keeper pid ${pid} of ${mainRoot} did not exit after SIGTERM: \`kill -9 ${pid}\`, then run this again.`,
    );
  }
  return keepers.left.length ? 1 : 0;
}

/** The drafts left in `reviews/` with no pair behind them: archived under their branch's tip, each one said. */
async function archiveStray(mainRoot: string) {
  const dir = stateDir(mainRoot, "reviews");
  let names: string[] = [];
  try {
    names = readdirSync(dir).filter((n) => n.endsWith(".json"));
  } catch {
    return;
  }
  for (const name of names) {
    let branch: unknown;
    try {
      branch = (JSON.parse(readFileSync(join(dir, name), "utf8")) as { branch?: unknown }).branch;
    } catch {
      continue; // not a review: `clean` names it among what it keeps
    }
    if (typeof branch !== "string" || !branch || draftPath(mainRoot, branch) !== join(dir, name))
      continue;
    const tip = (await branchTip(mainRoot, branch)) ?? "0000000";
    const archived = archiveReview(mainRoot, branch, tip);
    if (archived) for (const line of archivedLines(branch, archived)) console.log(line);
  }
}

/** `clean` never deletes the person's drafts and recordings: it says what stays. */
function sayKept(kept: readonly string[]) {
  if (!kept.length) return;
  console.log(
    `Kept — this is your work, not Twinfork processes, \`clean\` leaves it:\n${kept.map((k) => `  ${k}`).join("\n")}`,
  );
}

/**
 * Every pair removed, the keeper stopped, folders nobody knows swept. A keeper of another
 * installation's build (`ForeignKeeper`) is not ours to stop: its pairs are
 * removed through it, its folders are not swept while it runs, and it is named with its pid and
 * how to stop it — exit 1, Twinfork is not stopped.
 */
async function cleanAll(): Promise<number> {
  const info = await repoInfo(process.cwd());
  const pairs = loadPairs(info.mainRoot);
  const foreign = await foreignKeeper(info.mainRoot);
  if (pairs.length) {
    const keeper = keeperOf(foreign?.keeper ?? (await ensureDaemon(info.mainRoot)));
    for (const p of pairs) {
      const done = await keeper.pairs.remove(p.hash);
      console.log(`Removed the review of ${p.branch}.`);
      if (done?.archived)
        for (const line of archivedLines(p.branch, done.archived)) console.log(line);
    }
  }
  if (!foreign) await stopDaemon(info.mainRoot);
  const left = foreign ? 0 : await stopTheRest(info.mainRoot, info.name);
  const swept = foreign ? [] : await sweepOrphans(info.mainRoot, info.name);
  // A draft of a branch that has no pair (its pair went another way) goes to the archive as well.
  if (!foreign) await archiveStray(info.mainRoot);
  const { kept, unreadable } = cleanLeftovers(info.mainRoot);
  console.log(
    foreign
      ? leftRunning(info.mainRoot, foreign)
      : "Twinfork stopped; processes, Postgres data and review worktrees removed.",
  );
  if (swept.length) {
    console.log(
      `Swept review folders Twinfork no longer knew (${swept.length}): ${swept.join(", ")}.`,
    );
  }
  sayKept(kept);
  if (unreadable.length) {
    console.log(
      `Could not parse review state files (${unreadable.length}): ${unreadable.join(", ")}.\nTheir worktrees and Postgres data are not removed — they are in ${dirname(pairDir(info.mainRoot, info.name, "x"))}; delete the folder by hand when they are not needed.`,
    );
  }
  return foreign ? 1 : left;
}

/**
 * `reset`: the repository as if Twinfork had never run in it. What goes is said first and the person agrees: unlike
 * `clean`, nothing is archived. A keeper that cannot be stopped (another installation's, or one that does not exit)
 * ends it before a file is deleted: it would write `.twinfork/state/` again.
 */
async function reset(yes: boolean): Promise<number> {
  const info = await repoInfo(process.cwd());
  const found = await traces(info);
  if (nothingIn(found)) {
    console.log(
      `Nothing of Twinfork in ${info.mainRoot}: the next \`npx twinfork\` is a first run.`,
    );
    return 0;
  }
  const foreign = await foreignKeeper(info.mainRoot);
  if (foreign) {
    const { pid } = foreign.keeper;
    throw new Error(
      `the pair keeper of ${info.mainRoot} (pid ${pid}) runs ${foreign.whose}, not this build — nothing is removed. Stop it: \`kill ${pid}\`, then run this again.`,
    );
  }
  const pairs = loadPairs(info.mainRoot);
  const size = found.cache ? diskUseKb(found.cache) : null;
  for (const line of resetPlan({
    root: info.mainRoot,
    reviews: pairs.map((p) => p.branch),
    traces: found,
    cache: found.cache ? { dir: homeShort(found.cache, homedir()), kb: size } : null,
  }))
    console.log(line);
  if (!yes) {
    if (!process.stdin.isTTY) {
      console.log("Not a terminal: nothing is removed. Run it with --yes.");
      return 1;
    }
    if (!/^y/i.test(await ask("Remove all of it? (y/N) "))) {
      console.log("Nothing is removed.");
      return 1;
    }
  }
  if (pairs.length) {
    const keeper = keeperOf(await ensureDaemon(info.mainRoot));
    for (const p of pairs) await keeper.pairs.remove(p.hash);
  }
  await stopDaemon(info.mainRoot);
  const left = await stopTheRest(info.mainRoot, info.name);
  if (left) return left;
  await wipe(info, found);
  for (const line of resetDone({
    name: info.name,
    tracked: found.tracked,
    ...(await leftBehind(info.mainRoot)),
    plugins: ADAPTERS.flatMap((a) => a.uninstall?.() ?? []),
  }))
    console.log(line);
  return 0;
}

/** What `clean --all` says of a keeper it leaves running: whose it is, its pid, how to stop it. */
const leftRunning = (mainRoot: string, foreign: ForeignKeeper) =>
  [
    `The pair keeper of ${mainRoot} (pid ${foreign.keeper.pid}) runs ${foreign.whose}, not this build; it is left running.`,
    `To stop it: \`kill ${foreign.keeper.pid}\` — then \`npx twinfork clean --all\` again sweeps what is left.`,
  ].join("\n");
