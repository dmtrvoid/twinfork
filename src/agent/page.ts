// The page as the agent knows it: the current capture of the DOM — snapshot, its seq, the
// elements behind the nodes — and everything that keeps it true. Every other part of the agent
// (highlight, ghost cursor, step recording and performing) reads the page through here.
//
// - The portal knows one snapshot at a time: the published one. Highlight, ghost cursor and
//   focus address its nodes by index, so they read the published capture (`seq`, `refs`,
//   `nodeOf` …). A capture whose content hash equals the published one keeps its seq (nothing
//   changed for the diff) but takes the fresh element refs; only new content gets a new seq
//   and is sent.
// - Recording and performing a step need the page as it is right now, which may be ahead of what
//   the portal has (a dialog opened 100 ms ago): `fresh()` is the newest capture, reused while
//   the DOM stays unchanged. It is never sent; the debounced `capture` after the DOM change
//   publishes it. When it still equals the published content it simply is the published one.
// - The mutation clock: when the DOM last changed, ignoring our overlay and the toggling of our
//   own service classes. Typing and toggling change a field's state without a mutation: input
//   and change events move the clock too. Open shadow roots the capture walked are watched. A search
//   for a step's target waits for the clock's next move (`nextChange`), not a fixed beat.
// - The clock of changes the comparison sees (`lastChange`): the same, but a ticking text — a clock,
//   «Updated 5 seconds ago», the same once its time is masked (normalize.ts) — does not move it. An
//   inspection reads it: a click whose window saw only the clock tick changed nothing.
// - Settling: the first snapshot waits for the page to go quiet; later ones are debounced, but
//   never longer than RESNAP_MAX_MS after the first change (a ticking page is never quiet).
// - Drawn: a quiet DOM is not a drawn page — an app waiting for its data is quiet too.
//   Until the document has been quiet in its DOM and its network both, its snapshots say
//   `loading` (the portal's list waits for it); once it has, one more goes, even unchanged.
//   The same after the app goes to another route without a new document (`navigated`).
// - Unanswered: a drawn page may still wait for its data — the API
//   does not answer, and the wait for a drawn page gave up. A snapshot taken while a request of the
//   page has no answer says `unanswered` (the portal's list waits for it); once every request is
//   answered, one more goes after the page had its moment to redraw (`answered`), even unchanged.
import { AnchorIndex } from "../compare/anchor.js";
import { sameDrawings, sameSpots, sameTimes } from "../compare/compared.js";
import type { LoginState, Snapshot } from "../compare/protocol.js";
import { wordsAt } from "../text/moments.js";
import {
  DRAWN_MAX_MS,
  PAGE_LOAD_MAX_MS,
  PAGE_QUIET_MS,
  PAGE_SETTLE_MAX_MS,
  RESNAP_DEBOUNCE_MS,
  RESNAP_MAX_MS,
  RESNAP_STALE_MS,
} from "../text/rules.js";
import type { Side } from "../types.js";
import { type Captured, capture, OVERLAY_ID } from "./capture.js";
import { here, parentOf, sleep } from "./dom.js";
import { onlyServiceChanged } from "./service-class.js";

/**
 * What the observer watches: the page's tree and every attribute — the snapshot compares them all (capture.ts). One the
 * snapshot leaves out costs a capture whose fingerprint is the same, and that goes nowhere.
 */
const OBSERVE: MutationObserverInit = {
  subtree: true,
  childList: true,
  characterData: true,
  // A text's old value: whether its change is only a tick (`onlyTicks`).
  characterDataOldValue: true,
  attributes: true,
  attributeOldValue: true,
};

