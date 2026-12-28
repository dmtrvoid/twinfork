// The track of a scenario run, as the player and the panel draw it: one segment per step — the
// test user's sign-in when there was one, the start page, then the scenario's own steps — each
// with the kind of the step and where the run is on it. Pure: from the session's run status.
import type { PlayItem } from "../../../../compare/replay.js";
import {
  ALL_ANSWERS,
  type AnswerState,
  describeStep,
  type RouteStatus,
  type Step,
} from "../../../../compare/steps.js";
import type { ResultLine } from "../../../../scenarios/replay-types.js";
import { ONE_VERSION } from "../../../../text/one-version-words.js";

/** The step's kind: its icon on the track. */
export type StepKind =
  | "login"
  | "goto"
  | "click"
  | "input"
  | "enter"
  | "scroll"
  | "wait"
  | "key"
  | "answer";
export type SegState = "done" | "cur" | "next" | "bad";

export interface Seg {
  kind: StepKind;
  /** The step in the person's words: «click “Settings”». */
  label: string;
  state: SegState;
}

export function kindOf(s: Step): StepKind {
  if (s.type === "input") return s.enter ? "enter" : "input";
  // These are about the server, and touch no element.
  if (s.type === "data" || s.type === "request" || s.type === "command") return "answer";
  if (s.type === "date") return "wait";
  // Keys typed into an editor are typing, as a field's value is.
  if (s.type === "keys") return "input";
  // A drag is a press of the pointer, as a click is; a hover is the pointer too.
  if (s.type === "drag" || s.type === "hover") return "click";
  return s.type;
}

const LOGIN = "log in as test user";

/**
 * `status.step` counts the run's trail: 0 is the jump to the start page, k is the scenario's
 * step k. `login` — the run signed in first (its status went through the login phase).
 */
export function trackOf(item: PlayItem, status: RouteStatus, login: boolean): Seg[] {
  const trail: Array<Omit<Seg, "state">> = [
    { kind: "goto", label: `go to ${item.start}` },
    ...item.steps.map((s) => ({ kind: kindOf(s), label: describeStep(s) })),
  ];
  const at =
    status.state === "running" ? status.step : status.state === "stopped" ? status.at : Infinity;
  const signingIn = status.state === "running" && status.phase === "login";
  const segs: Seg[] = trail.map((t, i) => ({
    ...t,
    state: signingIn
      ? "next"
      : i < at
        ? "done"
        : i > at
          ? "next"
          : status.state === "stopped"
            ? "bad"
            : "cur",
  }));
  if (!login && !signingIn) return segs;
  return [{ kind: "login", label: LOGIN, state: signingIn ? "cur" : "done" }, ...segs];
}

/** «2 of 3»: the scenario's steps, the jump to the start page not counted. */
export function countOf(item: PlayItem, status: RouteStatus): string {
  const n = item.steps.length;
  const step =
    status.state === "running" ? status.step : status.state === "stopped" ? status.at : n;
  return `${Math.min(step, n)} of ${n}`;
}

/** What the run is doing now, or how it ended, in one line. */
export function nowOf(
  item: PlayItem,
  status: RouteStatus,
  verdict: ResultLine | undefined,
): { text: string; bad?: boolean } {
  if (status.state === "running") {
    if (status.phase === "login") return { text: LOGIN };
    const label = (k: number) =>
      k === 0 ? `go to ${item.start}` : describeStep(item.steps[k - 1] as Step);
    if (status.paused) return { text: `Next: ${label(status.step)}` };
    return { text: label(status.step) };
  }
  if (status.state === "done" && verdict?.reached)
    return {
      text: `${ONE_VERSION.reachedTitle(verdict.reached.at, verdict.steps).toLowerCase()}: ${verdict.reached.detail}`,
    };
  if (status.state === "done" && verdict?.ok !== false) return { text: "passed in both versions" };
  if (verdict?.cancelled) return { text: "stopped manually", bad: true };
  if (verdict && !verdict.ok) {
    return {
      text:
        verdict.stoppedAt === 0
          ? "stopped: start page did not open"
          : `stopped at step ${verdict.stoppedAt} of ${verdict.steps}: ${verdict.detail ?? ""}`,
      bad: true,
    };
  }
  return { text: status.state === "stopped" ? status.detail : "", bad: true };
}

/** An answer rule in force, as the note at the player shows it: «GET /api/projects», «empty». */
export interface AnswerRule {
  request: string;
  state: string;
}

const STATE_NOTE: Record<AnswerState, string> = {
  empty: "empty",
  error: "error 500",
  many: "many rows",
};

/**
 * The answers the proxies are holding now, from the steps the run has reached: a later step on the
 * same request replaces the rule, a `real` one lifts it, `real` on every request lifts all. Only a
 * live run holds any: when the scenario ends or the person takes over, the rules go with it.
 */
export function answersOf(item: PlayItem, status: RouteStatus): AnswerRule[] {
  if (status.state !== "running" || status.phase === "login") return [];
  // Paused, `step` is the one to run next: not yet done, so not yet in force.
  const reached = status.paused ? status.step - 1 : status.step;
  const rules = new Map<string, AnswerRule>();
  // The trail's step k is the scenario's step k (0 is the jump to the start page).
  for (const [i, s] of item.steps.entries()) {
    if (i + 1 > reached) break;
    if (s.type !== "answer") continue;
    if (s.path === ALL_ANSWERS) {
      if (s.state === "real") rules.clear();
      continue;
    }
    const request = `${(s.method ?? "GET").toUpperCase()} ${s.path}`;
    if (s.state === "real") rules.delete(request);
    else rules.set(request, { request, state: STATE_NOTE[s.state] });
  }
  return [...rules.values()];
}
