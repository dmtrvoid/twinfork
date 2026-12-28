// Drawing inside the app's page without touching its DOM tree or styles: one fixed layer in a
// shadow root, redrawn from live element rects on every frame that needs it (scroll, resize,
// layout changes). A mark is a white ring, the kind's contour and a halo: seen on
// any site background; beside it the item's number from the portal's list, dark once accepted.
// The callout under the focused element knows the item's state from its mark. Colours — the
// portal's kind tokens (palette.ts). No frames.
import type { Clicks, FocusDecor, Mark, Seam, TaskCard } from "../compare/protocol.js";
import {
  calloutWord,
  DECIDE_IN_PANEL,
  type PanelPlace,
  TASK_WORD,
  UNDER_WINDOW,
} from "../text/review-words.js";
import { ROUND_WORDS } from "../text/round-words.js";
import { OVERLAY_ID } from "./capture.js";
import { covered } from "./covered.js";
import { flatChain, parentOf } from "./dom.js";
import { DATA_INK, KIND_LOOK, markColour, toneOf } from "./palette.js";
import { adoptStyles } from "./sheet.js";

/** The most the overlay is enlarged to hold its size on a page drawn small. */
export const MAX_U = 4;

/** The verdict badge's size: the CSS of `.badge` and the placement beside the element share it. */
const BADGE = 16;

/** The number's size: the CSS of `.pin` and where a press on it is looked for share it. */
const PIN = 16;

/** The task label's height: the CSS of `.tlabel` and the placement above the frame share it. */
const TLABEL = 17;

