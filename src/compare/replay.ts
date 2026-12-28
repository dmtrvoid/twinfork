// A replay: the versions are walked somewhere without the person — to a list entry along its
// route, or through scenarios one after another. This module owns all of it: the goal, the
// steps (played by the Runner in both versions), the landing on the entry once its route is
// walked, the verdict of each scenario and the summary of a queue with the list recounted.
// The session asks one thing — what runs and how it goes — and acts on what it is told.

import type { ScenarioSource } from "../scenarios/format.js";
import { offPage, type ResultLine } from "../scenarios/replay-types.js";
import { readableAddress } from "../text/address.js";
import { ELEMENT_HIDDEN, NO_OPTION, ONE_VERSION } from "../text/one-version-words.js";
import {
  APART_WAIT_MS,
  ASKED_AGAIN_MS,
  LANDING_MS,
  PAGE_LOAD_MAX_MS,
  QUEUE_SETTLE_MS,
  STEP_TIMEOUT_MS,
} from "../text/rules.js";
import { SERVICE_LOG_WORDS } from "../text/service-log-words.js";
import { SIDES, type Side } from "../types.js";
import type { Anchor } from "./anchor.js";
import type { CodeOf } from "./change-numbers.js";
import { type Command, performIn } from "./engine.js";
import type { ScreenSaid } from "./lone.js";
import type { ByCode, Place } from "./look-entry.js";
import { OnePage } from "./one-page.js";
import type { AgentMessage, Sight } from "./protocol.js";
import { type RunGoal, Runner, type RunnerHost, type RunOutcome } from "./runner.js";
import { type LogMarks, LogWatch, type PairLogs, type ShownLogs } from "./service-log.js";
import {
  type AskedAgain,
  describeStep,
  gotoStep,
  LIFT_ANSWERS,
  LIFT_DATE,
  type Route,
  type RouteStatus,
  type Step,
  stepSubject,
  type TrailStep,
} from "./steps.js";
import type { TextDiff } from "./text-answer.js";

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
  /**
   * Once the branch's change is reached (the branch did a step whose element base lacks), play the rest in the branch
   * alone: the steps of a reason go on inside the new feature (an answer, a form) where base has nothing to follow.
   * Absent — the scenario ends where it reached the change, as an agent's file does.
   */
  beyond?: true;
  /**
   * The way to a change of a branch told as reasons: shown on the site itself, no player's strip. Played whole — the quick
   * show; step by step — the slow one: each step is pointed at before it is taken (showing.ts), by the session's clock.
   */
  show?: true;
  /** Whose screen the steps end on, as the agent says (lone.ts). */
  screen?: ScreenSaid;
  /** Played logged out, on the data without the review's user (`ReasonScenario.signedOut`). */
  signedOut?: true;
  /** Elements named to be looked at where the steps end: whether each is there goes into the verdict (`ResultLine.looks`). */
  looks?: { name: string; look: Anchor; code?: CodeOf }[];
  /** The place of the change the way is to. The steps done and the place not on screen — it was not reached. */
  place?: Anchor;
  /** Words of the line of a service's log the change is seen in (`ReasonScenario.log`): nothing on the page is looked for. */
  log?: string;
  /** The change's own lines: its place is what they made on the page, when `place` names nothing there. */
  code?: CodeOf;
  /**
   * The agent tries its telling out (`twinfork replay --reasons`): what came of it is told to the agent alone. The screen's verdict
   * on the change is of the way the person was shown, and stays.
   */
  trial?: true;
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
  /** The way of a change is walked and its verdict told; it is still watched for a version leaving the page (`placing.held`). */
  arrived: boolean;
  /** The text answers the last way ended at, where the versions differ: they stand over the pages; null — none do. */
  texts: readonly TextDiff[] | null;
  /** What the services wrote otherwise at the last way's end: it stands under the pages; null — the way was not for it. */
  logs: ShownLogs | null;
}

