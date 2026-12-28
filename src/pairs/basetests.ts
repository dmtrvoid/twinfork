// Tests of base on the branch's code, run in a copy of the branch that is thrown away with the pair.
// A service the keeper runs beside the manager: it follows the pairs' events (as the proxies and
// the backend do), runs once per new commit of the branch in the background, and keeps the state the portal reads.
//
//   copy      git worktree of the branch's commit, in the pair's folder, locked as a review's own; kept between rounds and
//             moved with `checkout --detach`; its dependencies are its own (`install` runs in it: never a link to the pair's)
//   database  a fresh one on the branch version's Postgres, filled by the project's migrate and seed run in the copy
//   run       per test file the branch changed or deleted: base's version laid over the copy, the command, the report;
//             where base's version is red and the branch has one, the branch's version too (rule: src/basetests/rule.ts)
//   control   the would-be findings once more on base's own code (the copy checked out at base, installed again): red
//             there too — red before the branch, not judged; and the green files that reach changed code: only a test green
//             on both codes says the change is a refactoring (src/basetests/proof.ts)
//
// The working worktrees of the pair, the project's folder and every `node_modules` but the copy's are not touched.
import { EventEmitter } from "node:events";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { pickTests } from "../basetests/affected.js";
import { commandFor } from "../basetests/command.js";
import { parseJunit } from "../basetests/junit.js";
import { apartAsked, heldOnBase, passedOf, sameResult } from "../basetests/proof.js";
import {
  basePassNeeded,
  controlAsked,
  crossAsked,
  emptyJudgement,
  judge,
} from "../basetests/rule.js";
import { codeChanged, excludedTests, isTestFile, parseNameStatus } from "../basetests/select.js";
import type {
  BaseTestsState,
  ChangedTestFile,
  CodeDiff,
  FileProgress,
  FileRun,
  RunLetter,
  RunStage,
  TestCase,
  TestReach,
  TestsMode,
} from "../basetests/types.js";
import { SHOW_CODE_KINDS } from "../basetests/types.js";
import type { Config } from "../config/schema.js";
import {
  keepTestsTemplate,
  remakeTestsDatabase,
  repointToTestsDatabase,
  testsDatabaseFromTemplate,
  testsDatabaseUrl,
} from "../db/testdb.js";
import { detectTest } from "../detect/index.js";
import { otherDatabases, otherDatabaseWords } from "../detect/other-db.js";
import { fsProject } from "../detect/types.js";
import { buildEnv, databaseService } from "../env.js";
import { addWorktree, git, OWN_LOCK, removeWorktree } from "../git/index.js";
import { allocatePorts, releasePorts } from "../ports.js";
import { runCommand } from "../proc.js";
import type { PairLife } from "../proxy/registry.js";
import { Serial } from "../serial.js";
import type { Pair } from "../types.js";
import { pnpmFolder, withPnpm } from "./pnpm.js";
import { errorCause, pgInstance, runtime } from "./steps.js";
import { type TestsGraph, testsGraph } from "./tests-graph.js";
import { readTestsMode } from "./tests-mode.js";

/** A new commit runs by itself while the pair's last run took no longer than this. */
export const AUTO_LIMIT_MS = 2 * 60_000;
/** One command of the run (install, migrate, seed, a test file) is given this long. */
export const COMMAND_LIMIT_MS = 10 * 60_000;
/** At most this many files of code under one item, each diff clipped to this many characters. */
const KEPT_CODE_DIFFS = 4;
const CODE_DIFF_CHARS = 4_000;
/** The end of a command's output kept for the item, lines. */
const OUTPUT_LINES = 60;
const OUTPUT_CHARS = 6_000;

/** Where the pair's copy and its log live: inside the pair's folder, so removing the pair removes them. */
export const copyDir = (pair: Pair, repoName: string) => join(pair.dir, "basetests", repoName);
export const logFile = (pair: Pair) => join(pair.dir, "basetests", "run.log");
/** A test file's path names that file, not a pattern: `app/[slug]/page.test.tsx` is no glob over `app/s/…`. */
const LITERAL = { GIT_LITERAL_PATHSPECS: "1" };
/** What a run of the pair's tests is of: its two commits (`BaseTestsState.key`). */
export const keyOf = (pair: Pair) => `${pair.sides.base.sha} ${pair.sides.branch.sha}`;

