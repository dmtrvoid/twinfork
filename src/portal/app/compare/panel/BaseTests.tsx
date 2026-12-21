// The tests of base on the branch's code in the panel.
// - `TestsSection`: the section «Tests» after Behaviour — «TESTS · N · K critical», «✓ Accept N» for the ones that are not
//   critical (the critical ones one by one), the items (critical first), the line of the run under them.
// - `BaseTestBody`: card A, the body of a test item's card — words only (what the test expected, what the branch gives, what
//   to decide); no code in the panel.
// - `TestsStatus`: the line of the run — the mode (All / Affected) and why each file is in it, the progress with «■ Stop», a
//   new commit that waits for «▶ Run tests», a run that failed or was stopped, what is said but is not an item.
// - `TestsNote`: the head's note beside the count («tests running…», «⚠ tests not run»).
// - `TestCard`: the code of a test item, a window over the lower half of the canvas, its top edge drawn by the hand: the whole
//   failure, the diff, the four runs, the code changed with it. It opens by itself at a critical item, at the others with Z.
import { Check, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { changedLines, type DiffLine, diffLines } from "../../../../basetests/diff.js";
import {
  type FileProgress,
  type FourRuns,
  isCriticalTest,
  RUN_LETTERS,
  type TestsMode,
} from "../../../../basetests/types.js";
import { type TestsLine, testsLine } from "../../../../compare/basetests.js";
import type { BaseTestEntry } from "../../../../compare/list.js";
import { pickedEntry } from "../../../../compare/rows.js";
import {
  STAGE_WORDS,
  testsWord,
  testWordsParts,
  BASE_TESTS_WORDS as W,
} from "../../../../text/basetests-words.js";
import { createStore } from "../../store";
import { BandHandle } from "../BandHandle";
import { drop, escTop, raise } from "../esc-order";
import { ItemTile } from "../ItemTile";
import { useCompare } from "../model";

/** The line of state as the screen says it now (the keeper's state against the branch's commit on screen). */
export function useTestsLine(): TestsLine {
  const { state } = useCompare();
  return testsLine(state.baseTests, state.pair?.sides.branch.sha);
}

const LINE_TONE: Record<DiffLine["kind"], string> = {
  add: "bg-kind-added-soft text-kind-added-ink",
  del: "bg-kind-removed-soft text-kind-removed-ink",
  ctx: "text-muted-foreground",
  hunk: "text-muted-foreground",
};
const LINE_MARK: Record<DiffLine["kind"], string> = { add: "+", del: "-", ctx: " ", hunk: "" };

function DiffRows({ lines, numbers }: { lines: DiffLine[]; numbers?: boolean }) {
  return (
    <div
      className="overflow-x-auto rounded-md font-mono text-caption leading-snug"
      data-testid="test-diff"
    >
      {lines.map((l, i) => (
        <div
          // a diff has no stable id of its own: its place in the text is it
          // biome-ignore lint/suspicious/noArrayIndexKey: see above
          key={i}
          data-line={l.kind}
          className={cn("flex gap-1.5 px-1.5 whitespace-pre", LINE_TONE[l.kind])}
        >
          {numbers && (
            <span className="w-6 shrink-0 text-right tabular-nums opacity-60">{l.at ?? ""}</span>
          )}
          <span>{l.kind === "hunk" ? l.text : `${LINE_MARK[l.kind]}${l.text}`}</span>
        </div>
      ))}
    </div>
  );
}

function Block({
  label,
  tone,
  children,
}: {
  label: string;
  tone?: "bad" | "good";
  children: React.ReactNode;
}) {
  return (
    <div className="mt-1.75">
      <div
        className={cn(
          "mb-0.75 text-caption font-medium tracking-wide uppercase",
          tone === "bad" && "text-kind-removed-ink",
          tone === "good" && "text-kind-added-ink",
          !tone && "text-muted-foreground",
        )}
      >
        {label}
      </div>
      {children}
    </div>
  );
}

/** The word on a critical test item's title — accepted one by one. */
export function CriticalChip() {
  return (
    <span
      data-testid="critical"
      className="ml-1.5 inline-block rounded-sm bg-kind-removed px-1 align-[1px] text-[9.5px] leading-3.75 font-bold tracking-wide text-white"
    >
      {W.critical}
    </span>
  );
}

/** The four runs of the file, the ones it had: «base's test · main ✓». */
function Runs({ runs }: { runs: FourRuns }) {
  const had = RUN_LETTERS.filter((r) => runs[r] !== undefined);
  if (!had.length) return null;
  return (
    <Block label={W.fourRuns}>
      <ul
        className="m-0 flex list-none flex-col p-0 font-mono text-caption"
        data-testid="test-runs"
      >
        {had.map((r) => (
          <li key={r} data-run={r} data-ok={runs[r] ? "" : undefined} className="flex gap-2">
            <span className="w-36 shrink-0 text-muted-foreground">{W.run[r]}</span>
            <span className={runs[r] ? "text-kind-added-ink" : "text-kind-removed-ink"}>
              {runs[r] ? `✓ ${W.runGreen}` : `✗ ${W.runRed}`}
            </span>
          </li>
        ))}
      </ul>
    </Block>
  );
}

/**
 * Card A: the body of a test item's card in the panel — words only, no code:
 * what the test expected and what the branch gives, from the runner's output, then what to decide. The code is the window over
 * the canvas (`TestCard`).
 */
export function BaseTestBody({ entry }: { entry: BaseTestEntry }) {
  const kind = entry.change;
  const critical = isCriticalTest(entry);
  const added = changedLines(entry.diff)
    .filter((l) => l.kind === "add")
    .map((l) => l.text);
  const parts = testWordsParts({ ...entry, added });
  return (
    <div
      data-base-test={kind}
      data-critical={critical ? "" : undefined}
      className="mt-1.75 text-meta"
    >
      <p className="m-0" data-testid="test-words">
        {parts.map((p, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the words of one sentence, in a fixed order
          <span key={i} className={p.bold ? "font-semibold" : undefined}>
            {p.text}
          </span>
        ))}
      </p>
      <p
        className={cn("mt-1.5 mb-0", critical ? "text-kind-removed-ink" : "text-muted-foreground")}
        data-testid="test-hint"
      >
        {W.hint[kind] ?? W.acceptHint}
      </p>
    </div>
  );
}

/** The head's note beside the count: nothing when the tests are not asked for, or ran and said what they said. */
export function TestsNote() {
  const line = useTestsLine();
  if (line.kind === "running") {
    return (
      <span data-testid="tests-note" data-tests="running">
        {` · ${W.headRunning}`}
      </span>
    );
  }
  if (line.kind === "failed" || line.kind === "waiting" || line.kind === "stopped") {
    return (
      <span data-testid="tests-note" data-tests={line.kind} className="text-kind-changed-ink">
        {` · ${line.kind === "stopped" ? W.headStopped : W.headNotRun}`}
      </span>
    );
  }
  return null;
}

/** Why a file is in the run: what the branch did to it, or the first file of its way of imports. */
const whyWords = (p: FileProgress): string =>
  p.why.kind === "imports" ? W.whyImports(p.why.chain.at(-1) ?? "") : (W.why[p.why.kind] ?? "");

/** The files of the run, each with its state: ✓ / ✗ / going / queued, its time, why it is there. */
function FileList({ progress, why }: { progress: FileProgress[]; why: boolean }) {
  return (
    <ul
      className="m-0 mt-1.5 flex list-none flex-col p-0 font-mono text-caption leading-relaxed"
      data-testid="tests-files"
    >
      {progress.map((p) => (
        <li
          key={p.path}
          data-file={p.path}
          data-state={p.state}
          className="flex items-center gap-1.5"
        >
          {p.state === "running" ? (
            <Loader2
              className="size-2.75 shrink-0 animate-spin text-muted-foreground"
              aria-hidden
            />
          ) : p.state === "queued" ? (
            <span className="w-2.75 shrink-0 text-center text-muted-foreground">·</span>
          ) : p.ok ? (
            <span className="w-2.75 shrink-0 text-center text-kind-added-ink">✓</span>
          ) : (
            <span className="w-2.75 shrink-0 text-center text-kind-removed-ink">✗</span>
          )}
          <span
            className={cn("min-w-0 truncate", p.state === "queued" && "text-muted-foreground")}
            title={p.path}
          >
            {p.path.split("/").pop()}
          </span>
          <span className="ml-auto shrink-0 text-muted-foreground">
            {why
              ? whyWords(p)
              : p.state === "queued"
                ? W.queued
                : p.ms !== undefined
                  ? W.took(p.ms)
                  : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The switch of the mode: All (the default) or Affected — the run goes again in the other. */
function ModeSwitch({ mode, files }: { mode: TestsMode; files: number }) {
  const { actions } = useCompare();
  const one = (m: TestsMode, label: string) => (
    <button
      type="button"
      data-testid={`tests-mode:${m}`}
      aria-pressed={mode === m}
      onClick={() => mode !== m && actions.setTestsMode(m)}
      className={cn(
        "flex-1 cursor-pointer rounded-md border-0 px-2 py-1 text-left text-meta",
        mode === m
          ? "bg-sunk font-medium text-foreground ring-1 ring-border ring-inset"
          : "bg-transparent text-muted-foreground",
      )}
    >
      {label}
      {mode === m && (
        <span className="ml-1.5 font-normal text-muted-foreground">{W.modeFiles(files)}</span>
      )}
    </button>
  );
  return (
    <div
      className="flex gap-1 rounded-lg p-0.5 ring-1 ring-border ring-inset"
      data-testid="tests-mode"
    >
      {one("all", W.modeAll)}
      {one("affected", W.modeAffected)}
    </div>
  );
}

function AutoToggle({ on }: { on: boolean }) {
  const { actions } = useCompare();
  return (
    <label className="flex cursor-pointer items-center gap-1.5 text-meta text-muted-foreground">
      <input
        type="checkbox"
        data-testid="tests-auto"
        checked={on}
        onChange={(e) => actions.setTestsAuto(e.target.checked)}
        className="size-3.25 accent-current"
      />
      {W.everyCommit}
    </label>
  );
}

/** The frame of the line of the run: its state as `data-tests`, amber when it says «not run», and «Not an item» under it. */
function StatusBox({
  kind,
  warn,
  children,
}: {
  kind: string;
  warn?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-lg px-2.5 py-2 ring-1 ring-inset",
        warn ? "ring-kind-changed/50" : "ring-border",
      )}
      data-testid="tests-status"
      data-tests={kind}
    >
      {children}
    </div>
  );
}

/** The line of the run in the section «Tests»: not an item, no number, no key, does not hold the merge. */
export function TestsStatus() {
  const line = useTestsLine();
  const { state, actions } = useCompare();
  if (line.kind === "off") return null;
  if (line.kind === "running") {
    const progress = line.progress ?? [];
    const done = progress.filter((p) => p.state === "done").length;
    const left =
      line.lastMs !== undefined && line.startedAt !== undefined
        ? line.lastMs - (Date.now() - line.startedAt)
        : undefined;
    return (
      <StatusBox kind="running">
        <div className="flex items-center gap-1.5">
          <Loader2 className="size-3.25 animate-spin text-muted-foreground" aria-hidden />
          <span className="text-ui font-medium">
            {progress.length ? W.filesOf(done, progress.length) : W.statusTitle}
          </span>
          {left !== undefined && left > 0 && (
            <span className="text-meta text-muted-foreground">· {W.left(left)}</span>
          )}
          <Button
            size="22"
            variant="soft"
            className="ml-auto"
            data-testid="tests-stop"
            onClick={() => actions.stopBaseTests()}
          >
            {W.stop}
          </Button>
        </div>
        {progress.length > 0 && (
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-sunk">
            <div
              className="h-full bg-primary"
              style={{ width: `${Math.round((done / progress.length) * 100)}%` }}
            />
          </div>
        )}
        <p className="mt-1 mb-0 text-meta text-muted-foreground" data-testid="tests-now">
          {line.now
            ? W.now(
                W.run[line.now.run] ?? line.now.run,
                line.now.file.split("/").pop() ?? line.now.file,
              )
            : line.stage
              ? `${STAGE_WORDS[line.stage]}…`
              : "…"}
        </p>
        {progress.length > 0 && <FileList progress={progress} why={false} />}
      </StatusBox>
    );
  }
  if (line.kind === "waiting") {
    return (
      <StatusBox kind="waiting" warn>
        <p className="m-0 text-ui font-medium">
          {W.waitingTitle(state.pair?.sides.branch.sha.slice(0, 7) ?? "")}
        </p>
        <p className="mt-0.5 mb-0 text-meta text-muted-foreground">
          {W.waitingBody(line.auto ? line.lastMs : undefined)}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <Button size="22" data-testid="tests-run" onClick={() => actions.runBaseTestsAgain()}>
            {W.runTests}
            {line.lastMs !== undefined && (
              <span className="ml-1 font-mono text-caption opacity-70">
                {W.runAbout(line.lastMs)}
              </span>
            )}
          </Button>
          <AutoToggle on={line.auto} />
        </div>
        {line.progress.length > 0 && <FileList progress={line.progress} why />}
      </StatusBox>
    );
  }
  if (line.kind === "stopped") {
    return (
      <StatusBox kind="stopped" warn>
        <p className="m-0 text-ui font-medium">{W.stoppedTitle}</p>
        <div className="mt-1.5 flex gap-1.5">
          <Button size="22" data-testid="tests-run" onClick={() => actions.runBaseTestsAgain()}>
            {W.runTests}
          </Button>
        </div>
      </StatusBox>
    );
  }
  if (line.kind === "failed") {
    const stage = STAGE_WORDS[line.stage];
    return (
      <StatusBox kind="failed" warn>
        <p className="m-0 text-ui font-medium">
          {W.notRunTitle(line.stage === "run" ? "the run" : stage)}
        </p>
        <p className="mt-0.5 mb-0 text-meta">{W.notRunBody(line.code)}</p>
        {line.error && (
          <pre className="mt-1 mb-0 max-h-20 overflow-auto font-mono text-caption whitespace-pre-wrap text-muted-foreground">
            {line.error}
          </pre>
        )}
        <div className="mt-1.5 flex gap-1.5">
          <Button
            size="22"
            variant="soft"
            data-testid="tests-again"
            onClick={() => actions.runBaseTestsAgain()}
          >
            ↻ {W.runAgain}
          </Button>
        </div>
      </StatusBox>
    );
  }
  // done: items are the section's; this says the rest, so that «no item» is told from «not checked»
  const rest: string[] = [];
  if (line.stillRed > 0) rest.push(W.stillRed(line.stillRed));
  if (line.redOnBase > 0) rest.push(W.redOnBase(line.redOnBase));
  if (line.noEvidence > 0) rest.push(W.noEvidence(line.noEvidence));
  if (line.unjudged > 0) rest.push(W.unjudged(line.unjudged));
  if (line.pinsNew > 0) rest.push(W.pinsNew(line.pinsNew));
  if (line.excluded > 0) rest.push(W.excluded(line.excluded));
  const allPass = line.items === 0 && rest.length === 0;
  const affected = line.mode === "affected";
  return (
    <StatusBox kind="done">
      <ModeSwitch mode={line.mode} files={line.files} />
      {line.files === 0 ? (
        <p className="mt-1.5 mb-0 text-meta text-muted-foreground">{W.nothingToRun(line.mode)}</p>
      ) : (
        allPass && (
          <>
            <p className="mt-1.5 mb-0 flex items-center gap-1.5 text-ui font-medium">
              <Check className="size-3.25 text-kind-added-ink" aria-hidden />
              {W.passTitle}
            </p>
            <p className="mt-0.5 mb-0 text-meta text-muted-foreground">
              {W.passBody(line.files, line.cases, line.mode)}
            </p>
          </>
        )
      )}
      {rest.map((r) => (
        <p key={r} className="mt-1 mb-0 text-meta text-muted-foreground">
          {r}
        </p>
      ))}
      {affected && line.progress.length > 0 && (
        <>
          <p className="mt-1.5 mb-0 text-meta font-medium">{W.whyThese(line.progress.length)}</p>
          <FileList progress={line.progress} why />
          <p className="mt-1 mb-0 text-caption text-muted-foreground">{W.affectedLimit}</p>
        </>
      )}
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <Button
          size="22"
          variant="soft"
          data-testid="tests-again"
          onClick={() => actions.runBaseTestsAgain()}
        >
          ↻ {W.runAgain}
        </Button>
        <AutoToggle on={line.auto} />
      </div>
    </StatusBox>
  );
}

/** The window's height as the hand left it (px); null — its own, the half of the canvas. Kept between the windows. */
const testWindow = createStore<{ height: number | null }>({ height: null });
/** The least the window and the site over it keep, px: the hand cannot pull either to nothing. */
const WINDOW_LEAST = 120;

/**
 * The selection decides the window: a critical test item opens it by itself — once, so that Esc is not undone while the
 * item stays selected — any other item lets it go (Z opens it at a plain test item, and the next selection closes it).
 */
function useWindowFollowsSelection() {
  const { state, actions } = useCompare();
  const uid = pickedEntry(state.selection);
  const entry = state.entries.find((e) => e.uid === uid);
  const critical = entry?.kind === "test" && isCriticalTest(entry);
  const auto = useRef<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new selection decides; a Z or an Esc does not
  useEffect(() => {
    if (critical && uid) {
      if (auto.current !== uid) actions.openTestCard(uid);
      auto.current = uid;
      return;
    }
    auto.current = null;
    actions.openTestCard(null);
  }, [uid, critical]);
}

/** Beside the evidence: what the branch's own version failed on (`red-in-branch`, `new-red`). */
function BranchFailing({ entry }: { entry: BaseTestEntry }) {
  if (!entry.branchFailing?.length) return null;
  return (
    <Block label={W.branchFailsOwn} tone="bad">
      <ul
        className="m-0 flex list-none flex-col gap-1 p-0 text-meta"
        data-testid="test-branch-failing"
      >
        {entry.branchFailing.map((f) => (
          <li key={f.name}>
            <span className="text-kind-removed-ink">✗ {f.name}</span>
            {f.message && (
              <div className="font-mono text-caption whitespace-pre-wrap text-muted-foreground">
                {f.message.split("\n")[0]}
              </div>
            )}
          </li>
        ))}
      </ul>
    </Block>
  );
}

/**
 * The code of a test item: a window over the lower half of the canvas, the
 * site above it stays; its top edge is the handle of the lens's band (`BandHandle`). Esc or Z closes it.
 */
export function TestCard() {
  const { state, actions } = useCompare();
  useWindowFollowsSelection();
  const view = useSyncExternalStore(testWindow.subscribe, testWindow.get);
  const [stage, setStage] = useState<HTMLElement | null>(null);
  const uid = state.testCard;
  const entry = uid ? state.entries.find((e) => e.uid === uid && e.kind === "test") : undefined;
  const open = !!entry;
  useEffect(() => {
    if (!open) return;
    raise("test-card");
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || escTop() !== "test-card") return;
      e.preventDefault();
      actions.openTestCard(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      drop("test-card");
    };
  }, [open, actions]);
  if (entry?.kind !== "test") return null;
  const diff = diffLines(entry.diff);
  const file = entry.file.split("/");
  const set = (px: number | null) => {
    const room = stage?.clientHeight ?? 0;
    testWindow.set({
      height: px === null ? null : Math.max(WINDOW_LEAST, Math.min(px, room - WINDOW_LEAST)),
    });
  };
  return (
    <div
      ref={(el) => setStage(el?.parentElement ?? null)}
      data-testid="test-card"
      className="absolute inset-x-0 bottom-0 z-20 flex min-h-0 flex-col rounded-t-dialog border-t bg-background pt-1.5 shadow-lift"
      style={{ height: view.height ?? "50%" }}
      role="dialog"
      aria-label={entry.label}
    >
      <BandHandle
        stage={stage}
        height={view.height ?? Math.round((stage?.clientHeight ?? 0) / 2)}
        onSet={set}
        testId="test-window-resize"
      />
      <div className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
        <ItemTile kind="test" />
        <span className="text-ui font-medium">{entry.label}</span>
        <span
          className="min-w-0 flex-1 truncate font-mono text-caption text-muted-foreground"
          title={entry.file}
        >
          {file.at(-1)} · {file.slice(0, -1).join("/")}
        </span>
        <Button
          size="22"
          variant="soft"
          aria-label="Close"
          onClick={() => actions.openTestCard(null)}
        >
          <X /> Esc
        </Button>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-4 overflow-auto p-3">
        <div className="min-w-0">
          <div className="mb-1 text-caption font-medium tracking-wide text-kind-removed-ink uppercase">
            {W.failsOnBranchCode}{" "}
            <span className="font-normal normal-case">
              ✗{" "}
              {entry.failing.length
                ? testsWord(entry.failing.length)
                : entry.didNotLoad
                  ? W.didNotLoad
                  : ""}
            </span>
          </div>
          <pre
            className="m-0 max-h-[60%] overflow-auto rounded-md bg-sunk p-2 font-mono text-caption whitespace-pre-wrap"
            data-testid="test-output"
          >
            {entry.output || entry.failing.map((f) => `✗ ${f.name}\n    ${f.message}`).join("\n")}
          </pre>
          <div className="mt-3 mb-1 text-caption font-medium tracking-wide text-kind-added-ink uppercase">
            {entry.change === "deleted" ? W.branchVersionGone : W.branchVersionPasses}
          </div>
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-meta">
            {entry.branchTests.map((n) => (
              <li key={n} className="text-kind-added-ink">
                ✓ {n}
              </li>
            ))}
          </ul>
          <BranchFailing entry={entry} />
          {entry.runs && <Runs runs={entry.runs} />}
        </div>
        <div className="min-w-0">
          <div className="mb-1 text-caption font-medium tracking-wide text-muted-foreground uppercase">
            {W.testDiff}
          </div>
          <DiffRows lines={diff} numbers />
          {(entry.codeDiffs ?? []).map((d) => (
            <Block key={d.path} label={W.codeWithIt(d.path)}>
              <div data-testid="test-code-diff" data-path={d.path}>
                <DiffRows lines={changedLines(d.diff)} />
              </div>
            </Block>
          ))}
        </div>
      </div>
      {entry.code.length > 0 && (
        <div
          className="flex shrink-0 flex-wrap items-baseline gap-x-2 border-t px-3 py-1.5 text-meta"
          data-testid="test-code"
        >
          <span className="text-muted-foreground">{W.codeChangedWithIt}</span>
          {entry.code.map((c) => (
            <span key={c.path} className="flex items-baseline gap-1">
              <code className="font-mono">{c.path}</code>
              <span className="font-mono text-kind-added-ink">+{c.added}</span>
              <span className="font-mono text-kind-removed-ink">−{c.removed}</span>
            </span>
          ))}
        </div>
      )}
      <p className="m-0 shrink-0 border-t px-3 py-1.5 text-meta text-muted-foreground">
        {W.acceptHint}
      </p>
    </div>
  );
}
