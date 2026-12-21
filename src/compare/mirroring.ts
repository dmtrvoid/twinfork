// Mirrored actions: what the person did in the leading version is repeated in the other one,
// by that version's own target, and recorded in the journal. A step the other version cannot
// repeat (missing element, alike buttons it cannot tell apart, a different final value) is
// reported as «diverged» — unless the leader's was an inspection (a click that set nothing off): then
// nothing happened in either, nothing is said. An inspection is no step of the way in the journal until
// the other version's repeat does something. A scroll that does not happen there is only
// «unrepeated» (it changes nothing to accept). What becomes of the reports (list entries) is the
// session's business.
//
// The leader tells a step twice — at its event («step»: what the repeat
// needs) and when its window closes («action»: what it set off, where it led, whether it was an inspection).
// The repeat goes on the first, when the element is there to press; everything else waits for the second.
// The other version's answer (and its network's quiet) may come before the close: it is kept and taken up at
// the close, so either order ends the same as the answer after the close. No «step» (an older agent, a
// target waiting for its place) — the close does it all, as it always did.

import { ALIKE, ELEMENT_HIDDEN, ONE_VERSION } from "../text/one-version-words.js";
import { STEP_TIMEOUT_MS } from "../text/rules.js";
import { otherSide as other, type Side } from "../types.js";
import type { Anchor } from "./anchor.js";
import { type Command, navigate, performIn } from "./engine.js";
import { type Journal, type Trail, trailOf } from "./journal.js";
import { MirrorTimingLog } from "./mirror-timing.js";
import type { Observation } from "./observation.js";
import type { AgentMessage, Blocked, StepToRepeat } from "./protocol.js";
import type { Screen } from "./screen.js";
import { isInput, STEP_KINDS, type Step, type TrailStep, targetOf } from "./steps.js";
import { type SubmitPage, sameSubmit } from "./submit-pair.js";

/**
 * What is said about a mirrored step, with the trail to the state it is about: the other version
 * could not repeat it as the leader did («diverged» — the step, or its final value), or it is
 * done in one version only and that holds nothing up («not mirrored»).
 */
export type StepReport =
  | {
      /**
       * The versions parted by address and did not meet (`Apart`): the leader stands at `to`, `side` at
       * `stands`. Both did what they were told, nothing is left out of the data chain's windows; `after` — the step it came of.
       */
      kind: "address";
      side: Side;
      to: string;
      stands: string;
      after: string;
      trail: Trail;
    }
  | {
      /** "values" — done, but the field ended up with another value (a mask, autoformat). */
      kind: "step" | "values";
      step: TrailStep;
      /** The trail before the step: the way to the state where it diverged. */
      trail: Trail;
      /** The version that could not repeat it. */
      side: Side;
      reason: string;
      /** When the leading version began it (its agent's clock). */
      t0: number;
      /**
       * «step» only: the other version has no such element — it is not
       * there at all, or its agent did not find it.
       */
      noElement?: true;
      /**
       * The keys of the step's target and its ancestors in the version that did it, nearest first — set by
       * the session from that version's snapshot (src/compare/step-cause.ts).
       */
      within?: string[];
      /**
       * «step» only: both versions did the click on the same element, and in `side` it set
       * nothing off — no request, no navigation, no change of the page — while the other version's did.
       */
      noEffect?: true;
    }
  | {
      kind: "unrepeated";
      /** The version it was done in. */
      side: Side;
      what: string;
      /** The trail when it was said: the state it was done in. */
      trail: Trail;
    };

export interface Mirrored {
  cmds: Command[];
  said: StepReport[];
  /**
   * A click did something in one version and nothing in the other — not repeated there, or repeated as an inspection:
   * from here on the versions show different states (src/compare/diverged.ts).
   */
  diverged?: Diverged;
}

