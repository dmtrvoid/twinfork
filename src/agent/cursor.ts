// The cursor inside one version. Where the real cursor is, this version reports what is under
// it — an element with a pair, or its nearest ancestor with one, or a block only this version
// has — by the cursor map the portal sends. Where the cursor is not, in split view it draws the
// ghost: on the paired element, at the same share of its box; translucent when only an ancestor
// paired; hidden with a label at the edge when the element is missing here; an arrow at the edge
// when the pair is out of view. In either view the element under it looks hovered (service
// classes) and the page hears the pointer come (`Repeat`); the same for the focus. On a phone's or a tablet's screen
// (`setTouch`) there is no mouse: instead of the ghost, the finger while it is pressed (touch.ts).
import type { Point } from "../compare/anchor.js";
import type { AgentMessage, PortalMessage } from "../compare/protocol.js";
import { DIVERGED } from "../text/diverged-words.js";
import { HOVER_CAUSE_MS, REPEAT_SETTLE_MS } from "../text/rules.js";
import { OVERLAY_ID } from "./capture.js";
import { levelOf } from "./cursor-level.js";
import { closestOf, eventElement, focusedElement, nodeUnder, pointIn } from "./dom.js";
import { MAX_U } from "./overlay.js";
import type { Page } from "./page.js";
import { kindColor } from "./palette.js";
import { installPseudoStates, type PseudoStates } from "./pseudo.js";
import { Repeat, type StepPointer } from "./repeat.js";
import { adoptStyles } from "./sheet.js";
import { nativeHasFocus } from "./stand-in.js";
import { measureContext } from "./text-width.js";
import { Touch } from "./touch.js";

type Ghost = Extract<PortalMessage, { type: "ghost" }>;
type Caret = Extract<PortalMessage, { type: "caret" }>;

export interface CursorHost {
  post(msg: AgentMessage): void;
  /** The page: the current snapshot, its elements and the lookups between them. */
  page: Page;
  /** The pointer or the focus moved here, the person's or its repeat (`HoverStates`). */
  touched(byScroll: boolean): void;
  /** The page had its moment after that: publish it as it is now, if it changed. */
  settled(): void;
  /** The pointer a step held here goes with the hand: the page without it is a state of its own, no hover's. */
  released(): void;
}

const CSS = `
.g { position: fixed; left: 0; top: 0; pointer-events: none; transition: transform .12s ease-out, opacity .12s; will-change: transform; }
.g svg { display: block; filter: drop-shadow(0 1px 1.5px rgba(0,0,0,.35)); }
.g .t { position: absolute; left: 14px; top: 16px; font: 700 10px -apple-system, system-ui, sans-serif;
  background: #171717; color: #fff; border-radius: 999px; padding: 1px 6px; white-space: nowrap; }
.g.approx { opacity: .45; }
.box { position: fixed; border: 1.5px dashed rgba(23,23,23,.45); border-radius: 8px; pointer-events: none; }
.edge { position: fixed; display: inline-flex; gap: 6px; align-items: center; pointer-events: none;
  font: 600 11.5px -apple-system, system-ui, sans-serif; color: #171717; background: #fff; border-radius: 999px;
  padding: 4px 9px 4px 7px; box-shadow: 0 0 0 1px #ddd, 0 2px 6px rgba(0,0,0,.08); white-space: nowrap;
  left: 50%; transform: translateX(-50%); }
.edge i { width: 8px; height: 8px; border-radius: 50%; display: block; }
.ring { position: fixed; width: 26px; height: 26px; margin: -13px 0 0 -13px; border: 2px solid #171717;
  border-radius: 50%; pointer-events: none; animation: ring .45s ease-out forwards; }
@keyframes ring { from { opacity: .7; transform: scale(.5); } to { opacity: 0; transform: scale(1.3); } }
.click-tag { position: fixed; left: 0; top: 0; scale: var(--u, 1); transform-origin: 0 0; display: none; align-items: center; gap: 6px; pointer-events: none;
  font: 600 11.5px -apple-system, system-ui, sans-serif; color: #171717; background: #fff; border-radius: 999px;
  padding: 4px 10px 4px 8px; box-shadow: 0 0 0 1px #ddd, 0 2px 6px rgba(0,0,0,.12); white-space: nowrap; }
.click-tag i { width: 8px; height: 8px; border-radius: 50%; display: block; }
.caret { position: fixed; width: 2px; background: #171717; pointer-events: none; animation: blink 1s steps(1) infinite; }
@keyframes blink { 50% { opacity: 0; } }
`;

