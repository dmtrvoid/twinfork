// Plays steps in both versions at once: a route to an entry, a scenario. The same "perform"
// commands as mirroring — one engine. Each step waits for both versions; a step that does not
// happen in one of them stops the run there and says where and why, instead of skipping on.
import { versionDocument } from "../document.js";
import { pathname, withoutFragment } from "../text/address.js";
import { ELEMENT_HIDDEN } from "../text/one-version-words.js";
import {
  COMMAND_STEP_MS,
  GOTO_TIMEOUT_MS,
  REPLY_GRACE_MS,
  SHOW_LACKING_MS,
  SIGN_IN_MAX_MS,
  STEP_REST_MAX_MS,
  STEP_TIMEOUT_MS,
} from "../text/rules.js";
import { SIDES, type Side } from "../types.js";
import type { Anchor } from "./anchor.js";
import { type Command, performIn } from "./engine.js";
import type { AgentMessage, Snapshot } from "./protocol.js";
import {
  describeStep,
  isKeeperStep,
  type RouteStatus,
  type StopReason,
  type TrailStep,
} from "./steps.js";
import { TEXT_ANSWER_MAX, type TextDiff, textDiff } from "./text-answer.js";

/** An address without its query and hash: where a goto went, whatever the app appended. */
const pathOnly = (address: string): string => {
  try {
    return new URL(address, "http://x").pathname;
  } catch {
    return pathname(address);
  }
};

/** A document's address as a goto names it: its path and query. */
const addressOf = (href: string): string => {
  const u = new URL(href, "http://x");
  return u.pathname + u.search;
};

const NOT_RESPONDED = "version did not respond";

/** Where a run goes: to a list entry, or through a scenario (the `index`-th of `of`). */
export type RunGoal =
  | { kind: "entry"; uid: string }
  | { kind: "scenario"; name: string; index: number; of: number; beyond?: true };

type Wait =
  | { kind: "perform"; act: number }
  /**
   * `reached`: the version showed the address (a document or a snapshot there), whatever came next; `whole`: with its
   * query too, told by a navigation or a document; `elsewhere`: after that the app took it to this address and it
   * settled there (not signing in); `t0`: when its page began there (its document asked for, else the app's own move).
   */
  | {
      kind: "goto";
      path: string;
      after: number;
      hello: boolean;
      reached: boolean;
      whole: boolean;
      elsewhere: string | null;
      t0: number | null;
    }
  /** `t0`: when the version began the step — by its agent's clock, a goto by its page's; null — not told. */
  | {
      kind: "ok";
      navTo: string | null;
      value: string | null;
      t0: number | null;
      /** The plain text a request step was answered with. */
      text?: string;
    };

export interface RunnerHost {
  snap(side: Side): Snapshot | null;
  /** The versions whose sign-in is not over, or not begun yet: a step sent there now would be lost in it (`SigningIn`). */
  signingIn(): Side[];
  /**
   * The versions whose page is not at rest: another document is on its way, or this one still draws or waits for an answer or
   * its code. What the last step leads to is not there yet.
   */
  restless(): Side[];
  /** The target in `side`: as recorded for it, or translated through the matching. */
  anchorFor(side: Side, s: TrailStep): Anchor | null;
  nextAct(): number;
  /** The step goes out in both versions: what the one before it set off is over. */
  goes(step: TrailStep): void;
  /**
   * Both versions did a step; `navTo` — the address it led to, if it changed. `began` — when each began it, by its agent's
   * clock, a goto by its page's; null — not told, or done in one only. `rested` — both pages came to rest after it.
   */
  walked(
    step: TrailStep,
    navTo: string | null,
    began: Record<Side, number> | null,
    rested: boolean,
  ): void;
  /**
   * both versions performed a step, beginning at these moments — each by
   * its own act, one action of the run: it borders the data windows like a mirrored action.
   */
  acted(at: Record<Side, number>): void;
  /** A request step goes out in both versions, each by its own act: its answers are to be compared. */
  asks(step: TrailStep, acts: Record<Side, number>): void;
}

