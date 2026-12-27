// Recording: what the person does in this version (trusted events only) becomes a Step addressed
// by an anchor — the sensors of this file. When it goes to the portal, with the requests it
// started and the navigation it caused, is the action's window (action-window.ts).
// Synthetic events of a performed step are untrusted, so they are never recorded back: no loop.
// Typing into what the page draws itself (an editable block, an editor's hidden field) is carried as keys, not a value.
// What the engine cannot carry over (drag, the app's own context menu) is said as «unrepeated» instead of vanishing.
import type { Anchor, AnchorFit, Point } from "../compare/anchor.js";
import type { AgentConfig, AgentMessage } from "../compare/protocol.js";
import { isLoginPage } from "../compare/sign-in.js";
import {
  EDIT_KEYS,
  type EnterDid,
  isPageKey,
  isStepKey,
  type Modifiers,
  type Step,
  type TypedKey,
} from "../compare/steps.js";
import { ENTER_CLICK_MS, SAY_MS, SCROLL_BY_HAND_MS, TYPING_MS } from "../text/rules.js";
import { type ActionWindow, type Aim, type Press, placeIn } from "./action-window.js";
import { OVERLAY_ID } from "./capture.js";
import {
  closestOf,
  drawnText,
  eventElement,
  type Field,
  fieldValue,
  inShadow,
  isButtonInput,
  isField,
  isToggle,
  offsetIn,
  opensList,
  pickedOf,
  submitsOnEnter,
} from "./dom.js";
import { tagOf } from "./own-dom.js";
import type { Page } from "./page.js";
import {
  clickShare,
  keysAfter,
  recordedUntargeted,
  sameOriginPath,
  secretOf,
  unstableClick,
  unstableInput,
} from "./step-rules.js";

/** Ctrl or ⌘ held with one character: a shortcut, not text. */
const isChord = (e: KeyboardEvent): boolean => (e.ctrlKey || e.metaKey) && [...e.key].length === 1;

/** Copy and paste: paste comes as the text it put there, copy changes nothing — no chord of their own. */
const CLIPBOARD = new Set(["c", "v"]);

/**
 * Chords on a field that edit its value — select all, cut, take back, bring back — are carried by the value it ends with
 * (the `input` step), not as keys: carried twice, the other version would take back twice.
 */
const VALUE_CHORDS = new Set(["a", "c", "v", "x", "z", "y"]);

const heldOf = (e: KeyboardEvent): Modifiers => ({
  ...(e.ctrlKey ? { ctrl: true as const } : {}),
  ...(e.metaKey ? { meta: true as const } : {}),
  ...(e.altKey ? { alt: true as const } : {}),
});

const shiftOf = (e: KeyboardEvent) => (e.shiftKey ? { shift: true as const } : {});

/**
 * The key a `key` step carries, or null — none. Escape, Tab and the arrows as ever (an arrow in a field or an editable
 * block moves its caret: the value is carried). A key of the page's own (`isPageKey`: a letter, Enter, Delete…) where it
 * types nothing — off a field and an editable block, or held with Ctrl/⌘ in a field (Ctrl+Enter sends) — so a page's
 * shortcut reaches both versions. Space is a scroll or a button's click, both carried their own way; Enter on a button or
 * a link is its click.
 */
