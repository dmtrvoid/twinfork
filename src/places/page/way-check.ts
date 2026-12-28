// The ways to the agent's changes, tried in the portal's page before the person is told that the review is ready: each in two
// pages nobody sees, on the versions' search ports. What a way comes to is said by the screen's own replay (unseen-walk.ts); here
// are the frames, the test user's sign-in before them — no version is on screen to be signed in as —, and the queue.
//
// The frames stand behind the page's own content, in the window and clear to nothing: a frame moved out of the window draws no
// frames of animation and sees nothing come into view (measured 2026-12-26), and a place an app shows by either is never there.
import type { Command } from "../../compare/engine.js";
import {
  type AgentMessage,
  isWire,
  type LoginState,
  SIGN_IN_FRAME,
  WALK_FRAME,
} from "../../compare/protocol.js";
import type { PlayItem } from "../../compare/replay.js";
import { isLoginPage } from "../../compare/sign-in.js";
import { SigningIn } from "../../compare/signing-in.js";
import { UnseenWalk, uncheckedLine } from "../../compare/unseen-walk.js";
import type { SearchApp } from "../../compare/view.js";
import type { ResultLine } from "../../scenarios/replay-types.js";
import { SIGN_IN_MAX_MS, WAYS_AT_ONCE } from "../../text/rules.js";
import { SIDES, type Side } from "../../types.js";

/** How often a walk's clock is looked at. */
const TICK_MS = 100;

export interface WayCheckHost {
  document: Document;
  /** The pair whose agents are heard. */
  pair: string;
  /** The web app of both versions the review opens on, at its search ports. */
  app: SearchApp;
  /** Where the test user signs in; null — the versions are opened as a guest. */
  login: { path: string } | null;
  /** The window each version gets on the compare screen: a page is laid out as the person will see it. */
  size: { width: number; height: number };
}

type Heard = (m: AgentMessage) => void;

export class WayCheck {
  /** Whose words are heard: by the window of each frame. */
  private readonly frames = new Map<HTMLIFrameElement, { origin: string; heard: Heard }>();
  /** The ways tried, by what is played: the agent's own check and the panel's are of the same ones. */
  private readonly told = new Map<string, { line: Promise<ResultLine>; over: boolean }>();
  private readonly walks = new Set<{ drop(why: "over" | "hidden"): void }>();
  /** The test user is in, or there is none to sign in. */
  readonly signed: Promise<boolean>;
  private readonly waiting: Array<() => void> = [];
  private free = WAYS_AT_ONCE;
  private closed = false;
  private endSignIn: () => void = () => {};

  constructor(private readonly host: WayCheckHost) {
    this.view.addEventListener("message", this.hear);
    host.document.addEventListener("visibilitychange", this.seen);
    this.signed = this.signIn();
  }

  private get view(): Window {
    return this.host.document.defaultView as Window;
  }

  /** What the way comes to. One being tried now is not tried twice; `anew` — one tried before is. */
  check(item: PlayItem, anew = false): Promise<ResultLine> {
    // The pages here share the test user's session, and the data has that user.
    if (item.signedOut && this.host.login) return Promise.resolve(uncheckedLine(item, "signedOut"));
    const { name, start, steps, looks } = item;
    const key = JSON.stringify([name, start, steps, looks?.map((x) => [x.name, x.look])]);
    const had = this.told.get(key);
    if (had && !(anew && had.over)) return had.line;
    const one = { line: this.tryOut(item), over: false };
    this.told.set(key, one);
    void one.line.then((line) => {
      one.over = true;
      // «Not checked» is no answer to keep: asked again, it is tried again.
      if (line.unchecked && this.told.get(key) === one) this.told.delete(key);
    });
    return one.line;
  }

  /** Every page is let go; what was not told is not checked. */
  close(): void {
    this.closed = true;
    this.endSignIn();
    for (const w of [...this.walks]) w.drop("over");
    for (const go of this.waiting.splice(0)) go();
    this.view.removeEventListener("message", this.hear);
    this.host.document.removeEventListener("visibilitychange", this.seen);
    for (const frame of [...this.frames.keys()]) this.away(frame);
  }

  private async tryOut(item: PlayItem): Promise<ResultLine> {
    const signed = await this.signed;
    if (!signed && !this.closed) return uncheckedLine(item, "notSignedIn");
    if (this.free > 0) this.free--;
    else await new Promise<void>((go) => this.waiting.push(go));
    try {
      return this.closed ? uncheckedLine(item, "over") : await this.walk(item);
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.free++;
    }
  }