export interface PageHost {
  side: Side;
  /** HTTP status of this document as the proxy saw it. */
  status: number;
  login(): LoginState;
  /** A request of the page has no answer yet (absent — never). */
  unanswered?(): boolean;
  /** A capture with new content (a new seq): send it to the portal. */
  publish(snapshot: Snapshot): void;
  /** The published capture was replaced (new content or fresh refs): marks and focus follow. */
  captured?(): void;
  /** The DOM really changed (not our overlay, not our service classes). */
  mutated?(): void;
  /**
   * A CSS transition or animation of the page began: its look changes with no DOM change (a `:hover` colour, a service
   * class). Its end brings a capture (`ended`) — before the pointer has settled, when the hover drew it.
   */
  restyled?(): void;
}

/** One capture of the page and the lookups between its elements and nodes. */
export class Capture {
  private pos: Map<Element, number> | null = null;
  private anchorIndex: AnchorIndex | null = null;

  constructor(
    private captured: Captured,
    /** performance.now() when it was taken. */
    readonly at: number,
    /** Taken in the middle of a change — of the DOM, or of an animation: another one after it may differ by a few px only. */
    readonly hasty: boolean,
  ) {}

  get snapshot(): Snapshot {
    return this.captured.snapshot;
  }
  get seq(): number {
    return this.captured.snapshot.seq;
  }
  /** Content hash: equal hashes are the same page for the diff. */
  get hash(): string {
    return this.captured.hash;
  }
  /**
   * What an earlier capture says: the same content, and its times as they were or ticked on. Of a hasty one — every spot to
   * the px too: the fingerprint's steps are coarse, and the last px of a way would stay a difference of the versions.
   */
  says(p: Capture): boolean {
    const [a, b] = [this.snapshot.viewport, p.snapshot.viewport];
    return (
      this.hash === p.hash &&
      // Another window size is news even with the same page: the portal compares only snapshots of one size.
      a?.w === b?.w &&
      a?.h === b?.h &&
      sameTimes(p.snapshot.nodes, this.snapshot.nodes, Math.abs(this.at - p.at)) &&
      sameDrawings(p.snapshot.nodes, this.snapshot.nodes) &&
      (!p.hasty || sameSpots(p.snapshot.nodes, this.snapshot.nodes))
    );
  }
  /** This capture under another seq (itself if it already has it). */
  withSeq(seq: number): Capture {
    if (seq === this.seq) return this;
    const { snapshot } = this.captured;
    return new Capture({ ...this.captured, snapshot: { ...snapshot, seq } }, this.at, this.hasty);
  }
  /** Elements by node index. */
  get refs(): readonly Element[] {
    return this.captured.refs;
  }
  /** Anchors of the nodes (built on first use). */
  get anchors(): AnchorIndex {
    this.anchorIndex ??= new AnchorIndex(this.captured.snapshot.nodes);
    return this.anchorIndex;
  }

  private get positions(): Map<Element, number> {
    this.pos ??= new Map(this.captured.refs.map((el, i) => [el, i]));
    return this.pos;
  }

  /** The node of exactly this element, if the capture has it. */
  indexOf(el: Element): number | undefined {
    return this.positions.get(el);
  }

  /** The node of this element or of its nearest ancestor the capture knows. */
  nodeOf(el: Element | null): number | undefined {
    for (let x = el; x; x = parentOf(x)) {
      const i = this.positions.get(x);
      if (i !== undefined) return i;
    }
    return undefined;
  }

  /** Like nodeOf, but prefers the nearest node worth a list item; falls back to the nearest. */
  meaningfulNodeOf(el: Element | null): number | undefined {
    const nodes = this.captured.snapshot.nodes;
    let nearest: number | undefined;
    for (let x = el; x; x = parentOf(x)) {
      const i = this.positions.get(x);
      if (i === undefined) continue;
      nearest ??= i;
      if (nodes[i]?.meaningful) return i;
    }
    return nearest;
  }
}

/** Our own overlay, wherever in it the change happened. */
const ours = (n: Node): boolean =>
  n instanceof Element && (n.id === OVERLAY_ID || !!n.closest(`#${OVERLAY_ID}`));

/** Toggling the agent's service classes (forced :hover in split view) is not a change. */
const serviceOnly = (r: MutationRecord): boolean =>
  r.type === "attributes" &&
  r.attributeName === "class" &&
  r.target instanceof Element &&
  onlyServiceChanged(r.oldValue, r.target.getAttribute("class"));

