// Performing: a Step from the portal (a mirrored action, a step of a route or a scenario) is done
// here the way a person would, after waiting for its target to appear. The target is found by
// its anchor on the Page; the wait outlasts the deadline while auto login is still signing in.
// Once the network is quiet after a step reported done, the portal hears it («settled»).
import type { Anchor } from "../compare/anchor.js";
import type {
  AgentMessage,
  LoginState,
  PerformFailure,
  PortalMessage,
} from "../compare/protocol.js";
import {
  type EnterDid,
  isKeeperStep,
  STEP_KINDS,
  type Step,
  type TypedKey,
  targetOf,
} from "../compare/steps.js";
import { isPlainText, TEXT_ANSWER_MAX } from "../compare/text-answer.js";
import { notDrawnStep } from "../text/not-drawn-words.js";
import {
  ELEMENT_GONE,
  ELEMENT_HIDDEN,
  NO_ANSWER,
  NO_OPTION,
  NOT_A_FIELD,
} from "../text/one-version-words.js";
import { ACTION_WINDOW_MS, CLICK_SETTLE_MS, CLICK_SETTLE_POLL_MS } from "../text/rules.js";
import { askedSince } from "./asking.js";
import { blockedIn, blockedOf } from "./blocking.js";
import { realNow } from "./clock.js";
import {
  clickAt,
  drawnText,
  type Field,
  fieldValue,
  focusedElement,
  hasOption,
  here,
  isField,
  isOnlySubmit,
  isToggle,
  jump,
  pressEnter,
  pressKey,
  scrollToOffset,
  setFieldValue,
  sleep,
  submitImplicitly,
  toggledByLabel,
  typeKey,
  typeValue,
} from "./dom.js";
import { dragAlong, dragging } from "./drag.js";
import { failedSince } from "./failing.js";
import type { Network } from "./network.js";
import { submitForm } from "./own-dom.js";
import type { Page } from "./page.js";
import type { StepPointer } from "./repeat.js";
import { focusFor } from "./stand-in.js";
import { secretOf } from "./step-rules.js";

const POLL_MS = 150;
/** Between two keys of a `keys` step: a task for the page, as between a person's keys. */
const KEY_GAP_MS = 4;

/** The keys of a step one by one: text a character at a time, as typed. */
const oneByOne = (keys: TypedKey[]): TypedKey[] =>
  keys.flatMap((k): TypedKey[] => ("text" in k ? [...k.text].map((text) => ({ text })) : [k]));

type Perform = Extract<PortalMessage, { type: "perform" }>;

export interface PerformerHost {
  post(msg: AgentMessage): void;
  page: Page;
  net: Network;
  login(): LoginState;
  /** SPA navigation with a real load as fallback; `fresh` — always a real load. */
  navigate(path: string, fresh: boolean): void;
  pointer: StepPointer;
}

/** The field a typing step set, and its value at the next step (null — none yet). */
interface Typed {
  field: Field;
  value: string | null;
}

/** How many times a search for a target waited for the page to change (`PerformMarks.waits`). */
interface Waits {
  n: number;
}

class Failure extends Error {
  constructor(
    readonly reason: PerformFailure,
    detail: string,
  ) {
    super(detail);
  }
}

/** Where the page went from `before`; null — it stands there. */
const ledTo = (before: string): string | null => (here() !== before ? here() : null);

/** The body of a request step and its headers: a text as it is, anything else as JSON. */
function requestInit({ headers, body }: Extract<Step, { type: "request" }>): RequestInit {
  const all = new Headers(headers);
  if (body === undefined || typeof body === "string") return { headers: all, body };
  if (!all.has("content-type")) all.set("content-type", "application/json");
  return { headers: all, body: JSON.stringify(body) };
}

/** Why a step cannot be done on its element as the page is now; null — it can. */
function lacking(el: Element, step: Step, submit: boolean): Failure | null {
  // Not its form's one submit, or not to be pressed now — the pair the portal found by structure is not the button.
  if (submit && !isOnlySubmit(el)) return new Failure("not-found", ELEMENT_GONE);
  // A list is set by the value alone, never to what stands nearest.
  if (step.type === "input" && el instanceof HTMLSelectElement && !hasOption(el, step.value))
    return new Failure("rejected", NO_OPTION);
  return null;
}

