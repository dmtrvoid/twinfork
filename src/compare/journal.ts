// The journal: everything the versions went through, in order, never rewritten — steps (a
// person's action, a mirrored one, a step of a route or scenario) and arrivals at an address
// that no step caused (a page load, a redirect, a navigation by address). Arrivals are goto
// steps. The trail — the way to the current state, cut into routes — is the journal from the
// last arrival; a recording is the journal from the moment it started. An inspection (a click that did
// nothing) is logged, but it is no step of either until it turns out it did
// something in the other version.
import { withoutFragment } from "../text/address.js";
import { anchorKey } from "./anchor.js";
import {
  describeStep,
  gotoStep,
  keysText,
  pushStep,
  type Route,
  type TrailStep,
  targetOf,
} from "./steps.js";

/**
 * The way to the current state, with the questions about it answered: the route (with a jump
 * past the steps the address keeps), the steps that live only in memory, and the key of that
 * in-memory state.
 */
export interface Trail {
  steps: TrailStep[];
  route: Route;
  inMemory: TrailStep[];
  /** Equal for trails that reach the same in-memory state of a page; "" — none. */
  signature: string;
  /**
   * Every step of the way changed the address: the page is one its address opens. A step that kept it may have left its
   * state in memory, and a later step's new address does not undo that (a currency chosen, then a link to the cart).
   */
  byAddress: boolean;
}

/** The step led to the page of an address: it changed the address, and what stands there is not a form's answer. */
const toAddress = (s: TrailStep, before: TrailStep | undefined): boolean =>
  s.document ? s.document === "got" : s.urlAfter !== before?.urlAfter;

/** Index of the last step that led to an address (0 — only the starting goto did; −1 — not it either). */
function lastAddressChange(steps: TrailStep[]): number {
  let j = steps[0]?.document === "posted" ? -1 : 0;
  for (let k = 1; k < steps.length; k++) {
    const s = steps[k];
    if (s && toAddress(s, steps[k - 1])) j = k;
  }
  return j;
}

export function trailOf(steps: TrailStep[]): Trail {
  const j = lastAddressChange(steps);
  const at = steps[j];
  const inMemory = steps.slice(j + 1);
  return {
    steps,
    route: j > 0 && at ? { steps, jump: { path: at.urlAfter, from: j + 1 } } : { steps },
    inMemory,
    signature: inMemory
      .map(({ step: s }) => {
        const t = targetOf(s);
        const value =
          s.type === "input"
            ? `=${s.picked ? s.picked.join(",") : s.value}`
            : s.type === "keys"
              ? `=${keysText(s.keys)}`
              : s.type === "request"
                ? `=${describeStep(s)}`
                : "";
        return `${s.type}:${t ? anchorKey(t) : ""}${value}`;
      })
      .join("|"),
    byAddress: steps.every((s, k) => toAddress(s, steps[k - 1])),
  };
}

/** The step can send a form: a click, a key, typing that ended with Enter. */
const sends = ({ step: s }: TrailStep): boolean =>
  s.type === "click" || s.type === "key" || (s.type === "input" && s.enter === true);

interface Logged {
  step: TrailStep;
  /** When it happened (the session's clock). */
  at: number;
  /**
   * An arrival: where the trail started before it, to undo it if a step turns out its cause.
   * `asked` — a route or scenario went there (a goto), not the app on its own.
   */
  arrival?: { from: number; asked?: true };
  /**
   * A click that did
   * nothing — no request, no navigation, no change of the markup. Logged, but it names no state of the page, is no
   * step of a route and none of a recording; lifted once the other version's repeat did something (`acted`).
   */
  inspection?: true;
}

export class Journal {
  private log: Logged[] = [];
  /** Index of the current trail's start: the last arrival. */
  private from = 0;
  /** Only the start guessed at construction: the first document will say where it really is. */
  private pristine = true;
  /** The latest recording mark: typing is not folded across it into an earlier step. */
  private marked = -1;
  /** A form's answer a run's version shows, its step not told yet. */
  private answer: string | null = null;
  /** The trail, asked for on every snapshot and action; dropped by every change of the log. */
  private cached: Trail | null = null;

  constructor(path: string, now: number) {
    this.reset(path, now);
  }