/** A mirrored step that set something off in `acted` and nothing in `idle`. */
export interface Diverged {
  step: TrailStep;
  acted: Side;
  idle: Side;
  /**
   * The idle version has no such element: the click was on something only `acted` has (an added button) — it could not
   * do nothing there, it had nothing to press, so «did nothing in base» must not
   * stand beside «base has no such element».
   */
  missing?: true;
  /**
   * `missing`, and the version that did it is the branch: the element is the branch's addition, so what the click did is
   * its effect, not a parting. The base's click on an element the branch took away stays a
   * parting.
   */
  expected?: true;
  /**
   * Why the idle version did not repeat the click at all (alike elements, a hidden one, not found): it was not given it or
   * could not do it — «did nothing» there would be false, e.g. icons sharing one `alt` — «several identical».
   * Absent — it repeated the click and nothing came of it.
   */
  unrepeated?: string;
  /**
   * The idle version's browser stopped the click's form — its field and hint (src/agent/blocking.ts):
   * the parting is that field's check, said in its item (src/compare/diverged.ts).
   */
  blocked?: Blocked;
  /**
   * All the acting version showed of doing something is a change of its page's content — no navigation, no request: a
   * page's own timer does the same (src/compare/no-effect.ts).
   */
  markupOnly?: true;
}

/**
 * What the mirror has on hand: `waiting` — steps sent to the other version
 * that it still owes, an answer or the quiet of its network after one;
 * `at` — when the mirror last took a message up (null — none yet). Nothing to draw: a check of an
 * absence (a click NOT repeated) waits for «empty and nothing new».
 */
export interface MirrorQueue {
  waiting: number;
  at: number | null;
}

/** The leader's step as the other version is to repeat it: the target of each version, or alike ones there. */
interface Aim {
  targets: Partial<Record<Side, Anchor>>;
  /** Alike elements the other version cannot tell apart. */
  alike: boolean;
  /** The other version's target is paired by structure alone, as the one submit button of one form (`sameSubmit`). */
  submit: boolean;
  /**
   * The other version did not stand where the leader did when the step was taken — on another address, or on a page
   * that is not drawn (an error page): its «no such element» says nothing of the branch, and the step is not held against
   * the merge. The versions' addresses part and meet on their own (`Apart`), a broken page is its own item.
   */
  elsewhere: boolean;
}

/** What the close of the leader's window (its «action») says of the step. */
interface Closed {
  /** The step as the journal has it (the very object pushed). */
  step: TrailStep;
  /** The trail before the step. */
  before: Trail;
  navTo: string | null;
  /** `navTo`, where the other version can be sent (`ledTo`). */
  led: string | null;
  /** Nothing happened in the leader (AgentMessage «action».inspection). */
  inspection: boolean;
  /** Something surely happened in the leader: it led away, started a request or changed the markup. */
  acted: boolean;
  /** All that happened in the leader is a change of the page's content: no navigation, no request. */
  markupOnly: boolean;
  /** The leader's page asked the person in a native dialog (AgentMessage «action».asked). */
  asked: boolean;
  /** The leader's page failed in the click's window (AgentMessage «action».failed). */
  failed: boolean;
  /** The leader's browser stopped the click's form (AgentMessage «action».blocked). */
  blocked?: Blocked;
}

interface Pending {
  leader: Side;
  /** When the leader began it. */
  t0: number;
  aim: Aim;
  value: string | null;
  /** For the timing of the repeat: the portal took the leader's step up. */
  seen: number;
  /** For the timing: the leader's target was newer than its snapshot (AgentMessage «action».waited). */
  waited: boolean;
  /** Null — sent on the leader's early word, its window still open. */
  closed: Closed | null;
  /** The other version's answer that came before the close: the close takes it up. */
  answer?: Performed;
  /** The quiet of its network after that answer («settled» t1): taken up after it. */
  quiet?: number;
}

/** A soft step (a scroll) not repeated is said, not held against the merge. */
const soft = (step: TrailStep["step"]) => STEP_KINDS[step.type].soft;
const SCROLL = "scroll";