const CSS = `
:host { all: initial; }
/* --u: the inverse of the scale the portal draws this page at (the split view, the lens): what the overlay draws is
   as large on the person's screen as at 100 %. Everything sized in px below is multiplied by it. */
.layer { --u: 1; position: fixed; inset: 0; pointer-events: none; z-index: 2147483647; }
.layer.soft { opacity: .4; }
.m { position: fixed; border-radius: 7px; box-sizing: border-box; }
/* A thin frame in the kind's colour round the element — no
   ring, no halo, no fill: the element is seen at once, its text is not covered. */
.glow, .tint, .outline { border: calc(1.5px * var(--u)) solid oklch(var(--c)); border-radius: 6px; }
.dataecho { border: calc(1.5px * var(--u)) dashed oklch(var(--c)); }
/* The subject's marks are strong (as in compare/highlight.ts) — the group pointed at,
   the selected item; the one the person is on (the selected item, the member whose chip is pointed at) is lit by a white
   ring too; what is not of the group pointed at is faint. */
.m.strong { border-width: calc(2.5px * var(--u)); box-shadow: 0 0 0 calc(4px * var(--u)) oklch(var(--c) / .22); }
.m.strong.lit { box-shadow: 0 0 0 calc(1.5px * var(--u)) #fff, 0 0 0 calc(4px * var(--u)) oklch(var(--c) / .35); }
.faint { opacity: .22; }
/* As wide as its words, and whole: longer than the window — in several lines. */
.note { position: fixed; top: 10px; left: 50%; transform: translateX(-50%) scale(var(--u)); transform-origin: 50% 0;
  box-sizing: border-box; width: max-content; max-width: calc((100vw - 16px) / var(--u)); text-align: center;
  background: #171717; color: #fafafa; padding: 4px 10px; border-radius: 6px;
  font: 500 11px -apple-system, system-ui, sans-serif; box-shadow: 0 4px 12px rgba(0,0,0,.3); }
.effectof, .pin, .badge, .tlabel, .callout, .seam span { scale: var(--u); transform-origin: 0 0; }
.effectof { position: fixed; transform: translate(-100%, -50%); min-width: 18px; height: 16px; padding: 0 3px;
  box-sizing: border-box; border-radius: 8px; border: 1.5px dashed oklch(var(--c)); background: #fff;
  color: oklch(${DATA_INK}); font: 600 9.5px -apple-system, system-ui, sans-serif; white-space: nowrap;
  display: grid; place-items: center; }
.effectof.edge { transform: none; }
.objected { box-shadow: 0 0 0 calc(2px * var(--u)) #fff, 0 0 0 calc(4px * var(--u)) #171717,
  0 0 0 calc(8px * var(--u)) rgba(23,23,23,.18); }
.dot { width: calc(6px * var(--u)); height: calc(6px * var(--u)); border-radius: 50%; background: oklch(var(--c));
  box-shadow: 0 0 0 calc(1px * var(--u)) #fff; }
/* What came into a reworked element or left it is filled with its
   kind's colour; where the selected element stood in the other version is a dashed ghost and an arrow to where it is now.
   No words over them — the card and the lens's rows say what changed. */
.fill { border: calc(1.5px * var(--u)) solid oklch(var(--c)); background: oklch(var(--c) / .22); border-radius: 5px; }
.ghost { border: calc(1.5px * var(--u)) dashed oklch(var(--c)); border-radius: 5px; background: oklch(var(--c) / .06); }
.garrow { position: fixed; height: calc(1.5px * var(--u)); background: oklch(var(--c)); transform-origin: 0 50%; }
/* Drafting callouts of the selected element's place: drawn in an SVG over the page, sized by --u
   in code (\`dimsOf\`), no pointer. */
.dims { position: fixed; inset: 0; overflow: visible; }
.seam { position: fixed; height: calc(2px * var(--u)); border-radius: 2px; background: oklch(var(--c)); }
/* Where an element only the other version has would stand. */
.seam.gap { height: 0; background: none; border-top: calc(2px * var(--u)) dashed oklch(var(--c)); border-radius: 0; }
.seam.gap span { top: calc(-11px * var(--u)); left: calc(50% + 14px * var(--u)); transform: none; background: #fff; color: oklch(var(--c));
  box-shadow: 0 0 0 1.5px oklch(var(--c)); }
.seam span { position: absolute; left: 50%; transform: translateX(-50%); white-space: nowrap;
  font: 600 11px -apple-system, system-ui, sans-serif; border-radius: 999px;
  top: calc(-9px * var(--u)); color: #fff; background: oklch(var(--c)); padding: 2px 8px; box-shadow: 0 0 0 2px #fff; }
/* Placed by its left edge, measured (\`fitCallout\`): its width is its words', up to the inline max-width — not the room
   right of a centre, which let a long description run past both edges of the window. */
.callout { position: fixed; width: max-content; box-sizing: border-box; display: flex; flex-direction: column;
  font: 500 11px -apple-system, system-ui, sans-serif;
  background: #171717; color: #fafafa; padding: 4px 10px; border-radius: 6px; }
/* Taller than the room the window leaves: the words scroll, the head and the last line stay. */
.callout .tx { overflow: auto; min-height: 0; overscroll-behavior: contain; }
.callout s { color: #a3a3a3; }
.callout.card { padding: 7px 8px; border-radius: 6px; box-shadow: 0 8px 24px rgba(0,0,0,.25); }
.callout .ln { white-space: normal; max-width: 340px; text-align: left; font-size: 12px; line-height: 17px; }
/* The decision is in the panel — the line says where. */
.callout .go { margin-top: 6px; color: #d4d4d8; font: 500 12px/18px -apple-system, system-ui, sans-serif;
  white-space: nowrap; }
.callout .hd { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 4px; white-space: nowrap;
  color: #a3a3a3; font: 500 11.5px -apple-system, system-ui, sans-serif; }
.callout .hd b { color: #fafafa; font-weight: 500; }
.callout.short { flex-direction: row; flex-wrap: wrap; align-items: center; column-gap: 12px; }
.callout.short .hd, .callout.short .go { margin: 0; }
.callout.brief { padding: 4px 8px 4px 5px; box-shadow: 0 0 0 1.5px #fff, 0 3px 10px rgba(0,0,0,.5); }
.callout.brief .hd { margin-bottom: 0; color: #fafafa; }
.callout .kind { width: 16px; height: 16px; border-radius: 4px; display: grid; place-items: center; flex: none;
  background: oklch(var(--c)); color: #fff; font: 600 10px -apple-system, system-ui, sans-serif; }
.callout .st { flex: none; padding: 1px 7px; border-radius: 999px; background: #333; color: #fafafa; font-weight: 500; font-size: 11px; }
.callout .vv { font: 500 13px -apple-system, system-ui, sans-serif; }
.pin { position: fixed; width: 16px; height: 16px; border-radius: 50%; display: grid; place-items: center;
  background: oklch(var(--c)); color: #fff; font: 500 10px -apple-system, system-ui, sans-serif;
  box-shadow: 0 0 0 2px #fff, 0 1px 4px rgba(0,0,0,.3); }
.pin.accepted { background: #262626; }
/* Under the pointer alone the number takes it: else it would stand between the page and what looks for an element at a point. */
.pin.over { pointer-events: auto; cursor: pointer; box-shadow: 0 0 0 2px #fff, 0 0 0 4px oklch(var(--c)), 0 1px 4px rgba(0,0,0,.3); }
/* What the change under the pointer is called, by its frame. */
.name { position: fixed; scale: var(--u); transform-origin: 0 0; box-sizing: border-box; max-width: 320px; overflow: hidden; text-overflow: ellipsis;
  white-space: nowrap; padding: 3px 9px; border-radius: 6px; background: #171717; color: #fafafa;
  font: 500 12px/18px -apple-system, system-ui, sans-serif; box-shadow: 0 4px 12px rgba(0,0,0,.3); }
/* Under «Round N» the item's tag sits over its frame's top-left corner, in the kind's colour; an
   accepted one's frame is dashed — the round touched what was accepted. */
.rtag { position: fixed; scale: var(--u); transform-origin: 0 0; height: 14px; padding: 0 5px; border-radius: 4px;
  background: oklch(var(--c)); color: #fff; font: 600 9.5px/14px -apple-system, system-ui, sans-serif; white-space: nowrap;
  box-shadow: 0 0 0 1.5px #fff; }
.m.rdash { border-style: dashed; }
.badge { position: fixed; width: 16px; height: 16px; border-radius: 50%; display: flex;
  align-items: center; justify-content: center; font: 500 10px -apple-system, system-ui, sans-serif;
  box-shadow: 0 0 0 2px #fff; }
.badge.accepted { background: #171717; color: #fff; }
.badge.remark { background: #fff; color: #171717; border: 1.5px solid #171717; box-sizing: border-box; }
.tframe { position: fixed; border-radius: 6px; box-sizing: border-box; outline: calc(1.5px * var(--u)) dashed #171717;
  outline-offset: calc(3px * var(--u)); box-shadow: 0 0 0 calc(4px * var(--u)) rgba(255,255,255,.7); }
.tlabel { position: fixed; height: ${TLABEL}px; padding: 0 6px; border-radius: 5px; background: #171717; color: #fff;
  font: 500 10.5px/${TLABEL}px -apple-system, system-ui, sans-serif; white-space: nowrap;
  box-shadow: 0 4px 12px rgba(0,0,0,.18); }
/* The selected item, found on a page of any colours: everything but it is dimmed (\`veil\`), and it is ringed in white between
   two dark lines — one of them stands out on any background, so no colour of the page hides it. What happened to it is said
   by the callout's sign and word, not by the ring; dashed — it is not in the branch. Elements that repeat it have a thin ring. */
.veil { position: fixed; inset: 0; width: 100%; height: 100%; fill: rgb(8 8 12 / .62); }
.spot { position: fixed; border-radius: 8px; outline: calc(3px * var(--u)) solid #fff;
  box-shadow: 0 0 0 calc(5px * var(--u)) #0a0a0a, inset 0 0 0 calc(2px * var(--u)) #0a0a0a; }
.spot.alike { outline-width: calc(1.5px * var(--u));
  box-shadow: 0 0 0 calc(3px * var(--u)) #0a0a0a, inset 0 0 0 calc(1px * var(--u)) #0a0a0a; }
.spot.dash { outline-style: dashed; }
`;

/** The classes of a mark's box — its style and the look it says
 * (`compare/highlight.ts` decides, the overlay draws). */
const lookOf = (base: string, m: Mark): string =>
  `${base}${m.strong ? " strong" : ""}${m.lit ? " lit" : ""}${m.faint ? " faint" : ""}`;

