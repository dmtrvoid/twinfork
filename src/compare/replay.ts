// A replay: the versions are walked somewhere without the person — to a list entry along its
// route, or through scenarios one after another. This module owns all of it: the goal, the
// steps (played by the Runner in both versions), the landing on the entry once its route is
// walked, the verdict of each scenario and the summary of a queue with the list recounted.
// The session asks one thing — what runs and how it goes — and acts on what it is told.

import type { ScenarioSource } from "../scenarios/format.js";
import type { ResultLine } from "../scenarios/replay-types.js";
import { ELEMENT_HIDDEN, NO_OPTION, ONE_VERSION } from "../text/one-version-words.js";
import { ASKED_AGAIN_MS, LANDING_MS, QUEUE_SETTLE_MS, STEP_TIMEOUT_MS } from "../text/rules.js";
import { SIDES, type Side } from "../types.js";
import { type Command, performIn } from "./engine.js";
import type { AgentMessage } from "./protocol.js";
import { type RunGoal, Runner, type RunnerHost, type RunOutcome } from "./runner.js";
import {
  type AskedAgain,
  describeStep,
  gotoStep,
  LIFT_ANSWERS,
  type Route,
  type RouteStatus,
  type Step,
  type TrailStep,
} from "./steps.js";

/** What a scenario queue plays: a scenario file's start and steps, under its name. */
export interface PlayItem {
  name: string;
  start: string;
  steps: Step[];
  /**
   * The file's source. An agent's scenario that passed is looked at once its end is on
   * screen — nothing differing there is an item of the list (`ReplayHost.ended`). Absent — not a file's (a page
   * opened for a task), nothing to look at.
   */
  source?: ScenarioSource;
}

/** The end of a scenario queue: every verdict and the list recounted. */
export interface RunSummary {
  /** Counts the queues: tells a waiting caller its queue from an earlier one. */
  id: number;
  results: ResultLine[];
  entries: { total: number; added: number };
}

/** What runs (or ran last) and how it goes — the only status there is. */
export interface RunView {
  goal: RunGoal;
  status: RouteStatus;
}

/** A scenario as the player draws it: the one playing now, or the last one played. */
export interface Played {
  item: PlayItem;
  /** A version signed in while it played: its track begins with the sign-in. */
  login: boolean;
}

/** The scenarios of the current or last queue: their verdicts so far and the summary. */
export interface QueueView {
  active: boolean;
  /** The screen started it on opening — the agent's scenarios walked by themselves, not the person. */
  auto: boolean;
  /** The scenario playing now and how: step by step or whole. */
  current: PlayItem | null;
  /** The scenario playing now, or the last one played — kept after the queue ends (`current` is not). */
  last: Played | null;
  mode: "all" | "step";
  /** Its place in the queue: index of length. */
  index: number;
  length: number;
  verdicts: Record<string, ResultLine>;
  summary: RunSummary | null;
}

/**
 * A scenario's steps are being played — the agent's walk, the person's ▶. An address opened is no such thing, though the
 * session plays it as a scenario of a start path and no steps (`Replay.opening`): the queue is `active` then too.
 */
export const playsSteps = (q: Pick<QueueView, "active" | "current">): boolean =>
  q.active && !!q.current?.steps.length;

/** The steps a route runs: the jump and what memory needs, or the whole chain. */
function plan(route: Route): { steps: TrailStep[]; via: "jump" | "steps" } {
  if (!route.jump) return { steps: route.steps, via: "steps" };
  return {
    steps: [gotoStep(route.jump.path), ...route.steps.slice(route.jump.from)],
    via: "jump",
  };
}

/** Nothing queued, nothing played yet. */
export const IDLE_QUEUE: QueueView = {
  active: false,
  auto: false,
  current: null,
  last: null,
  mode: "all",
  index: 0,
  length: 0,
  verdicts: {},
  summary: null,
};

