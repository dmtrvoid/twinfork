// The window of a recorded action: from the person's event until the action is reported, the
// requests the page starts and the navigation it makes belong to it. One action is open at a
// time; it is reported on its timer (ACTION_WINDOW_MS after the event), right now (the next action
// begins) or as the page goes (a real load ends this document first), and «settled» follows once
// the network is quiet. What the other version needs to repeat the step is known at the event: it is
// told then, as a «step» of the action's act — the repeat does not
// wait for the window. A target among alike ones that the published snapshot does not have yet
// waits for a place in one (up to PLACE_WAIT_MS): without it the portal cannot tell which of them
// the person meant, so it goes with its action only. A click whose full window (closed on its timer)
// saw no request, no navigation and no change of the markup is told as an inspection). What happened is the sensors' business (recorder.ts); when — this module's.
import type { AnchorFit } from "../compare/anchor.js";
import type { AgentMessage, Blocked, Started } from "../compare/protocol.js";
import { isShortcut, type Step } from "../compare/steps.js";
import {
  ACTION_WINDOW_MS,
  CLICK_SETTLE_MS,
  CLICK_SETTLE_POLL_MS,
  PLACE_POLL_MS,
  PLACE_WAIT_MS,
} from "../text/rules.js";
import { blockedOf } from "./blocking.js";
import { realNow } from "./clock.js";
import type { Page } from "./page.js";

/** A node of the published snapshot: where the portal can find an element. */
export interface Place {
  seq: number;
  i: number;
}

/** The element's node in the page's published snapshot; `publish` — capture the page now to get one. */
export function placeIn(
  page: Pick<Page, "indexOf" | "capture" | "seq">,
  el: Element,
  publish: boolean,
): Place | null {
  if (publish && page.indexOf(el) === undefined && el.isConnected) page.capture();
  const i = page.indexOf(el);
  return i === undefined ? null : { seq: page.seq, i };
}

/** The element the person meant, as far as the window needs it. */
export interface Aim {
  el: Element;
  fit: AnchorFit;
  /** Its place in the published snapshot; null — newer than that (a dialog that just opened). */
  at: Place | null;
}

/** The press a click came of: when it began (performance.now) and the page's content then, before its handlers ran. */
export interface Press {
  since: number;
  content: string;
}

export interface ActionWindowHost {
  post(msg: AgentMessage): void;
  /** Resolves when the network is quiet again (the time «settled» carries). */
  quiet(): Promise<number>;
  /** The element's node in the published snapshot; `publish` — capture the page now to get one. */
  placeOf(el: Element, publish: boolean): Place | null;
  /** Where the page stands: path + search. */
  here(): string;
  /** The page asked the person in a native dialog since `t` (`asking.ts`). */
  askedSince(t: number): boolean;
  /** The page failed since `t` — an error thrown or reported (`failing.ts`). */
  failedSince(t: number): boolean;
  /** The browser stopped a form since `t` — its field and hint (`blocking.ts`); null — none. */
  blockedSince(t: number): Blocked | null;
  /**
   * The page's markup changed at or after `t` (performance.now) the way the comparison sees it (Page.lastChange):
   * a clock ticking on the page is no change.
   */
  changedSince(t: number): boolean;
  /** What the comparison would see of the page now — the content hash of a fresh capture: a click's «before». */
  content(): string;
  /** The page's content moved since `t` and is not `content` (Page.contentChangedSince): the click did something. */
  contentChangedSince(t: number, content: string): boolean;
  /**
   * The action was just reported — publish the page now, even unchanged: the portal
   * compares the versions only once each has a snapshot from after the steps it did.
   */
  reported(): void;
}

/** How the open action is reported: on its timer, right now (another action begins), as the page goes. */
type Close = "timer" | "now" | "unload";

interface Open {
  act: number;
  /** When the person's event happened (the action's `t0`). */
  t0: number;
  started: Started[];
  navTo: string | null;
  /** Where the page stood at the event: path + search. */
  before: string;
  /** Where a link or a form the app does not handle will load: known before the page goes. */
  leaving: string | null;
  /** `leaving` is where a form is posted. */
  posts: boolean;
  close(how: Close): void;
}

export class ActionWindow {
  private act = 0;
  /** The action whose window is open: requests and navigation are attributed to it. */
  private open: Open | null = null;

  constructor(private host: ActionWindowHost) {}

  /** An action is done and not reported yet: a snapshot now is ahead of the steps the portal knows. */
  get busy(): boolean {
    return this.open !== null;
  }

  /** A request started: it belongs to the open action. */
  noteRequest(request: Started) {
    this.open?.started.push(request);
  }

  /** A form the app does not handle: a request, and a page that will load. */
  noteForm(request: Started, leaving: string | null) {
    if (!this.open) return;
    this.open.started.push(request);
    if (this.open.leaving === null && leaving !== null) {
      this.open.leaving = leaving;
      this.open.posts = request.method === "POST";
    }
  }

  /**
   * A navigation while an action is open belongs to it: the action leads there (`navTo`). It is told
   * at once as well, a «nav» of the action from its event on: the next page's requests start now, ~ACTION_WINDOW_MS before the action is reported.
   */
  absorbNav(path: string, href: string): boolean {
    const open = this.open;
    if (!open) return false;
    // A move of the fragment only (an in-page anchor) is no navigation: the address is path + search, as the repeat in
    // the other version reads it (performer's `here()`) — or a link to `#pricing` did something here and nothing there
    // (a landing's menu).
    if (path !== open.before) open.navTo = path;
    this.host.post({ type: "nav", href, path, at: open.t0, act: open.act });
    return true;
  }