  /** Start over at `path`: another app, nothing carried over. */
  reset(path: string, now: number) {
    this.log = [{ step: gotoStep(path), at: now, arrival: { from: 0 } }];
    this.from = 0;
    this.pristine = true;
    this.marked = -1;
    this.answer = null;
    this.cached = null;
  }

  /** The address the versions are at, as far as the journal knows. */
  address(): string {
    return this.log[this.log.length - 1]?.step.urlAfter ?? "/";
  }

  /** The last arrival's own record: the same object until the versions arrive anew (or start over). */
  arrival(): object | undefined {
    return this.log[this.from];
  }

  /** The way to the current state: from the last arrival on. */
  trail(): Trail {
    this.cached ??= trailOf(this.steps());
    return this.cached;
  }

  /** The trail's steps: the log from the last arrival, inspections left out. */
  private steps(): TrailStep[] {
    return this.log.slice(this.from).flatMap((r) => (r.inspection ? [] : [r.step]));
  }

  /**
   * The versions arrived at `path` without a step of theirs. Arriving where the journal already
   * is changes nothing unless `force` (a fresh load of the same page starts its state anew). `path` comes with its `#…`:
   * the way back opens it whole — a hash router keeps the page there, and without it the way led to the app's first page.
   */
  arrive(path: string, now: number, force = false, asked = false) {
    if (!force && withoutFragment(path) === this.address()) return;
    this.pristine = false;
    this.cached = null;
    this.answer = null;
    const arrival = asked ? { from: this.from, asked: true as const } : { from: this.from };
    this.log.push({ step: gotoStep(path), at: now, arrival });
    this.from = this.log.length - 1;
  }

  /**
   * The leading version shows the answer to a form it posted, at `path`. The step that sent the form led there —
   * the page is a state of the app behind that step, not the page `path` opens. No such step in the log (the page sent
   * the form itself, or the step is told later and takes the arrival's place): an arrival that says so; `run` — a run
   * walks the versions, its step comes next (`walk`).
   */
  posted(path: string, now: number, run = false) {
    const last = this.log[this.log.length - 1];
    const sent = last && !last.arrival && !last.inspection && sends(last.step);
    if (run && !(sent && last.step.urlAfter === path)) {
      this.answer = path;
      return;
    }
    if (!sent) {
      this.arrive(path, now, true);
      const at = this.log[this.log.length - 1];
      if (at) at.step.document = "posted";
      return;
    }
    this.cached = null;
    last.step.urlAfter = path;
    last.step.document = "posted";
  }

  /** The way here ends on a form's answer: the address alone does not open what is shown. */
  onPosted(): boolean {
    return this.steps().reduce(
      (on, s, k, all) => s.document === "posted" || (toAddress(s, all[k - 1]) ? false : on),
      false,
    );
  }

  /**
   * A page its address opens, loaded where the journal stands on a form's answer at that address: the last step
   * led to the page of the address. `fresh` — nobody's step did: the trail starts there.
   */
  got(path: string, now: number, fresh: boolean) {
    const last = this.log[this.log.length - 1];
    if (fresh || !last || last.arrival || withoutFragment(path) !== this.address())
      return this.arrive(path, now, fresh);
    this.cached = null;
    last.step.document = "got";
  }

  /**
   * A new document was asked for at `asked`, and no step was heard since: nobody's step caused it. A step that asked for
   * it (a link, a form posted to its own address) is told by the time the page goes, so it is heard later. Null — no
   * proxy stamped the document: not known.
   */
  nothingSince(asked: number | null): boolean {
    const last = this.log[this.log.length - 1];
    return asked !== null && !!last && last.at < asked;
  }

  /**
   * The versions came to the current address from another one with no step between —
   * the app took them on by itself (a redirect, the auto-login leaving the login page). Null when
   * a step of the person's or of a run led here, or the address did not change.
   */
  bounced(): { from: string; to: string } | null {
    const here = this.log[this.from];
    const before = this.log[this.from - 1];
    if (!here?.arrival || here.arrival.asked || !before?.arrival) return null;
    const from = before.step.urlAfter;
    const to = here.step.urlAfter;
    return from === to ? null : { from, to };
  }

