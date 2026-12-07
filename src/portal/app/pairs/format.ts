// Labels and small formatters of the pair screens (the texts of the old status page).
import { clock } from "../../../text/clock.js";
import { END } from "../../../text/review-words.js";
import type { Liveness, Pair, Side, Step, StepId } from "../../../types.js";
import { pathLabel } from "../branches/format";

export const STEP_NAMES: Record<StepId, string> = {
  worktree: "Worktree",
  deps: "Dependencies",
  database: "Postgres",
  migrate: "Migrations",
  seed: "Seed",
  start: "Start servers",
  health: "Health check",
};
export const SIDE_NAMES: Record<Side, string> = { base: "base", branch: "branch" };

/** Only the exceptions get a tag: an `active` branch is the norm, and nothing is known about its agent. */
export const LIVENESS: Partial<Record<Liveness, string>> = {
  "worktree-gone": "Branch worktree removed",
  merged: "Merged into main",
  reset: END.reset.title,
  "branch-gone": "Branch deleted",
};

export const short = (sha: string) => (sha || "").slice(0, 7);

export const dur = clock;

export function sourceLabel(p: Pair, root: string): string {
  return p.source.kind === "worktree"
    ? `from ${pathLabel(p.source.path, root)}`
    : "branch without a worktree";
}

export function startedLabel(p: Pair): string {
  const d = new Date(p.createdAt);
  const today = new Date().toDateString() === d.toDateString();
  return today
    ? d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function currentStep(p: Pair): Step | null {
  for (const side of ["branch", "base"] as const) {
    const s = p.sides[side].steps.find((x) => x.state === "running");
    if (s) return s;
  }
  return null;
}

export function failedStep(p: Pair): Step | null {
  for (const side of ["base", "branch"] as const) {
    const s = p.sides[side].steps.find((x) => x.state === "failed");
    if (s) return s;
  }
  return null;
}

export function stepTime(s: Step, now: number): string {
  if (s.state === "skipped") return "skipped";
  if (s.state === "failed" && s.exitCode !== undefined && s.exitCode !== 0)
    return `exit ${s.exitCode}`;
  if (s.startedAt && s.finishedAt) return dur(s.finishedAt - s.startedAt);
  if (s.startedAt) return `${dur(now - s.startedAt)}…`;
  return "";
}

/** False when the project has no database (its `database` step was skipped). */
export function hasDb(p: Pair): boolean {
  const step = p.sides.base.steps.find((s) => s.id === "database");
  return step?.state !== "skipped";
}