export class Performer {
  private performing = 0;
  /** Steps begun here, the one performed last included. */
  private began = 0;
  /**
   * The step whose window is open (it acted on the page and is not reported yet): its act and start; `led` — where it led by
   * the time something else began (`cut`): null — nowhere.
   */
  private open: { act: number; t0: number; before: string; led?: string | null } | null = null;
  /**
   * The field a typing step set while its window is open, and its value at the moment
   * the next step came — read then, the next step (a «Save» that clears the field) is not counted as the typing's outcome.
   */
  private typed: Typed | null = null;
  /** The field the last echo went to, by its anchor (`echoField`); null — none, when the page was at `at`. */
  private echoed: { key: string; el: Field | null; at: number } | null = null;

  constructor(private host: PerformerHost) {}

  /** A step is being performed right now. */
  get busy(): boolean {
    return this.performing > 0;
  }

  /** The step whose window is open: it acted on the page and is not reported yet. */
  get doing(): { act: number; t0: number } | null {
    return this.open && { act: this.open.act, t0: this.open.t0 };
  }

  /**
   * A navigation while a step is performed belongs to it (`performed.navTo`). In a step's window it
   * is told at once too, a «nav» of the step from its start on — as an action's is (ActionWindow):
   * the next page's requests start now.
   */
  absorbNav(path: string, href: string): boolean {
    const open = this.open;
    if (open?.led !== undefined) return false;
    if (open) this.host.post({ type: "nav", href, path, at: open.t0, act: open.act });
    return this.busy;
  }

  /** What the page does from now on is not the step's (the auto login fills the form the step led to): where it led is where it is. */
  cut() {
    if (this.open && this.open.led === undefined) this.open.led = ledTo(this.open.before);
  }

  /**
   * The element an anchor names, once it is there and visible — and the step can be done on it (`lacks` says why not) — or
   * a failure at the deadline. An element the step cannot be done on is waited for no longer than to the next step: done
   * after it, the step would undo it.
   */
  private async find(
    a: Anchor,
    deadline: number,
    waits: Waits,
    lacks: (el: Element) => Failure | null,
    hidden: (el: Element) => boolean = () => false,
  ): Promise<Element> {
    const mine = this.began;
    for (;;) {
      const now = this.host.page.fresh();
      const r = now.anchors.resolve(a);
      const found = r ? (now.refs[r.i] as Element) : null;
      const el = r && found && (now.snapshot.nodes[r.i]?.visible || hidden(found)) ? found : null;
      const not = el && lacks(el);
      if (el && !not) return el;
      if (not && this.began !== mine) throw not;
      // Signing in takes its time: the deadline waits for it.
      if (realNow() > deadline && this.host.login() !== "trying") {
        if (not) throw not;
        const { broken } = now.snapshot;
        // A page that drew nothing has no element to miss. One that is there and hidden is told as it is.
        if (!r && broken) throw new Failure("not-drawn", notDrawnStep(broken));
        throw new Failure("not-found", r ? ELEMENT_HIDDEN : ELEMENT_GONE);
      }
      // The next try comes with the page's next change (the target is
      // drawn a moment after the step came), but no later than a beat: shown by a style alone, it makes none.
      waits.n += 1;
      await this.host.page.nextChange(POLL_MS);
    }
  }

  /**
   * The repeated focus that came onto `el` (or into it, or onto what holds it) just before its click — the click's own
   * focus, moved in the leader by the press — taken once.
   */
  private focusedFirst(el: Element): { at: number; hash: string } | null {
    const f = this.host.page.focusRepeated;
    this.host.page.focusRepeated = null;
    if (!f || performance.now() - f.at > CLICK_SETTLE_MS) return null;
    return f.el === el || f.el.contains(el) || el.contains(f.el) ? f : null;
  }