/** An entry's element: the spotlight and the callout by it. */
export interface EntryDecor {
  kind: "entry";
  callout: string | null;
  /** The callout is lines, one a row (`FocusDecor.lines`). */
  lines?: true;
  /** The element stands out of the page — while the item is selected; the dimming — until the person presses something there. */
  spotlight: boolean;
  /** No ring round it: the part of it that is chosen has its own frame. */
  bare?: true;
  /** Nothing of the item is in this version: the page is dimmed whole. */
  dim?: true;
  /**
   * The callout of an item one decides: its card, and the line «Decide in the panel →» — no buttons on the page (the page never
   * moves the focus to a decision button).
   */
  decide: boolean;
  /** The callout's head: kind, how many items, how many repeats. */
  card?: Extract<FocusDecor, { kind: "entry" }>["card"];
}

export interface Focus {
  el: Element;
  /** An entry's spotlight and callout, or a selected task's frame, pin and card — one or the other. */
  decor: EntryDecor | { kind: "task"; task: TaskCard };
}

export class Overlay {
  private host: HTMLElement;
  /** The shadow root other layers (the ghost cursor) draw into. */
  readonly root: ShadowRoot;
  private layer: HTMLElement;
  /** `at` — a ghost's anchor: the element of this version its box in the other version is measured from. */
  private marks: Array<{ el: Element; mark: Mark; at?: Element }> = [];
  private seams: Array<{ after?: Element; before?: Element; seam: Seam }> = [];
  /** What the page says over itself (the group pointed at has nothing here); absent — nothing. */
  private note?: string;
  private focus: Focus | null = null;
  /** The inverse of the scale the portal draws this page at: the overlay's own sizes are multiplied by it. */
  private u = 1;
  private visible = true;
  /** Where the panel is: the callout's last line points there. */
  private panel: PanelPlace = "right";
  /** The person pressed something in the page since the focus: it is no longer dimmed, the ring stays. */
  private lifted = false;
  /** The person's switch is off (H): nothing is drawn, the focus's decor included. */
  off = false;
  private frame = 0;
  /** Modals and popovers seen at the last raise (the overlay itself included). */
  private modals = 0;
  /**
   * The highlights' nodes (boxes, numbers, badges, seams, the spotlight): kept between frames and
   * handed out again in the order of drawing, so a frame re-sets the same nodes instead of
   * building the layer anew. The callouts and cards hold text and handlers: built per frame.
   */
  private pool: HTMLElement[] = [];
  /** The mark each framed element carries (`markedAt`). */
  private markOf = new Map<Element, Mark>();
  /** The numbers drawn now, in the window's px, and the nodes their marks are of; the last drawn is on top. */
  private pins: Array<{ i: number | null; n: number; x: number; y: number; node: HTMLElement }> =
    [];
  /** Where the person's pointer is, and whether a number is under it. */
  private hand: { x: number; y: number } | null = null;
  /** With every change framed: the mark a click under the pointer would open, and the number the other version's pointer is on. */
  private under: Mark | null = null;
  private told: number | null = null;
  /** Whose a plain click is: Twinfork's, with the change in hand framed (`one`) or every one (`all`); null — the site's. */
  clicks: Clicks | null = null;
  private over: HTMLElement | null = null;
  private taken = 0;

  constructor() {
    this.host = document.createElement("div");
    this.host.popover = "manual";
    this.host.id = OVERLAY_ID;
    const root = this.host.attachShadow({ mode: "open" });
    this.root = root;
    // A constructed sheet, which a strict CSP of the site does not refuse (sheet.ts).
    adoptStyles(root, CSS);
    this.layer = document.createElement("div");
    this.layer.className = "layer";
    root.append(this.layer);
    const redraw = () => this.schedule();
    addEventListener("scroll", redraw, { capture: true, passive: true });
    addEventListener("resize", redraw, { passive: true });
  }

  /** The host lives outside the app's root; re-attach if the app wiped <body>. */
  private attach() {
    if (!this.host.isConnected) document.documentElement.append(this.host);
    this.raise();
  }

  /**
   * A native modal (`<dialog>.showModal()`, a popover) lives in the browser's top layer, above
   * any z-index. The overlay joins the top layer too, and is re-shown after each new modal so
   * it stays the last, topmost entry.
   */
  private raise() {
    const h = this.host;
    if (!h.isConnected || typeof h.showPopover !== "function") return;
    const modals = document.querySelectorAll(":modal, :popover-open").length;
    const open = h.matches(":popover-open");
    if (open && modals <= this.modals) {
      this.modals = modals;
      return;
    }
    try {
      if (open) h.hidePopover();
      h.showPopover();
      this.modals = document.querySelectorAll(":modal, :popover-open").length;
    } catch {
      // not attached yet or popovers unsupported: the z-index layer still works below modals
    }
  }

  set(
    visible: boolean,
    marks: Array<{ el: Element; mark: Mark; at?: Element }>,
    seams: Overlay["seams"],
    note?: string,
  ) {
    this.visible = visible;
    this.marks = marks;
    this.markOf = new Map(
      marks.flatMap(({ el, mark }) =>
        mark.style === "ghost" || mark.data === "noise" ? [] : [[el, mark] as const],
      ),
    );
    this.seams = seams;
    this.note = note;
    this.schedule();
  }

  setClicks(clicks: Clicks | null) {
    if (clicks === this.clicks) return;
    this.clicks = clicks;
    if (clicks !== "all") {
      this.under = null;
      this.told = null;
    }
    this.schedule();
  }

  /** The portal says something over the page: the frames step back. */
  setSoft(on: boolean) {
    this.layer.classList.toggle("soft", on);
  }

  /** The change the other version's pointer is on. */
  setAimed(n: number | null) {
    if (n === this.told) return;
    this.told = n;
    this.schedule();
  }

  /** The number of the change under the person's pointer, with every one framed. */
  get aimed(): number | null {
    return this.under ? numberOf(this.under) : null;
  }

  /** The frames are on the page now. */
  get drawn(): boolean {
    return this.visible && !this.off;
  }

  /** The person's highlight switch: off — the layer is empty, on — what is set is drawn again, the focus's card too. */
  setOff(off: boolean) {
    if (off === this.off) return;
    this.off = off;
    this.schedule();
  }

  /** The portal draws this page at `k` (the split view, the lens): the overlay keeps its size on the person's screen. */
  setZoom(k: number) {
    const u = Number.isFinite(k) && k > 0 ? Math.min(MAX_U, 1 / k) : 1;
    if (u === this.u) return;
    this.u = u;
    this.layer.style.setProperty("--u", String(u));
    this.schedule();
  }