/**
 * «done in X only» is said of a
 * step that did something in the leader. An inspection (a click that set nothing off there) the other
 * version could not repeat did nothing in either — nothing to say, and the data chain's window goes on.
 */
const unless = (inspection: boolean | undefined, report: StepReport): StepReport[] =>
  inspection ? [] : [report];

/**
 * A click that surely did something in the leader and was not repeated in the other version (the element only there,
 * alike ones, not found): the versions diverge from here on — a «Me» button, new in the branch.
 */
const divergedOf = (
  c: Closed,
  leader: Side,
  missing = false,
  unrepeated?: string,
): { diverged?: Diverged } =>
  parts(c) && !c.failed
    ? {
        diverged: {
          step: c.step,
          acted: leader,
          idle: other(leader),
          ...(missing
            ? {
                missing: true as const,
                ...(leader === "branch" ? { expected: true as const } : {}),
              }
            : unrepeated
              ? { unrepeated }
              : {}),
          ...(c.markupOnly ? { markupOnly: true as const } : {}),
        },
      }
    : {};

/**
 * The leader's step that parts the versions when the other did not take it: a click or input that surely did something
 * there; a value typed — always, the field holds it. A password is never recorded: the person signs in there on their own.
 */
const parts = (c: Closed): boolean => {
  const s = c.step.step;
  return s.type === "input" ? !s.secret : (s.type === "click" || isInput(s)) && c.acted;
};

/**
 * The step as the other version is to do it. A key whose focused element is not surely the same control there (its words
 * changed — a renamed «Cancel» —, it exists only here, alike ones) goes to that version's own focus: Escape closes the
 * dialog open there, Tab and arrows move from where its focus is. A key presses nothing, so the rule that keeps a
 * structural pair from being clicked does not hold it back; sent with the leader's anchor it found nothing.
 */
function overThere(step: Step, theirs: Anchor | undefined): Step {
  if (step.type !== "key" || theirs || !step.target) return step;
  const { target: _, ...untargeted } = step;
  return untargeted;
}

/** «several identical buttons»: alike elements the other version cannot tell apart. */
function alikeReason(target: Anchor, to: Side): string {
  const what = target.role === "button" ? "buttons" : target.role === "link" ? "links" : "elements";
  const which = target.role === "button" ? "which to press" : "which one";
  return `${ALIKE} ${what} — cannot tell ${which} in ${to}`;
}

type Action = Extract<AgentMessage, { type: "action" }>;
type Told = Extract<AgentMessage, { type: "step" }>;
type Performed = Extract<AgentMessage, { type: "performed" }>;

export class Mirroring {
  private pending = new Map<number, Pending>();
  /** Steps sent over whose network did not go quiet yet, by the version repeating them. */
  private owed = new Map<number, Side>();
  /** Steps sent on the leader's early word, by the leader: its act → the session's, till the close. */
  private told: Record<Side, Map<number, number>> = { base: new Map(), branch: new Map() };
  private took: number | null = null;
  /** How long the repeats took, from the person's event to the event dispatched in the other version. */
  readonly timing = new MirrorTimingLog();

  constructor(
    private screen: Screen,
    private journal: Journal,
    private observation: Observation,
    private nextAct: () => number,
    private now: () => number,
  ) {}