  /**
   * The element a step is done on: its target, once there and visible; without a target — what
   * the kind of step means then (STEP_KINDS: the focus for a key; nothing for the page top or a pause).
   */
  private elementFor(
    { step, submit }: Perform,
    deadline: number,
    waits: Waits,
  ): Promise<Element | null> | Element | null {
    const target = targetOf(step);
    // Keys go to a field the page may keep out of sight on purpose (an editor's): it is there, that is enough. So is a
    // checkbox or radio styled out of sight behind its drawn label (a switch): the person toggles it through the label
    // A hidden text field stays a miss — a branch that hid it is a finding.
    if (target)
      return this.find(
        target,
        deadline,
        waits,
        (el) => lacking(el, step, !!submit),
        step.type === "keys" ? () => true : step.type === "input" ? toggledByLabel : undefined,
      );
    // The focus inside an open web component too: `document.activeElement` is then its host.
    return STEP_KINDS[step.type].untargeted === "focus"
      ? (focusedElement() ?? document.body)
      : null;
  }

  /** The element `step` would be done on, once there; null — there is none by the deadline. Nothing is done on it. */
  async aimOf(step: Step, timeoutMs: number): Promise<Element | null> {
    const asked: Perform = { type: "perform", act: 0, step, timeoutMs, fresh: false };
    try {
      return await this.elementFor(asked, realNow() + timeoutMs, { n: 0 });
    } catch {
      return null;
    }
  }

  /**
   * What Enter submits here: what the leading version's browser did with it
   * — the same button clicked, even one hidden; the form submitted without a button; nothing. A step recorded without
   * it, or a button not found here, follows HTML's implicit submission.
   */
  private enterDoes(did: EnterDid | undefined, el: HTMLInputElement): (() => void) | undefined {
    if (did === "keys") return () => {};
    if (did === "submit") return () => el.form && submitForm(el.form);
    if (!did) return undefined;
    return () => {
      const now = this.host.page.fresh();
      const r = now.anchors.resolve(did.click);
      const button = r ? now.refs[r.i] : null;
      if (button instanceof HTMLElement) button.click();
      else if (el.form) submitImplicitly(el.form);
    };
  }

  /**
   * An answer step and a data step touch neither the page nor the network here. The portal did it through the keeper — a rule
   * in the pair's proxies, rows in this version's database — before this version heard the step (a page cannot: its code is the branch's), so
   * the step is done — the page as it is now, and the word.
   */
  private answer(act: number, t0: number) {
    this.host.page.capture(true);
    this.host.post({ type: "performed", act, ok: true, value: null, navTo: null, t0 });
  }