  /** The panel stands elsewhere now. */
  setPanel(at: PanelPlace) {
    if (at === this.panel) return;
    this.panel = at;
    this.schedule();
  }

  setFocus(f: Focus | null) {
    this.focus = f;
    this.lifted = false;
    this.schedule();
  }

  /**
   * The person's pointer moved (null — out of the page), over `el`: the number under it shows it can be pressed, and with every
   * change framed the one a click would open stands out.
   */
  point(x: number, y: number, el: Element | null): void;
  point(out: null): void;
  point(x: number | null, y = 0, el: Element | null = null) {
    this.hand = x === null ? null : { x, y };
    const pin = x === null ? null : this.pinUnder(x, y);
    const was = this.under;
    this.under =
      this.clicks !== "all" || x === null
        ? null
        : pin
          ? (this.marks.find((m) => m.mark.n === pin.n)?.mark ?? null)
          : this.markedAt(el);
    if ((pin?.node ?? null) !== this.over || this.under !== was) this.schedule();
  }

  /** The change whose number is at this point of the window; null — none is. */
  pinAt(x: number, y: number): { i: number | null; n: number } | null {
    const pin = this.pinUnder(x, y);
    return pin && { i: pin.i, n: pin.n };
  }

  /**
   * Where the number of `el` stands: left of its frame, else right of it — where neither something else of the page nor another
   * number is —, else on the frame's corner: the lower right one, at the page's edge the upper left. Not looked for (`look`), left.
   */
  private pinPlace(el: Element, r: DOMRect, look: boolean): { x: number; y: number } {
    const u = this.u;
    const edge = r.left < 28 * u;
    const y = r.top + r.height / 2 - 8 * u;
    const left = { x: r.left - 26 * u, y };
    if (!edge && (!look || this.freeAt(el, left))) return left;
    const right = { x: r.right + 10 * u, y };
    if (look && right.x + 18 * u < innerWidth && this.freeAt(el, right)) return right;
    if (edge) return { x: Math.max(2, r.left - 6 * u), y: r.top - 12 * u };
    return { x: r.right - 4 * u, y: r.bottom - 6 * u };
  }

  /** A number at this place covers no element but those `el` is in, and no other number. */
  private freeAt(el: Element, { x, y }: { x: number; y: number }): boolean {
    const u = this.u;
    if (this.pins.some((p) => Math.abs(p.x - x) < 16 * u && Math.abs(p.y - y) < 16 * u))
      return false;
    const at = document.elementsFromPoint(x + 8 * u, y + 8 * u).find((e) => e !== this.host);
    return !at || flatChain(el).includes(at);
  }

  private pinUnder(x: number, y: number) {
    const size = PIN * this.u;
    const under = this.pins.filter(
      (p) => x >= p.x && x <= p.x + size && y >= p.y && y <= p.y + size,
    );
    return under.at(-1) ?? null;
  }

  /** The innermost drawn mark the element is in; null — none, or nothing is drawn. */
  markedAt(el: Element | null): Mark | null {
    if (this.off || !this.visible) return null;
    for (let e = el; e; e = parentOf(e)) {
      const mark = this.markOf.get(e);
      if (mark) return mark;
    }
    return null;
  }

  /** The person acts in the page: a dimmed page is no page to work in. */
  lift() {
    if (this.lifted || !this.focus) return;
    this.lifted = true;
    this.schedule();
  }

  /** Called at each draw: whatever moves a frame moves what the portal stands at one (standing.ts). */
  onDraw: (() => void) | null = null;

  /**
   * A clean slate: draw now what is set, not at the next frame — the agent says `focused` after this, so
   * the crop that shows the page on that word never shows the marks of what the lens held before.
   */
  flush() {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.draw();
  }

  schedule() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  /** A node of the pool, cleared: only the class is set, the caller fills in the rest. */
  private node(cls: string): HTMLElement {
    const d = this.pool[this.taken] ?? document.createElement("div");
    this.pool[this.taken++] = d;
    d.className = cls;
    if (d.hasAttribute("style")) d.removeAttribute("style");
    if (d.firstChild) d.textContent = "";
    return d;
  }

  /** The layer shows `out`, in this order; a node already in its place is not touched. */
  private show(out: HTMLElement[]) {
    const layer = this.layer;
    out.forEach((n, i) => {
      if (layer.children[i] !== n) layer.insertBefore(n, layer.children[i] ?? null);
    });
    while (layer.children.length > out.length) layer.lastElementChild?.remove();
  }