/**
 * A ticking text (a clock, «Updated 5 seconds ago»): every record a new value of a text node, and the text of each
 * one's parent, time masked, the same before as after. React changes the number of «Updated {n} seconds ago» alone,
 * a node of its own: the parent's whole text is what the mask reads.
 */
function onlyTicks(records: readonly MutationRecord[]): boolean {
  const was = new Map<Node, string>();
  for (const r of records) {
    if (r.type !== "characterData" || r.oldValue === null) return false;
    if (!was.has(r.target)) was.set(r.target, r.oldValue);
  }
  for (const parent of new Set([...was.keys()].map((n) => n.parentNode))) {
    if (!parent) return false;
    const before = [...parent.childNodes].map((n) => was.get(n) ?? n.textContent ?? "").join("");
    // A date that changed is no tick. The words are read without a clock: only their marks are compared.
    if (wordsAt(before, 0).text !== wordsAt(parent.textContent ?? "", 0).text) return false;
  }
  return true;
}

export class Page {
  /** performance.now() of the last DOM change that counts. */
  lastMutation = performance.now();
  /** performance.now() of the last change the comparison sees: as `lastMutation`, but a tick is none. */
  lastChange = performance.now();
  /** What the portal has. */
  private published: Capture | null = null;
  /** The newest capture: the published one, or ahead of it after a `fresh()` that saw changes. */
  private latest: Capture | null = null;
  private timer = 0;
  /** This document has been quiet, DOM and network both (`drawn()`): snapshots stop saying `loading`. */
  private drawnYet = false;
  /** This document has been drawn once (`drawnYet`, which a move to another route takes back). */
  private begun = false;
  /** `lastChange` when Twinfork moved the address (`sentAway`). */
  private sentBy: number | null = null;
  /** When the real load of the address this page was moved to began (`leave`). */
  private leftAt: number | null = null;
  /** The published snapshot said `unanswered`. */
  private unansweredSent = false;
  /** The network's quiet, as the first `drawn()` was given it: a route change waits for it too. */
  private networkIdle: (() => boolean) | null = null;
  /** Each wait for the page to be drawn; a newer one (another route) ends an older one. */
  private drawing = 0;
  /** performance.now() of the first change no capture has taken yet. */
  private dirtySince: number | null = null;

  /** The end of what a capture caught in motion is waited for. */
  private motion = false;

  /** Who waits for the next change that counts (`nextChange`). */
  private wakes = new Set<() => void>();

  private observer: MutationObserver;
  /** Open shadow roots already watched. */
  private watched = new WeakSet<ShadowRoot>();

  constructor(private host: PageHost) {
    this.observer = new MutationObserver((records) => this.noted(records));
    this.observer.observe(document.documentElement, OBSERVE);
    // A typed value or a toggled box is a new state without a DOM mutation.
    const typed = (e: Event) => {
      if (!(e.target instanceof Element) || !ours(e.target)) this.changed();
    };
    addEventListener("input", typed, { capture: true, passive: true });
    addEventListener("change", typed, { capture: true, passive: true });
    // The end of a CSS transition or animation changes no DOM, and one longer than the pause was taken
    // halfway — the geometry stayed the middle's. Its end is a reason to look again: the cached capture is old, another
    // goes after the usual pause. Not a change of the page's clocks (`lastChange`, `nextChange`): a hover's transition
    // ending after a click is not the click's doing.
    const ended = (e: Event) => {
      if (e.target instanceof Element && ours(e.target)) return;
      this.lastMutation = performance.now();
      this.schedule();
    };
    addEventListener("transitionend", ended, { capture: true, passive: true });
    // Its start is the moment the look changed: what caused it is told by that moment, as a DOM change's is.
    const began = (e: Event) => {
      if (!(e.target instanceof Element && ours(e.target))) this.host.restyled?.();
    };
    addEventListener("transitionrun", began, { capture: true, passive: true });
    addEventListener("animationstart", began, { capture: true, passive: true });
    // The window resized (the portal's frames grew or shrank): no DOM changes, yet whatever is laid out by its size moved —
    // taken again, so both versions are compared at the size they now have (Screen.compare).
    addEventListener(
      "resize",
      () => {
        this.lastMutation = performance.now();
        this.schedule();
      },
      { passive: true },
    );
    addEventListener("animationend", ended, { capture: true, passive: true });
  }