  /**
   * A request step, sent from this page: its origin is the version's proxy, so the request goes to this version's own server
   * with the session on screen, and its answer is compared as that of any request of the page. Done once the answer is in: its
   * words, when it is plain text — that comparison reads JSON alone.
   */
  private async ask(
    step: Extract<Step, { type: "request" }>,
    timeoutMs: number,
  ): Promise<string | undefined> {
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      const answer = await this.host.net.ask(step.path, {
        ...requestInit(step),
        method: (step.method ?? "GET").toUpperCase(),
        cache: "no-store",
        // Where it sends the browser on is its answer, and may be another site's address: not gone to.
        redirect: "manual",
        signal,
      });
      // A stream has no end to wait for: that it began is its answer.
      const body = await answer.arrayBuffer().catch(() => null);
      if (!body || body.byteLength > TEXT_ANSWER_MAX) return undefined;
      return isPlainText(answer.headers.get("content-type") ?? "")
        ? new TextDecoder().decode(body)
        : undefined;
    } catch (e) {
      throw signal.aborted ? new Failure("timeout", NO_ANSWER) : e;
    }
  }

  /**
   * The leading version's field as the person types it: this version's field of that name, there and visible, shows the
   * same value at once — its handlers run, as on a person's key. Not a step: nothing waits, nothing is told; the typing's
   * step comes when it settles. A field the anchor does not name here, a list, a box or a password is left as it is.
   */
  echo(target: Anchor, value: string) {
    const el = this.echoField(target);
    if (el && el.value !== value) typeValue(el, value);
  }

  /**
   * The field an echo goes to. Found once for a run of typing and kept while it is on the page: a key then costs only
   * the value, not a capture of the whole page (the versions share a process: a heavy page here would slow the typing there).
   */
  private echoField(target: Anchor): Field | null {
    const key = JSON.stringify(target);
    const kept = this.echoed;
    const page = this.host.page;
    if (kept?.key === key) {
      if (kept.el?.isConnected) return kept.el;
      // Not here when last looked for, and the page has not changed since: no capture at every key to find nothing.
      if (!kept.el && kept.at === page.lastChange) return null;
    }
    const now = page.fresh();
    const r = now.anchors.resolve(target);
    const found = r && now.snapshot.nodes[r.i]?.visible ? now.refs[r.i] : null;
    const el =
      found &&
      isField(found) &&
      !isToggle(found) &&
      !(found instanceof HTMLSelectElement) &&
      !secretOf(found)
        ? found
        : null;
    // A field not found is looked for again once the page has changed: it may be drawn by then.
    this.echoed = { key, el, at: page.lastChange };
    return el;
  }

  /** The clock of the pages to come was moved, or put back: this one keeps its own, and the next address is loaded for real. */
  private dated = false;

  async perform(m: Perform) {
    const { act, step } = m;
    // The portal sees the result in the next snapshot; a fresh load ends this document. Not a step in progress: its
    // navigation is told on its own, the run and an opened page's observed load hear of it by that «nav».
    if (step.type === "goto") {
      this.host.pointer.carry(null);
      return this.host.navigate(step.path, m.fresh || this.dated);
    }
    const { net } = this.host;
    // A step came while a typing step's window is open: what that field holds now is the typing's outcome.
    if (this.typed && this.typed.value === null) this.typed.value = fieldValue(this.typed.field);
    const t0 = realNow();
    this.performing += 1;
    this.began += 1;
    const before = here();
    const mine: NonNullable<Performer["open"]> = { act, t0, before };
    try {
      if (step.type === "date") this.dated = true;
      if (isKeeperStep(step)) return this.answer(act, t0);
      if (step.type === "input" && step.secret)
        throw new Failure("secret", "the password is not recorded — the step cannot repeat");
      // A drag still going here has the pointer: this step is the person's next, after it.
      for (let d = dragging(); d; d = dragging()) await d.catch(() => {});
      const deadline = realNow() + m.timeoutMs;
      const waits: Waits = { n: 0 };
      const el = await this.elementFor(m, deadline, waits);
      const found = realNow();
      if (step.type === "input" && !(el && isField(el))) throw new Failure("rejected", NOT_A_FIELD);
      // From here the step does what it does on the page: its window is open.
      this.open = mine;
      const starts = net.starts;
      const began = this.began;
      // What the comparison sees of the page before the click or the keys: they «did something» only if that changed. The
      // focus the click moved in the leader came here first, onto this element: what it set off is the click's.
      const focused = step.type === "click" && el ? this.focusedFirst(el) : null;
      const pointer = step.type === "click" || step.type === "hover";
      const content0 =
        STEP_KINDS[step.type].judged || pointer
          ? (focused?.hash ?? this.host.page.fresh().hash)
          : "";
      const since = performance.now();
      const from = focused?.at ?? since;
      let typed: Typed | null = null;
      // The last mark before the event is dispatched (a click: after the scroll).
      let sent = realNow();
      let text: string | undefined;
      switch (step.type) {
        case "click":
          if (!el) break;
          el.scrollIntoView({ block: "nearest", inline: "nearest" });
          this.host.pointer.carry(el, step.at);
          sent = realNow();
          clickAt(el, step.at, step.count);
          break;
        case "hover":
          if (!el) break;
          el.scrollIntoView({ block: "nearest", inline: "nearest" });
          sent = realNow();
          this.host.pointer.hold(el, step.at);
          break;
        case "input":
          if (!el || !isField(el)) break;
          // The field has the focus as a person's would — held for the page while the person types in the other
          // version: a real focus() inside an iframe would move their next keys here (stand-in.ts).
          focusFor(el);
          // The settled value first: a page that refuses the last key goes back to what it holds, and it has seen
          // none of the keys before it (typing settles into one step).
          setFieldValue(el, step.value, step.picked);
          if (step.typed !== undefined) setFieldValue(el, step.typed);
          typed = { field: el, value: null };
          this.typed = typed;
          // Enter as the browser did it in the leading version, the default button's click too.
          if (step.enter && el instanceof HTMLInputElement)
            pressEnter(el, this.enterDoes(step.enterDid, el));
          break;
        case "scroll":
          if (el) scrollToOffset(el, step.offset);
          else jump(0);
          break;
        case "wait":
          if (!el) await sleep(step.ms ?? 0);
          break;
        case "request":
          text = await this.ask(step, m.timeoutMs);
          break;
        case "key":
          if (el) pressKey(el, step.key, !!step.shift, step);
          break;
        case "drag": {
          if (!el) break;
          // Where it goes is this version's own element of that name, there and visible.
          const to = await this.find(step.to, deadline, waits, () => null);
          el.scrollIntoView({ block: "nearest", inline: "nearest" });
          this.host.pointer.carry(el, step.at);
          sent = realNow();
          await dragAlong({ from: el, at: step.at, to, toAt: step.toAt, way: step.way });
          break;
        }
        case "keys": {
          if (!el) break;
          // The keys go where a person's would: the element with the focus. An element of the editor that has it (a line
          // of an editable block — the anchor of a growing editor is a path) is that editor, not a move of the focus.
          const into = drawnText(el) ?? el;
          const has = focusedElement();
          focusFor(has && (has === into || has.contains(into) || into.contains(has)) ? has : into);
          // One key at a time, the page having its moment between them as between a person's keys: an editor reads
          // what a key did to its DOM later (a mutation observer, selectionchange), and keys run together confuse it.
          for (const k of oneByOne(step.keys)) {
            typeKey(focusedElement() ?? into, k);
            await sleep(KEY_GAP_MS);
          }
          break;
        }
      }
      await sleep(ACTION_WINDOW_MS);
      // A click the page has not answered yet is waited for, as in the person's version (ActionWindow), and so is a hover (a
      // hint comes after a delay), up to CLICK_SETTLE_MS from its start — or until another step begins here, whose doing is not this click's.
      const answered = () =>
        here() !== before ||
        net.starts !== starts ||
        this.host.page.contentChangedSince(from, content0);
      let done = !pointer || answered();
      if (pointer)
        while (!done && performance.now() < since + CLICK_SETTLE_MS && this.began === began) {
          await this.host.page.nextChange(CLICK_SETTLE_POLL_MS);
          done = answered();
        }
      // Read after the window: masks and autoformat rewrite the value on a later frame — unless a later step already began
      // here, whose doing is not this step's: that step's field may be this one (a select walked by the keyboard).
      const value = typed && (typed.value ?? fieldValue(typed.field));
      if (this.typed === typed) this.typed = null;
      const navTo = mine.led !== undefined ? mine.led : ledTo(before);
      // A click that did nothing here either — as ActionWindow tells an inspection
      // (its window here always runs its course; a ticking clock is no change, Page.lastChange): the page's content is
      // what it was before the click (markup redrawn the same is no change).
      // Keys likewise: the leader's keys changed its page, these changed nothing here — the versions part (a field the keys
      // never reached, an editor that ignored them).
      const inspection =
        step.type === "click" ? !done : STEP_KINDS[step.type].judged && !answered();
      // What the step asked for may be code (a part of the app loaded on demand): the snapshot after it says so. The first word
      // comes in milliseconds; one that is late is late because the browser is busy asking for that very code.
      await Promise.race([net.codeComes(), sleep(ACTION_WINDOW_MS)]);
      // The page after the step goes first, even unchanged — the portal compares the
      // versions only once this one has a snapshot from after the step.
      this.host.page.capture(true);
      this.host.post({
        type: "performed",
        act,
        ok: true,
        value,
        navTo,
        t0,
        marks: { arrived: t0, found, sent, waits: waits.n },
        ...(inspection ? { inspection: true as const } : {}),
        ...(text !== undefined ? { text } : {}),
        ...(net.starts !== starts ? { started: true as const } : {}),
        ...(step.type === "click" && askedSince(since) ? { asked: true as const } : {}),
        ...(step.type === "click" && failedSince(since) ? { failed: true as const } : {}),
        ...blockedOf(step.type === "click" ? blockedIn(this.host.page, since) : null),
      });
      void net.quiet().then((t1) => this.host.post({ type: "settled", act, t1 }));
    } catch (e) {
      const f = e instanceof Failure ? e : new Failure("rejected", (e as Error).message);
      this.host.page.capture(true);
      this.host.post({ type: "performed", act, ok: false, reason: f.reason, detail: f.message });
    } finally {
      this.performing -= 1;
      if (this.open === mine) this.open = null;
    }
  }
}