export interface ReplayHost extends RunnerHost {
  /** An entry as the list has it now. */
  entry(uid: string): { live: boolean; kind: string; route: Route | null } | undefined;
  /** Uids of the list now, for the recount after a queue. */
  uids(): string[];
  /**
   * The list waits for a version still drawing its page or repeating a step (Catchup):
   * a landing or a recount waits with it (at most CATCHUP_MAX_MS).
   */
  held(): boolean;
  /**
   * The way to an answer's difference is walked: the requests sent since `since` are asked of the keeper (`Replay.answered`).
   * No element shows it, so nothing on screen says whether it is there.
   */
  askAgain(uid: string, since: number): void;
  /** The route is walked and its entry is on screen: show it. */
  landed(uid: string): Command[];
  /**
   * Whether the versions differ in what is on screen now; null — that cannot be told yet
   * (a version is missing or its snapshot is not of where the steps led).
   */
  differs(): boolean | null;
  /** An agent's scenario passed and its end was looked at: `same` — nothing differs there. */
  ended(item: PlayItem, same: boolean): void;
  now(): number;
}

interface Queue {
  id: number;
  /** Started by the screen, not the person (`QueueView.auto`). */
  auto: boolean;
  items: PlayItem[];
  index: number;
  mode: "all" | "step";
  t0: number;
  uidsBefore: Set<string>;
  results: ResultLine[];
  /** All played: the list gets QUEUE_SETTLE_MS before it is counted. */
  settleUntil: number | null;
  /**
   * An agent's scenario passed — its end is looked at from `from` (the list had
   * QUEUE_SETTLE_MS to follow the last step) and no later than `until`; the queue goes on after.
   */
  looking: { from: number; until: number } | null;
}

/**
 * A stop in words: a step whose element base lacks is new in the branch, not an error of base. The step is the
 * run's own (`steps[at]`), not cut out of the agent's line; an element base has but hides is base's own failure.
 */
function stopDetail(s: Extract<RouteStatus, { state: "stopped" }>): string {
  const step = s.steps[s.at];
  const hidden = s.detail.endsWith(ELEMENT_HIDDEN);
  const gone = s.reason === "not-found" && !hidden;
  // «Only in branch» only when the branch is known to have done the step; else base's failure as it is.
  if (s.side === "base" && gone && s.otherDid && step !== undefined)
    return ONE_VERSION.stopped(step);
  const detail = hidden ? `${s.detail} — ${ONE_VERSION.hiddenHint}` : s.detail;
  return s.side === "both" ? detail : `${s.side}: ${detail}`;
}

/**
 * A stop that is the branch's change: the branch had done the step (`otherDid`) and base has no such element, or no
 * such option in its list — the scenario got where it was written to go. Null — a real stop.
 */
function reachedAt(s: Extract<RouteStatus, { state: "stopped" }>): ResultLine["reached"] | null {
  const step = s.steps[s.at];
  if (s.side !== "base" || !s.otherDid || step === undefined) return null;
  const gone = s.reason === "not-found" && !s.detail.endsWith(ELEMENT_HIDDEN);
  const option = s.reason === "rejected" && s.detail.endsWith(NO_OPTION);
  if (!gone && !option) return null;
  return { at: s.at, detail: ONE_VERSION.reached(step, option) };
}

/** Differences of an answer the keeper compares each time it sees the request. */
const ANSWERS = new Set(["api-shape", "api-status", "api-headers"]);
/** Entries that name a state of the app or of its data, not an element. */
const OF_NO_ELEMENT = new Set([
  "diverged",
  "unrepeated",
  "slower",
  "queries",
  "writes",
  "schema",
  "test",
]);

export class Replay {
  private runner: Runner;
  private view: RunView | null = null;
  private landing: {
    uid: string;
    until: number;
    via: "jump" | "steps";
    /** The kind the entry had when the route started: a half drawn state shows another. */
    kind: string;
    /** The keeper was asked of its request. */
    asked?: true;
  } | null = null;
  /** When the way to the entry began: what is asked from then on is the way's. */
  private began = 0;
  private queue: Queue | null = null;
  private queues = 0;
  private verdicts: Record<string, ResultLine> = {};
  private summary: RunSummary | null = null;
  /** The scenario playing now or played last. */
  private last: Played | null = null;
  /** The queue's view as last built: the same object until the queue changes. */
  private shown: QueueView | null = IDLE_QUEUE;
  /**
   * The scenario playing has an answer step — its rules are lifted in both versions
   * once it is over, however it ends: outside a scenario the answers are real.
   */
  private answering = false;