  /** The leader's step in the other version: that version's own target, or alike ones it cannot tell apart. */
  private aim(side: Side, m: Pick<Action, "step" | "at" | "waited">): Aim {
    const to = other(side);
    const target = targetOf(m.step);
    const targets: Partial<Record<Side, Anchor>> = {};
    let alike = false;
    let submit = false;
    if (target) {
      targets[side] = target;
      const theirs = m.at ? this.screen.sameControl(side, m.at.seq, m.at.i) : null;
      // Paired by structure alone: only a form's one submit button is pressed, and only where the click was before the pages
      // moved on (a place found after the event may be of what the click drew).
      const button = theirs || m.waited ? null : this.submitThere(side, m);
      if (theirs === "ambiguous") alike = true;
      else if (theirs) targets[to] = theirs;
      else if (button) {
        targets[to] = button;
        submit = true;
      }
      // One of several alike (its anchor is a place among them) and nothing says which one it is
      // over there: the leader's place could be another element.
      else if (target.nth !== undefined) alike = true;
    }
    return { targets, alike, submit, elsewhere: this.elsewhere(side) };
  }

  /** `side`'s other version is not on the leader's page: another address, or not drawn while the leader's is. */
  private elsewhere(side: Side): boolean {
    const here = this.screen.get(side);
    const there = this.screen.get(other(side));
    if (!here || !there) return false;
    return here.path !== there.path || (there.broken !== undefined && here.broken === undefined);
  }

  /** The other version's button of a click on a form's one submit button, paired by structure (`sameSubmit`). */
  private submitThere(side: Side, m: Pick<StepToRepeat, "step" | "at">): Anchor | null {
    const page = (s: Side): SubmitPage | null => {
      const snapshot = this.screen.get(s);
      const index = this.screen.anchors(s);
      return snapshot && index
        ? { snapshot, index, pairOf: (i) => this.screen.pairOf(s, snapshot.seq, i) }
        : null;
    };
    const here = page(side);
    const there = page(other(side));
    if (m.step.type !== "click" || !m.at || !here || !there) return null;
    return m.at.seq === this.screen.seqOf(side) ? sameSubmit(here, there, m.at.i) : null;
  }

  /** Why the other version is not to press it (said at the close); null — it is. */
  private unpressed(
    side: Side,
    m: Pick<Action, "step" | "at" | "waited">,
    aim: Aim,
  ): { reason: string; noElement: boolean } | null {
    const to = other(side);
    // A key goes to the other version's focus when its target is not surely there (`send`): nothing to refuse.
    if (m.step.type === "key") return null;
    // The element exists only here (added on branch, removed on base): there is nothing to
    // click in the other version. (A place found after the event may be ahead of the other
    // version's snapshot: not a proof.)
    if (m.at && !m.waited && this.screen.onlyHere(side, m.at.seq, m.at.i)) {
      return { reason: `element missing in ${to} — it exists only in ${side}`, noElement: true };
    }
    const target = targetOf(m.step);
    if (aim.alike && target && !soft(m.step)) {
      return { reason: alikeReason(target, to), noElement: false };
    }
    return null;
  }

  /**
   * Step `act` goes over to the other version, taken up at `seen`: owed until its network goes quiet after
   * it. `closed` — null on the leader's early word.
   */
  private send(
    m: Told | Action,
    side: Side,
    act: number,
    aim: Aim,
    seen: number,
    closed: Closed | null,
  ): Command {
    const to = other(side);
    this.pending.set(act, {
      leader: side,
      t0: m.t0,
      aim,
      value: m.step.type === "input" ? m.step.value : null,
      seen,
      waited: m.type === "action" && m.waited === true,
      closed,
    });
    this.owed.set(act, to);
    const sent = performIn(
      to,
      act,
      overThere(m.step, aim.targets[to]),
      aim.targets[to] ?? null,
      STEP_TIMEOUT_MS,
    );
    if (aim.submit && sent.msg.type === "perform") sent.msg.submit = true;
    return sent;
  }

  /**
   * The leader's step told at its event, its window still open. Sent over
   * now when the element is there to press; the journal, what is said and where the other version goes wait for
   * the close (`action`). Not pressed (mirroring off, the element only here, alike ones) — the close decides
   * it all, as ever.
   */
  step(side: Side, m: Told, mirror: boolean): Command[] {
    if (!mirror || this.told[side].has(m.act)) return [];
    const aim = this.aim(side, m);
    if (this.unpressed(side, m, aim)) return [];
    const seen = this.now();
    this.took = seen;
    const act = this.nextAct();
    this.told[side].set(m.act, act);
    return [this.send(m, side, act, aim, seen, null)];
  }