export type RunOutcome =
  | {
      kind: "steps-done";
      goal: RunGoal;
      via: "jump" | "steps";
      steps: TrailStep[];
      /** The trail step where base had no such element and the rest went on in the branch alone (`beyond`). */
      alone?: number;
      /** What the versions answered the requests in text otherwise, when no page came after them: the way ends at these answers. */
      texts?: TextDiff[];
      /** No page came after the last request: whatever the way was for is in its answer, or in what it made of the page. */
      asked?: true;
    }
  | { kind: "stopped"; goal: RunGoal; status: Extract<RouteStatus, { state: "stopped" }> };

interface Run {
  goal: RunGoal;
  steps: TrailStep[];
  via: "jump" | "steps";
  mode: "all" | "step";
  at: number;
  /** No step is out yet: a version is still to sign in (`RunnerHost.signingIn`). */
  held: boolean;
  /**
   * The page the scenario starts from was loaded anew for it, and nobody touched it since: once drawn it is the first step done.
   * Waited for until then; null — no such page, the first step loads it.
   */
  opened: number | null;
  /** Both versions did the step, and what it led to is waited for: the next one is not done on the page being left. */
  resting: boolean;
  /** A page did not come to rest in its time (an answer that never comes): this run waits for that no more. */
  restless: boolean;
  paused: boolean;
  /** The step is not out yet: something is read before it (`waitsFor`). The versions that have no element of it (`next`). */
  awaiting?: readonly Side[];
  /** Step mode: play on without pausing through this step of the trail, pause after it. */
  until: number | null;
  wait: Record<Side, Wait | null>;
  /** Where each version said the step on its way took it; null — nowhere yet. The step carries it once both are done. */
  went: Record<Side, string | null>;
  /** Where each version stood when the step went out. */
  from: Record<Side, string | null>;
  deadline: number;
  /**
   * A version failed the step while the other was still doing it: the stop waits for the other's answer — whether it
   * did the step is what tells «base has no such element» (the branch's change) from a broken step (`otherDid`).
   */
  failed?: { side: Side; reason: StopReason; detail: string };
  /** The text answers that differ, since the last step on a page. */
  texts: TextDiff[];
  /** Both versions' last step was a request. */
  asked: boolean;
  /** The trail step where the branch went on alone (`RunGoal.beyond`). */
  alone?: number;
  /** The scenario starts at an address the app led both versions on from, to one page: the trail goes on there. */
  ledOn?: { from: string; to: string };
}

export class Runner {
  private run: Run | null = null;
  private outcome: RunOutcome | null = null;

  constructor(
    private host: RunnerHost,
    /** The trail step `at` is not to go out yet; asked again at every beat. */
    private readonly waitsFor: (at: number) => boolean = () => false,
  ) {}

  /** Act `act` is out and its version has not answered. */
  awaits(act: number): boolean {
    const w = this.run?.wait;
    return !!w && SIDES.some((s) => w[s]?.kind === "perform" && w[s].act === act);
  }

  get active(): boolean {
    return this.run !== null;
  }
  get goal(): RunGoal | null {
    return this.run?.goal ?? null;
  }

  /** The address the run is opening in the versions; null — it opens none now. */
  get opening(): string | null {
    const r = this.run;
    const s = r?.steps[r.at]?.step;
    return s?.type === "goto" ? withoutFragment(s.path) : null;
  }

  /**
   * A step is out and not every version has done it — one may stand a step
   * ahead of the other (its snapshot comes right before its answer). False between steps, paused, or not running.
   */
  get stepping(): boolean {
    const r = this.run;
    return !!r && SIDES.some((s) => r.wait[s] !== null && r.wait[s]?.kind !== "ok");
  }