  constructor(private host: ReplayHost) {
    this.runner = new Runner(host);
  }

  /** What runs or ran last; null — nothing, or the person dismissed it. */
  get run(): RunView | null {
    return this.view;
  }

  /** The same object while nothing in it changes: the session patches its state on a change. */
  get queueView(): QueueView {
    const q = this.queue;
    this.shown ??= {
      active: !!q,
      auto: !!q?.auto,
      current: q?.items[q.index] ?? null,
      last: this.last,
      mode: q?.mode ?? "all",
      index: q?.index ?? 0,
      length: q?.items.length ?? 0,
      verdicts: this.verdicts,
      summary: this.summary,
    };
    return this.shown;
  }

  get active(): boolean {
    return this.runner.active || !!this.landing || !!this.queue;
  }

  /** Steps are being played in both versions right now (the versions are driven). */
  get walking(): boolean {
    return this.runner.active;
  }

  /**
   * The run only opens a page — a scenario of a start path and no steps, which is what the address bar
   * and a task of another page play. Its page load is the person's action, unlike the loads on a run's way.
   */
  get opening(): boolean {
    const q = this.queue;
    return (
      this.runner.active &&
      this.runner.goal?.kind === "scenario" &&
      q?.items[q.index]?.steps.length === 0
    );
  }

  /** A step is out and not every version has done it yet: the versions may stand at different steps. */
  get stepping(): boolean {
    return this.runner.stepping;
  }

  /** The entry a route is on its way to: the list keeps it while it is missing. */
  get pinned(): string | null {
    return this.landing?.uid ?? (this.runner.goal?.kind === "entry" ? this.runner.goal.uid : null);
  }

  // ---------- starting ----------

  /** Walk to an entry along its route, by address where the state lives there. */
  toEntry(uid: string, route: Route): Command[] {
    const lifted = this.stop();
    this.began = this.host.now();
    const { steps, via } = plan(route);
    const cmds = this.runner.start({ kind: "entry", uid }, steps, via, "all", this.host.now());
    return [...lifted, ...cmds, ...this.update()];
  }

  /** Play scenarios one after another; a single one may go step by step. `auto` — the screen started them (`QueueView.auto`). */
  playScenarios(items: PlayItem[], mode: "all" | "step", auto = false): Command[] {
    const lifted = this.stop();
    if (!items.length) return lifted;
    const names = new Set(items.map((i) => i.name));
    // A single replay keeps the other scenarios' last verdicts; a full queue starts afresh.
    this.verdicts =
      items.length > 1
        ? {}
        : Object.fromEntries(Object.entries(this.verdicts).filter(([n]) => !names.has(n)));
    this.summary = null;
    this.shown = null;
    this.queue = {
      id: ++this.queues,
      auto,
      items,
      index: 0,
      mode: items.length > 1 ? "all" : mode,
      t0: this.host.now(),
      uidsBefore: new Set(this.host.uids()),
      results: [],
      settleUntil: null,
      looking: null,
    };
    return [...lifted, ...this.playCurrent(), ...this.update()];
  }

  private playCurrent(): Command[] {
    const q = this.queue;
    const item = q?.items[q.index];
    if (!q || !item) return [];
    q.t0 = this.host.now();
    this.last = { item, login: false };
    this.shown = null;
    this.answering = item.steps.some((s) => s.type === "answer");
    const trail = [gotoStep(item.start), ...item.steps.map((step) => ({ step, urlAfter: "" }))];
    const goal: RunGoal = { kind: "scenario", name: item.name, index: q.index, of: q.items.length };
    return this.runner.start(goal, trail, "steps", q.mode, this.host.now());
  }

  /** Step mode: the next step; `rest` — the remaining ones without pausing. */
  next(rest = false): Command[] {
    const now = this.host.now();
    return [...(rest ? this.runner.finish(now) : this.runner.next(now)), ...this.update()];
  }