  private draw() {
    this.attach();
    this.taken = 0;
    this.pins = [];
    this.over = null;
    this.onDraw?.();
    // The person's switch off: nothing of the layer, whatever is set — marks, notes, the focus's card (the clean view).
    if (this.off) return this.show([]);
    const out: HTMLElement[] = [];
    const vh = innerHeight;
    const u = this.u;
    const onScreen = (r: DOMRect) =>
      r.bottom > -40 && r.top < vh + 40 && (r.width > 0 || r.height > 0);
    const box = (r: DOMRect, cls: string, colour: string) => {
      const d = this.node(`m ${cls}`);
      d.style.setProperty("--c", colour);
      // A strong dot is still a dot («dot strong»): placed on the element it would cover a whole one.
      if (cls.split(" ")[0] === "dot") {
        d.style.left = `${r.right - 3 * u}px`;
        d.style.top = `${r.top - 3 * u}px`;
      } else place(d, r, 3 * u);
      out.push(d);
    };
    // Every change of the page is framed: none of them is the one the page is dimmed for.
    const f = this.clicks === "all" ? null : this.focused();
    const fr = f ? f.el.getBoundingClientRect() : null;
    const spot =
      f?.decor.kind === "entry" && f.decor.spotlight && fr ? this.spotOf(f.el, fr) : null;
    const dim = f?.decor.kind === "entry" && f.decor.dim;
    if ((spot || dim) && !this.lifted) out.push(this.veil(spot ?? []));
    if (this.visible) {
      const ghosts: Array<{ mark: Mark; r: DOMRect; ar: DOMRect }> = [];
      let name: { r: DOMRect; words: string } | null = null;
      // A frame round what something else covers is a frame round that something.
      const look = this.marks.length <= COVER_MAX;
      const aimed = this.aimed ?? this.told;
      for (const { el, mark: m, at } of this.marks) {
        if (!el.isConnected) continue;
        const pointed = m === this.under || (aimed !== null && numberOf(m) === aimed);
        const mark: Mark = pointed ? { ...m, strong: true, lit: true } : m;
        const r = el.getBoundingClientRect();
        if (m === this.under && m.name) name = { r, words: m.name };
        if (look && onScreen(r) && covered(el, r)) continue;
        // A ghost stands where the element stood in the other version, from its anchor's live box.
        if (mark.style === "ghost") {
          if (mark.ghost && at?.isConnected)
            ghosts.push({ mark, r, ar: at.getBoundingClientRect() });
          continue;
        }
        if (!onScreen(r)) continue;
        // A value of a data root — the data colour.
        const colour = markColour(mark);
        const dim = mark.faint ? " faint" : "";
        // A value base says differently on another open: only a dashed frame, no number, no item.
        if (mark.data === "noise") {
          box(r, lookOf("dataecho", mark), colour);
          continue;
        }
        // The echo of a data root: a dashed outline and «↳N» to its
        // left, N the number of its root. One the person objected to: a remark's
        // contour — by shape, not colour; no callout, the person says it in the composer.
        if (mark.data === "echo") {
          if (mark.objection) {
            box(r, lookOf("objected", mark), colour);
          } else {
            box(r, lookOf("dataecho", mark), colour);
            if (mark.effectOf !== undefined) {
              const f = this.effectOf(mark.effectOf, r, colour);
              if (mark.faint) f.classList.add("faint");
              out.push(f);
            }
          }
          continue;
        }
        if (mark.style !== "bare")
          box(
            r,
            `${lookOf(mark.style, mark)}${mark.round && mark.verdict === "accepted" ? " rdash" : ""}`,
            colour,
          );
        // Flush with the page's edge, the number may be on its top-left corner (`pinPlace`).
        const room = r.left >= 28 * u;
        if (mark.round) {
          const t = this.node(`rtag${dim}`);
          t.style.setProperty("--c", colour);
          t.textContent = ROUND_WORDS.pageTag[mark.round];
          // A number on the corner: the tag starts past it, not under it.
          const pinned = mark.n !== undefined && !room;
          t.style.left = `${pinned ? r.left + 14 * u : r.left}px`;
          t.style.top = `${Math.max(0, r.top - 17 * u)}px`;
          out.push(t);
        }
        if (mark.n !== undefined) {
          const p = this.node(`${mark.verdict === "accepted" ? "pin accepted" : "pin"}${dim}`);
          p.style.setProperty("--c", colour);
          p.textContent = String(mark.n);
          const { x, y } = this.pinPlace(el, r, look);
          p.style.left = `${x}px`;
          p.style.top = `${y}px`;
          this.pins.push({ i: mark.i, n: mark.n, x, y, node: p });
        }
        if (mark.verdict === "remark" || (mark.verdict === "accepted" && mark.n === undefined)) {
          const b = this.node(`badge ${mark.verdict}${dim}`);
          b.textContent = mark.verdict === "accepted" ? "✓" : mark.question ? "?" : "✎";
          // Beside the corner, never over the element: a badge on the corner covered the last
          // digit of a short value. No room on the right (the page's edge) — above the corner.
          const room = r.right + (3 + BADGE) * u <= innerWidth;
          b.style.left = `${room ? r.right + 3 * u : Math.max(0, innerWidth - BADGE * u)}px`;
          b.style.top = `${room ? r.top - 9 * u : Math.max(0, r.top - (BADGE + 3) * u)}px`;
          out.push(b);
        }
      }
      for (const g of ghosts) out.push(...this.ghostOf(g.mark, g.r, g.ar));
      for (const { after, before, seam } of this.seams) {
        const ref = after ?? before;
        if (!ref?.isConnected) continue;
        const r = ref.getBoundingClientRect();
        const y = after ? r.bottom + 4 * u : r.top - 6 * u;
        if (y < -20 || y > vh + 20) continue;
        const d = this.node(seam.gap ? "seam gap" : "seam");
        d.style.setProperty("--c", toneOf(seam.kind));
        d.style.left = `${r.left - 4 * u}px`;
        d.style.width = `${r.width + 8 * u}px`;
        d.style.top = `${y}px`;
        if (seam.label) {
          const label = document.createElement("span");
          label.textContent = seam.label;
          d.append(label);
        }
        out.push(d);
        if (!seam.gap) continue;
        const { n } = seam.gap;
        const p = this.node("pin");
        p.style.setProperty("--c", toneOf(seam.kind));
        p.textContent = String(n);
        const [px, py] = [r.left + r.width / 2 - 8 * u, y - 7 * u];
        p.style.left = `${px}px`;
        p.style.top = `${py}px`;
        this.pins.push({ i: null, n, x: px, y: py, node: p });
      }
      // Over every frame: a number a neighbour's frame crosses cannot be read.
      out.push(...this.pins.map((p) => p.node));
      if (name) {
        const d = this.node("name");
        d.textContent = name.words;
        d.style.left = `${Math.max(2, Math.min(name.r.left, innerWidth - 322 * u))}px`;
        // Over the frame; with no room there — under it.
        const over = name.r.top - 32 * u;
        d.style.top = `${over >= 2 ? over : name.r.bottom + 8 * u}px`;
        out.push(d);
      }
    }
    if (this.visible && this.note) {
      const n = this.node("note");
      if (n.textContent !== this.note) n.textContent = this.note;
      out.push(n);
    }
    if (f && fr) out.push(...this.decorFor(f, fr, spot));
    this.over = this.hand ? (this.pinUnder(this.hand.x, this.hand.y)?.node ?? null) : null;
    this.over?.classList.add("over");
    this.show(out);
    // Its size is its words': known only once it is in the layer.
    const callout = out.find((n) => n.classList.contains("callout"));
    if (callout && fr) fitCallout(callout, fr, u, callout.matches(".brief, .short"));
  }

  /**
   * The focus, on the element it is of now: the page may have drawn that element anew (a list that keeps its item, a
   * component mounted again) — the marks know the new one, and the item stays found.
   */
  private focused(): Focus | null {
    const f = this.focus;
    if (!f || f.el.isConnected) return f;
    const now =
      f.decor.kind === "entry" ? this.marks.find((m) => m.mark.lit && m.el.isConnected) : null;
    return now ? { ...f, el: now.el } : null;
  }