/** The pointer's arrow, built by the DOM: a site's Trusted Types refuse `innerHTML` with a string. */
export function arrow(): SVGSVGElement {
  const svgOf = <K extends "svg" | "path">(tag: K, attrs: Record<string, string>) => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  const svg = svgOf("svg", { width: "16", height: "20", viewBox: "0 0 16 20" });
  svg.append(
    svgOf("path", {
      d: "M1 1v15l4-3.6 2.6 6 2.6-1.1-2.5-5.9H13z",
      fill: "#171717",
      stroke: "#fff",
      "stroke-width": "1.3",
    }),
  );
  return svg;
}

/** The portal cannot name the finger's element for a moment (a snapshot on its way): longer, and the finger is gone (ms). */
const LOST_MS = 1000;

export class Cursor implements StepPointer {
  private split = false;
  /** The page is on a phone's or a tablet's screen. */
  private onTouch = false;
  private touch: Touch;
  private lost = 0;
  private map: { seq: number; paired: Set<number>; only: Set<number> } | null = null;
  private pseudo: PseudoStates | null = null;
  private layer: HTMLElement;
  private ghostEl: HTMLElement;
  private box: HTMLElement;
  private edge: HTMLElement;
  private caretEl: HTMLElement;
  /** «your click · new in branch»: where the person's click on an element the branch added was (`setClickTag`). */
  private tagEl: HTMLElement;
  private tagOn = false;
  /** The person's last press here: the element it hit and where in it, for the label to stand there. */
  private pressed: { el: Element; at: Point; x: number; y: number } | null = null;
  private ghost: Ghost | null = null;
  private caret: Caret | null = null;
  private down = false;
  private frame = 0;
  private pending: { x: number; y: number; el: Element } | null = null;
  /** The last cursor message sent, to skip identical ones (60 per second otherwise). */
  private sent = "";
  /** The ghost's markup as drawn: rebuilt only when the leader or the level changes. */
  private drawn = "";
  /** The other version's pointer and focus, for this page's handlers. */
  private repeat: Repeat;
  /** The browser's real focus is on something of this page (its `focusin`, no `focusout` since). */
  private focusHere = false;
  /** Waiting for the page to have its moment after the pointer or the focus moved. */
  private settling = 0;
  /** The page's pointer is where a `hover` step put it: it stays there until the hand moves in either version. */
  private held = false;

  constructor(
    private host: CursorHost,
    root: ShadowRoot,
  ) {
    this.repeat = new Repeat({
      post: host.post,
      touched: () => this.touched(),
      focusing: (to) => host.page.noteFocusRepeat(to),
    });
    adoptStyles(root, CSS);
    this.layer = document.createElement("div");
    this.ghostEl = document.createElement("div");
    this.ghostEl.className = "g";
    this.box = document.createElement("div");
    this.box.className = "box";
    this.edge = document.createElement("div");
    this.edge.className = "edge";
    this.caretEl = document.createElement("div");
    this.caretEl.className = "caret";
    this.tagEl = document.createElement("div");
    this.tagEl.className = "click-tag";
    const dot = document.createElement("i");
    // The dot's colour by the CSSOM, not a `style` attribute a strict CSP refuses.
    dot.style.background = kindColor("added");
    this.tagEl.append(dot, DIVERGED.clickTag);
    this.layer.append(this.box, this.ghostEl, this.edge, this.caretEl, this.tagEl);
    root.append(this.layer);
    this.touch = new Touch(root, this.layer);
    this.hide();
    this.listen();
    const redraw = () => {
      this.draw();
      this.drawTag();
    };
    addEventListener("scroll", redraw, { capture: true, passive: true });
    addEventListener("resize", redraw, { passive: true });
  }

  setMode(split: boolean) {
    this.split = split;
    if (split) this.forced();
    else {
      if (!this.held) {
        this.pseudo?.dispose();
        this.pseudo = null;
      }
      this.ghost = null;
      this.caret = null;
      this.hide();
    }
  }

  /**
   * A step of the portal's puts the page's pointer over `el` at `at`, as a hand would: its look and its handlers. Without a
   * mouse of its own on the page the step holds it there.
   */
  hold(el: Element, at?: Point) {
    this.held = true;
    this.forced().set({ hover: this.repeat.step(el, at) });
  }