  /**
   * The focus the repeat last gave an element here (the leader's focus, `Repeat.focus`): when, and the page's hash before
   * it. A click goes over after the focus it moved in the leader, and a page that acts on focus (a tab chosen on focus, as
   * Radix's) has done the click's work by the time the click comes — the click owns what that focus set off
   * (`Performer`, Linkwarden's «Edit» tab, 2026-12-13).
   */
  focusRepeated: { el: Element; at: number; hash: string } | null = null;

  noteFocusRepeat(to: Element) {
    this.focusRepeated = { el: to, at: performance.now(), hash: this.fresh().hash };
  }

  /** The last answer of `contentChangedSince`, kept while `lastChange` stays where it was. */
  private contentSeen: { at: number; content: string; changed: boolean } | null = null;

  /**
   * What the comparison sees of the page moved since `t` (performance.now) and is not `content` (a capture's hash taken
   * then): a click «did something» — markup redrawn the same is no change. The one rule of the person's
   * version (ActionWindow) and the repeat (Performer); the capture is taken only when the markup moved since the last ask.
   */
  contentChangedSince(t: number, content: string): boolean {
    if (this.lastChange < t) return false;
    const seen = this.contentSeen;
    if (seen && seen.at === this.lastChange && seen.content === content) return seen.changed;
    const changed = this.fresh().hash !== content;
    this.contentSeen = { at: this.lastChange, content, changed };
    return changed;
  }

  /** DOM changes: the clock moves unless they are all ours; `lastChange` — unless they are only ticks. */
  private noted(records: MutationRecord[]) {
    const counted = records.filter((r) => !(ours(r.target) || serviceOnly(r)));
    if (counted.length) this.changed(onlyTicks(counted));
  }

  /** `tick` — only a ticking text changed: the comparison does not see it (`lastChange` stays). */
  private changed(tick = false) {
    this.lastMutation = performance.now();
    if (!tick) this.lastChange = this.lastMutation;
    this.host.mutated?.();
    this.schedule();
    for (const wake of [...this.wakes]) wake();
  }