  /** What the list shows at the goal while running. */
  status(): RouteStatus | null {
    const r = this.run;
    if (!r) return null;
    const login = SIDES.some((s) => this.host.snap(s)?.login === "trying");
    return {
      state: "running",
      step: r.at,
      of: r.steps.length,
      ...(login ? { phase: "login" as const } : {}),
      ...(r.paused ? { paused: true as const } : {}),
      ...(r.at === 0 && r.resting ? { drawn: true as const } : {}),
    };
  }

  /** Step mode: the trail step the run is paused before, and its place; null — it is not paused. */
  get pausedAt(): { at: number; step: TrailStep; of: number } | null {
    const r = this.run;
    const step = r?.paused ? r.steps[r.at] : undefined;
    return r && step ? { at: r.at, step, of: r.steps.length } : null;
  }

  /** What happened since the last call: the session lands on the goal or shows the stop. */
  take(): RunOutcome | null {
    const o = this.outcome;
    this.outcome = null;
    return o;
  }

  /** Still waiting for the page opened for this run: its load is no step's. */
  get awaitsOpened(): boolean {
    return !!this.run?.held && this.run.opened !== null;
  }

  /** `opened` — both versions were just loaded anew on the page the first step goes to. */
  start(
    goal: RunGoal,
    steps: TrailStep[],
    via: "jump" | "steps",
    mode: "all" | "step",
    now: number,
    opened = false,
  ): Command[] {
    this.run = {
      goal,
      steps,
      via,
      mode,
      at: 0,
      held: true,
      opened: opened ? now + GOTO_TIMEOUT_MS : null,
      resting: false,
      restless: false,
      paused: false,
      until: null,
      wait: { base: null, branch: null },
      went: { base: null, branch: null },
      from: { base: null, branch: null },
      deadline: now + SIGN_IN_MAX_MS,
      texts: [],
      asked: false,
    };
    return this.letGo(now);
  }

  /** The sign-ins are over in both versions, and the page opened for the run is drawn: the first step goes out. */
  private letGo(now: number): Command[] {
    const r = this.run;
    if (!r?.held || this.host.signingIn().length) return [];
    if (r.opened !== null) {
      const drawn = SIDES.every((side) => this.host.snap(side));
      if (!drawn && now < r.opened) return [];
      const first = r.steps[0];
      const step = first?.step;
      const start = step?.type === "goto" ? withoutFragment(step.path) : null;
      if (first && start !== null && SIDES.every((side) => this.host.snap(side)?.path === start)) {
        r.held = false;
        this.host.goes(first);
        // Its load was observed as it came: no moment of it is told again.
        const there = { kind: "ok", navTo: start, value: null, t0: null } as const;
        r.wait = { base: there, branch: there };
        return this.advance(now);
      }
    }
    // The app or the sign-in led on from it, or it was not opened: the first step says where the versions come to.
    r.held = false;
    return this.exec(now);
  }

  /** Step mode: go on with the next step; `lacking` — looked through already, these have no such element. */
  next(now: number, lacking: readonly Side[] = []): Command[] {
    const r = this.run;
    if (!r?.paused) return [];
    r.paused = false;
    return this.exec(now, lacking);
  }

  /** Step mode: play on through the trail step `target` and pause after it. */
  runTo(now: number, target: number): Command[] {
    const r = this.run;
    if (!r?.paused || target < r.at) return [];
    r.until = target;
    return this.next(now);
  }

  /** Step mode: run the rest without pausing. */
  finish(now: number): Command[] {
    const r = this.run;
    if (!r) return [];
    r.mode = "all";
    r.until = null;
    return r.paused ? this.next(now) : [];
  }

  /** Where `side` already stands by the step on its way: dropping the run leaves it there with nobody to tell it. */
  went(side: Side): string | null {
    return this.run?.went[side] ?? null;
  }

  /** The person took over (or pressed «Stop»): drop the run without a verdict. */
  cancel() {
    this.run = null;
  }