  carry(el: Element | null, at?: Point) {
    if (!this.held) return;
    if (el) this.hold(el, at);
    else this.release();
  }

  /** What the portal says of the pointer is not for one a step holds here, while the hand rests; once it moved, it is let go. */
  private keeps(resting = false): boolean {
    if (this.held && resting) return true;
    this.release();
    return false;
  }

  /** The pointer a step held is the hand's again. */
  private release() {
    if (!this.held) return;
    this.held = false;
    this.pseudo?.set({ hover: null });
    this.repeat.step(null);
    // Said again even from the same place: the other version holds its own till it hears of it.
    this.sent = "";
    this.host.released();
  }

  /** The page is drawn on a phone's or a tablet's screen, or no longer is. */
  setTouch(on: boolean) {
    if (on === this.onTouch) return;
    this.onTouch = on;
    this.touch.setScreen(on);
    if (this.split) this.draw();
  }

  /**
   * The pointer or the focus moved here, either way. Once it rests the page is taken as it is: what only CSS shows
   * (`:hover`, or a service class) moves no clock of the page, and the two versions are to be compared under it. `byHand` —
   * the person moved it, not the page (under a still pointer, the focus by its own script).
   */
  private touched(by: "hand" | "scroll" | null = "hand") {
    if (by) this.host.touched(by === "scroll");
    clearTimeout(this.settling);
    this.settling = window.setTimeout(() => {
      this.host.settled();
      this.repeat.done();
    }, REPEAT_SETTLE_MS);
  }

  /** The service classes: from the first element they are for (overlay), or from entering split view. */
  private forced(): PseudoStates {
    this.pseudo ??= installPseudoStates();
    return this.pseudo;
  }

  setMap(m: Extract<PortalMessage, { type: "cursor-map" }>) {
    this.map = { seq: m.seq, paired: new Set(m.paired), only: new Set(m.only) };
    // Nothing need move for the pointer or the focus to name another node now: the other version is told again.
    this.sent = "";
    const p = this.pending;
    if (p) {
      if (!p.el.isConnected) p.el = document.elementFromPoint(p.x, p.y) ?? p.el;
      this.report();
    }
    if (this.focusHere) this.postCaret();
  }

  // ---------- where the real cursor is ----------