/** A run that failed in `stage`: the stage and the words go on screen. */
class StageFailure extends Error {
  constructor(
    readonly stage: RunStage,
    message: string,
    readonly code: number | null = null,
  ) {
    super(message);
  }
}

const tail = (lines: string[]) => lines.slice(-OUTPUT_LINES).join("\n").slice(-OUTPUT_CHARS);

/** The pairs as the runner follows them: their events, and a stop that waits for the work in the pair's folder. */
export interface PairsToFollow extends PairLife {
  beforeStop(work: (pair: Pair) => Promise<void>): void;
}

export class BaseTestsRunner extends EventEmitter<{ change: [string] }> {
  private readonly states = new Map<string, BaseTestsState>();
  private readonly runs = new Map<string, AbortController>();
  private readonly line = new Serial();
  /** How long each pair's last finished run took, per mode, ms. */
  private readonly durations = new Map<string, Partial<Record<TestsMode, number>>>();
  /** The command of a pair whose config has no `test` line, by the pair's commits. */
  private readonly found = new Map<string, { key: string; test: Config["test"] }>();
  /** The pairs' «Run on every commit» set on the screen (on when absent). */
  private readonly auto = new Map<string, boolean>();
  /** A — base's version of a file on base's own code — by base commit, command and file: the same for every pair. */
  private readonly controls = new Map<string, FileRun>();
  private closed = false;

  constructor(
    private readonly mainRoot: string,
    private readonly repoName: string,
    private readonly config: () => Config,
    /** `autoLimitMs`: how long a pair's last run may have taken for a new commit to run by itself (tests set it). */
    private readonly opts: { autoLimitMs?: number } = {},
  ) {
    super();
  }

  /** The state of the pair's last run (the one for its commits, or the older one still on screen); none — never run. */
  get(hash: string): BaseTestsState | undefined {
    return this.states.get(hash);
  }

  /**
   * `current`: the pairs the keeper already has (it came up with them); a pair that is up gets its run without a new event.
   * A stop of a pair (a removal, a merge, a discard and `clean` stop it first) waits for its run and takes its copy away.
   */
  follow(pairs: PairsToFollow, current: Pair[] = []): void {
    pairs.on("change", (pair) => this.look(pair));
    pairs.on("removed", (hash) => this.drop(hash));
    pairs.beforeStop((pair) => this.takeCopy(pair));
    for (const pair of current) this.look(pair);
  }

  /** How the pair's tests run; none — they do not: `test: null` in the config, or the project has none. */
  testOf(pair: Pair, config: Config = this.config()): Config["test"] {
    if (config.test !== undefined) return config.test;
    // No line is no word of the person's: the config was written before the field, or when the project had no tests. They run
    // as `init` would have them run on base today; a branch that brings the first — past a script base does not have.
    const key = keyOf(pair);
    const had = this.found.get(pair.hash);
    if (had?.key === key) return had.test;
    const { base, branch } = pair.sides;
    if (!existsSync(base.dir) || !existsSync(branch.dir)) return undefined;
    const test =
      detectTest(fsProject(base.dir)) ?? detectTest(fsProject(branch.dir), { past: true });
    this.found.set(pair.hash, { key, test });
    return test;
  }

  /** The pair's run, if one goes, is cut short and has ended: none of its commands writes to the pair's folder any more. */
  async settle(hash: string): Promise<void> {
    this.cut(hash);
    await this.line.settled(hash);
  }

  /** «Run again» / «▶ Run tests»: whatever the state, a new run on the pair's commits — also one that waits for a click. */
  again(pair: Pair): void {
    this.states.delete(pair.hash);
    this.look(pair, true);
  }

