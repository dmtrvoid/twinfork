// The start-up sequence of one version: fixed steps run in order from a given one, the
// first failure stops the rest, an abort leaves nothing "running". Also the pair status,
// which is only ever derived — from the human's intent and the steps — never stored by hand.
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type Pair,
  type PairStatus,
  SIDES,
  type Side,
  STEP_IDS,
  type Step,
  type StepId,
} from "../types.js";

const TAIL = 50;
const EMIT_EVERY_MS = 250;

export type StepOutcome = "done" | "skipped";

/** What a step's executor may use while it runs. */
export interface StepIO {
  log(line: string): void;
  /** Show what is running next to the step. */
  command(text: string): void;
  /** A line for the person (what a long wait is about): kept in the step's `notes`, and the same line in its journal. */
  note(line: string): void;
  /** The step's own state changed (its command's group): saved and announced now, not throttled. */
  saved(): void;
  signal: AbortSignal;
}

export type StepExecutor = (step: Step, io: StepIO) => Promise<StepOutcome>;

function pendingStep(side: Side, id: StepId): Step {
  return { side, id, state: "pending", tail: [] };
}

export const freshSteps = (side: Side): Step[] => STEP_IDS.map((id) => pendingStep(side, id));

/** Forget the results of `from` and every later step. */
export function resetFrom(steps: Step[], from: StepId) {
  const start = STEP_IDS.indexOf(from);
  for (const [i, s] of steps.entries()) {
    if (STEP_IDS.indexOf(s.id) >= start) steps[i] = pendingStep(s.side, s.id);
  }
}

/**
 * Where to pick a version up again: `floor`, or earlier if a step before it never finished —
 * stopped in the middle of the dependencies, failed, interrupted. Whatever is already done
 * before `floor` stays done.
 */
export function restartFrom(steps: Step[], floor: StepId): StepId {
  const end = STEP_IDS.indexOf(floor);
  const unfinished = STEP_IDS.slice(0, end).find((id) => {
    const state = steps.find((s) => s.id === id)?.state;
    return state !== "done" && state !== "skipped";
  });
  return unfinished ?? floor;
}

/** A step the keeper's end cut short did not finish: it failed (the person retries it). */
export function markStepInterrupted(step: Step) {
  finish(step, "failed", "interrupted: Twinfork restarted");
}

/** Steps a dead keeper left "running" did not finish: they failed. */
export function markInterrupted(pair: Pair) {
  for (const side of SIDES) {
    for (const s of pair.sides[side].steps) if (s.state === "running") markStepInterrupted(s);
  }
}

export function deriveStatus(pair: Pair): PairStatus {
  if (pair.desired === "stopped") return "stopped";
  const steps = SIDES.flatMap((s) => pair.sides[s].steps);
  if (steps.some((s) => s.state === "failed")) return "failed";
  if (steps.length && steps.every((s) => s.state === "done" || s.state === "skipped")) {
    return "ready";
  }
  return "starting";
}

function finish(step: Step, state: "done" | "skipped" | "failed", error?: string) {
  step.state = state;
  step.finishedAt = Date.now();
  step.error = error;
}

/** A line in the journal of `step`: its log file in `logDir` and its tail. */
export function logToStep(step: Step, logDir: string, line: string) {
  appendFileSync(join(logDir, `${step.id}.log`), `${line}\n`);
  step.tail.push(line);
  if (step.tail.length > TAIL) step.tail.splice(0, step.tail.length - TAIL);
}

const firstLine = (s: string) =>
  s
    .split("\n")
    .find((l) => l.trim())
    ?.trim() ?? s;

/**
 * Run `steps` from `from` on. Every line goes to `<logDir>/<step>.log` and the step's tail;
 * `onChange(true)` after each state change, `onChange(false)` for throttled log progress.
 */
export async function runSequence(opts: {
  steps: Step[];
  from: StepId;
  logDir: string;
  signal: AbortSignal;
  exec: StepExecutor;
  onChange: (stateChanged: boolean) => void;
}) {
  const { steps, signal } = opts;
  mkdirSync(opts.logDir, { recursive: true });
  resetFrom(steps, opts.from);
  opts.onChange(true);

  for (const step of steps.slice(STEP_IDS.indexOf(opts.from))) {
    if (signal.aborted) return;
    step.state = "running";
    step.startedAt = Date.now();
    opts.onChange(true);

    const logFile = join(opts.logDir, `${step.id}.log`);
    writeFileSync(logFile, "");
    let lastEmit = 0;
    const io: StepIO = {
      signal,
      log(line) {
        logToStep(step, opts.logDir, line);
        if (Date.now() - lastEmit > EMIT_EVERY_MS) {
          lastEmit = Date.now();
          opts.onChange(false);
        }
      },
      command(text) {
        step.command = text;
        opts.onChange(false);
      },
      note(line) {
        step.notes = [...(step.notes ?? []), line];
        logToStep(step, opts.logDir, line);
        opts.onChange(true);
      },
      saved() {
        opts.onChange(true);
      },
    };

    let failed = false;
    try {
      const outcome = await opts.exec(step, io);
      if (!signal.aborted) finish(step, outcome);
    } catch (e) {
      if (!signal.aborted) {
        const msg = (e as Error).message;
        for (const l of msg.split("\n")) io.log(l);
        finish(step, "failed", firstLine(msg));
        failed = true;
      }
    }
    if (signal.aborted) {
      // Stopped by a human, not failed: the step simply did not happen.
      Object.assign(step, pendingStep(step.side, step.id));
      opts.onChange(true);
      return;
    }
    opts.onChange(true);
    if (failed) return;
  }
}