  private stop(
    at: number,
    side: Side | "both",
    reason: StopReason,
    detail: string,
    away?: { from: string; to: string },
  ): void {
    const r = this.run;
    if (!r) return;
    // The page the start led to has not even the first step, in either version: it is no place to start from (a sign-in).
    if (
      r.ledOn &&
      at === 1 &&
      reason === "not-found" &&
      SIDES.every((x) => r.wait[x]?.kind !== "ok")
    ) {
      const { ledOn } = r;
      const detail = this.tookTo(ledOn.to);
      r.ledOn = undefined;
      this.stop(0, "both", "redirected", detail, ledOn);
      return;
    }
    const other = side === "both" ? null : side === "base" ? "branch" : "base";
    const otherDid = other !== null && r.wait[other]?.kind === "ok";
    this.outcome = {
      kind: "stopped",
      goal: r.goal,
      status: {
        state: "stopped",
        at,
        of: r.steps.length,
        side,
        reason,
        detail,
        steps: r.steps.map((t) => describeStep(t.step)),
        ...(away ? { away } : {}),
        ...(otherDid ? { otherDid: true as const } : {}),
      },
    };
    this.run = null;
  }

  private exec(now: number, lacking: readonly Side[] = []): Command[] {
    const r = this.run;
    if (!r) return [];
    const s = r.steps[r.at];
    if (!s) {
      this.outcome = {
        kind: "steps-done",
        goal: r.goal,
        via: r.via,
        steps: r.steps,
        ...(r.alone !== undefined ? { alone: r.alone } : {}),
        ...(r.texts.length ? { texts: r.texts } : {}),
        ...(r.asked ? { asked: true as const } : {}),
      };
      this.run = null;
      return [];
    }
    if (this.waitsFor(r.at)) {
      r.awaiting = lacking;
      return [];
    }
    this.host.goes(s);
    for (const side of SIDES) r.from[side] = this.host.snap(side)?.path ?? null;
    const out: Command[] = [];
    const acts: Partial<Record<Side, number>> = {};
    if (s.step.type === "goto") {
      // The address goes to the versions whole, as it was typed; the route it names has no fragment (a snapshot's `path`
      // has none) — that is what the wait matches. An address with a fragment is loaded for real, wherever the page stands.
      const path = withoutFragment(s.step.path);
      const hashed = s.step.path.includes("#");
      for (const side of SIDES) {
        const snap = this.host.snap(side);
        // Reload when already there: a route needs the page's in-memory state from scratch.
        const fresh = hashed || snap?.path === path;
        r.wait[side] = {
          kind: "goto",
          path,
          after: fresh ? Infinity : (snap?.seq ?? -1),
          hello: false,
          reached: false,
          whole: false,
          elsewhere: null,
          t0: null,
        };
        out.push(performIn(side, this.host.nextAct(), s.step, null, GOTO_TIMEOUT_MS, fresh));
      }
      r.deadline = now + GOTO_TIMEOUT_MS;
      return out;
    }
    for (const side of SIDES) {
      if (s.alone && s.alone !== side) {
        r.wait[side] = { kind: "ok", navTo: null, value: null, t0: null };
        continue;
      }
      const act = this.host.nextAct();
      acts[side] = act;
      r.wait[side] = { kind: "perform", act };
      const looks = lacking.includes(side) ? SHOW_LACKING_MS : STEP_TIMEOUT_MS;
      out.push(performIn(side, act, s.step, this.host.anchorFor(side, s), looks));
    }
    const { base, branch } = acts;
    if (s.step.type === "request" && base !== undefined && branch !== undefined)
      this.host.asks(s, { base, branch });
    const takes = s.step.type === "command" ? COMMAND_STEP_MS : 0;
    r.deadline = now + takes + STEP_TIMEOUT_MS + REPLY_GRACE_MS;
    return out;
  }