  /** What stands out of the page: the focused element, then the elements that repeat it — each once, no part of another. */
  private spotOf(el: Element, r: DOMRect): DOMRect[] {
    const out = [r];
    for (const { el: other, mark } of this.marks) {
      if (!mark.lit || other === el || !other.isConnected || out.length > ALIKE_MAX) continue;
      if (el.contains(other) || other.contains(el)) continue;
      const q = other.getBoundingClientRect();
      if (q.width < 1 || q.height < 1 || q.bottom < 0 || q.top > innerHeight) continue;
      if (out.some((o) => holds(o, q)) || covered(other, q)) continue;
      out.push(q);
    }
    return out;
  }

  /** The page dimmed but for these boxes. */
  private veil(boxes: readonly DOMRect[]): HTMLElement {
    const NS = "http://www.w3.org/2000/svg";
    const host = this.node("dims");
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "veil");
    const [w, h, pad] = [innerWidth, innerHeight, SPOT_PAD * this.u];
    const holes = boxes.map((b) => {
      const [l, t, r, m] = [b.left - pad, b.top - pad, b.right + pad, b.bottom + pad];
      return `M${l} ${t}V${m}H${r}V${t}Z`;
    });
    const mask = document.createElementNS(NS, "mask");
    mask.setAttribute("id", "holes");
    mask.setAttribute("maskUnits", "userSpaceOnUse");
    const path = (d: string, fill: string) => {
      const p = document.createElementNS(NS, "path");
      p.setAttribute("d", d);
      p.setAttribute("fill", fill);
      return p;
    };
    const page = `M0 0H${w}V${h}H0Z`;
    mask.append(path(page, "#fff"), path(holes.join(""), "#000"));
    const dark = document.createElementNS(NS, "path");
    dark.setAttribute("d", page);
    dark.setAttribute("mask", "url(#holes)");
    svg.append(mask, dark);
    host.append(svg);
    return host;
  }

  /**
   * The ghost of a mark — a dashed frame where the element stood in the other version (its box from
   * the anchor's live box `ar`) and an arrow from it to where the element is now (`r`) when it moved.
   * No words by it — what moved, the card and the lens's rows say.
   */
  private ghostOf(mark: Mark, r: DOMRect, ar: DOMRect): HTMLElement[] {
    const g = mark.ghost;
    if (!g) return [];
    const colour = markColour(mark);
    const left = ar.left + g.box.x;
    const top = ar.top + g.box.y;
    if (top + g.box.h < -40 || top > innerHeight + 40) return [];
    const frame = this.node(`m ghost${mark.faint ? " faint" : ""}`);
    frame.style.setProperty("--c", colour);
    frame.style.left = `${left}px`;
    frame.style.top = `${top}px`;
    frame.style.width = `${Math.max(2, g.box.w)}px`;
    frame.style.height = `${Math.max(2, g.box.h)}px`;
    const out = [frame];
    const [x0, y0] = [left + g.box.w / 2, top + g.box.h / 2];
    const [x1, y1] = [r.left + r.width / 2, r.top + r.height / 2];
    const length = Math.hypot(x1 - x0, y1 - y0);
    if (length >= 4 && !g.still) {
      const a = this.node("garrow");
      a.style.setProperty("--c", colour);
      a.style.left = `${x0}px`;
      a.style.top = `${y0}px`;
      a.style.width = `${length}px`;
      a.style.transform = `rotate(${Math.atan2(y1 - y0, x1 - x0)}rad)`;
      out.push(a);
    }
    // Dimensioned only where the element itself moved or changed its size: a reworked card's part or an
    // element moved elsewhere has its ghost and arrow, no lines across the page.
    if (!mark.faint && (mark.kind === "shifted" || mark.kind === "resized"))
      out.push(...this.dimsOf(colour, { left, top }, r));
    return out;
  }

  /**
   * Drafting callouts of a moved element's place, as a drawing dimensions it (GOST 2.307: on the canvas, at
   * the selected item): an extension line from where its edge stood (dashed, the ghost's) and from where it is (solid), a dimension
   * line between them; too small for its arrows between the lines — the arrows outside and the number on a leader's shelf.
   * Its shift by its top-left corner, in the page's px: up / down beside it, left / right under it. Nothing for less than 1 px.
   */
  private dimsOf(colour: string, was: { left: number; top: number }, r: DOMRect): HTMLElement[] {
    const u = this.u;
    const dy = r.top - was.top;
    const dx = r.left - was.left;
    if (Math.abs(dy) < 1 && Math.abs(dx) < 1) return [];
    const host = this.node("dims");
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("width", String(innerWidth));
    svg.setAttribute("height", String(innerHeight));
    const ink = `oklch(${colour})`;
    const line = (x1: number, y1: number, x2: number, y2: number, dashed = false) => {
      for (const [stroke, width] of [
        ["#fff", 3.5 * u],
        [ink, 1.2 * u],
      ] as const) {
        const l = document.createElementNS(NS, "line");
        for (const [k, v] of Object.entries({ x1, y1, x2, y2 })) l.setAttribute(k, String(v));
        l.setAttribute("stroke", stroke);
        l.setAttribute("stroke-width", String(width));
        if (dashed && stroke !== "#fff") l.setAttribute("stroke-dasharray", `${3 * u} ${2 * u}`);
        svg.append(l);
      }
    };
    // An arrowhead with its tip at (x, y), pointing along (ux, uy).
    const head = (x: number, y: number, ux: number, uy: number) => {
      const [len, half] = [7 * u, 3 * u];
      const pts = [
        [x, y],
        [x - ux * len - uy * half, y - uy * len + ux * half],
        [x - ux * len + uy * half, y - uy * len - ux * half],
      ];
      const p = document.createElementNS(NS, "polygon");
      p.setAttribute("points", pts.map((q) => q.join(",")).join(" "));
      p.setAttribute("fill", ink);
      p.setAttribute("stroke", "#fff");
      p.setAttribute("stroke-width", String(0.8 * u));
      svg.append(p);
    };
    const label = (x: number, y: number, text: string, anchor: "start" | "middle" | "end") => {
      const t = document.createElementNS(NS, "text");
      t.setAttribute("x", String(x));
      t.setAttribute("y", String(y));
      t.setAttribute("text-anchor", anchor);
      t.setAttribute("font-family", "-apple-system, system-ui, sans-serif");
      t.setAttribute("font-size", String(12 * u));
      t.setAttribute("font-weight", "600");
      t.setAttribute("fill", ink);
      t.setAttribute("stroke", "#fff");
      t.setAttribute("stroke-width", String(3 * u));
      t.setAttribute("paint-order", "stroke");
      t.textContent = text;
      svg.append(t);
    };
    const px = (d: number) => `${Math.round(Math.abs(d))} px`;
    const [OFF, TAIL, ROOM] = [24 * u, 18 * u, 24 * u];
    if (Math.abs(dy) >= 1) {
      // Beside it, on the side with room: the extension lines from both tops, the dimension line across them.
      const [L, R] = [Math.min(was.left, r.left), Math.max(was.left, r.left) + r.width];
      const s = L >= 72 * u ? -1 : 1;
      const x0 = s < 0 ? L - 3 * u : R + 3 * u;
      const xd = s < 0 ? L - OFF : R + OFF;
      line(x0, was.top, xd + s * 6 * u, was.top, true);
      line(x0, r.top, xd + s * 6 * u, r.top);
      const [ya, yb] = [Math.min(was.top, r.top), Math.max(was.top, r.top)];
      const word = `${dy < 0 ? "↑" : "↓"} ${px(dy)}`;
      if (yb - ya < ROOM) {
        line(xd, ya - TAIL, xd, ya);
        head(xd, ya, 0, 1);
        line(xd, yb + TAIL, xd, yb);
        head(xd, yb, 0, -1);
        const [xs, ys] = [xd + s * 10 * u, ya - TAIL - 10 * u];
        line(xd, ya - TAIL, xs, ys);
        line(xs, ys, xs + s * 52 * u, ys);
        label(xs + s * 2 * u, ys - 4 * u, word, s < 0 ? "end" : "start");
      } else {
        line(xd, ya, xd, yb);
        head(xd, ya, 0, -1);
        head(xd, yb, 0, 1);
        label(xd + s * 6 * u, (ya + yb) / 2 + 4 * u, word, s < 0 ? "end" : "start");
      }
    }
    if (Math.abs(dx) >= 1) {
      // Under it: the extension lines from both left edges, the dimension line across them.
      const B = Math.max(was.top, r.top) + r.height;
      const y0 = B + 3 * u;
      const yd = B + OFF;
      line(was.left, y0, was.left, yd + 6 * u, true);
      line(r.left, y0, r.left, yd + 6 * u);
      const [xa, xb] = [Math.min(was.left, r.left), Math.max(was.left, r.left)];
      const word = `${dx < 0 ? "←" : "→"} ${px(dx)}`;
      if (xb - xa < ROOM) {
        line(xa - TAIL, yd, xa, yd);
        head(xa, yd, 1, 0);
        line(xb + TAIL, yd, xb, yd);
        head(xb, yd, -1, 0);
        line(xb + TAIL, yd, xb + TAIL + 48 * u, yd);
        label(xb + TAIL + 2 * u, yd - 4 * u, word, "start");
      } else {
        line(xa, yd, xb, yd);
        head(xa, yd, -1, 0);
        head(xb, yd, 1, 0);
        label((xa + xb) / 2, yd - 4 * u, word, "middle");
      }
    }
    host.append(svg);
    return [host];
  }

  /**
   * An echo's «↳N»: left of the element, like the root's number; one flush with the page's edge
   * gets it on its top-left corner. Not a `.pin`: chapter 17 counts the numbered pins.
   */
  private effectOf(n: number, r: DOMRect, colour: string): HTMLElement {
    const u = this.u;
    const room = r.left >= 32 * u;
    const f = this.node(room ? "effectof" : "effectof edge");
    f.style.setProperty("--c", colour);
    f.textContent = `↳${n}`;
    f.style.left = `${room ? r.left - 5 * u : Math.max(2, r.left - 6 * u)}px`;
    f.style.top = `${room ? r.top + r.height / 2 : r.top - 18 * u}px`;
    return f;
  }

  /** What the focused element is drawn with: a task's frame, pin and card, or an entry's spotlight and callout. */
  private decorFor(
    { el, decor: d }: Focus,
    r: DOMRect,
    spot: readonly DOMRect[] | null,
  ): HTMLElement[] {
    if (d.kind === "task") return taskMarks(d.task, r, this.u);
    const out: HTMLElement[] = [];
    const own = this.marks.find((m) => m.el === el)?.mark;
    const dash = (d.card?.kind ?? own?.kind) === "removed" ? " dash" : "";
    for (const [k, box] of (d.bare ? [] : (spot ?? [])).entries()) {
      const s = this.node(`spot${k ? " alike" : ""}${dash}`);
      s.style.setProperty("--c", own ? markColour(own) : NEUTRAL);
      place(s, box, SPOT_PAD * this.u);
      out.push(s);
    }
    if (d.callout || d.decide) out.push(this.callout(d, own, covered(el, r)));
    return out;
  }

  /** Under the focused element: what changed and, for an item one decides, where to decide it. */
  private callout(f: EntryDecor, mark: Mark | undefined, under: boolean): HTMLElement {
    const c = document.createElement("div");
    c.className = f.decide ? "callout card" : "callout";
    if (f.card && f.decide) {
      const look = KIND_LOOK[f.card.kind];
      const hd = document.createElement("div");
      hd.className = "hd";
      const g = document.createElement("span");
      g.className = "kind";
      g.style.setProperty("--c", toneOf(f.card.kind));
      g.textContent = look.glyph;
      hd.append(g, look.word);
      // The item's own number in the list (the card's, not the drawn element's mark: a removed item stands at its
      // neighbour, which has a number of its own); an item without one (under a data root) has no place to count
      // from: «of N» alone would say nothing.
      if (f.card.n) {
        const n = document.createElement("b");
        n.textContent = `${f.card.n} of ${f.card.of}`;
        hd.append(" · ", n);
      }
      if (f.card.more) hd.append(` · ${f.card.more} more`);
      const st = calloutWord(mark?.verdict, mark?.question, mark?.agent);
      if (st) {
        const chip = document.createElement("span");
        chip.className = "st";
        chip.textContent = st;
        hd.append(chip);
      }
      if (under) {
        const why = document.createElement("span");
        why.className = "st";
        why.textContent = UNDER_WINDOW;
        hd.append(why);
      }
      c.append(hd);
    }
    // The panel's line under the site names the item and has its buttons: the callout only says which place it is.
    if (this.panel === "bar" && f.card && f.decide) {
      c.classList.add("brief");
      c.style.maxWidth = `${(innerWidth - 2 * EDGE) / this.u}px`;
      c.style.left = "0";
      c.style.top = "0";
      return c;
    }
    const text = document.createElement("div");
    text.className = f.card && f.decide ? "tx vv" : "tx";
    // Only the element's name: the element is right here, ringed, and the card in the panel names it. The callout keeps to
    // one line — a card under the element was what the eye went to first (10 of 10 on a wide screen, 2026-12-10).
    const short = !!f.card && f.decide && !f.lines && !/ → /.test(f.callout ?? "");
    if (short) c.classList.add("short");
    // At the first arrow only: the words after it may hold one of their own («… raise / fold. → «Me» — …»).
    const words = f.callout ?? "";
    const arrow = words.indexOf(" → ");
    const [before, after] = arrow < 0 ? [words] : [words.slice(0, arrow), words.slice(arrow + 3)];
    // A reworked element's lines, one per row, as its card says them — no «before → after» of a text.
    if (f.lines && f.callout)
      for (const line of f.callout.split("\n")) {
        const l = document.createElement("div");
        l.className = "ln";
        l.textContent = line;
        text.append(l);
      }
    else if (after !== undefined) {
      text.append(diffNode(before ?? "", after));
    } else text.textContent = f.callout ?? "";
    if (!short) c.append(text);
    // No buttons on the page —
    // a decision is the person's in the panel; the line points there.
    if (f.decide) {
      const go = document.createElement("div");
      go.className = "go";
      go.textContent = DECIDE_IN_PANEL[this.panel];
      c.append(go);
    }
    // Its widest, in its own px (the scale multiplies them): CALLOUT_W, or the window less EDGE a side. Where it stands is
    // measured once it is drawn (`fitCallout`).
    const room = (innerWidth - 2 * EDGE) / this.u;
    c.style.maxWidth = `${Math.min(CALLOUT_W, room)}px`;
    if (f.decide && !short) c.style.minWidth = `${Math.min(220, room)}px`;
    c.style.left = "0";
    c.style.top = "0";
    return c;
  }
}