  /**
   * Where typing into `side`'s field shows in the other version as it is typed (`echo`): the same element its `input` step
   * would go to — its pair, else the leader's own anchor — or null where the step would not be pressed there (the field
   * only here, alike ones).
   */
  echoTarget(side: Side, target: Anchor, at: { seq: number; i: number }): Anchor | null {
    const m: Pick<Action, "step" | "at" | "waited"> = {
      step: { type: "input", target, value: "" },
      at,
    };
    const aim = this.aim(side, m);
    if (this.unpressed(side, m, aim)) return null;
    return aim.targets[other(side)] ?? target;
  }

  /** A step `side` told early (`step`) whose close is still to come. */
  early(side: Side, act: number): boolean {
    return this.told[side].has(act);
  }

  /**
   * The person did something in the leading version: into the journal, and — with mirroring
   * on — over to the other version, unless it went over on its early word already. `here` is the
   * address the step stays at if it led nowhere.
   */
  action(side: Side, m: Action, mirror: boolean, here: string): Mirrored {
    const to = other(side);
    // Sent over on its early word already: the close completes it.
    const sent = this.told[side].get(m.act);
    this.told[side].delete(m.act);
    const p = sent === undefined ? undefined : this.pending.get(sent);
    const aim = p?.aim ?? this.aim(side, m);
    const step: TrailStep = {
      step: m.step,
      ...(targetOf(m.step) ? { targets: aim.targets } : {}),
      urlAfter: m.navTo ?? here,
      ...(m.unstable ? { unstable: m.unstable } : {}),
    };
    const journal = this.journal;
    const before = journal.trail();
    const seen = this.now();
    this.took = seen;
    journal.push(step, m.t0, seen, m.inspection === true);
    const closed: Closed = {
      step,
      before,
      navTo: m.navTo,
      led: ledTo(m),
      inspection: m.inspection === true,
      acted: m.navTo !== null || m.started.length > 0 || m.changed === true,
      markupOnly: m.navTo === null && m.started.length === 0 && m.changed === true,
      asked: m.asked === true,
      failed: m.failed === true,
      ...(m.blocked ? { blocked: m.blocked } : {}),
    };
    if (sent !== undefined && p) return this.close(side, sent, p, m, closed);
    const done = (reason: string, cmds: Command[] = [], noElement = false): Mirrored => ({
      cmds,
      said: this.unrepeated(closed, side, to, m.t0, reason, noElement),
      ...divergedOf(closed, side, noElement, reason),
    });
    const led = ledTo(m);
    if (!mirror) return { cmds: this.follow(to, led), said: [] };
    // Not pressed there: said out loud; the other version follows the address only.
    const not = this.unpressed(side, m, aim);
    if (not && aim.elsewhere) return { cmds: this.follow(to, led), said: [] };
    if (not) return done(not.reason, this.follow(to, led), not.noElement);
    const act = this.nextAct();
    const perform = this.send(m, side, act, aim, seen, closed);
    this.observe(side, act, m, closed);
    return { cmds: [perform], said: [] };
  }

  /**
   * What is said when the other version (`to`) did not repeat the step `c` of `leader`: a scroll is only
   * «unrepeated», anything else «diverged» — unless it was an inspection, which did nothing in either.
   */
  private unrepeated(
    c: Closed,
    leader: Side,
    to: Side,
    t0: number,
    reason: string,
    noElement: boolean,
  ): StepReport[] {
    return soft(c.step.step)
      ? [{ kind: "unrepeated", side: leader, what: SCROLL, trail: this.journal.trail() }]
      : unless(c.inspection, {
          kind: "step",
          step: c.step,
          trail: c.before,
          side: to,
          reason,
          t0,
          ...(noElement ? { noElement: true as const } : {}),
        });
  }