  private listen() {
    // The page moves under a still pointer too: scrolled, it is the hand that brought another element there; drawn anew,
    // the hand has done nothing.
    let last: { x: number; y: number; page: number } | null = null;
    let scrolled = -Infinity;
    const scrolls = () => {
      scrolled = performance.now();
    };
    // The browser says where the pointer is now after the wheel and before the scroll — of a box in the page; the window's
    // own is told by where it stands.
    for (const type of ["wheel", "scroll"] as const)
      addEventListener(type, scrolls, { capture: true, passive: true });
    const moved = (e: PointerEvent): "hand" | "scroll" | null => {
      const page = scrollX + scrollY;
      // The first word of a pointer the page was drawn under is no move of the hand.
      if (last && (last.x !== e.screenX || last.y !== e.screenY)) this.release();
      const still = last?.x === e.screenX && last.y === e.screenY;
      const under = last?.page === page;
      last = { x: e.screenX, y: e.screenY, page };
      if (!still) return "hand";
      return !under || performance.now() - scrolled <= HOVER_CAUSE_MS ? "scroll" : null;
    };
    const track = (e: PointerEvent) => {
      const el = eventElement(e);
      if (!e.isTrusted || !el) return;
      moved(e);
      this.pending = { x: e.clientX, y: e.clientY, el };
      if (this.onTouch && this.down) this.touch.at({ x: e.clientX, y: e.clientY });
      if (this.frame) return;
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.report();
      });
    };
    addEventListener("pointermove", track, { capture: true, passive: true });
    // No move comes when the page moves under a still pointer (a scroll, a layout), only these do.
    addEventListener(
      "pointerover",
      (e) => {
        if (!e.isTrusted) return;
        const by = moved(e);
        if (!this.held) {
          this.touched(by);
          // The real pointer is here now: before the page's own handlers hear it.
          this.repeat.pointer(null);
        }
        track(e);
      },
      { capture: true, passive: true },
    );
    addEventListener(
      "pointerout",
      (e) => {
        if (!e.isTrusted) return;
        const by = moved(e);
        if (!this.held) this.touched(by);
      },
      { capture: true, passive: true },
    );
    const press = (down: boolean) => (e: PointerEvent) => {
      const el = eventElement(e);
      if (!e.isTrusted || !el) return;
      if (down) this.release();
      this.down = down;
      if (this.onTouch) {
        if (down) this.touch.at({ x: e.clientX, y: e.clientY });
        else this.touch.up();
      } else if (down && this.split) this.ring(e.clientX, e.clientY);
      if (down) {
        const r = el.getBoundingClientRect();
        this.pressed = {
          el,
          x: e.clientX,
          y: e.clientY,
          at: {
            x: r.width ? Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) : 0.5,
            y: r.height ? Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) : 0.5,
          },
        };
      }
      this.pending = { x: e.clientX, y: e.clientY, el };
      this.report();
    };
    addEventListener("pointerdown", press(true), { capture: true, passive: true });
    addEventListener("pointerup", press(false), { capture: true, passive: true });
    addEventListener("pointercancel", press(false), { capture: true, passive: true });
    document.documentElement.addEventListener("pointerleave", (e) => {
      if (!e.isTrusted) return;
      this.pending = null;
      if (!this.held) this.touched();
      this.host.post({ type: "cursor-out", ...this.resting() });
    });
    // The focus is moved by a press on its way to a click and by a key; what moves it after the click is the page (a dialog
    // that takes it as it opens, a button that went with its screen).
    let pressing = false;
    const pressed = (on: boolean) => (e: Event) => {
      if (e.isTrusted) pressing = on;
    };
    for (const type of ["pointerdown", "keydown"] as const)
      addEventListener(type, pressed(true), { capture: true, passive: true });
    addEventListener("click", pressed(false), { capture: true, passive: true });
    // The focus and a field's caret, for the other version to show the same.
    addEventListener(
      "focusin",
      (e) => {
        if (!e.isTrusted) return;
        this.focusHere = true;
        this.touched(pressing ? "hand" : null);
        this.postCaret();
      },
      true,
    );
    addEventListener(
      "focusout",
      (e) => {
        if (!e.isTrusted) return;
        this.touched(pressing ? "hand" : null);
        // To another element here its `focusin` says it.
        if ((e as FocusEvent).relatedTarget) return;
        // A page that moves the focus inside its own blur (a picker giving it back to its control as it closes) leaves
        // this blur without a `relatedTarget` though the focus stays here: whether it left is seen a moment later (F2:
        // the other version heard the focus go and come back, and the picker opened its list again).
        setTimeout(() => {
          const el = focusedElement();
          if (nativeHasFocus() && el && el !== document.body && el !== document.documentElement)
            return;
          this.focusHere = false;
          this.host.post({ type: "caret-out" });
        }, 0);
      },
      true,
    );
    const caret = (e: Event) => {
      if (e.isTrusted) this.postCaret();
    };
    document.addEventListener("selectionchange", caret);
    addEventListener("keyup", caret, true);
  }

  /** Where the focus is now, and a field's caret; nothing of the page has it — nothing to say. */
  private postCaret() {
    const el = focusedElement();
    if (!el || el === document.body || el === document.documentElement) return;
    if (closestOf(el, `#${OVERLAY_ID}`)) return;
    const { page } = this.host;
    let start: number | null = null;
    let end: number | null = null;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      try {
        start = el.selectionStart;
        end = el.selectionEnd;
      } catch {
        // types without a selection (number, email): focus only
      }
    }
    this.host.post({ type: "caret", seq: page.seq, i: page.indexOf(el) ?? null, start, end });
  }

  /** The hand has not moved since a step put the page's pointer elsewhere. */
  private resting(): { resting?: true } {
    return this.held ? { resting: true } : {};
  }

  /** What is under the cursor, by the map of the last snapshot. */
  private report() {
    const p = this.pending;
    const { page } = this.host;
    const snapshot = page.snapshot;
    const map = this.map;
    if (!p || !snapshot) return;
    const i = page.nodeOf(p.el);
    if (i === undefined || !map || map.seq !== snapshot.seq) {
      this.postCursor({
        type: "cursor",
        seq: snapshot.seq,
        i: null,
        at: { x: 0, y: 0 },
        level: "approx",
        down: this.down,
        ...this.resting(),
      });
      return;
    }
    const hit = levelOf(snapshot.nodes, map, i);
    if (!hit) return;
    const { level, target } = hit;
    const el = page.refs[target];
    if (!el) return;
    const r = el.getBoundingClientRect();
    const at: Point = {
      x: r.width ? Math.min(1, Math.max(0, (p.x - r.left) / r.width)) : 0.5,
      y: r.height ? Math.min(1, Math.max(0, (p.y - r.top) / r.height)) : 0.5,
    };
    this.postCursor({
      type: "cursor",
      seq: snapshot.seq,
      i: target,
      at,
      level,
      down: this.down,
      ...this.resting(),
    });
  }

  private ring(x: number, y: number) {
    const d = document.createElement("div");
    d.className = "ring";
    d.style.left = `${x}px`;
    d.style.top = `${y}px`;
    this.layer.append(d);
    setTimeout(() => d.remove(), 500);
  }

  // ---------- where the ghost is ----------

  setGhost(g: Ghost) {
    const wasDown = this.ghost?.down ?? false;
    this.ghost = g;
    this.draw();
    const el = this.ghostTarget();
    if (el && g.down && !wasDown && this.split && !this.onTouch) {
      const r = el.getBoundingClientRect();
      this.ring(r.left + r.width * g.at.x, r.top + r.height * g.at.y);
    }
    if (this.keeps(g.resting)) return;
    const node = g.hover ?? g.i;
    const under = this.host.page.element(g.seq, node);
    // A snapshot newer than the portal's: it names the element again once it has this one (`setMap`).
    if (node !== null && !under) return;
    this.forced().set({ hover: under, active: g.down ? under : null });
    if (g.still || !under) return this.repeat.pointer(null);
    const point = pointIn(under, g.at);
    this.repeat.pointer(nodeUnder(under, point), point);
  }

  /** The ghost goes; `release` — the pointer has left the pair, not only the portal's knowledge of it; `resting` — as of a ghost. */
  ghostOff(release: boolean, resting = false) {
    this.ghost = null;
    this.draw();
    if (this.keeps(resting)) return;
    // Named again in a moment, the finger is led on from where it was.
    if (!release) {
      clearTimeout(this.lost);
      this.lost = window.setTimeout(() => this.ghost || this.touch.up(), LOST_MS);
      return;
    }
    this.touch.up();
    this.pseudo?.set({ hover: null, active: null });
    this.repeat.pointer(null);
  }

  private ghostTarget(): Element | null {
    const g = this.ghost;
    return g ? this.host.page.element(g.seq, g.i) : null;
  }

  /** Post a cursor message unless it says exactly what the previous one did. */
  private postCursor(m: Extract<AgentMessage, { type: "cursor" }>) {
    const key = `${m.seq}|${m.i}|${m.level}|${m.down}|${m.at.x.toFixed(3)}|${m.at.y.toFixed(3)}`;
    if (key === this.sent) return;
    this.sent = key;
    this.host.post(m);
  }

  setCaret(c: Caret) {
    this.caret = c;
    const el = this.host.page.element(c.seq, c.i);
    if (el) {
      this.forced().set({ focus: el });
      this.repeat.focus(c.still ? null : el);
    }
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      try {
        if (c.start !== null && c.end !== null) el.setSelectionRange(c.start, c.end);
      } catch {
        // no selection on this input type
      }
    }
    this.draw();
  }

  /** The focus has left the pair. */
  caretOff() {
    this.caret = null;
    this.pseudo?.set({ focus: null });
    this.repeat.focus(null);
    this.draw();
  }

  /**
   * The person's click here was on an element the branch added (`on`), or that step is over: the label «your click · new
   * in branch» at the place of the click, in either view; the place follows the element when the page scrolls.
   */
  setClickTag(on: boolean) {
    this.tagOn = on;
    this.drawTag();
  }

  private drawTag() {
    const p = this.pressed;
    if (!this.tagOn || !p) {
      this.tagEl.style.display = "none";
      return;
    }
    // The element may be gone (the click removed it): the place of the click itself, then.
    let x = p.x;
    let y = p.y;
    let above = p.y;
    if (p.el.isConnected) {
      const r = p.el.getBoundingClientRect();
      x = r.left + r.width * p.at.x;
      y = r.top + r.height * p.at.y;
      above = r.top;
    }
    this.tagEl.style.display = "inline-flex";
    const box = this.tagEl.getBoundingClientRect();
    const w = box.width;
    const h = box.height;
    // Over the clicked element, not over what the click opened under it; below the click only when there is no room above.
    const left = Math.max(4, Math.min(x + 12, innerWidth - w - 4));
    const top = above - h - 4 >= 4 ? above - h - 4 : Math.min(y + 14, innerHeight - h - 4);
    this.tagEl.style.left = `${left}px`;
    this.tagEl.style.top = `${top}px`;
  }

  /** The portal draws this page at `k` (the split view, the lens): the label keeps its size on the person's screen, as the overlay's. */
  setZoom(k: number) {
    const u = Number.isFinite(k) && k > 0 ? Math.min(MAX_U, 1 / k) : 1;
    this.tagEl.style.setProperty("--u", String(u));
    this.drawTag();
  }

  private hide() {
    for (const el of [this.ghostEl, this.box, this.edge, this.caretEl]) el.style.display = "none";
  }

  private draw() {
    if (!this.split) return;
    this.hide();
    this.drawCaret();
    const g = this.ghost;
    if (!g) return;
    // On a touch screen nothing is shown between the touches.
    if (this.onTouch && (!g.down || g.level === "absent")) this.touch.up();
    if (this.onTouch && !g.down) return;
    if (g.level === "absent") {
      const color = g.kind ? kindColor(g.kind) : "#999";
      // The dot's colour by the CSSOM, not a `style` attribute a strict CSP refuses.
      const dot = document.createElement("i");
      dot.style.background = color;
      this.edge.replaceChildren(dot, `this element is not here${g.label ? ` · ${g.label}` : ""}`);
      this.edge.style.top = "";
      this.edge.style.bottom = "10px";
      this.edge.style.display = "inline-flex";
      return;
    }
    const el = this.ghostTarget();
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = r.left + r.width * g.at.x;
    const y = r.top + r.height * g.at.y;
    if (y < 0 || y > innerHeight) {
      // The pair is out of view: an arrow at the edge toward it.
      const down = y > innerHeight;
      this.edge.textContent = `${down ? "↓ cursor below" : "↑ cursor above"}`;
      this.edge.style.top = down ? "" : "10px";
      this.edge.style.bottom = down ? "10px" : "";
      this.edge.style.display = "inline-flex";
      return;
    }
    const approx = g.level === "approx";
    if (this.onTouch) {
      this.touch.at({ x, y }, approx);
      return;
    }
    this.ghostEl.className = approx ? "g approx" : "g";
    const words = `${g.lead}${approx ? " · approximately" : ""}`;
    if (words !== this.drawn) {
      const t = document.createElement("span");
      t.className = "t";
      t.textContent = words;
      this.ghostEl.replaceChildren(arrow(), t);
      this.drawn = words;
    }
    this.ghostEl.style.transform = `translate(${x}px, ${y}px)`;
    this.ghostEl.style.display = "block";
    if (approx) {
      Object.assign(this.box.style, {
        left: `${r.left - 3}px`,
        top: `${r.top - 3}px`,
        width: `${r.width + 6}px`,
        height: `${r.height + 6}px`,
        display: "block",
      });
    }
  }

  /** A thin blinking line where the leader's caret is, measured with the field's own font. */
  private drawCaret() {
    const c = this.caret;
    const el = c ? this.host.page.element(c.seq, c.i) : null;
    if (
      !c ||
      c.start === null ||
      !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)
    )
      return;
    const cs = getComputedStyle(el);
    const ctx = measureContext();
    if (!ctx) return;
    ctx.font = cs.font;
    const w = ctx.measureText(el.value.slice(0, c.start)).width;
    const r = el.getBoundingClientRect();
    const fs = Number.parseFloat(cs.fontSize) || 14;
    const left =
      r.left +
      (Number.parseFloat(cs.paddingLeft) || 0) +
      (Number.parseFloat(cs.borderLeftWidth) || 0) +
      w -
      el.scrollLeft;
    Object.assign(this.caretEl.style, {
      left: `${Math.min(r.right - 3, left)}px`,
      top: `${r.top + (r.height - fs * 1.25) / 2}px`,
      height: `${fs * 1.25}px`,
      display: "block",
    });
  }
}