  /** Step mode: play on through the trail step `target` (0 is the start page), pause after it. */
  nextUntil(target: number): Command[] {
    return [...this.runner.runTo(this.host.now(), target), ...this.update()];
  }

  /** Where `side` already stands by the step of the run on its way (`Runner.went`). */
  went(side: Side): string | null {
    return this.runner.went(side);
  }

  /**
   * «Stop», or the person took over: the walk ends without a verdict for an entry; a queue
   * records the scenario as stopped by hand and ends with its summary.
   */
  stop(): Command[] {
    const goal = this.runner.goal;
    this.runner.cancel();
    this.landing = null;
    const q = this.queue;
    const item = q?.items[q.index];
    if (q && item && goal?.kind === "scenario") {
      this.verdict(item, {
        name: item.name,
        ok: false,
        steps: item.steps.length,
        detail: "stopped manually",
        ms: this.host.now() - q.t0,
        cancelled: true,
      });
    }
    if (q) this.finishQueue();
    this.view = null;
    return this.lift();
  }

  /** The scenario had an answer step: every rule lifted in both versions (sent before what follows). */
  private lift(): Command[] {
    if (!this.answering) return [];
    this.answering = false;
    return SIDES.map((side) =>
      performIn(side, this.host.nextAct(), LIFT_ANSWERS, null, STEP_TIMEOUT_MS),
    );
  }

  /** «Stay here»: forget the message of the entry's last route. */
  dismiss(uid: string) {
    if (this.view?.goal.kind === "entry" && this.view.goal.uid === uid) this.view = null;
  }

  // ---------- going ----------

  onAgent(side: Side, m: AgentMessage): Command[] {
    return this.runner.active ? this.runner.onAgent(side, m, this.host.now()) : [];
  }

  /** The clock: step timeouts, the landing, the queue's settle time. */
  poll(): Command[] {
    return [...this.runner.poll(this.host.now()), ...this.update()];
  }

  /** After every message and tick: progress, outcomes, landing, the next scenario, the end. */
  update(): Command[] {
    const o = this.runner.take();
    // An agent's scenario's end is looked at before the view: the queue may go on to the next one.
    const out: Command[] = [...(o ? this.outcome(o) : []), ...this.look()];
    // After the outcome: a queue may already be playing its next scenario. The view changes
    // only when something did — every agent message passes here during a run.
    const goal = this.runner.goal;
    const status = this.runner.status();
    const same =
      this.view?.goal === goal && JSON.stringify(this.view?.status) === JSON.stringify(status);
    if (goal && status && !same) this.view = { goal, status };
    // The scenario playing went through a sign-in: its track shows it, after the run too.
    const last = this.last;
    if (
      last &&
      !last.login &&
      status?.state === "running" &&
      status.phase === "login" &&
      goal?.kind === "scenario" &&
      goal.name === last.item.name
    ) {
      this.last = { ...last, login: true };
      this.shown = null;
    }
    const landed = this.land();
    this.settle();
    return [...out, ...landed];
  }

  private outcome(o: RunOutcome): Command[] {
    if (o.goal.kind === "entry") {
      if (o.kind === "stopped") {
        this.view = { goal: o.goal, status: o.status };
        return [];
      }
      const kind = this.host.entry(o.goal.uid)?.kind ?? "";
      this.landing = { uid: o.goal.uid, until: this.host.now() + LANDING_MS, via: o.via, kind };
      return [];
    }
    const q = this.queue;
    const item = q?.items[q.index];
    if (!q || !item) return [];
    const ms = this.host.now() - q.t0;
    const reached = o.kind === "stopped" ? reachedAt(o.status) : null;
    if (reached) {
      this.view = { goal: o.goal, status: { state: "done", via: "steps" } };
      this.verdict(item, { name: item.name, ok: true, steps: item.steps.length, ms, reached });
    } else if (o.kind === "stopped") {
      const s = o.status;
      this.view = { goal: o.goal, status: s };
      this.verdict(item, {
        name: item.name,
        ok: false,
        steps: item.steps.length,
        stoppedAt: s.at,
        detail: stopDetail(s),
        ms,
      });
    } else {
      this.view = { goal: o.goal, status: { state: "done", via: o.via } };
      this.verdict(item, { name: item.name, ok: true, steps: item.steps.length, ms });
    }
    const lifted = this.lift();
    if ((o.kind !== "stopped" || reached) && item.source === "agent") {
      const now = this.host.now();
      q.looking = { from: now + QUEUE_SETTLE_MS, until: now + LANDING_MS };
      return lifted;
    }
    return [...lifted, ...this.advance(q)];
  }