  /** «■ Stop»: the run is cut short and says «stopped» — not «failed», not «clean». */
  stop(hash: string): void {
    const s = this.states.get(hash);
    if (s?.phase !== "running") return;
    s.phase = "stopped";
    s.endedAt = Date.now();
    delete s.now;
    this.cut(hash);
    this.emit("change", hash);
  }

  /**
   * The pair's «Run on every commit»: off — a new commit waits for «▶ Run tests»; on — it runs while the pair's
   * last run took no more than `AUTO_LIMIT_MS`. Kept while the keeper lives.
   */
  setAuto(hash: string, on: boolean): void {
    this.auto.set(hash, on);
    const s = this.states.get(hash);
    if (s) {
      s.auto = on;
      this.emit("change", hash);
    }
  }

  /** The repository's mode changed: the pair runs again in it. */
  modeChanged(pair: Pair): void {
    this.again(pair);
  }

  /** The keeper goes down: runs are cut short (their commands' process groups end), nothing starts. */
  close(): void {
    this.closed = true;
    for (const c of this.runs.values()) c.abort();
  }

  private look(pair: Pair, force = false): void {
    if (this.closed) return;
    let config: Config;
    try {
      config = this.config();
    } catch {
      return; // a broken config is said by the pair's own steps
    }
    const up = pair.desired === "running" && pair.status === "ready";
    const test = up ? this.testOf(pair, config) : undefined;
    const have = this.states.get(pair.hash);
    if (!test) {
      // Stopped or off: a run in flight is cut short, the state it leaves says «running» no more.
      if (this.runs.has(pair.hash)) this.cut(pair.hash);
      return;
    }
    if (have?.key === keyOf(pair)) return;
    this.cut(pair.hash);
    const mode = readTestsMode(this.mainRoot);
    const lastMs = this.durations.get(pair.hash)?.[mode];
    const auto = this.auto.get(pair.hash) ?? true;
    // A new commit runs by itself unless the pair's last run took over the limit or its «Run on every commit» is off; the
    // first run of a pair always goes.
    const limit = this.opts.autoLimitMs ?? AUTO_LIMIT_MS;
    const wait = !force && (!auto || (lastMs !== undefined && lastMs > limit)) && !!have;
    const ctl = new AbortController();
    this.runs.set(pair.hash, ctl);
    const key = keyOf(pair);
    this.states.set(pair.hash, {
      key,
      sha: pair.sides.branch.sha,
      phase: wait ? "waiting" : "running",
      startedAt: Date.now(),
      files: [],
      command: test.command,
      cases: null,
      mode,
      auto,
      ...(lastMs !== undefined ? { lastMs } : {}),
    });
    this.emit("change", pair.hash);
    void this.line
      .run(pair.hash, () => this.run(pair, config, ctl.signal, wait))
      .catch((e) =>
        console.error(`twinfork: ${pair.branch}: tests of base: ${(e as Error).message}`),
      )
      .finally(() => {
        if (this.runs.get(pair.hash) === ctl) this.runs.delete(pair.hash);
      });
  }

  private cut(hash: string): void {
    this.runs.get(hash)?.abort();
    this.runs.delete(hash);
  }

  /**
   * The pair stops: its run has ended, the
   * copy goes — the folder and its entry in git. The state stays: what was judged of these commits is still true after a start.
   */
  private async takeCopy(pair: Pair): Promise<void> {
    await this.settle(pair.hash);
    // A project without the field, or a pair never run, has no copy: git is not even asked.
    const dir = copyDir(pair, this.repoName);
    if (!existsSync(dir)) return;
    await removeWorktree(this.mainRoot, dir).catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }

  /** The pair is gone (its stop took the copy away): its state is forgotten. */
  private drop(hash: string): void {
    this.states.delete(hash);
    this.found.delete(hash);
  }