/**
 * A scenario's steps are being played — the agent's walk, the person's ▶. An address opened is no such thing, though the
 * session plays it as a scenario of a start path and no steps (`Replay.opening`): the queue is `active` then too.
 */
export const playsSteps = (q: Pick<QueueView, "active" | "current">): boolean =>
  q.active && !!q.current?.steps.length;

/** A change's way is shown slowly: each step pointed at before it is taken. Arrived, no step is left to show. */
export const showsSlowly = (
  q: Pick<QueueView, "active" | "current" | "mode" | "arrived">,
): boolean => q.active && !q.arrived && !!q.current?.show && q.mode === "step";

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
  arrived: false,
  verdicts: {},
  summary: null,
  texts: null,
  logs: null,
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
  /** The version whose page the other one has not at all; null — both have it, or it is not known. */
  lone(): Side | null;
  /** The way led the branch alone to another page, and base is left where it stayed: that is the change (own-move.ts). */
  leftBehind(): boolean;
  /** Whether the element is drawn on screen now, in either version. */
  drawn(look: Place): boolean;
  /**
   * Whether the versions differ at the place (differs-there.ts); of no place — whether what is on screen is one version's whole,
   * or another page altogether. Null — it cannot be told yet: a version still draws its page, or (not `late`) whose a difference
   * is, is being told. `code` — the change's own.
   */
  differsAt(look: Place | null, code: CodeOf | undefined, late: boolean): boolean | null;
  /**
   * What this code made on the page on screen, the first down it; null — nothing; undefined — whose a difference is, is being told.
   * `late` — it is waited for no more: of what is told. `look` — the words its telling names it by.
   */
  madeBy(code: CodeOf, late: boolean, look: Anchor | null): ByCode | null | undefined;
  /**
   * The element is brought into view in each version, and looked at there: `sight` tells what came of it. `anew` — a new look;
   * else the one going on is only aimed again, if what is on screen now says to look elsewhere.
   */
  bring(look: Place, anew: boolean): Command[];
  /** Whether the person sees the element last brought; null — not told yet. It is always told in the end. */
  sight(): Sight | null;
  /** The services' logs are read by the keeper, from `since` (null — only where they end): `Replay.logsTold` with this `n`. */
  readLogs(n: number, since: LogMarks | null): void;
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
  looking: {
    from: number;
    until: number;
    looked: NonNullable<ResultLine["looks"]>;
    /** All were looked at: until then they are to be looked at anew, should base leave the page. */
    held?: number;
  } | null;
  /** The way of a change is walked: its place is looked for until `until`, and then the verdict is told (`PlayItem.show`). */
  placing: {
    until: number;
    line: ResultLine;
    /** Its place was seen, and the verdict told: until then it is taken back, should base leave the page. */
    held?: number;
    /** It was told by where base stayed: should base come after the branch yet, it is taken back as well. */
    moved?: boolean;
    /** What is said if nothing differs there. */
    same: string;
  } | null;
  /** `QueueView.arrived`: of the item playing now, until the next one begins or the queue ends. */
  arrived: boolean;
  /** The way is walked, and the change is looked for in the services' log (`PlayItem.log`). */
  logging: { until: number; line: ResultLine } | null;
  /** The steps are done with base on another page (`OnePage`): waited for until then; `whole` — it has no such page at all. */
  strayed: number | "whole" | null;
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

/** A run that went on in the branch alone after the change (`PlayItem.beyond`): where it reached it, and how much followed. */
function beyondAt(o: Extract<RunOutcome, { kind: "steps-done" }>): ResultLine["reached"] | null {
  const step = o.alone === undefined ? undefined : o.steps[o.alone];
  if (o.alone === undefined || !step) return null;
  const said = ONE_VERSION.reached(describeStep(step.step), false);
  return { at: o.alone, detail: ONE_VERSION.beyond(said, o.steps.length - 1 - o.alone) };
}