  /** The action of a mirrored step goes to the observation, with the way to repeat it. */
  private observe(side: Side, act: number, m: Action, c: Closed) {
    // What the action set off is found by its route: an inspection's own click is in it — if anything came
    // of it, it came of the click in the other version.
    const route = c.inspection
      ? trailOf([...c.before.steps, c.step]).route
      : this.journal.trail().route;
    this.observation.action(act, side, m.act, m.t0, route);
  }

  /**
   * The close of a step sent on its early word — what it set off, where it led, whether it was an
   * inspection. An answer of the other version that came first is taken up now, as if it came after.
   */
  private close(side: Side, act: number, p: Pending, m: Action, c: Closed): Mirrored {
    p.closed = c;
    this.observe(side, act, m, c);
    const { answer, quiet } = p;
    if (!answer) return { cmds: [], said: [] };
    const to = other(side);
    const r = this.performed(to, answer);
    if (quiet !== undefined) this.observation.settled(to, act, quiet);
    return r;
  }

  /** The other version's reply to a mirrored step: diverged, or done (and maybe navigate). */
  performed(side: Side, m: Performed): Mirrored {
    const p = this.pending.get(m.act);
    if (!p) return { cmds: [], said: [] };
    this.took = this.now();
    const c = p.closed;
    // Before the leader's window closed — the close takes it up.
    if (!c) {
      p.answer = m;
      return { cmds: [], said: [] };
    }
    this.pending.delete(m.act);
    if (!m.ok) {
      this.owed.delete(m.act);
      this.observation.dropped(m.act);
      // Compared pages must stay the same: where the leader went, the other version goes.
      const cmds = this.follow(side, c.led);
      // The other version stood elsewhere when the step was taken: what it could not find is no finding.
      if (p.aim.elsewhere) return { cmds, said: [] };
      // «No such element» only when it is not there at all: one there but hidden is a repeat that failed, not the branch's
      // doing (a switch's hidden checkbox once read «branch has no such element» with the switch drawn in both).
      const gone = m.reason === "not-found" && m.detail !== ELEMENT_HIDDEN;
      const said = this.unrepeated(c, p.leader, side, p.t0, m.detail, gone);
      return { cmds, said, ...divergedOf(c, p.leader, gone, m.detail) };
    }
    this.observation.performed(m.act, side, m.t0);
    this.timing.record(
      m.act,
      { type: c.step.step.type, t0: p.t0, seen: p.seen, waited: p.waited, navTo: c.navTo },
      m.marks,
    );
    // The leader's inspection did something here — a step of the journal after all.
    if (c.inspection && !m.inspection) this.journal.acted(c.step);
    // Did something in one version only: the versions diverge from here on.
    // The leader's «no inspection» is no proof it did something (a window cut short): its `acted` is; a repeat's
    // window always runs its course.
    const here = m.inspection !== true;
    // «a crash is always an item»): a version that failed in the step's window did not part
    // from the other by a choice — the page broke there; what differs after it is a finding, nothing is held back.
    const apart =
      c.step.step.type !== "click" && !isInput(c.step.step)
        ? undefined
        : c.acted && !here && !c.failed
          ? { acted: p.leader, idle: side, blocked: m.blocked, markupOnly: c.markupOnly }
          : c.inspection && here && !m.failed
            ? {
                acted: side,
                idle: p.leader,
                blocked: c.blocked,
                markupOnly: m.navTo === null && m.started !== true,
              }
            : undefined;
    // The idle version's browser stopping the form goes with the parting.
    const diverged: Diverged | undefined = apart && {
      step: c.step,
      acted: apart.acted,
      idle: apart.idle,
      ...(apart.blocked ? { blocked: apart.blocked } : {}),
      ...(apart.markupOnly ? { markupOnly: true as const } : {}),
    };
    const said: StepReport[] =
      p.value !== null && m.value !== null && !sameFieldValue(c.step.step, p.value, m.value)
        ? [
            {
              kind: "values",
              step: c.step,
              trail: c.before,
              side,
              reason: `values diverged: “${p.value}” in ${p.leader}, “${m.value}” in ${side}`,
              t0: p.t0,
            },
          ]
        : // A dialog the page asked the person in decides the outcome by the answer: the versions parted, no finding.
          diverged && !c.asked && !m.asked
          ? [this.idle(diverged, c, p.t0)]
          : [];
    // The click did not lead the other version anywhere (yet): send it there. Led it elsewhere: it may still come by
    // itself, and if it does not, that is a parting of addresses and is said (`Apart`).
    const cmds = m.navTo === null ? this.follow(side, c.led) : [];
    return { cmds, said, ...(diverged ? { diverged } : {}) };
  }