  /**
   * The next change that counts (as for `lastMutation`: not our overlay, not our service classes), or
   * `ms` from now, whichever comes first. Nothing of the wait stays behind either way.
   */
  nextChange(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const wake = () => {
        clearTimeout(timer);
        this.wakes.delete(wake);
        resolve();
      };
      const timer = setTimeout(wake, ms);
      this.wakes.add(wake);
    });
  }

  /** Waits for a change still pending (`nextChange`): none once every search is over. */
  get waiting(): number {
    return this.wakes.size;
  }

  /** Changes inside the web components the capture walked count like the page's own. */
  private watch(roots: readonly ShadowRoot[]) {
    for (const r of roots) {
      if (this.watched.has(r)) continue;
      this.watched.add(r);
      this.observer.observe(r, OBSERVE);
    }
  }

  // ---------- the capture ----------

  /**
   * Publish the page as it is now. Unchanged content keeps its seq and takes the fresh refs;
   * new content gets the next seq and is sent. `force` — send it even if unchanged (the portal
   * asked for another copy). Reuses the newest capture when the DOM has not changed since. A request
   * answered or started since the published snapshot (`unanswered` other than it said) is news too.
   */
  capture(force = false): void {
    clearTimeout(this.timer); // a capture now makes a pending debounced one redundant
    this.dirtySince = null;
    // The old page at the new address — no snapshot of it, no files of it for that address.
    if (this.away) return;
    const c = this.newest();
    const p = this.published;
    const unanswered = this.host.unanswered?.() ?? false;
    const same = !force && p !== null && c.says(p) && unanswered === this.unansweredSent;
    const next = this.adopt(c, same ? p.seq : this.seq + 1);
    if (!same) {
      this.unansweredSent = unanswered;
      this.host.publish({
        ...next.snapshot,
        ...(this.drawnYet ? {} : { loading: true as const }),
        ...(unanswered ? { unanswered: true as const } : {}),
      });
    }
    this.host.captured?.();
  }

  /**
   * Every request of the page has its answer now. If the published snapshot said it had
   * not, a capture follows once the page had its moment to draw the data (the usual debounce, moved on
   * by the DOM changes the answer brings) — sent even unchanged, without `unanswered`.
   */
  answered(): void {
    if (this.unansweredSent) this.schedule();
  }

  /**
   * The page as it is now: the newest capture while the DOM stays unchanged (and for RESNAP_STALE_MS),
   * else a new one. Not sent to the portal unless it equals what the portal has.
   */
  fresh(): Capture {
    const c = this.newest();
    if (c === this.latest) return c;
    const p = this.published;
    if (p !== null && c.says(p)) {
      // The published capture itself; marks and focus only need a redraw if its elements moved.
      const moved = c.refs.length !== p.refs.length || c.refs.some((el, i) => el !== p.refs[i]);
      this.adopt(c, p.seq);
      if (moved) this.host.captured?.();
    } else {
      this.latest = c;
    }
    return this.latest as Capture;
  }

  /** The newest capture while the DOM stays unchanged (and for RESNAP_STALE_MS), else a new one. */
  private newest(): Capture {
    // Changes the observer has not reported yet (it reports after the current task) count too.
    this.noted(this.observer.takeRecords());
    const l = this.latest;
    // Another address or another word on the sign-in is another snapshot, the DOM the same or not: the portal compares by
    // `path`, and takes a page for a guest's by `login` — it would lead a version away in the middle of its sign-in.
    const same = l?.snapshot.path === here() && l.snapshot.login === this.host.login();
    if (l && same && this.lastMutation < l.at && performance.now() - l.at < RESNAP_STALE_MS)
      return l;
    const at = performance.now();
    const c = capture(this.host.side, this.seq + 1, this.host.status, this.host.login());
    this.watch(c.roots);
    if (c.ends.length) this.afterMotion(c.ends);
    return new Capture(c, at, c.ends.length > 0 || at - this.lastChange < RESNAP_DEBOUNCE_MS);
  }

  /** What was in motion has come to its place: another capture says where. A script's animation ends with no event. */
  private afterMotion(ends: Promise<unknown>[]) {
    if (this.motion) return;
    this.motion = true;
    void Promise.allSettled(ends).then(() => {
      this.motion = false;
      this.lastMutation = performance.now();
      this.schedule();
    });
  }

  /** The capture becomes the published (and the newest) one, under `seq`. */
  private adopt(c: Capture, seq: number): Capture {
    this.published = this.latest = c.withSeq(seq);
    return this.latest;
  }

  /** A capture once the DOM has been quiet for a while, and RESNAP_MAX_MS after it first changed. */
  schedule(): void {
    clearTimeout(this.timer);
    const now = performance.now();
    this.dirtySince ??= now;
    const wait = Math.min(RESNAP_DEBOUNCE_MS, this.dirtySince + RESNAP_MAX_MS - now);
    this.timer = window.setTimeout(() => this.capture(), Math.max(0, wait));
  }

  /** First snapshot once the page is quiet: no DOM changes, fonts loaded, finite animations done. */
  async settle(): Promise<void> {
    const t0 = performance.now();
    await document.fonts?.ready.catch(() => {});
    while (performance.now() - t0 < PAGE_SETTLE_MAX_MS) {
      const finite = document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Number.POSITIVE_INFINITY);
      const quiet = performance.now() - this.lastMutation >= PAGE_QUIET_MS;
      if (quiet && finite.every((a) => a.playState !== "running")) break;
      await sleep(100);
    }
    this.capture();
  }

  /**
   * Nothing is on the page, and no error of its own says why: its code is still on the way — a chunk the browser loads is no
   * request the page is seen to make. A page that stays so is told as blank when the wait for it ends.
   */
  private empty(): boolean {
    const broken = this.fresh().snapshot.broken;
    return broken?.how === "blank" && !broken.message;
  }

  /**
   * Once the DOM and the network (`networkIdle`) have both been quiet for PAGE_QUIET_MS — at
   * most DRAWN_MAX_MS from the call — the document is drawn: a snapshot that says so goes now.
   */
  async drawn(networkIdle: () => boolean, since = 0): Promise<void> {
    this.networkIdle = networkIdle;
    const wait = ++this.drawing;
    const t0 = performance.now();
    while (performance.now() - t0 < DRAWN_MAX_MS) {
      // Quiet since the route changed too: the router may not have touched the DOM yet.
      const quiet = performance.now() - Math.max(this.lastMutation, since) >= PAGE_QUIET_MS;
      if (quiet && networkIdle() && !this.away && !this.empty()) break;
      await sleep(100);
    }
    if (wait !== this.drawing) return; // another route since: its own wait says when
    this.drawnYet = true;
    this.begun = true;
    this.capture(true);
  }

  /**
   * The app went to another route (path or search) without a new document — it is
   * drawing again: snapshots say `loading` until DOM and network are quiet after the change.
   * Before the document was first drawn its own wait covers it.
   */
  navigated(): void {
    if (!this.networkIdle) return;
    this.drawnYet = false;
    void this.drawn(this.networkIdle, performance.now());
  }

  /**
   * The document has not been drawn yet: its code may not have run, a router of its own may not be there to hear a move, and
   * whatever changes on it is its own start.
   */
  get starting(): boolean {
    return !this.begun;
  }

  /**
   * Twinfork moved the address (`Navigation.go`). Until the DOM changes this is the old page at the new
   * address: a server's page has no router, its next document is on the way, and to compare it now is to compare
   * another page. A change the comparison sees (`lastChange`) — a tick of time is no new
   * page.
   */
  sentAway(): void {
    this.sentBy = this.lastChange;
  }

  /**
   * Twinfork moved the address and nothing the comparison sees has changed since: no router drew it, the next document
   * is on the way (`Navigation.go`) — what the page shows is the old address's.
   */
  get away(): boolean {
    if (this.leftAt !== null && performance.now() - this.leftAt < PAGE_LOAD_MAX_MS) return true;
    return this.sentBy !== null && this.lastChange === this.sentBy;
  }

  /**
   * No router took the address Twinfork moved to: its document is being loaded. Whatever changes here meanwhile (a dev server
   * renewing its code) is still the old address's page.
   */
  leave(): void {
    this.leftAt = performance.now();
  }

  // ---------- the published capture: what the portal's indexes mean ----------

  /** Seq of the published snapshot; 0 before the first capture. */
  get seq(): number {
    return this.published?.seq ?? 0;
  }
  /** The published snapshot, null before the first capture. */
  get snapshot(): Snapshot | null {
    return this.published?.snapshot ?? null;
  }
  /** Elements by node index of the published snapshot. */
  get refs(): readonly Element[] {
    return this.published?.refs ?? [];
  }

  /** The published node of exactly this element, if it has one. */
  indexOf(el: Element): number | undefined {
    return this.published?.indexOf(el);
  }

  /** The published node of this element or of its nearest ancestor that has one. */
  nodeOf(el: Element | null): number | undefined {
    return this.published?.nodeOf(el);
  }

  /** Element `i` of snapshot `seq`, if that is the published one and the element is on the page. */
  element(seq: number, i: number | null): Element | null {
    if (i === null || this.published?.seq !== seq) return null;
    const el = this.refs[i];
    return el?.isConnected ? el : null;
  }
}