  /** The next scenario of the queue, or — all played — the settle time before it is counted. */
  private advance(q: Queue): Command[] {
    q.index += 1;
    this.shown = null;
    if (q.index < q.items.length) return this.playCurrent();
    q.settleUntil = this.host.now() + QUEUE_SETTLE_MS;
    return [];
  }

  /**
   * An agent's scenario passed: once the list had time to follow its last step, its end is looked at — whether
   * the versions differ there — and the queue goes on. Not told by the end of the wait (a version missing, a
   * snapshot of elsewhere): nothing is said, a doubt is no finding of «the same».
   */
  private look(): Command[] {
    const q = this.queue;
    const l = q?.looking;
    const item = q?.items[q.index];
    if (!q || !l || !item) return [];
    const now = this.host.now();
    if (now < l.from) return [];
    const differs = this.host.held() ? null : this.host.differs();
    if (differs === null && now < l.until) return [];
    q.looking = null;
    if (differs !== null) this.host.ended(item, !differs);
    return this.advance(q);
  }

  private verdict(item: PlayItem, line: ResultLine) {
    this.verdicts = { ...this.verdicts, [item.name]: line };
    this.shown = null;
    this.queue?.results.push(line);
  }

  /** The route is walked: once its entry is on screen as it was found, it is shown. */
  private land(): Command[] {
    const l = this.landing;
    if (!l || this.host.held()) return [];
    const e = this.host.entry(l.uid);
    const late = this.host.now() >= l.until;
    const goal = { kind: "entry" as const, uid: l.uid };
    if (e && ANSWERS.has(e.kind)) {
      if (!l.asked) {
        l.asked = true;
        l.until = this.host.now() + ASKED_AGAIN_MS;
        this.host.askAgain(l.uid, this.began);
      } else if (late) this.answered(l.uid, null);
      return [];
    }
    // Wait for the entry as it was found; at the end take it as it is, if it is there at all.
    if (e?.live && (e.kind === l.kind || late)) {
      this.landing = null;
      this.view = { goal, status: { state: "done", via: l.via } };
      return this.host.landed(l.uid);
    }
    // A diverged or «not mirrored» entry names a state, not an element: being there is landing.
    // Nor does what is of no element at all: a schema, a query, a test.
    const state = !!e && OF_NO_ELEMENT.has(e.kind);
    if (!e || state || late) {
      this.landing = null;
      const steps = e?.route?.steps ?? [];
      this.view = {
        goal,
        status:
          e && !state
            ? {
                state: "stopped",
                at: steps.length,
                of: steps.length,
                side: "both",
                reason: "not-found",
                detail: "route done, but the change is not on screen",
                steps: steps.map((t) => describeStep(t.step)),
              }
            : { state: "done", via: l.via },
      };
    }
    return [];
  }

  /** The keeper's word on the request the way led to; null — none: the way is done, and nothing is said of the answer. */
  answered(uid: string, answer: AskedAgain | null): void {
    const l = this.landing;
    if (l?.uid !== uid) return;
    this.landing = null;
    this.view = {
      goal: { kind: "entry", uid },
      status: { state: "done", via: l.via, ...(answer ? { answer } : {}) },
    };
  }

  /** The last scenario ended and the list had time to follow: count it, end the queue. */
  private settle() {
    const q = this.queue;
    if (q?.settleUntil != null && this.host.now() >= q.settleUntil && !this.host.held())
      this.finishQueue();
  }

  private finishQueue() {
    const q = this.queue;
    if (!q) return;
    const uids = this.host.uids();
    this.summary = {
      id: q.id,
      results: q.results,
      entries: { total: uids.length, added: uids.filter((u) => !q.uidsBefore.has(u)).length },
    };
    this.queue = null;
    this.shown = null;
  }
}