  /** Where the step led, if it did: said with it, or — the page was still on its way then — by the page once it came. */
  private led(): string | null {
    const r = this.run;
    if (!r) return null;
    for (const side of SIDES) {
      const w = r.wait[side];
      if (w?.kind === "ok" && w.navTo) return w.navTo;
    }
    const side = SIDES.find(
      (x) => r.went[x] !== null && r.from[x] !== null && r.went[x] !== r.from[x],
    );
    return side ? r.went[side] : null;
  }

  /** When each version began the step both have done; null — one did not do it, or did not say when. */
  private began(): Record<Side, number> | null {
    const { base, branch } = this.run?.wait ?? {};
    return base?.kind === "ok" && branch?.kind === "ok" && base.t0 !== null && branch.t0 !== null
      ? { base: base.t0, branch: branch.t0 }
      : null;
  }

  /** Both versions did the current step: once their pages are at rest, the next one, or a pause in step mode. */
  private advance(now: number): Command[] {
    const r = this.run;
    if (!r || SIDES.some((s) => r.wait[s]?.kind !== "ok")) return [];
    const began = this.began();
    if (!r.resting) {
      // A page opened is no action done on one: its data is read by its document.
      if (began && r.steps[r.at]?.step.type !== "goto") this.host.acted(began);
      r.resting = true;
      r.deadline = now + STEP_REST_MAX_MS;
    }
    if (!r.restless && this.host.restless().length) {
      if (now < r.deadline) return [];
      r.restless = true;
    }
    r.resting = false;
    const done = r.steps[r.at];
    if (done) {
      this.host.walked(done, this.led(), began, !r.restless);
      this.hear(r, done.step);
    }
    r.at += 1;
    r.wait = { base: null, branch: null };
    r.went = { base: null, branch: null };
    if (r.mode === "step" && r.at < r.steps.length && (r.until === null || r.at > r.until)) {
      r.until = null;
      r.paused = true;
      return [];
    }
    return this.exec(now);
  }

  /** The text answers of a request step, both versions'; a step on a page leaves those before it behind. */
  private hear(r: Run, step: TrailStep["step"]) {
    if (isKeeperStep(step)) return;
    r.asked = step.type === "request" && r.alone === undefined;
    if (step.type !== "request") {
      r.texts = [];
      return;
    }
    const [base, branch] = SIDES.map((s) => (r.wait[s] as Extract<Wait, { kind: "ok" }>).text);
    const diff =
      base !== undefined && branch !== undefined ? textDiff(step.path, { base, branch }) : null;
    if (diff) r.texts = [...r.texts, diff];
  }