  /**
   * The click both versions did on the same element, of no effect
   * in one (`Diverged`), is one «diverged» item of the step in the version it did nothing in; what
   * differs after it is held back as its consequence (`diverged.ts`). Not when the page asked the person in a native
   * dialog: then the answer decided it (tutorial chapter 09).
   */
  private idle(d: Diverged, c: Closed, t0: number): StepReport {
    return {
      kind: "step",
      step: c.step,
      trail: c.before,
      side: d.idle,
      reason: ONE_VERSION.idle(d.idle),
      t0,
      noEffect: true,
    };
  }

  /**
   * A version's network went quiet after a step: the other version's after a mirrored one (`act` — the
   * session's), the leader's after its own action (its numbering) — for the observation either way.
   */
  settled(side: Side, act: number, t1: number) {
    if (this.owed.get(act) === side) {
      this.owed.delete(act);
      this.took = this.now();
    }
    const p = this.pending.get(act);
    // After an answer kept for the leader's close — kept with it.
    if (p && !p.closed && p.leader !== side) {
      p.quiet = t1;
      return;
    }
    this.observation.settled(side, act, t1);
  }

  /**
   * A new document in `side`: the quiet its predecessor owed never comes (the step loaded a page). Its
   * answer, if one is on the way, is still taken up (Catchup.hello forgets it for the list only). Nor do
   * the closes of steps it told early: forgotten.
   */
  hello(side: Side) {
    for (const [act, s] of this.owed) {
      if (s !== side) continue;
      this.owed.delete(act);
      this.took = this.now();
    }
    for (const act of this.told[side].values()) this.pending.delete(act);
    this.told[side].clear();
  }

  queue(): MirrorQueue {
    return { waiting: this.owed.size, at: this.took };
  }

  /** Versions compared side by side stay on one page: send `side` where the leader went. */
  follow(side: Side, path: string | null): Command[] {
    return path && this.screen.get(side)?.path !== path ? [navigate(side, path)] : [];
  }

  clear() {
    this.pending.clear();
    this.owed.clear();
    for (const told of Object.values(this.told)) told.clear();
  }
}

/**
 * Where the step led, as an address the other version can be sent to. Not where it posted a form: its own form is on
 * the way there, and the address may open nothing; if it does not come, that is a parting of addresses (`Apart`).
 */
const ledTo = (m: Action): string | null => (m.posted ? null : m.navTo);

/** A number literal as a person types it: «05», «7.5», «-1», «.5». */
const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;

/**
 * Two versions' values of the field a step typed in are the same value — in a
 * number field «05» and «5» are one number (React keeps a typed «05» on screen, a set value shows «5»).
 */
export function sameFieldValue(step: Step, a: string, b: string): boolean {
  if (a === b) return true;
  const number = step.type === "input" && step.target.role === "spinbutton";
  return number && NUMBER.test(a.trim()) && NUMBER.test(b.trim()) && Number(a) === Number(b);
}