/** The spotlight's ring when the focused element has no mark of its own: near-black. */
const NEUTRAL = "0.2 0 0";
/** What the spotlight's ring keeps from its element. */
const SPOT_PAD = 4;
/** The most elements ringed as repeating the selected one. */
const ALIKE_MAX = 60;
/** With more marks than this on a page what covers each is not looked at: every frame drawn costs five looks. */
const COVER_MAX = 80;

/** The change the mark is of: its own number, or that of the element it repeats. */
const numberOf = (m: Mark): number | null => m.n ?? m.of ?? null;

const holds = (a: DOMRect, b: DOMRect): boolean =>
  b.left >= a.left - 1 && b.right <= a.right + 1 && b.top >= a.top - 1 && b.bottom <= a.bottom + 1;

/** The callout's widest, in its own px: a longer description wraps. */
const CALLOUT_W = 380;
/** What the callout keeps between itself and the window's edges, on the person's screen. */
const EDGE = 8;

/**
 * The drawn callout of the element at `r`, measured: centred under it — over it where the window ends below — and
 * EDGE inside the window (`above` — over it wherever it fits: what is under it stays seen). Room on neither side: the side with more, its words scroll.
 */
function fitCallout(c: HTMLElement, r: DOMRect, u: number, above = false) {
  const gap = (above ? 12 : 8) * u;
  const below = innerHeight - EDGE - (r.bottom + gap);
  const overhead = r.top - gap - EDGE;
  let box = c.getBoundingClientRect();
  const fits = box.height <= overhead;
  const up = (above && fits) || (box.height > below && (fits || overhead > below));
  const room = up ? overhead : below;
  // Too little room by the element for even the head and the buttons: the window's height, over the element.
  const over = box.height > room && room < 90 * u;
  if (box.height > room) {
    c.style.maxHeight = `${(over ? innerHeight - 2 * EDGE : room) / u}px`;
    box = c.getBoundingClientRect();
  }
  const x = r.left + r.width / 2 - box.width / 2;
  c.style.left = `${Math.max(EDGE, Math.min(x, innerWidth - EDGE - box.width))}px`;
  const y = over ? innerHeight - EDGE - box.height : up ? r.top - gap - box.height : r.bottom + gap;
  c.style.top = `${Math.max(EDGE, y)}px`;
}