  onAgent(side: Side, m: AgentMessage, now: number): Command[] {
    const r = this.run;
    if (r?.held) return this.letGo(now);
    const w = r?.wait[side];
    if (!r || !w) return [];
    if (m.type === "nav") r.went[side] = m.path;
    if (m.type === "hello" && m.href) r.went[side] = addressOf(m.href);
    if (r.resting) return this.advance(now);
    // The step took the page away before it could answer: it was done.
    if (m.type === "leaving" && w.kind === "perform" && m.act === w.act) {
      r.wait[side] = { kind: "ok", navTo: null, value: null, t0: m.t0 ?? null };
      return this.advance(now);
    }
    if (m.type === "hello" && w.kind === "goto") {
      w.hello = true;
      w.t0 = versionDocument(m, now).loadFrom;
      if (pathOnly(m.href) === pathOnly(w.path)) w.reached = true;
      if (addressOf(m.href) === w.path) w.whole = true;
      return [];
    }
    if (m.type === "nav" && w.kind === "goto" && m.path === w.path) {
      w.whole = true;
      w.t0 ??= m.at ?? null;
      return [];
    }
    if (m.type === "snapshot" && w.kind === "goto") {
      const s = m.snapshot;
      if (pathOnly(s.path) === pathOnly(w.path)) w.reached = true;
      const fresh = w.hello || s.seq > w.after;
      if (s.path === w.path && fresh && s.login !== "trying") {
        r.wait[side] = { kind: "ok", navTo: s.path, value: null, t0: w.t0 };
        const out = this.advance(now);
        return [...out, ...this.redirected(now)];
      }
      // got there, then the app took it on and it settled — it will not come
      // back by itself; the step ends when the other version has ended its own, not at the timeout.
      // On the same path with another query (`?page=99` → `?page=10`), or its document
      // came at another address at once (a server's redirect): just as much elsewhere.
      const away =
        fresh &&
        s.login !== "trying" &&
        ((w.reached && pathOnly(s.path) !== pathOnly(w.path)) ||
          w.whole ||
          (w.hello && !w.reached && !s.loading));
      w.elsewhere = away ? s.path : null;
      return this.redirected(now);
    }
    // It was there already, and its page changed: the app may have led it on after the other version (`redirected`).
    if (m.type === "snapshot" && w.kind === "ok") return this.redirected(now);
    if (m.type === "performed" && w.kind === "perform" && m.act === w.act) {
      const other: Side = side === "base" ? "branch" : "base";
      // Pressed on a page that never came to rest, and nothing came of it: it was not there to hear the step, which is not done.
      const deaf = m.ok && !!m.inspection && r.restless;
      if (!m.ok || deaf) {
        const s = r.steps[r.at];
        const [failed, words]: [StopReason, string] = m.ok
          ? ["timeout", NOT_RESPONDED]
          : [m.reason, m.detail];
        const reason: StopReason = s?.unstable && failed === "not-found" ? "unstable" : failed;
        const why = s?.unstable ? `${words}; ${s.unstable}` : words;
        const detail = `${s ? describeStep(s.step) : "step"} — ${why}`;
        // The other version is still at it: its answer decides what this failure was.
        if (!r.failed && r.wait[other]?.kind === "perform") {
          r.failed = { side, reason, detail };
          return [];
        }
        const first = r.failed ?? { side, reason, detail };
        if (this.goesOnAlone(first)) return this.aloneFrom(now);
        this.stop(r.at, first.side, first.reason, first.detail);
        return [];
      }
      r.wait[side] = {
        kind: "ok",
        navTo: m.navTo,
        value: m.value,
        t0: m.t0,
        ...(typeof m.text === "string" && m.text.length <= TEXT_ANSWER_MAX ? { text: m.text } : {}),
      };
      if (r.failed) {
        if (this.goesOnAlone(r.failed)) return this.aloneFrom(now);
        this.stop(r.at, r.failed.side, r.failed.reason, r.failed.detail);
        return [];
      }
      return this.advance(now);
    }
    return [];
  }

  /**
   * The failed step is the branch's change and the scenario goes beyond it (`RunGoal.beyond`): base has no such
   * element (not one it hides: that is base's failure), the branch did the step. Every other failure stops the run.
   */
  private goesOnAlone(f: { side: Side; reason: StopReason; detail: string }): boolean {
    const r = this.run;
    return (
      !!r &&
      r.goal.kind === "scenario" &&
      !!r.goal.beyond &&
      f.side === "base" &&
      f.reason === "not-found" &&
      !f.detail.endsWith(ELEMENT_HIDDEN) &&
      r.wait.branch?.kind === "ok"
    );
  }

  /** Base stays where it stood; this step and the rest are the branch's alone. */
  private aloneFrom(now: number): Command[] {
    const r = this.run;
    if (!r) return [];
    r.alone ??= r.at;
    r.failed = undefined;
    r.wait.base = { kind: "ok", navTo: null, value: null, t0: null };
    r.steps = r.steps.map((t, i) => (i >= r.at ? { ...t, alone: "branch" as const } : t));
    return this.advance(now);
  }