/** Every step was done, and the place the agent named is not found: it is elsewhere, or named by what the page does not have. */
const NO_PLACE = "every step done, but the place it names was not found on the page";
/** It is in the page, and the person does not see it: a list the last step opened lies over it, a box that holds it is closed. */
const UNSEEN_PLACE =
  "every step done, but the place it names is not seen: the page covers it or keeps it closed";

/** The date was set, the place is there, and the versions are alike: the clock that counts there is most likely not the page's. */
const DATE_NOT_FELT =
  "every step done, but nothing differs there on that date: it is set for the page alone, not for the server or the database";

/** The command ran in both, the place is there, and the versions are alike. */
const COMMAND_NOT_FELT = "every step done, but the versions are alike there after the command";

/** Where each version stands, when it is not one page. */
const PARTED = (at: Record<Side, string>): string =>
  `the versions are on different pages: base is on ${readableAddress(at.base)}, the branch on ${readableAddress(at.branch)}`;

/** What came of the look at a place: `same` — it is seen, and nothing says the versions differ there. */
type Found = Sight | "same";

/** The steps done, what the look at the change's place says of it; `same` — the words for «nothing differs». */
function seenAs(line: ResultLine, found: Found, byCode: ByCode | undefined, same: string) {
  if (found === "seen") return byCode ? { ...line, byCode } : line;
  const detail = { hidden: UNSEEN_PLACE, absent: NO_PLACE, same }[found];
  return { ...line, ok: false, detail };
}

/** Every step was done, and what it was all for is not there. */
const NOT_THERE = "route done, but the change is not on screen";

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