  /** The page goes: the open action is reported now, or the other version never hears of it. */
  leave() {
    this.open?.close("unload");
  }

  /**
   * The person's next action began, though its step comes later (typing settles into one): the open action is reported
   * now, with what it did so far — the keys' own changes are not the click's doing (F2: a click into an editor, then
   * typing at once, read as a click that changed the page, and its repeat in the other version as one that did nothing).
   */
  cut() {
    this.open?.close("now");
  }

  /**
   * The person did `step`: open its window (reporting the one still open first). `leaving` — where
   * a plain link the app leaves to the browser will load. `held` — the step is not told yet: the browser has still to
   * show what it does (Enter's outcome); the returned function tells it as it ends up, and the
   * window reports that one. Not told by then, the step is reported as it is when its window closes. `pressed` — when
   * the press this click came of began (performance.now): what the page did since then is the click's — a widget acts on
   * mousedown, before the click event, and the other version's repeat counts its own mousedown too.
   */
  emit(
    first: Step,
    aim: Aim | null,
    unstable: string | null,
    leaving: string | null = null,
    held = false,
    pressed?: Press,
  ): (final: Step) => void {
    let step = first;
    const { host } = this;
    // The place is told by the snapshot published now. The one the aim came with may be of an older one, which the portal no
    // longer compares: the open action's report publishes the page (`reported`), and so does a page that draws while the
    // pointer is held — a drag's target is taken at its press and told at its release.
    const reports = this.open !== null;
    this.open?.close("now");
    const act = ++this.act;
    const t0 = realNow();
    const since = pressed?.since ?? performance.now();
    // The page's content before the click: at its press when the pointer made it, else now (a key's click).
    const content0 = pressed?.content ?? host.content();
    const before = host.here();
    let at = aim?.at ? (host.placeOf(aim.el, false) ?? (reports ? null : aim.at)) : null;
    const placeless = aim && !at && aim.fit === "path" ? aim.el : null;
    const waitUntil = performance.now() + PLACE_WAIT_MS;
    let done = false;
    const open: Open = {
      act,
      t0,
      started: [],
      navTo: null,
      before,
      leaving,
      posts: false,
      close: (how) => {
        if (done) return;
        if (placeless && !at && how !== "unload") {
          at = host.placeOf(placeless, false);
          if (!at && how === "timer" && performance.now() < waitUntil) {
            setTimeout(() => open.close("timer"), PLACE_POLL_MS);
            return;
          }
          at ??= host.placeOf(placeless, true);
        }
        // A click whose page has not answered yet waits for it, up to CLICK_SETTLE_MS from its press — another action
        // closes it at once (`now`). Requests and an address change answer it; so does new content.
        if (
          how === "timer" &&
          step.type === "click" &&
          open.navTo === null &&
          host.here() === before &&
          open.started.length === 0 &&
          !host.contentChangedSince(since, content0) &&
          performance.now() < since + CLICK_SETTLE_MS
        ) {
          setTimeout(() => open.close("timer"), CLICK_SETTLE_POLL_MS);
          return;
        }
        done = true;
        if (this.open === open) this.open = null;
        const now = host.here();
        // A link's address counts only when the page really went (an app may keep the click).
        const navTo = open.navTo ?? (now !== before ? now : how === "unload" ? open.leaving : null);
        // The address is the form's, not a page's.
        const posted = open.posts && open.navTo === null && navTo !== null && now === before;
        // A click that set nothing off in its window is an inspection.
        // Only a click and a page's shortcut key (a person presses J, K at the portal too): a typed value, Tab or an arrow
        // changes what the page holds without its markup. Only a
        // full window: one cut short or taken by the page going has not seen it all.
        // Changed: markup moved since the press, and what the comparison sees of the page is not what it was.
        const changed = host.contentChangedSince(since, content0);
        const inspection =
          (step.type === "click" || isShortcut(step)) &&
          how === "timer" &&
          navTo === null &&
          open.started.length === 0 &&
          !changed;
        host.post({
          type: "action",
          act,
          step,
          at,
          started: open.started,
          navTo,
          unstable,
          t0,
          ...(posted ? { posted: true as const } : {}),
          ...(placeless && at ? { waited: true as const } : {}),
          ...(inspection ? { inspection: true as const } : {}),
          ...(changed ? { changed: true as const } : {}),
          ...(step.type === "click" && host.askedSince(since) ? { asked: true as const } : {}),
          ...(step.type === "click" && host.failedSince(since) ? { failed: true as const } : {}),
          ...blockedOf(step.type === "click" ? host.blockedSince(since) : null),
        });
        // The page goes: its next document says hello and sends its own snapshot.
        if (how !== "unload") host.reported();
        void host.quiet().then((t1) => host.post({ type: "settled", act, t1 }));
      },
    };
    this.open = open;
    // The step, its target's place and how far a replay can trust it are
    // all known now — told at once, so the other version repeats it now and not when the window closes.
    const tell = () => {
      if (!placeless) host.post({ type: "step", act, step, at, unstable, t0 });
    };
    if (!held) tell();
    setTimeout(() => open.close("timer"), ACTION_WINDOW_MS);
    let told = !held;
    return (final) => {
      if (told || done) return;
      told = true;
      step = final;
      tell();
    };
  }
}