  private walk(item: PlayItem): Promise<ResultLine> {
    const { app } = this.host;
    const walk = new UnseenWalk(item, Date.now);
    const pages: Partial<Record<Side, HTMLIFrameElement>> = {};
    return new Promise((done) => {
      const going = {
        drop: (why: "over" | "hidden") => {
          walk.drop(why);
          end();
        },
      };
      const end = () => {
        const line = walk.result;
        if (!line || !this.walks.delete(going)) return;
        this.view.clearInterval(clock);
        for (const side of SIDES) if (pages[side]) this.away(pages[side]);
        done(line);
      };
      const carry = (cmds: Command[]) => {
        for (const { side, msg } of cmds) {
          const page = pages[side];
          // The way begins with its start page: the version's frame is born there.
          if (!page && msg.type === "perform" && msg.step.type === "goto") {
            const heard = (m: AgentMessage) => {
              if ((m as { type: string }).type === "down") walk.down();
              else carry(walk.onAgent(side, m));
              end();
            };
            pages[side] = this.open(WALK_FRAME, app[side], msg.step.path, heard, () =>
              walk.opened(side),
            );
          } else if (page) this.tell(page, side, msg);
        }
      };
      this.walks.add(going);
      const clock = this.view.setInterval(() => {
        carry(walk.poll());
        end();
      }, TICK_MS);
      if (this.host.document.hidden) walk.drop("hidden");
      else carry(walk.start());
      end();
    });
  }

  /** In a window that is not on screen the browser draws no page: what comes into view there never does. */
  private readonly seen = () => {
    if (this.host.document.hidden) for (const w of [...this.walks]) w.drop("hidden");
  };

  /**
   * The test user signs in on both versions' search ports, by the agent and the rules of a version on screen: the cookies are the
   * version's (the same prefix), the storage is this port's own, and the pages opened there next begin with both. Whatever comes of
   * it, a page that asks to sign in later says so itself (`UnseenWalk`); → whether the user is in: a page a guest sees is not the page
   * the change was made for.
   */
  private signIn(): Promise<boolean> {
    const { login, app } = this.host;
    if (!login) return Promise.resolve(true);
    const signing = new SigningIn();
    const name = `${SIGN_IN_FRAME}-${Date.now()}`;
    /** The versions whose page has shown itself: where it stands says whether the app wants a sign-in. */
    const shown = new Set<Side>();
    /**
     * The versions the user is signed in to: said so, or the app does not keep the one it knows on its sign-in page. One that stays
     * there with no word on it may never have drawn its form.
     */
    const signed = new Set<Side>();
    return new Promise((done) => {
      const pages = SIDES.map((side) => {
        const said = (state: LoginState, ok = state === "ok") => {
          signing.login(side, state);
          if (ok) signed.add(side);
          else signed.delete(side);
        };
        return this.open(name, app[side], login.path, (m) => {
          if ((m as { type: string }).type === "down") return end(false);
          if (m.type === "hello") {
            shown.delete(side);
            signing.said(side, m.signsIn === true);
          } else if (m.type === "signs-in") signing.said(side, m.on);
          else if (m.type === "login") said(m.state);
          else if (m.type === "snapshot") {
            signing.snapshot(side, m.snapshot);
            shown.add(side);
            const { login: state, href } = m.snapshot;
            const { pathname, hash } = new URL(href);
            said(
              state,
              state === "ok" || (state === "none" && !isLoginPage(login, pathname, hash)),
            );
          }
          if (shown.size === SIDES.length && !signing.sides.length)
            end(signed.size === SIDES.length);
        });
      });
      const end = (all: boolean) => {
        this.view.clearTimeout(timer);
        for (const page of pages) this.away(page);
        done(all);
      };
      const timer = this.view.setTimeout(end, SIGN_IN_MAX_MS, false);
      this.endSignIn = () => end(false);
    });
  }

  private readonly hear = (e: MessageEvent) => {
    if (!e.source || !isWire(e.data) || e.data.pair !== this.host.pair) return;
    for (const [frame, { origin, heard }] of this.frames)
      if (e.source === frame.contentWindow && e.origin === origin)
        return heard(e.data as unknown as AgentMessage);
  };

  private tell(frame: HTMLIFrameElement, side: Side, msg: Command["msg"]) {
    const to = this.frames.get(frame);
    if (to)
      frame.contentWindow?.postMessage(
        { twinfork: 1, pair: this.host.pair, side, ...msg },
        to.origin,
      );
  }

  private away(frame: HTMLIFrameElement) {
    this.frames.delete(frame);
    frame.remove();
  }

  /** A frame nobody sees: no pointer, no Tab, not read out; nor does its page take the keyboard (src/agent/stand-in.ts). */
  private open(
    name: string,
    origin: string,
    path: string,
    heard: Heard,
    loaded: () => void = () => {},
  ): HTMLIFrameElement {
    const { document, size } = this.host;
    const frame = document.createElement("iframe");
    frame.name = name;
    frame.title = "a page opened out of sight";
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("data-way-check", "");
    frame.tabIndex = -1;
    frame.inert = true;
    Object.assign(frame.style, {
      position: "fixed",
      left: "0",
      top: "0",
      width: `${size.width}px`,
      height: `${size.height}px`,
      border: "0",
      zIndex: "-1",
      opacity: "0",
      pointerEvents: "none",
    });
    frame.addEventListener("load", loaded);
    this.frames.set(frame, { origin, heard });
    frame.src = `${origin}${path}`;
    document.body.append(frame);
    return frame;
  }
}