/** Puts `el` over `r`, `pad` px larger on every side. */
function place(el: HTMLElement, r: DOMRect, pad = 0) {
  el.style.left = `${r.left - pad}px`;
  el.style.top = `${r.top - pad}px`;
  el.style.width = `${r.width + pad * 2}px`;
  el.style.height = `${r.height + pad * 2}px`;
}

/** «<s>before</s> → after». */
function diffNode(before: string, after: string): DocumentFragment {
  const s = document.createElement("s");
  s.textContent = before;
  const frag = document.createDocumentFragment();
  frag.append(s, ` → ${after}`);
  return frag;
}

/**
 * A selected task's element — a
 * dashed frame in neutral ink (a request of the person, not a change: no kind's colour) and a dark label above it,
 * «✎ Task 3 · <source>». No card: the task's words and what changed are in its card of the panel. Tasks that are
 * not selected are not drawn.
 */
function taskMarks(t: TaskCard, r: DOMRect, u: number): HTMLElement[] {
  const frame = document.createElement("div");
  frame.className = "tframe";
  place(frame, r);
  const label = document.createElement("div");
  label.className = "tlabel";
  label.textContent = TASK_WORD.card(t.n, t.tool);
  label.style.left = `${Math.max(2, r.left - 3 * u)}px`;
  label.style.top = `${Math.max(2, r.top - (TLABEL + 7) * u)}px`;
  return [frame, label];
}