function pageKey(e: KeyboardEvent, el: Element | null): string | null {
  const editable = !!el && (isField(el) || (el as HTMLElement).isContentEditable);
  if (isStepKey(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey)
    return e.key.startsWith("Arrow") && editable ? null : e.key;
  if (!isPageKey(e)) return null;
  if (editable) {
    const held = e.ctrlKey || e.metaKey;
    const chord = isChord(e) && !VALUE_CHORDS.has(e.key.toLowerCase());
    return held && (chord || e.key === "Enter") ? e.key : null;
  }
  if (e.key === "Enter" && el && closestOf(el, "button, a[href], [role=button], [role=link]"))
    return null;
  // Alt+` is the portal's own (src/compare/keytable.ts): kept from the page.
  if (e.altKey && e.code === "Backquote") return null;
  return e.key;
}

/** What a key, a paste or a drop puts into an editable element as text. */
const TEXT_INPUTS = new Set([
  "insertText",
  "insertReplacementText",
  "insertFromPaste",
  "insertFromDrop",
  "insertFromYank",
]);

/**
 * Keys typed into an editor settle into their step after this pause — far shorter than a field's `TYPING_MS`: the other
 * version types them a moment behind the person, not a third of a second, so a page that reacts to typing for a while (an
 * editor's chrome hiding as you type) is in the same phase in both when the states are compared. Runs of keys into
 * one editor join into one step of the trail (`pushStep`).
 */
const KEYS_SETTLE_MS = 80;

/** How far the pointer may go between press and release and still be a press, not a drag (px). */
const PRESS_SLOP_PX = 5;
/** A pointer that went this far and came back to where it was pressed dragged all the same (px); nearer — an unsteady press. */
const DRAG_BACK_PX = 20;
/** Moves nearer than this to the one before say nothing of the way (px). */
const WAY_STEP_PX = 2;
/** The most moves kept of a drag's way: past it every other one goes. */
const WAY_MAX = 300;
/** The browser's click on what a drag began and ended in comes in the same task as its release; this is plenty. */
const DRAG_CLICK_MS = 100;

/** Keys that scroll what has the focus. */
const SCROLL_KEYS = new Set([" ", "PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown"]);

export interface RecorderHost {
  cfg: AgentConfig;
  post(msg: AgentMessage): void;
  page: Page;
  /** Where a made step goes: its window collects what it set off, then reports it. */
  actionWindow: ActionWindow;
  /** A step is being performed: its synthetic events are not the person's. */
  performing(): boolean;
}

/** The element the person meant, its anchor, and where the portal can find it. */
interface Target extends Aim {
  anchor: Anchor;
}

/** A press of the person's: its target as it was then, where (viewport) and when (performance.now). */
interface Pressed {
  t: Target;
  el: Element;
  x: number;
  y: number;
  since: number;
  /** The page's content at the press, before its handlers ran: the click's «before» (ActionWindow). */
  content: string;
  /** The element's box at the press: one that stays where it was is not dragged along. */
  box: DOMRect;
  /** The pointer's moves since, px from the press, and how far from it they went. */
  way: Point[];
  far: number;
}

/** Our own overlay (the highlight): nothing of the person's happens on it. */
const ours = (el: Element | null) => el !== null && closestOf(el, `#${OVERLAY_ID}`) !== null;

/** Enter's held step while the browser shows its outcome (`Recorder.enterOutcome`). */
interface EnterOutcome {
  form: HTMLFormElement | null;
  did: EnterDid | null;
  finish: () => void;
}

/** The form a control belongs to — `form=` too — else the one around the element. */
const formOf = (el: Element): HTMLFormElement | null =>
  (el instanceof HTMLButtonElement || el instanceof HTMLInputElement ? el.form : null) ??
  (closestOf(el, "form") as HTMLFormElement | null);

/**
 * A click's number in a quick series of the pointer (`Step` click `count`): 2 and 3 — a double and a triple click's
 * last one; a single click and a key's click (`detail` 0) — none.
 */
const countOf = (e: MouseEvent): number | undefined =>
  e.detail >= 2 ? Math.min(e.detail, 3) : undefined;

export class Recorder {
  private typing = new Map<Field, number>();
  /**
   * What the person's keys have put in each field (`keysAfter`), `shown` — the field when the last step of it was made, or
   * null while keys are coming: a field that holds anything else by the next key was refilled by the page.
   */
  private typed = new WeakMap<Field, { keys: string; shown: string | null }>();
  /** Each field as it was before the key on its way. */
  private beforeKey = new WeakMap<Field, string>();
  /** Containers being scrolled by the person: each settles into one scroll step. */
  private scrolling = new Map<Element, number>();
  /** When the person last wheeled, touched or pressed a scroll key here. */
  private lastHand = -Infinity;
  /** Enter in a field of this form was just recorded: the browser's own click on its submit follows. */
  private entered: { form: HTMLFormElement; at: number } | null = null;
  /**
   * Enter's step, held until the browser has shown what it made of the
   * key — the click on a submit button, the form submitted without one (or its fields found invalid), or nothing.
   * `did` null — the button cannot be named: the step goes without an outcome, the other version follows the rule.
   */
  private enterOutcome: EnterOutcome | null = null;
  /** When each unrepeatable kind was last said. */
  private said = new Map<string, number>();
  /**
   * Keys typed into an element whose text the page draws itself, not reported yet: they settle into one `keys` step, as
   * typing into a field settles into its value.
   */
  private keyed: { el: Element; keys: TypedKey[]; timer: number; press: Press } | null = null;
  /** The person's press (pointerdown) whose click has not come: its target as it was then, where and when. */
  private pressed: Pressed | null = null;
  /**
   * The press is let go and no click has come of it yet: makes it the click it was. The browser's own comes in the task of
   * the release, so a key heard first means none will — and the press goes over before the key (a fast hand, a busy
   * machine: the first letter was typed into the line the caret had been in).
   */
  private clickless: (() => void) | null = null;
  /** When a drag step was made: the browser's click that may follow it is part of it. */
  private draggedAt = -Infinity;

  constructor(private host: RecorderHost) {
    this.listen();
  }

  /** Makes a field's typing its step now (set up by `listen`). */
  private commit: (el: Field) => unknown = () => null;

  /**
   * The page leaves for another address while typing is not settled yet: it settles now, on the page it was typed on — its
   * timer would make the step on the next page, where the other version has no such field. Whether a step was made.
   */
  settleTyping(): boolean {
    const keyed = this.keyed !== null;
    this.flushKeys();
    const fields = [...this.typing.keys()];
    for (const el of fields) this.commit(el);
    return keyed || fields.length > 0;
  }

  /** The person is typing, and the step it makes is not reported yet. */
  get typingNow(): boolean {
    return this.typing.size > 0 || this.keyed !== null;
  }

  /** The person holds the pointer down: what the page draws meanwhile (a range painted, a clip moved) is of a step to come. */
  get holding(): boolean {
    return this.pressed !== null;
  }

  /**
   * The press is over. The page drawn while it was held went out as ahead of its steps: when no step came of it, the
   * portal is told the page as it stands, or it would wait for one.
   */
  private released(since: number) {
    setTimeout(() => {
      if (this.holding || this.typingNow || this.host.actionWindow.busy) return;
      if (this.host.page.lastChange >= since) this.host.page.capture(true);
    }, DRAG_CLICK_MS);
  }

  /** A key typed into an element whose text the page draws itself: text runs together, an editing key stands alone. */
  private keyInto(el: Element, k: TypedKey) {
    if (this.keyed && this.keyed.el !== el) this.flushKeys();
    if (!this.keyed) {
      // The first key is the person's next action: the click before it is judged by what it did until now.
      this.host.actionWindow.cut();
      // The page before the first key: what the keys did is told from it, as a click's from its press (the other
      // version's keys that change nothing there part the versions).
      const press = { since: performance.now(), content: this.host.page.fresh().hash };
      this.keyed = { el, keys: [], timer: 0, press };
    }
    const now = this.keyed;
    const last = now.keys.at(-1);
    if ("text" in k && last && "text" in last) last.text += k.text;
    else now.keys.push({ ...k });
    clearTimeout(now.timer);
    now.timer = window.setTimeout(() => this.flushKeys(), KEYS_SETTLE_MS);
  }

  /** The keys typed so far become their step — before any other step: a click may move the caret they were typed at. */
  private flushKeys() {
    const k = this.keyed;
    if (!k) return;
    this.keyed = null;
    clearTimeout(k.timer);
    const t = k.keys.length ? this.targetOf(k.el) : null;
    if (!t) return;
    this.host.actionWindow.emit(
      { type: "keys", target: t.anchor, keys: k.keys },
      t,
      unstableClick(t.fit),
      null,
      false,
      k.press,
    );
  }

  /** Runs of typing told as echoes, numbered in this document; each field's current one and its anchor. */
  private echoRuns = 0;
  private echoRun = new WeakMap<Field, { run: number; target: Anchor } | null>();

  /**
   * What a field holds as the person types, for the other version to show at once (`echo`): its anchor and node are taken
   * once for the run of typing (a capture of the page, not one per key) — the portal pairs it once per run (`run`). A field
   * newer than the published snapshot has no node: it goes with its step only.
   */
  private echo(el: Field, starts: boolean) {
    if (starts || !this.echoRun.has(el)) {
      const t = this.targetOf(el);
      this.echoRun.set(el, t ? { run: ++this.echoRuns, target: t.anchor } : null);
    }
    const run = this.echoRun.get(el);
    const { page } = this.host;
    const i = page.indexOf(el);
    if (run && i !== undefined)
      this.host.post({ type: "echo", ...run, seq: page.seq, i, value: el.value });
  }

  private onLoginPage() {
    const l = this.host.cfg.login;
    return !!l && isLoginPage(l, location.pathname, location.hash);
  }

  /**
   * The element the person meant: the nearest one the page's newest capture keeps, and its
   * anchor. `at` is where the portal can find it: its node in the published snapshot, or null
   * when the element is newer than that (a dialog that opened a moment ago).
   */
  private targetOf(el: Element): Target | null {
    const { page } = this.host;
    const now = page.fresh();
    const i = now.meaningfulNodeOf(el);
    if (i === undefined) return null;
    const target = now.refs[i] as Element;
    const anchor = now.anchors.targetOf(i);
    const fit: AnchorFit = anchor.nth !== undefined && !anchor.data ? "path" : "key";
    return { anchor, fit, el: target, at: placeIn(page, target, false) };
  }

  /**
   * The click step on the element the person meant. `el` — the element under the pointer; `pointed` — a press of the
   * pointer at (x, y), not a key's click: where in the element it was is kept.
   */
  private clickStep(
    t: Target,
    el: Element,
    x: number,
    y: number,
    pointed: boolean,
    pressed?: Press,
    count?: number,
  ) {
    // Fields record their value, not the click that focused or toggled them; an input that is a button is clicked, and so
    // is a field whose click opens its list (`opensList`).
    if (
      (isField(t.el) && !isButtonInput(t.el) && !opensList(t.el)) ||
      (t.el instanceof HTMLLabelElement && t.el.control && isToggle(t.el.control))
    )
      return;
    const at = clickShare(x, y, t.el.getBoundingClientRect());
    // A plain link the app leaves to the browser loads a new page: where to is known now.
    const link = closestOf(el, "a[href]");
    const leaving =
      link instanceof HTMLAnchorElement && (!link.target || link.target === "_self")
        ? sameOriginPath(link.href, location.href)
        : null;
    this.host.actionWindow.emit(
      {
        type: "click",
        target: t.anchor,
        ...(at && pointed ? { at } : {}),
        ...(count ? { count } : {}),
      },
      t,
      unstableClick(t.fit),
      leaving,
      false,
      pressed,
    );
  }

  /**
   * The pointer was pressed, moved and let go at (x, y). A drag the page drew as it went (its markup changed since the
   * press) is a step: from the pressed element, along the pointer's way, to what is under the release — not the element
   * dragged along under the pointer. Let go past the window's edge, it ends at the edge. A drag that changed nothing (text
   * selected) is no step. Whether it made one.
   */
  private dragged(p: Pressed, upX: number, upY: number): boolean {
    if (this.host.page.lastChange < p.since) return false;
    const x = Math.min(Math.max(upX, 0), innerWidth - 1);
    const y = Math.min(Math.max(upY, 0), innerHeight - 1);
    // What the page drew for the drag (a proxy under the pointer, a placeholder) is not where it went: the other version
    // has none of it until its own drag — golden-layout's proxy stood there, and the repeat waited for it in vain.
    const born = this.bornDuringPress();
    const over = document.elementsFromPoint(x, y).filter((el) => !ours(el) && !born(el));
    const box = p.el.getBoundingClientRect();
    const stayed = p.el.isConnected && box.x === p.box.x && box.y === p.box.y;
    const drop =
      (stayed ? null : over.find((el) => !p.t.el.contains(el) && !p.el.contains(el))) ?? over[0];
    const to = drop ? this.targetOf(drop) : null;
    if (!to) return false;
    this.flushKeys();
    this.draggedAt = performance.now();
    const at = clickShare(p.x, p.y, p.t.el.getBoundingClientRect());
    const toAt = clickShare(x, y, to.el.getBoundingClientRect());
    this.host.actionWindow.emit(
      {
        type: "drag",
        target: p.t.anchor,
        ...(at ? { at } : {}),
        to: to.anchor,
        ...(toAt ? { toAt } : {}),
        way: [...p.way, { x: Math.round(x - p.x), y: Math.round(y - p.y) }],
      },
      p.t,
      unstableClick(p.t.fit),
      null,
      false,
      p,
    );
    return true;
  }

  /** The pointer moved while pressed: its way is kept. */
  private along(p: Pressed, e: PointerEvent) {
    const at = { x: Math.round(e.clientX - p.x), y: Math.round(e.clientY - p.y) };
    p.far = Math.max(p.far, Math.hypot(at.x, at.y));
    const last = p.way.at(-1) ?? { x: 0, y: 0 };
    if (Math.hypot(at.x - last.x, at.y - last.y) < WAY_STEP_PX) return;
    p.way.push(at);
    if (p.way.length > WAY_MAX) p.way = p.way.filter((_, k) => k % 2 === 1);
  }

  /** Elements added to the page since the press began (`watchBorn`), and the observer that collects them. */
  private born = new WeakSet<Node>();
  private bornWatch: MutationObserver | null = null;

  /** From this press on, what the page adds is noted: it is the drag's own drawing, not a place on the page. */
  private watchBorn() {
    this.bornWatch?.disconnect();
    this.born = new WeakSet();
    this.bornWatch = new MutationObserver((records) => this.noteBorn(records));
    this.bornWatch.observe(document.documentElement, { childList: true, subtree: true });
  }

  private noteBorn(records: MutationRecord[]) {
    for (const r of records) for (const n of r.addedNodes) this.born.add(n);
  }

  /** Whether an element, or what it is in, was added since the press; the watch ends here. */
  private bornDuringPress(): (el: Element) => boolean {
    if (this.bornWatch) this.noteBorn(this.bornWatch.takeRecords());
    this.bornWatch?.disconnect();
    this.bornWatch = null;
    const born = this.born;
    return (el) => {
      for (let x: Node | null = el; x; x = x.parentNode) if (born.has(x)) return true;
      return false;
    };
  }

  /** Something the engine does not carry over happened here: said once a while, not per event. */
  private unrepeated(what: string) {
    const now = performance.now();
    if (now - (this.said.get(what) ?? -Infinity) < SAY_MS) return;
    this.said.set(what, now);
    this.host.post({ type: "unrepeated", what });
  }

  /** A container settled after the person scrolled it: a scroll step by the element at its top. */
  private scrolled(box: Element) {
    this.scrolling.delete(box);
    if (!box.isConnected) return;
    const r = box.getBoundingClientRect();
    // Inside a web component the document names the component's host there: ask the box's own root.
    const root = box.getRootNode();
    const tree = root instanceof ShadowRoot ? root : document;
    for (const dy of [4, 16, 40]) {
      const hit = tree.elementFromPoint(r.left + r.width / 2, r.top + box.clientTop + dy);
      if (!hit || hit === box || !box.contains(hit)) continue;
      const t = this.targetOf(hit);
      if (!t || t.el === box || !box.contains(t.el)) continue;
      const offset = Math.round(offsetIn(t.el, box));
      this.host.actionWindow.emit(
        { type: "scroll", target: t.anchor, offset },
        t,
        unstableClick(t.fit),
      );
      return;
    }
  }

  private listen() {
    // Events are read by `eventElement`: inside an open web component their `target` is its host.
    const skip = (e: Event) =>
      !e.isTrusted || this.host.performing() || this.onLoginPage() || ours(eventElement(e));

    addEventListener(
      "click",
      (e) => {
        const el = eventElement(e);
        if (skip(e) || !el) return;
        // The browser's click on what a drag began and ended in: the drag is the step, already made.
        if (performance.now() - this.draggedAt < DRAG_CLICK_MS) {
          this.draggedAt = -Infinity;
          return;
        }
        this.flushKeys();
        // Enter in a field submitted the form, and the browser clicks its submit button for it:
        // that click is the same submission, already recorded as the input with Enter — its outcome.
        const entered = this.entered;
        this.entered = null;
        const owner = formOf(el);
        if (
          entered &&
          e.detail === 0 &&
          performance.now() - entered.at < ENTER_CLICK_MS &&
          owner === entered.form
        ) {
          const out = this.enterOutcome;
          if (out && out.form === owner && out.did === "keys") {
            const button = this.targetOf(el);
            out.did = button ? { click: button.anchor } : null;
          }
          return;
        }
        // The press it came of, when the pointer made it here: its window opens there.
        const press = e.detail > 0 ? this.pressed : null;
        this.pressed = null;
        // The click went to an ancestor of what was pressed: the release came over something else (a menu the press
        // opened in a layer of its own, a body the page made deaf to the pointer), and the browser clicks what both have
        // in common — `html` itself. The person pressed the button: the step is its click at the press
        // («click html» at a share of the whole document missed the button in a longer branch).
        if (press && el !== press.el && el.contains(press.el)) {
          this.clickStep(press.t, press.el, press.x, press.y, true, press, countOf(e));
          return;
        }
        const t = this.targetOf(el);
        if (t)
          this.clickStep(t, el, e.clientX, e.clientY, e.detail > 0, press ?? undefined, countOf(e));
      },
      true,
    );
    // A press whose click never comes: the page redrew what was under the pointer on its mousedown (an editor's line, a
    // card), and the browser sends no click to an element gone between the press and the release. The person pressed
    // it: a click on what was there at the press (F2: the editor's caret and focus stayed in one version).
    addEventListener(
      "pointerdown",
      (e) => {
        this.pressed = null;
        const el = eventElement(e);
        if (skip(e) || !el || e.button !== 0 || !e.isPrimary) return;
        // A field records its value, not its press: no target to take for it — unless its press opens its list.
        if (isField(el) && !isButtonInput(el) && !opensList(el)) return;
        const t = this.targetOf(el);
        if (t) {
          const since = performance.now();
          const content = this.host.page.fresh().hash;
          this.pressed = {
            t,
            el,
            x: e.clientX,
            y: e.clientY,
            since,
            content,
            box: el.getBoundingClientRect(),
            way: [],
            far: 0,
          };
          this.watchBorn();
        }
      },
      { capture: true, passive: true },
    );
    addEventListener(
      "pointermove",
      (e) => {
        if (this.pressed && e.isTrusted && e.isPrimary) this.along(this.pressed, e);
      },
      { capture: true, passive: true },
    );
    addEventListener(
      "pointercancel",
      () => {
        if (this.pressed) this.released(this.pressed.since);
        this.pressed = null;
        this.bornDuringPress();
      },
      { capture: true, passive: true },
    );
    addEventListener(
      "pointerup",
      (e) => {
        const p = this.pressed;
        if (!p || !e.isTrusted || !e.isPrimary) return;
        this.released(p.since);
        // A click follows in the same task; a pointer that went far is a drag, not a press.
        const away = Math.hypot(e.clientX - p.x, e.clientY - p.y) > PRESS_SLOP_PX;
        const drag = away || p.far > DRAG_BACK_PX;
        if ((drag && this.dragged(p, e.clientX, e.clientY)) || away) {
          this.pressed = null;
          return;
        }
        // A press, not a drag: what the page adds now is no drag's drawing.
        this.bornDuringPress();
        const clickless = () => {
          this.clickless = null;
          if (this.pressed !== p) return;
          this.pressed = null;
          this.flushKeys();
          this.clickStep(p.t, p.el, p.x, p.y, true, p);
        };
        this.clickless = clickless;
        setTimeout(() => {
          if (this.clickless === clickless) clickless();
        }, 0);
      },
      { capture: true, passive: true },
    );

    addEventListener("keydown", (e) => e.isTrusted && this.clickless?.(), {
      capture: true,
      passive: true,
    });

    /** The field's step; with Enter — held, and the function that tells it with the key's outcome. */
    const commit = (el: Field, enter = false): ((did: EnterDid | null) => void) | null => {
      this.flushKeys();
      clearTimeout(this.typing.get(el));
      this.typing.delete(el);
      const t = this.targetOf(el);
      if (!t) return null;
      const secret = secretOf(el);
      const value = secret ? "" : fieldValue(el);
      const picked = pickedOf(el);
      const typed = this.typed.get(el);
      if (typed) typed.shown = el.value;
      const step: Step = {
        type: "input",
        target: t.anchor,
        value,
        ...(!secret && typed && typed.keys !== value ? { typed: typed.keys } : {}),
        ...(enter ? { enter: true as const } : {}),
        ...(secret ? { secret: true as const } : {}),
        ...(picked ? { picked } : {}),
      };
      const tell = this.host.actionWindow.emit(
        step,
        t,
        unstableInput(secret, value, t.fit),
        null,
        enter,
      );
      return enter ? (did) => tell(did ? { ...step, enterDid: did } : step) : null;
    };
    this.commit = commit;
    addEventListener(
      "beforeinput",
      (e) => {
        const el = eventElement(e);
        if (skip(e) || !el) return;
        const drawn = drawnText(el);
        if (drawn) {
          // The text a key, a paste or a drop puts there; an editing key was taken at its keydown, a composition at its end.
          const ie = e as InputEvent;
          const text = TEXT_INPUTS.has(ie.inputType)
            ? (ie.data ?? ie.dataTransfer?.getData("text/plain") ?? "")
            : "";
          if (text && !ie.isComposing) this.keyInto(drawn, { text });
          return;
        }
        if (isField(el) && !isToggle(el)) this.beforeKey.set(el, el.value);
      },
      true,
    );
    addEventListener(
      "input",
      (e) => {
        const el = eventElement(e);
        if (skip(e) || (e as InputEvent).isComposing || !el) return;
        // Carried as keys (beforeinput, keydown): its value is the page's drawing.
        if (drawnText(el)) return;
        if (!isField(el)) return;
        if (isToggle(el) || el instanceof HTMLSelectElement) {
          // Their step is made on `change`, which is not composed: from inside a web component it
          // never reaches this page — there the `input` the browser fires just before stands in.
          if (inShadow(el)) commit(el);
          return;
        }
        // This listener is the first on the event's way: the field holds what was typed, before the page's handler.
        const before = this.beforeKey.get(el) ?? "";
        const had = this.typed.get(el);
        const keys = had && (had.shown === null || had.shown === before) ? had.keys : undefined;
        this.typed.set(el, {
          keys: keysAfter(keys, before, el.value, e as InputEvent),
          shown: null,
        });
        const starts = !this.typing.has(el);
        clearTimeout(this.typing.get(el));
        this.typing.set(
          el,
          window.setTimeout(() => commit(el), TYPING_MS),
        );
        // The other version shows the letters as they come; the step is still the value the typing settles into.
        if (!secretOf(el)) this.echo(el, starts);
      },
      true,
    );
    addEventListener(
      "compositionend",
      (e) => {
        const el = eventElement(e);
        if (skip(e) || !el) return;
        const drawn = drawnText(el);
        const text = (e as CompositionEvent).data;
        if (drawn) {
          if (text) this.keyInto(drawn, { text });
        } else if (isField(el)) commit(el);
      },
      true,
    );
    addEventListener(
      "change",
      (e) => {
        const el = eventElement(e);
        if (skip(e) || !el) return;
        if (isField(el) && (isToggle(el) || el instanceof HTMLSelectElement)) commit(el);
        else if (isField(el) && this.typing.has(el)) commit(el);
      },
      true,
    );
    // Enter's outcome without a button: the browser submitted the form itself — or found its fields invalid trying.
    const submitted = (e: Event) => {
      const out = this.enterOutcome;
      const el = eventElement(e);
      if (!e.isTrusted || !out || out.did !== "keys" || !el) return;
      if ((el instanceof HTMLFormElement ? el : formOf(el)) === out.form && out.form)
        out.did = "submit";
    };
    addEventListener("submit", submitted, true);
    addEventListener("invalid", submitted, true);
    addEventListener(
      "keyup",
      (e) => {
        if (e.key === "Enter") this.enterOutcome?.finish();
      },
      true,
    );
    addEventListener(
      "keydown",
      (e) => {
        if (skip(e) || e.isComposing) return;
        const el = eventElement(e);
        const drawn = el && drawnText(el);
        if (drawn) {
          // The key is the person's next action from its keydown on — a page that answers keydown itself (an editor hides
          // its chrome) changes the page before any beforeinput: that is not the click's doing.
          if (!this.keyed) this.host.actionWindow.cut();
          // An editing key there is one of its keys; text comes by beforeinput; Escape is a key step of its own.
          const edit = EDIT_KEYS.find((k) => k === e.key);
          if (edit && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const selects =
              e.shiftKey && edit !== "Enter" && edit !== "Backspace" && edit !== "Delete";
            this.keyInto(drawn, { key: edit, ...(selects ? { shift: true as const } : {}) });
            return;
          }
          // Ctrl/⌘ with a character: the editor's shortcut (Ctrl/⌘+Z takes back) — one of its keys. Paste comes as the text
          // it put there (beforeinput), copy changes nothing.
          if (isChord(e) && !CLIPBOARD.has(e.key.toLowerCase())) {
            this.keyInto(drawn, { chord: e.key, ...shiftOf(e), ...heldOf(e) });
            return;
          }
          if (e.key !== "Escape") return;
        }
        this.flushKeys();
        // Ctrl/⌘+Enter in a field (a chat's «send») is the page's key, not the browser's Enter: told below.
        if (e.key === "Enter" && !(el && isField(el) && (e.ctrlKey || e.metaKey))) {
          // Enter in a field is one step, in a form or not — the other version presses it
          // there and does the implicit submission itself. With Control, Meta or Alt the browser submits nothing; on a
          // button or a picker Enter is its click, recorded as one.
          // What the browser makes of the key (a follow-up of the page) is seen by keyup, or a beat later at most.
          if (el && submitsOnEnter(el) && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const tell = commit(el, true);
            if (el.form) this.entered = { form: el.form, at: performance.now() };
            this.enterOutcome?.finish();
            if (!tell) return;
            const out: EnterOutcome = {
              form: el.form,
              did: "keys",
              finish: () => {
                if (this.enterOutcome !== out) return;
                this.enterOutcome = null;
                tell(out.did);
              },
            };
            this.enterOutcome = out;
            setTimeout(out.finish, ENTER_CLICK_MS);
          }
          return;
        }
        const key = pageKey(e, el);
        if (!key) return;
        // Typed text goes first: the key may close the form it was typed in.
        if (el && isField(el) && this.typing.has(el)) commit(el);
        const t = el && !recordedUntargeted("key", tagOf(el)) ? this.targetOf(el) : null;
        const plain = isStepKey(key) && !isChord(e) && !e.altKey;
        this.host.actionWindow.emit(
          {
            type: "key",
            key,
            ...(t ? { target: t.anchor } : {}),
            ...((key === "Tab" || !plain) && e.shiftKey ? { shift: true as const } : {}),
            ...heldOf(e),
          },
          t,
          t ? unstableClick(t.fit) : null,
        );
      },
      true,
    );

    // A scroll inside a container, by the person's hand: one step once it settles. The page's own
    // scroll is followed by the viewport (by anchor), not recorded; an app scrolling a container
    // itself (a chat after a message) is not the person — only a wheel, a touch, a scroll key is.
    const scroll = (e: Event) => {
      const box = eventElement(e);
      if (!box || skip(e)) return;
      if (performance.now() - this.lastHand > SCROLL_BY_HAND_MS) return;
      clearTimeout(this.scrolling.get(box));
      this.scrolling.set(
        box,
        window.setTimeout(() => this.scrolled(box), TYPING_MS),
      );
    };
    const opts = { capture: true, passive: true };
    // `scroll` is not composed: one inside an open web component never reaches the page. The hand
    // (composed) passes through the shadow roots it is in first — each is listened to from then on.
    const heard = new WeakSet<ShadowRoot>();
    const hand = (e: Event) => {
      if (!e.isTrusted) return;
      // At the window the target is the outermost host: a page without web components pays nothing.
      if (e.target instanceof Element && e.target.shadowRoot) {
        for (const n of e.composedPath()) {
          if (n instanceof ShadowRoot && !heard.has(n)) {
            heard.add(n);
            n.addEventListener("scroll", scroll, opts);
          }
        }
      }
      if (e instanceof KeyboardEvent) {
        const el = eventElement(e);
        const field = el !== null && isField(el);
        if (field || !SCROLL_KEYS.has(e.key)) return;
      }
      this.lastHand = performance.now();
    };
    for (const type of ["wheel", "touchmove", "keydown"]) addEventListener(type, hand, opts);
    addEventListener("scroll", scroll, opts);

    // Not carried over, but said: a drag of what the app made draggable, its own context menu.
    addEventListener(
      "dragstart",
      (e) => {
        const el = eventElement(e);
        if (!skip(e) && el && closestOf(el, '[draggable="true"]')) this.unrepeated("drag");
      },
      true,
    );
    addEventListener(
      "contextmenu",
      (e) => {
        if (skip(e)) return;
        // The app's own menu prevents the browser's; the browser's changes nothing in the app.
        setTimeout(() => {
          if (e.defaultPrevented) this.unrepeated("right click");
        }, 0);
      },
      true,
    );
  }
}