  private async run(pair: Pair, config: Config, signal: AbortSignal, wait = false): Promise<void> {
    const test = this.testOf(pair, config);
    if (!test) return;
    const key = keyOf(pair);
    const log = logFile(pair);
    mkdirSync(join(pair.dir, "basetests"), { recursive: true });
    writeFileSync(log, "");
    const say = (l: string) => appendFileSync(log, `${l}\n`);
    const patch = (p: Partial<BaseTestsState>) => {
      const s = this.states.get(pair.hash);
      if (!s || s.key !== key) return;
      Object.assign(s, p);
      this.emit("change", pair.hash);
    };
    let stage: RunStage = "copy";
    /** Ports the copy's services are given: free ones, nobody's — the branch's live app is not reachable from the copy. */
    let held: number[] = [];
    try {
      const st = pair.sides.branch;
      const base = pair.sides.base.sha;
      // 1. what the branch did, and the files of the run by the mode: All — every unit test; Affected — the test
      //    files the branch touched and the ones that reach the code it changed through imports
      const names = parseNameStatus(
        await git(
          this.mainRoot,
          ["diff", "--name-status", "-z", "--no-renames", "--diff-filter=AMD", base, st.sha],
          { signal },
        ),
      );
      const exclude = test.exclude ?? [];
      const excluded = excludedTests(names, exclude);
      if (excluded.length) {
        patch({ excluded });
        say(`excluded by test.exclude (not run): ${excluded.join(", ")}`);
      }
      const want = this.states.get(pair.hash)?.mode ?? "all";
      let graph: TestsGraph | undefined;
      const graphOf = () => {
        graph ??= testsGraph(st.dir);
        return graph;
      };
      const mode = want === "affected" && graphOf().capped ? "all" : want;
      if (mode !== want)
        say("the tree is larger than the import graph walks: All instead of Affected");
      const tree =
        mode === "all"
          ? (await git(this.mainRoot, ["ls-tree", "-r", "-z", "--name-only", st.sha], { signal }))
              .split("\0")
              .filter(Boolean)
          : [];
      const picked = pickTests({
        mode,
        tree,
        changed: names,
        exclude,
        ...(mode === "affected" ? { importers: (p: string) => graphOf().importers(p) } : {}),
      });
      const files: ChangedTestFile[] = [];
      for (const f of picked) {
        const diff =
          f.change === "modified" || f.change === "deleted"
            ? await git(this.mainRoot, ["diff", "--no-renames", base, st.sha, "--", f.path], {
                signal,
                env: LITERAL,
              })
            : "";
        files.push({ path: f.path, change: f.change, diff });
      }
      const progress: FileProgress[] = picked.map((f) => ({
        path: f.path,
        change: f.change,
        why: f.why,
        state: "queued",
      }));
      patch({ files, progress, mode });
      say(
        `mode ${mode}: ${files.map((f) => `${f.path} (${f.change})`).join(", ") || "no test files"}`,
      );
      // waiting for «▶ Run tests» (the last run took over the limit, or «Run on every commit» is off): the files are known
      if (wait) return;
      if (!files.length) {
        patch({
          phase: "done",
          endedAt: Date.now(),
          judgement: emptyJudgement(),
          cases: 0,
        });
        return;
      }
      // A database other than Postgres: the copy's commands — install, migrate, seed, the
      // tests themselves — would get its address as it is and work in the person's own database. None runs: every file is
      // «not run — not judged», the log says why.
      const other = otherDatabases([fsProject(this.mainRoot), fsProject(st.dir)], config);
      if (other.length) {
        say(otherDatabaseWords(other, config, "tests"));
        patch({
          phase: "done",
          endedAt: Date.now(),
          judgement: emptyJudgement({
            unjudged: files.map((f) => ({ path: f.path, why: "base-not-run" as const })),
          }),
          cases: null,
        });
        return;
      }
      // the branch's own code beside the tests: shown under the item (what the test was changed with)
      const code = codeChanged(
        await git(this.mainRoot, ["diff", "--numstat", "-z", "--no-renames", base, st.sha], {
          signal,
        }),
      );
      patch({ alongside: code });
      // 2. the copy
      const dir = copyDir(pair, this.repoName);
      say(`$ copy of ${st.sha.slice(0, 7)} → ${dir}`);
      const makeCopy = () =>
        addWorktree(this.mainRoot, dir, st.sha, `${OWN_LOCK} ${pair.branch} (base tests)`, signal);
      /** The tests' database as migrate and seed left it on the copy's code now is kept as a template (4). */
      let template = false;
      /** The copy at `sha`, as git has it: what a run left (files laid over, reports) is gone; ignored files stay. */
      const resetTo = async (sha: string) => {
        await git(dir, ["checkout", "--detach", "--force", sha], { signal });
        await git(dir, ["clean", "-fdq"], { signal });
        template = false; // another code: its own migrations, its own seed
      };
      try {
        if (existsSync(join(dir, ".git"))) await resetTo(st.sha);
        else await makeCopy();
      } catch (e) {
        signal.throwIfAborted();
        // a copy left half-made (a removal cut short) or taken out of git: made again, once
        say(`copy unusable (${(e as Error).message.split("\n")[0]}): made again`);
        await removeWorktree(this.mainRoot, dir).catch(() => {});
        rmSync(dir, { recursive: true, force: true });
        await makeCopy();
      }
      // 3. the copy's own dependencies, every round: what `install` reads is its business
      const { env, ports } = await this.env(pair, config);
      held = ports;
      let pnpm: string | undefined;
      const exec = async (command: string, onStage: RunStage, extra?: Record<string, string>) => {
        signal.throwIfAborted();
        stage = onStage;
        patch({ stage });
        say(`$ ${command}`);
        const out: string[] = [];
        const limit = AbortSignal.any([signal, AbortSignal.timeout(COMMAND_LIMIT_MS)]);
        const r = await runCommand(command, {
          cwd: dir,
          env: withPnpm({ ...env, ...extra }, pnpm),
          signal: limit,
          onLine: (l) => {
            out.push(l);
            say(l);
          },
        });
        signal.throwIfAborted();
        // killed by a signal while the run goes on: the limit (ours) or the system's (an out-of-memory kill)
        const timedOut = r.signal !== null && limit.aborted;
        return { code: r.signal ? null : r.code, signal: r.signal, timedOut, out };
      };
      const must = async (command: string, onStage: RunStage) => {
        const r = await exec(command, onStage);
        if (r.code !== 0) {
          const cause = errorCause(r.out.slice(-50));
          throw new StageFailure(
            onStage,
            r.code === null
              ? r.timedOut
                ? `${command}: stopped after ${COMMAND_LIMIT_MS / 60_000} min`
                : `${command}: ended by ${r.signal ?? "a signal"}`
              : `exit code ${r.code}${cause ? `: ${cause}` : ""}`,
            r.code,
          );
        }
      };
      /** For the code the copy now holds: which pnpm it asks for is a part of it. */
      const install = async () => {
        pnpm = await pnpmFolder(dir, env, signal, say);
        if (config.install) await must(config.install, "install");
      };
      await install();
      // 4. a fresh database for the tests — before every run of a file, so one file's rows are not the next one's (and the
      //    branch's version of a file does not run on what base's version of it left). Migrate and seed run once per code of
      //    the copy: what they left is kept as a template, the next runs take a copy of it; the pass on base's code (6)
      //    migrates again.
      const freshDatabase = async () => {
        if (!config.database) return;
        signal.throwIfAborted();
        stage = "database";
        patch({ stage });
        const inst = pgInstance(pair, "branch", config.database.url);
        if (template) {
          say("$ fresh database from the template of this code");
          await testsDatabaseFromTemplate(inst);
          return;
        }
        say("$ fresh database on the branch version's Postgres");
        await remakeTestsDatabase(inst);
        if (config.migrate) await must(config.migrate, "database");
        if (config.seed) await must(config.seed, "database");
        await keepTestsTemplate(inst);
        template = true;
      };
      // 5. the runs, file by file (a JUnit report of node's runner does not say which file a test is in: one command per file).
      //    B — base's version on the branch's code (an untouched file is base's own), C — the branch's version where B is red,
      //    and every new file
      const report = test.report ? join(dir, test.report) : undefined;
      const runOne = async (f: ChangedTestFile, run: RunLetter): Promise<FileRun> => {
        patch({ now: { run, file: f.path } });
        await freshDatabase();
        if (report) rmSync(report, { force: true });
        const r = await exec(commandFor(test.command, f.path), "run");
        let cases: TestCase[] = [];
        if (report && existsSync(report)) cases = parseJunit(readFileSync(report, "utf8"), f.path);
        const ok = r.code === 0 && cases.every((c) => c.ok);
        const lines = r.timedOut
          ? [...r.out, `(stopped after ${COMMAND_LIMIT_MS / 60_000} min)`]
          : r.signal
            ? [...r.out, `(ended by ${r.signal})`]
            : r.out;
        return { ok, cases, output: tail(lines), ...(r.code === null ? { cut: true } : {}) };
      };
      const mark = (path: string, p: Partial<FileProgress>) => {
        const s = this.states.get(pair.hash);
        const at = s?.key === key ? s.progress?.find((x) => x.path === path) : undefined;
        if (!at) return;
        Object.assign(at, p);
        this.emit("change", pair.hash);
      };
      const baseRuns = new Map<string, FileRun>();
      const branchRuns = new Map<string, FileRun>();
      /** The run a file's verdict stands on: C for a file only the branch has, B for base's version. */
      const onBranch = (f: ChangedTestFile) =>
        (f.change === "added" ? branchRuns : baseRuns).get(f.path);
      for (const f of files) {
        const t0 = Date.now();
        mark(f.path, { state: "running" });
        if (f.change === "added") {
          branchRuns.set(f.path, await runOne(f, "c"));
        } else if (f.change === "untouched") {
          baseRuns.set(f.path, await runOne(f, "b"));
        } else {
          await git(dir, ["checkout", base, "--", f.path], { signal, env: LITERAL });
          baseRuns.set(f.path, await runOne(f, "b"));
          // and back to what the branch has: its own version, or nothing where it deleted the file
          if (f.change === "modified")
            await git(dir, ["checkout", st.sha, "--", f.path], { signal, env: LITERAL });
          else await git(dir, ["rm", "-qf", "--", f.path], { signal, env: LITERAL });
          if (f.change === "modified" && !baseRuns.get(f.path)?.ok)
            branchRuns.set(f.path, await runOne(f, "c"));
        }
        const ok = onBranch(f)?.ok;
        mark(f.path, { state: "done", ms: Date.now() - t0, ...(ok !== undefined ? { ok } : {}) });
      }
      // 6. the pass on base's own code, in the same copy with base's own dependencies: A — base's version, for the files whose
      //    kind turns on it (the control: red there too, red before the branch) and for the green ones that reach code the branch
      //    changed (proof.ts); D — the cross run: the branch's version of a changed or new file on base's code. A of a file is
      //    the same for every pair and round on this base commit: a result this keeper already has is taken again. The pass
      //    happens when a kind (`basePassNeeded`) or a proof still needs it; once it happens, D is taken of every changed and
      //    new green file.
      const control = new Map<string, FileRun>();
      const controlKey = (path: string) => `${base} ${test.command} ${path}`;
      let judgement = judge(files, { base: baseRuns, branch: branchRuns, control });
      // The code the branch changed (not tests): what a test reaches says what it proves (7, 8).
      const changedCode = new Set(
        names.filter((n) => n.status !== "D" && !isTestFile(n.path)).map((n) => n.path),
      );
      const reachOf = new Map<string, string[]>();
      const reaches = (path: string): string[] => {
        let r = reachOf.get(path);
        if (!r) {
          r = changedCode.size ? graphOf().reaches(path, changedCode) : [];
          reachOf.set(path, r);
        }
        return r;
      };
      // Green on the branch's code and reaching what changed: the old behaviour holds only if it is green on base's too.
      const proving = files.filter(
        (f) => f.change !== "deleted" && onBranch(f)?.ok && reaches(f.path).length > 0,
      );
      const wanted = new Set([
        ...controlAsked(judgement),
        ...proving.filter((f) => f.change !== "added").map((f) => f.path),
      ]);
      for (const path of wanted) {
        const had = this.controls.get(controlKey(path));
        if (had) control.set(path, had);
      }
      if (control.size) {
        say(`control on base ${base.slice(0, 7)} known: ${[...control.keys()].join(", ")}`);
        judgement = judge(files, { base: baseRuns, branch: branchRuns, control });
      }
      const cross = new Map<string, FileRun>();
      /** The copy holds base's own code with base's own dependencies. */
      let atBase = false;
      const layBase = async () => {
        await resetTo(base);
        await install();
        atBase = true;
      };
      const asked = files.filter((f) => wanted.has(f.path) && !control.has(f.path));
      const passOnBase = async () => {
        say(
          `$ pass on base ${base.slice(0, 7)}: control ${asked.map((f) => f.path).join(", ") || "none"}`,
        );
        await layBase();
        for (const f of asked) {
          const r = await runOne(f, "a");
          control.set(f.path, r);
          this.controls.set(controlKey(f.path), r);
        }
        for (const path of crossAsked(files, { branch: branchRuns })) {
          const f = files.find((x) => x.path === path) as ChangedTestFile;
          await git(dir, ["checkout", st.sha, "--", path], { signal, env: LITERAL });
          cross.set(path, await runOne(f, "d"));
          if (f.change === "added")
            await git(dir, ["rm", "-qf", "--", path], { signal, env: LITERAL });
          else await git(dir, ["checkout", base, "--", path], { signal, env: LITERAL });
        }
        judgement = judge(files, { base: baseRuns, branch: branchRuns, control, cross });
      };
      if (basePassNeeded(files, { base: baseRuns, branch: branchRuns, control }, judgement))
        await passOnBase();
      else if (asked.length || proving.some((f) => f.change !== "untouched"))
        // Only a proof waits for it: every kind is settled, so a base that does not install takes no judgement away — the
        // files it left without a result on base's code say nothing (proof.ts).
        await passOnBase().catch((e: Error) => {
          signal.throwIfAborted();
          say(`pass on base stopped (${e.message}): no proof from the tests`);
        });
      // 7. the code the branch changed that an item's test reaches (shown under «locked», «loosened», «changed»)
      const codeDiffs: Record<string, CodeDiff[]> = {};
      const shows = judgement.findings.filter((f) => SHOW_CODE_KINDS.has(f.kind));
      if (shows.length && changedCode.size) {
        for (const f of shows) {
          const reached = reaches(f.path).slice(0, KEPT_CODE_DIFFS);
          const out: CodeDiff[] = [];
          for (const path of reached) {
            const diff = await git(
              this.mainRoot,
              ["diff", "--no-renames", base, st.sha, "--", path],
              {
                signal,
                env: LITERAL,
              },
            );
            out.push({
              path,
              diff:
                diff.length > CODE_DIFF_CHARS ? `${diff.slice(0, CODE_DIFF_CHARS)}\n… (cut)` : diff,
            });
          }
          if (out.length) codeDiffs[f.path] = out;
        }
      }
      // 8. every test file that reaches changed code, with what its runs said: whether a change is a refactoring (proof.ts)
      const reach: Record<string, TestReach> = {};
      for (const f of files) {
        if (f.change === "deleted") continue;
        const code = reaches(f.path);
        if (!code.length) continue;
        const run = onBranch(f);
        const a = heldOnBase(control.get(f.path), run);
        const d = heldOnBase(cross.get(f.path), branchRuns.get(f.path));
        reach[f.path] = {
          code,
          ...(run?.cases.length ? { passed: passedOf(run) } : {}),
          ...(typeof a === "boolean" ? { a } : {}),
          ...(typeof d === "boolean" ? { d } : {}),
          // With a report the command that failed and named no test gave no result there (the runner is not on base): what a
          // report would tell is not asked for again.
          ...(!report && (a === "unclear" || d === "unclear") ? { unclear: true as const } : {}),
        };
      }
      // A test that differs reaches several changed files, and another test calls some of them the same: those files alone are laid
      // over base's code, and it runs once more — what gives base's own result differs by the rest. One run a test, whatever the
      // number of files.
      const soFar = this.states.get(pair.hash);
      const apart = soFar?.key === key ? apartAsked({ ...soFar, judgement, reach }) : null;
      if (apart)
        try {
          say(`$ apart on base ${base.slice(0, 7)} with ${apart.code.join(", ")} of the branch`);
          if (!atBase) await layBase();
          await git(dir, ["checkout", st.sha, "--", ...apart.code], { signal, env: LITERAL });
          for (const path of apart.tests) {
            const f = files.find((x) => x.path === path) as ChangedTestFile;
            const r = reach[path] as TestReach;
            // The run on base's code that made it differ: the branch's version of the file, else base's own.
            const letter = r.d === false ? "d" : "a";
            const onBase = (letter === "d" ? cross : control).get(path);
            if (letter === "d")
              await git(dir, ["checkout", st.sha, "--", path], { signal, env: LITERAL });
            if (onBase && sameResult(onBase, await runOne(f, letter)))
              r.apart = r.code.filter((c) => apart.code.includes(c));
          }
          await resetTo(base);
        } catch (e) {
          signal.throwIfAborted();
          say(`apart stopped (${(e as Error).message}): which file it differs by is not told`);
        }
      const count = [...baseRuns.values()].reduce((n, r) => n + r.cases.length, 0);
      const endedAt = Date.now();
      const took = endedAt - (this.states.get(pair.hash)?.startedAt ?? endedAt);
      this.durations.set(pair.hash, { ...this.durations.get(pair.hash), [mode]: took });
      patch({
        phase: "done",
        stage: undefined,
        now: undefined,
        endedAt,
        judgement,
        codeDiffs,
        reach,
        cases: report ? count : null,
      });
    } catch (e) {
      if (signal.aborted) {
        // cut short by a newer run, a stop or the keeper going down: that one speaks, not this
        const s = this.states.get(pair.hash);
        if (s?.key === key && s.phase === "running" && !this.runs.has(pair.hash))
          this.states.delete(pair.hash);
        // «■ Stop» left it «stopped»: what was being run is no longer
        if (s?.key === key && s.phase === "stopped") delete s.now;
        return;
      }
      const f = e instanceof StageFailure ? e : new StageFailure(stage, (e as Error).message);
      say(`failed in ${f.stage}: ${f.message}`);
      patch({
        phase: "failed",
        stage: f.stage,
        endedAt: Date.now(),
        error: f.message,
        code: f.code,
      });
    } finally {
      releasePorts(held);
    }
  }

  /** The environment of the commands in the copy: the project's own, with the tests' database as `database.env`. */
  private async env(
    pair: Pair,
    config: Config,
  ): Promise<{ env: Record<string, string>; ports: number[] }> {
    const rt = runtime(pair, "branch", config);
    if (rt.dbUrl) rt.dbUrl = testsDatabaseUrl(rt.dbUrl);
    // The services' ports the copy's commands are told are free ones, not the branch's live app's: a test that listens on
    // `PORT` binds, one that calls `API_URL` finds nothing — the live app writes to the working database.
    const names = Object.keys(rt.ports);
    const ports = await allocatePorts(names.length, [
      ...Object.values(rt.ports),
      ...Object.values(rt.proxyPorts ?? {}),
    ]);
    rt.ports = Object.fromEntries(names.map((n, i) => [n, ports[i] as number]));
    rt.proxyPorts = undefined;
    const env = buildEnv(
      this.mainRoot,
      config,
      { ...rt, tag: `${pair.hash}-tests` },
      databaseService(this.mainRoot, config, rt.dir),
    );
    if (rt.dbPort) repointToTestsDatabase(env, rt.dbPort);
    return { env, ports };
  }
}