  /**
   * A goto every version has ended: some got there, the app took the others elsewhere and they
   * settled (`elsewhere`) — the run stops now with where, not at GOTO_TIMEOUT_MS as «did not respond». A scenario whose
   * start led both to one page goes on there: «/» of an app that opens on «/board» is where its steps start. A version that
   * said the start address before the app led it on is not there for good: it is waited for until its page is at rest.
   */
  private redirected(now: number): Command[] {
    const r = this.run;
    if (!r) return [];
    const away = SIDES.flatMap((side) => {
      const w = r.wait[side];
      return w?.kind === "goto" && w.elsewhere !== null
        ? [{ side, from: w.path, to: w.elsewhere }]
        : [];
    });
    const first = away[0];
    if (!first || SIDES.some((x) => !away.some((a) => a.side === x) && r.wait[x]?.kind !== "ok"))
      return [];
    const { from, to } = first;
    if (r.goal.kind === "scenario" && r.at === 0 && r.steps.length > 1) {
      const elsewhere = SIDES.filter((x) => this.host.snap(x)?.path !== to);
      const restless = this.host.restless();
      if (
        now < r.deadline &&
        elsewhere.some((x) => r.wait[x]?.kind === "ok" && restless.includes(x))
      )
        return [];
      if (!elsewhere.length) {
        r.ledOn = { from, to };
        for (const side of SIDES) {
          const w = r.wait[side];
          const t0 = w && w.kind !== "perform" ? w.t0 : null;
          r.wait[side] = { kind: "ok", navTo: to, value: null, t0 };
        }
        return this.advance(now);
      }
    }
    this.stop(r.at, away.length === 2 ? "both" : first.side, "redirected", this.tookTo(to), {
      from,
      to,
    });
    return [];
  }

  /** «go to / — the app took it to /board», of the trail's step on its way (the start, once `ledOn`). */
  private tookTo(to: string): string {
    const r = this.run;
    const s = r?.steps[r.ledOn ? 0 : r.at];
    return `${s ? describeStep(s.step) : "step"} — the app took it to ${to}`;
  }

  /**
   * A goto that reached its address in a late version, which the app then took
   * elsewhere (a redirect, the auto-login leaving the login page): from where to where.
   */
  private awayFrom(late: Side[]): { from: string; to: string } | undefined {
    for (const side of late) {
      const w = this.run?.wait[side];
      const at = this.host.snap(side)?.path;
      if (w?.kind === "goto" && w.reached && at && pathOnly(at) !== pathOnly(w.path))
        return { from: w.path, to: at };
    }
    return undefined;
  }

  /** The step the run stands at, and that the sign-in is why. */
  private unsigned(): string {
    const s = this.run?.steps[this.run.at];
    return `${s ? describeStep(s.step) : "step"} — login did not finish`;
  }

  /** The controller's clock: a version that never answered stops the run. */
  poll(now: number): Command[] {
    const r = this.run;
    if (r?.held) {
      const out = this.letGo(now);
      const late = this.host.signingIn();
      if (r.held && now >= r.deadline)
        this.stop(0, late.length === 2 ? "both" : (late[0] as Side), "login", this.unsigned());
      return out;
    }
    if (r?.resting) return this.advance(now);
    if (r?.awaiting) {
      const lacking = r.awaiting;
      r.awaiting = undefined;
      return this.exec(now, lacking);
    }
    if (!r || r.paused) return [];
    const led = this.redirected(now);
    if (led.length || this.run !== r || r.resting || now < r.deadline) return led;
    // A version failed and the other never answered: the failure is the stop, not «did not respond».
    if (r.failed) {
      this.stop(r.at, r.failed.side, r.failed.reason, r.failed.detail);
      return [];
    }
    const late = SIDES.filter((s) => r.wait[s] && r.wait[s]?.kind !== "ok");
    if (!late.length) return [];
    const s = r.steps[r.at];
    const login = late.some(
      (x) => this.host.snap(x)?.login === "trying" || this.host.snap(x)?.login === "failed",
    );
    this.stop(
      r.at,
      late.length === 2 ? "both" : (late[0] as Side),
      login ? "login" : "timeout",
      login ? this.unsigned() : `${s ? describeStep(s.step) : "step"} — ${NOT_RESPONDED}`,
      this.awayFrom(late),
    );
    return [];
  }
}