/** The step a change's line is written to the log at: a pause after it only waits for the line. None — the page's opening. */
const lastStepOf = (item: PlayItem): Step | undefined =>
  item.steps.filter((s) => s.type !== "wait").at(-1);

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
  private readonly page = new OnePage();
  /** Where a version has gone by itself since its last snapshot; null — its document is leaving, for where is not known. */
  private gone: Partial<Record<Side, string | null>> = {};
  private queues = 0;
  private verdicts: Record<string, ResultLine> = {};
  private summary: RunSummary | null = null;
  private texts: readonly TextDiff[] | null = null;
  private logs: ShownLogs | null = null;
  /** The log of the way being walked (`PlayItem.log`), from its last step on. */
  private watch: LogWatch | null = null;
  /** Counts what the keeper was asked of the logs: a late reply is of another way. */
  private reads = 0;
  /** The scenario playing now or played last. */
  private last: Played | null = null;
  /** The queue's view as last built: the same object until the queue changes. */
  private shown: QueueView | null = IDLE_QUEUE;
  /**
   * What lifts the answers and the date the scenario playing sets, in both versions, once it is over, however it ends:
   * outside a scenario the answers and the clock are real.
   */
  private lifting: Step[] = [];
  /** The element brought into view to be looked at; null — none is. */
  private seeing: Place | null = null;
  /** The words of a place name nothing where the steps ended: what its code made is looked for until `until`; null — they may yet. */
  private coding: { until: number; place: ByCode | null; same: boolean } | null = null;
  /** The place named is seen: whether the versions differ there is being told, `until` — the longest a page is waited for. */
  private judging: { until: number; told: number } | null = null;

  constructor(private host: ReplayHost) {
    this.runner = new Runner(host, (at) => this.marksLog(at));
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
      arrived: !!q?.arrived,
      verdicts: this.verdicts,
      summary: this.summary,
      texts: this.texts,
      logs: this.logs,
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

  /** `Runner.awaits`: false — whoever does the step for a version may leave it, the walk went on or was stopped. */
  awaits(act: number): boolean {
    return this.runner.awaits(act);
  }

  /** A step is out and not every version has done it yet: the versions may stand at different steps. */
  get stepping(): boolean {
    return this.runner.stepping;
  }

  /** The slow show stands before a step: the step, its number among the change's own (the start page is none) and how many. */
  get showsNext(): { at: number; of: number; step: TrailStep } | null {
    const p = showsSlowly(this.queueView) ? this.runner.pausedAt : null;
    return p && { at: p.at, of: p.of - 1, step: p.step };
  }

  /** The entry a route is on its way to: the list keeps it while it is missing. */
  get pinned(): string | null {
    return this.landing?.uid ?? (this.runner.goal?.kind === "entry" ? this.runner.goal.uid : null);
  }

  /** How many times what runs was ended, or something else begun: a play still being prepared goes by it (fresh-play.ts). */
  stops = 0;

  // ---------- starting ----------

  /** Walk to an entry along its route, by address where the state lives there. */
  toEntry(uid: string, route: Route): Command[] {
    const lifted = this.stop();
    this.began = this.host.now();
    const { steps, via } = plan(route);
    const cmds = this.runner.start({ kind: "entry", uid }, steps, via, "all", this.host.now());
    return [...lifted, ...cmds, ...this.update()];
  }

  /** The page opened for the run is on its way (`Runner.awaitsOpened`). */
  get awaitsOpened(): boolean {
    return this.runner.awaitsOpened;
  }

  /**
   * Play scenarios one after another; a single one may go step by step. `auto` — the screen started them (`QueueView.auto`).
   * `opened` — both versions were just loaded anew on the page the first one starts from: it is not loaded again.
   */
  playScenarios(items: PlayItem[], mode: "all" | "step", auto = false, opened = false): Command[] {
    const lifted = this.stop();
    if (!items.length) return lifted;
    const names = new Set(items.flatMap((i) => (i.trial ? [] : [i.name])));
    // A single replay keeps the other scenarios' last verdicts; a full queue starts afresh.
    this.verdicts =
      names.size > 1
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
      placing: null,
      arrived: false,
      logging: null,
      strayed: null,
    };
    return [...lifted, ...this.playCurrent(opened), ...this.update()];
  }

  private playCurrent(opened = false): Command[] {
    const q = this.queue;
    const item = q?.items[q.index];
    if (!q || !item) return [];
    q.t0 = this.host.now();
    q.strayed = null;
    q.arrived = false;
    this.watch = null;
    this.last = { item, login: false };
    this.shown = null;
    const sets = (type: Step["type"]) => item.steps.some((s) => s.type === type);
    this.lifting = [
      ...(sets("answer") ? [LIFT_ANSWERS] : []),
      ...(sets("date") ? [LIFT_DATE] : []),
    ];
    const trail = [gotoStep(item.start), ...item.steps.map((step) => ({ step, urlAfter: "" }))];
    const goal: RunGoal = {
      kind: "scenario",
      name: item.name,
      index: q.index,
      of: q.items.length,
      ...(item.beyond ? { beyond: true as const } : {}),
    };
    // Its line is written as the page opens: opened before the log was marked, it opens again.
    const byOpening = item.log !== undefined && !lastStepOf(item);
    return this.runner.start(goal, trail, "steps", q.mode, this.host.now(), opened && !byOpening);
  }

  /**
   * The step the change's line is written at: where the logs end is told before it goes out. Pauses after it only wait for the line.
   */
  private marksLog(at: number): boolean {
    const q = this.queue;
    const item = q?.items[q.index];
    if (item?.log === undefined || this.runner.goal?.kind !== "scenario") return false;
    const step = lastStepOf(item);
    if (at !== (step ? item.steps.lastIndexOf(step) + 1 : 0)) return false;
    if (!this.watch) {
      const after = step ? stepSubject(step) : SERVICE_LOG_WORDS.opening(item.start);
      this.watch = new LogWatch(item.log, after, (since) => {
        this.host.readLogs(++this.reads, since);
        return this.reads;
      });
      this.watch.mark(this.host.now());
    }
    return this.watch.marking(this.host.now());
  }

  /** The keeper's word on the logs asked for as `n`; null — it could not tell. */
  logsTold(n: number, logs: PairLogs | null): Command[] {
    this.watch?.told(n, logs, this.host.now());
    return this.poll();
  }

  /** The person goes on to something on the pages: the answers over them, and the log under them, are put away. */
  dropTexts() {
    if (!this.texts && !this.logs) return;
    this.texts = null;
    this.logs = null;
    this.shown = null;
  }

  /** Step mode: the next step; `rest` — the remaining ones without pausing. */
  next(rest = false): Command[] {
    const now = this.host.now();
    if (rest) this.quicken();
    return [...(rest ? this.runner.finish(now) : this.runner.next(now)), ...this.update()];
  }

  /** The slow show takes the step it pointed at; `lacking` — the versions that have no such element (`Runner.next`). */
  showStep(lacking: readonly Side[]): Command[] {
    return [...this.runner.next(this.host.now(), lacking), ...this.update()];
  }

  /** The slow show is the quick one from here on. */
  private quicken() {
    if (!this.queue || !showsSlowly(this.queueView)) return;
    this.queue.mode = "all";
    this.shown = null;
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
    this.stops++;
    const goal = this.runner.goal;
    this.runner.cancel();
    this.landing = null;
    this.seeing = null;
    this.coding = null;
    this.judging = null;
    this.watch = null;
    this.dropTexts();
    const q = this.queue;
    const item = q?.items[q.index];
    // Its place still being looked for is on the way too: nobody has seen it.
    // Seen and told already, it stands.
    const looked = !!q?.logging || (!!q?.placing && q.placing.held === undefined);
    if (q && item && (goal?.kind === "scenario" || looked)) {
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

  /** What the scenario set is lifted in both versions (sent before what follows). */
  private lift(): Command[] {
    const steps = this.lifting;
    this.lifting = [];
    return steps.flatMap((step) =>
      SIDES.map((side) => performIn(side, this.host.nextAct(), step, null, STEP_TIMEOUT_MS)),
    );
  }

  /** «Stay here»: forget the message of the entry's last route. */
  dismiss(uid: string) {
    if (this.view?.goal.kind === "entry" && this.view.goal.uid === uid) this.view = null;
  }

  // ---------- going ----------

  onAgent(side: Side, m: AgentMessage): Command[] {
    if (m.type === "nav" && m.act === undefined) this.gone[side] = m.path;
    else if (m.type === "leaving") this.gone[side] = null;
    else if (m.type === "snapshot" || m.type === "hello") delete this.gone[side];
    return this.runner.active ? this.runner.onAgent(side, m, this.host.now()) : [];
  }

  /** The clock: step timeouts, the landing, the queue's settle time. */
  poll(): Command[] {
    return [...this.runner.poll(this.host.now()), ...this.update()];
  }

  /** After every message and tick: progress, outcomes, landing, the next scenario, the end. */
  update(): Command[] {
    this.where();
    const o = this.runner.take();
    // An agent's scenario's end is looked at before the view: the queue may go on to the next one.
    const out: Command[] = [
      ...(o ? this.outcome(o) : []),
      ...this.logged(),
      ...this.look(),
      ...this.placed(),
    ];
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

  /** Where the versions stand, step after step. */
  private where() {
    const { opening } = this.runner;
    if (opening !== null) return this.page.opens(opening);
    const led = this.runner.went("base");
    if (led !== null) this.page.leads(led);
    const [base, branch] = [this.stands("base"), this.stands("branch")];
    if (base !== null && branch !== null) this.page.look({ base, branch });
  }

  /** The version's address; null — its next document is on its way. */
  private stands(side: Side): string | null {
    const gone = this.gone[side];
    return gone === undefined ? (this.host.snap(side)?.path ?? null) : gone;
  }

  /**
   * Whether base has wandered off the page the way led to: null — it is there, or that page is one version's whole; "wait" — it
   * may come yet, the session sends it over (`Apart`); else where each stands, for good.
   */
  private strayed(q: Queue): Record<Side, string> | "wait" | null {
    const now = this.host.now();
    if (!this.page.strayed || q.strayed === "whole") {
      // They met only now: the place has its time from here.
      if (typeof q.strayed === "number") {
        for (const x of [q.looking, q.placing]) if (x) x.until = now + LANDING_MS;
        q.strayed = null;
      }
      return null;
    }
    this.seeing = null;
    this.coding = null;
    this.judging = null;
    q.strayed ??= now + APART_WAIT_MS + LANDING_MS;
    if (now < q.strayed && !this.page.forGood) return "wait";
    if (!this.host.lone()) return this.page.strayed;
    q.strayed = "whole";
    return null;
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
    if (item.log !== undefined && (o.kind !== "stopped" || reachedAt(o.status))) {
      this.view = { goal: o.goal, status: { state: "done", via: "steps" } };
      const now = this.host.now();
      const reached = o.kind === "stopped" ? reachedAt(o.status) : beyondAt(o);
      const line = { name: item.name, ok: true, steps: item.steps.length, ms: now - q.t0 };
      q.logging = { until: now + LANDING_MS, line: reached ? { ...line, reached } : line };
      return this.lift();
    }
    const answers = (o.kind === "steps-done" && o.texts) || null;
    if (item.show) this.texts = answers;
    this.shown = null;
    const texts = answers && { texts: answers.map(({ path, lines }) => ({ path, lines })) };
    const ms = this.host.now() - q.t0;
    const reached = o.kind === "stopped" ? reachedAt(o.status) : beyondAt(o);
    if (item.show && texts) {
      // What the way was for is in the answers: they are shown, and no place on the page under them is looked for.
      this.view = { goal: o.goal, status: { state: "done", via: "steps" } };
      this.verdict(item, { name: item.name, ok: true, steps: item.steps.length, ms, ...texts });
      return [...this.lift(), ...this.advance(q)];
    }
    if (item.show && (o.kind !== "stopped" || reached)) {
      this.view = { goal: o.goal, status: { state: "done", via: "steps" } };
      const line = { name: item.name, ok: true, steps: item.steps.length, ms };
      const did = (type: Step["type"]) => !reached && item.steps.some((s) => s.type === type);
      q.placing = {
        until: this.host.now() + LANDING_MS,
        line: reached ? { ...line, reached } : line,
        same: did("command") ? COMMAND_NOT_FELT : did("date") ? DATE_NOT_FELT : NOT_THERE,
      };
      return this.lift();
    }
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
      this.verdict(item, { name: item.name, ok: true, steps: item.steps.length, ms, ...texts });
    }
    const lifted = this.lift();
    if ((o.kind !== "stopped" || reached) && item.source === "agent") {
      const now = this.host.now();
      q.looking = { from: now + QUEUE_SETTLE_MS, until: now + LANDING_MS, looked: [] };
      return lifted;
    }
    return [...lifted, ...this.advance(q)];
  }

  /** The way of a change seen in the services' log is walked: it is shown when its line tells the versions apart. */
  private logged(): Command[] {
    const q = this.queue;
    const item = q?.items[q.index];
    const p = q?.logging;
    if (!q || !p || item?.log === undefined) return [];
    const now = this.host.now();
    const found = this.watch ? this.watch.look(now, p.until) : { not: "unread" as const };
    if (!found) return [];
    q.logging = null;
    if ("not" in found) {
      const detail = SERVICE_LOG_WORDS.not(found.not, item.log);
      this.verdict(item, { ...p.line, ok: false, detail });
      return this.advance(q);
    }
    const { diffs } = found;
    if (item.show && this.watch) this.logs = { after: this.watch.after, of: diffs };
    const logs = diffs.map(({ path, lines }) => ({ service: path, lines }));
    this.verdict(item, { ...p.line, logs });
    if (item.show || !item.looks) return this.advance(q);
    q.looking = { from: now + QUEUE_SETTLE_MS, until: now + LANDING_MS, looked: [] };
    return [];
  }

  /** The next scenario of the queue, or — all played — the settle time before it is counted. */
  private advance(q: Queue, settle = QUEUE_SETTLE_MS): Command[] {
    q.index += 1;
    this.shown = null;
    if (q.index < q.items.length) return this.playCurrent();
    q.settleUntil = this.host.now() + settle;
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
    const apart = item.looks ? this.strayed(q) : null;
    if (apart) delete l.held;
    if (apart === "wait") {
      l.looked = [];
      return [];
    }
    if (apart)
      l.looked = (item.looks ?? []).map((x) => ({
        name: x.name,
        found: false,
        apart: PARTED(apart),
      }));
    // One after another: the page is scrolled to each.
    for (let x = item.looks?.[l.looked.length]; x; x = item.looks?.[l.looked.length]) {
      const { cmds, found, byCode } = this.find(x.look, x.code, l);
      if (!found) return cmds;
      l.looked.push({
        name: x.name,
        found: found === "seen" && !byCode,
        ...(found === "hidden" ? { hidden: true as const } : {}),
        ...(byCode && found !== "absent" ? { byCode } : {}),
      });
    }
    const differs = this.host.held() ? null : offPage(q.results.at(-1)) || this.host.differs();
    if (differs === null && now < l.until) return [];
    if (item.looks && !apart) {
      l.held ??= this.holdUntil();
      if (this.holds(l.held)) return [];
    }
    q.looking = null;
    const line = item.looks && q.results.pop();
    if (line) this.verdict(item, { ...line, looks: l.looked });
    if (differs !== null) this.host.ended(item, !differs);
    return this.advance(q);
  }

  /**
   * Whether the person sees the change at its place: the place its words name, where the versions differ — else, once the wait is
   * out, what its own code made on the page (`byCode`). The one answer to «where is this change»: the card, the lens and the show go
   * by it. `look` null — its telling names no place. `line` — the verdict of a change's way, `reached` in it: base has nothing to set
   * beside it. Absent — an element the agent asks about (`looks`): that it is seen is all that is told of it.
   */
  private find(
    look: Anchor | null,
    code: CodeOf | undefined,
    { until, line }: { until: number; line?: ResultLine },
  ): { cmds: Command[]; found: Found | null; byCode?: ByCode } {
    if (!this.coding) {
      if (look && !this.judging) {
        const { cmds, sight } = this.see(look, until);
        if (sight !== "seen" && (sight !== "absent" || !code)) return { cmds, found: sight };
        if (sight === "seen" && (!line || line.reached)) return { cmds, found: sight };
        if (sight === "absent") this.coding = this.byItsCode(false);
      }
      if (!this.coding) {
        const now = this.host.now();
        this.judging ??= { until: now + PAGE_LOAD_MAX_MS, told: Math.max(until, now) };
        const late = now >= this.judging.told;
        const differs = !!line?.reached || this.host.differsAt(look, code, late);
        if (differs === null && now < this.judging.until) return { cmds: [], found: null };
        if (differs === false && !late) return { cmds: [], found: null };
        this.judging = null;
        if (differs) return { cmds: [], found: "seen" };
        // Not told to the end of the wait — a version never drew its page: nobody saw a difference.
        if (!code || differs === null) return { cmds: [], found: "same" };
        this.coding = this.byItsCode(true);
      }
    }
    const c = this.coding;
    const none = c.same ? "same" : "absent";
    const late = this.host.now() >= c.until;
    // Drawn anew with other words meanwhile (a count came), it is another item of the list; gone for a moment — the same one still.
    if (code && (!c.place || (!late && !this.host.drawn(c.place)))) {
      const made = this.host.held() ? undefined : this.host.madeBy(code, late, look);
      if (!c.place && made === undefined && !late) return { cmds: [], found: null };
      c.place = made ?? c.place;
    }
    if (!c.place) {
      this.coding = null;
      return { cmds: [], found: none };
    }
    const { cmds, sight } = this.see(c.place, c.until);
    if (sight) this.coding = null;
    return { cmds, found: sight === "absent" ? none : sight, byCode: c.place };
  }

  private byItsCode = (same: boolean) => ({
    until: this.host.now() + LANDING_MS,
    place: null,
    same,
  });

  /**
   * Whether the person sees the element: waited for until `until`, once drawn — brought into view in both versions and looked at
   * there. A snapshot's box alone is no sight: the element may be under a list of the app's own, or screens away.
   */
  private see(look: Place, until: number): { cmds: Command[]; sight: Sight | null } {
    const late = this.host.now() >= until;
    const anew = this.seeing !== look;
    if (anew && !this.host.drawn(look)) return { cmds: [], sight: late ? "absent" : null };
    // What differs in it says where to look in a tall one: the list catches up first.
    if (this.host.held() && !late) return { cmds: [], sight: null };
    const cmds = anew || !late ? this.host.bring(look, anew) : [];
    this.seeing = look;
    const sight = cmds.length ? null : this.host.sight();
    if (!sight) return { cmds, sight };
    this.seeing = null;
    // Drawn anew under the look (another document came): looked for again, while there is time.
    return { cmds, sight: sight === "absent" && !late ? null : sight };
  }

  /** The way of a change is walked: it is shown once the person sees its place, and not reached when it is not seen in its time. */
  private placed(): Command[] {
    const q = this.queue;
    const item = q?.items[q.index];
    const p = q?.placing;
    if (!q || !item || !p) return [];
    const apart = this.strayed(q);
    if (apart && p.held !== undefined) {
      delete p.held;
      q.arrived = false;
      this.untold(item);
    }
    if (apart === "wait") return [];
    if (p.held !== undefined && p.moved && !this.host.leftBehind()) {
      delete p.held;
      p.moved = false;
      p.until = this.host.now() + LANDING_MS;
      q.arrived = false;
      this.untold(item);
    }
    if (p.held !== undefined) {
      if (this.holds(p.held)) return [];
      q.placing = null;
      return this.advance(q, 0);
    }
    let line: ResultLine;
    if (apart) line = { ...p.line, ok: false, detail: `every step done, but ${PARTED(apart)}` };
    else {
      const { cmds, found, byCode } = this.find(item.place ?? null, item.code, p);
      if (!found) return cmds;
      line = seenAs(p.line, found, byCode, p.same);
    }
    this.verdict(item, line);
    if (line.ok) {
      p.moved = this.host.leftBehind();
      p.held = this.holdUntil(p.moved);
      q.arrived = true;
      return [];
    }
    q.placing = null;
    return this.advance(q);
  }

  /** What was seen is held this long, base may leave the page yet: longer once it has and was brought back, or was left behind. */
  private holdUntil(moved = false): number {
    return this.host.now() + (moved || this.page.wandered ? APART_WAIT_MS : QUEUE_SETTLE_MS);
  }

  /** It is held still: its time is not out, or a version's next document is on its way. */
  private holds(until: number): boolean {
    const now = this.host.now();
    const coming = SIDES.some((s) => this.stands(s) === null);
    return now < until || (coming && now < until + LANDING_MS);
  }

  /** The verdict just told does not stand: the way is still being judged. */
  private untold(item: PlayItem) {
    if (!item.trial) {
      const { [item.name]: _, ...rest } = this.verdicts;
      this.verdicts = rest;
    }
    this.shown = null;
    this.queue?.results.pop();
  }

  private verdict(item: PlayItem, line: ResultLine) {
    if (!item.trial) this.verdicts = { ...this.verdicts, [item.name]: line };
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
                detail: NOT_THERE,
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