  /**
   * A step happened, started at `t0`. If the journal already holds an arrival at the address
   * the step led to, made after the step started, that arrival was the step's own result
   * (the new page reported before the step did): the step takes its place — unless it is an
   * `inspection`, which led nowhere.
   */
  push(step: TrailStep, t0: number, now: number, inspection = false) {
    this.pristine = false;
    this.cached = null;
    if (this.answer === step.urlAfter && sends(step)) step.document = "posted";
    this.answer = null;
    const last = this.log[this.log.length - 1];
    if (
      !inspection &&
      last?.arrival &&
      last.at >= t0 &&
      last.step.urlAfter === step.urlAfter &&
      this.log.length > 1
    ) {
      this.log.pop();
      this.from = last.arrival.from;
      if (last.step.document === "posted") step.document = "posted";
    }
    const logged = this.log.slice(this.from).map((r) => r.step);
    // pushStep folds repeated typing into one step: keep the log in step with it.
    const folded = pushStep(logged, step).length === logged.length;
    if (folded && this.log.length - 1 >= this.marked) this.log.pop();
    this.log.push(inspection ? { step, at: now, inspection } : { step, at: now });
  }

  /**
   * The inspection `step` (the very object pushed) did something in the other version: an ordinary step
   * from now on. Nothing if it is not in the log any more.
   */
  acted(step: TrailStep) {
    const r = this.log.find((x) => x.step === step);
    if (!r?.inspection) return;
    delete r.inspection;
    this.cached = null;
  }

  /**
   * The leading version shows `address` (whole, with its `#…`). Nothing done since the arrival — that is the address which
   * opens what is shown: a move between two pages of a hash router keeps the page's key, so its snapshot may come before
   * the journal hears of the move, and what is found on the new page would get the way to the old one.
   */
  shows(address: string) {
    const here = this.log[this.from];
    if (!here?.arrival || here.step.document === "posted" || this.steps().length > 1) return;
    if (withoutFragment(address) !== here.step.urlAfter) return;
    if (here.step.step.type !== "goto" || here.step.step.path === address) return;
    here.step = { ...here.step, ...gotoStep(address) };
    this.cached = null;
  }

  /** The first document reports where it is: before anything happened, that is the start. */
  started(path: string, now: number): string | null {
    if (!this.pristine) return null;
    const asked = this.address();
    if (path !== asked) this.reset(path, now);
    this.pristine = false;
    // The address the session started at that the app moved on from (a redirect), if it did.
    return path !== asked ? asked : null;
  }

  /**
   * A step of a route or scenario was played in both versions: a goto is a fresh arrival
   * (even where the journal already is), any other step goes where it led — `navTo` — or
   * stays at the journal's address.
   */
  walk(s: TrailStep, navTo: string | null, now: number) {
    // An answer rule and a date are their scenario's, lifted when it ends — a route that kept one
    // would set a state nobody lifts. Not part of the way.
    if (s.step.type === "answer" || s.step.type === "date") return;
    // A command runs only as the person presses: a way back to an item never runs one by itself.
    if (s.step.type === "command") return;
    if (s.step.type === "goto") {
      const { path } = s.step;
      // `navTo` is a page's key: the same page keeps the `#…` it was opened with, another one was the app's choice.
      const to = navTo === null || navTo === withoutFragment(path) ? path : navTo;
      this.arrive(to, now, true, true);
    } else this.push({ ...s, urlAfter: navTo ?? this.address() }, now, now);
  }

  /** A position to cut a recording from. */
  mark(): number {
    this.marked = this.log.length;
    return this.marked;
  }

  /**
   * The steps logged after `t` (the session's clock) as the screen says them — inspections too, so «a click that did
   * nothing» is said; what led to a state the «Decide» journal writes (src/compare/decide-log.ts). Reads only.
   */
  after(t: number): string[] {
    return this.log
      .filter((r) => r.at > t)
      .map((r) => `${describeStep(r.step.step)}${r.inspection ? " (did nothing)" : ""}`);
  }

  /** Everything since `mark` but inspections, typing folded: the steps of a recorded scenario. */
  since(mark: number): TrailStep[] {
    return this.log
      .slice(mark)
      .reduce<TrailStep[]>((out, r) => (r.inspection ? out : pushStep(out, r.step)), []);
  }
}
