// Pages opened out of sight on the search ports, in the portal's own page: an iframe a page, gone once it has said what it
// shows. The person's frames, their address, focus and history are not touched. Only the frame's own window is heard.
// The versions' servers are the person's: while they act no page is open here, and one open as they begin is let go and opened
// anew once they are done — what they wait for is the app's own time, and it is measured (PairObserver.crowdedOf).
import {
  type AgentMessage,
  isWire,
  PLACE_FRAME,
  PRESS_FRAME,
  type Pressed,
  VAULT_FRAME,
  VAULT_PATH,
} from "../../compare/protocol.js";
import type { Step } from "../../compare/steps.js";
import type { SearchApp } from "../../compare/view.js";
import type { Side } from "../../types.js";
import type { Opened } from "../judge.js";

/** How long a page may take from its address to its snapshot: a dev server compiles a route as it is first asked. */
const OPEN_MS = 20_000;
/** A page that has said what it shows may say more (a late answer drawn): it is listened to this much longer. */
const CALM_MS = 250;
/** How long the copy of a version's storage may take on its way, its vault's own load included: a page without it opens all the same. */
const STOCK_MS = 2000;
/** How often a page that waits for the person looks whether they are done. */
const WAIT_MS = 300;

export interface FrameHost {
  document: Document;
  /** The pair whose agents are heard. */
  pair: string;
  /** The window the versions have on screen: a record is laid out as the person would see it. */
  size(): { width: number; height: number };
  /** The person acts, or a page of theirs loads: no page is opened. Absent — never. */
  busy?(): boolean;
  /** The version on screen, while it shows this web app: its storage is what the pages opened here begin with. Null — another app is there. */
  screen?(service: string, side: Side): { window: Window; origin: string } | null;
}

/** A version's search port: a page of it is opened there. */
export interface At {
  app: SearchApp;
  side: Side;
}

/** The page of a search port that holds the copy of its version's storage (src/agent/vault.ts). */
interface Vault {
  frame: HTMLIFrameElement;
  /** Called by the number of a copy once the vault has it. */
  stored: Map<number, () => void>;
}

/** One opening of a page: what it is told by, and what it said by the end of the wait. */
interface Opening<T> {
  heard(
    m: AgentMessage,
    frame: HTMLIFrameElement,
    end: (answer: T | "error" | "slow") => void,
  ): void;
  late?(): T | null;
}

export class HiddenFrames {
  private readonly open = new Map<HTMLIFrameElement, (as: "slow" | "yielded") => void>();
  /** By origin of the search port; null — it did not load, and the pages there open without a copy. */
  private readonly vaults = new Map<string, Promise<Vault | null>>();
  private vaultFrames: HTMLIFrameElement[] = [];
  private n = 0;
  /** Raised by `close`: what waited for the person by then opens nothing. */
  private closed = 0;
  private waiting: Promise<void> | null = null;
  /** How long pages waited for the person so far, ms. */
  idle = 0;

  constructor(private readonly host: FrameHost) {}

  /** The page after these steps, pressed out of sight; «error», «slow» — as `look`. */
  press(
    at: At,
    path: string,
    steps: Step[],
    /** Told once the page is at rest, not as soon as its requests are answered. */
    rest = false,
  ): Promise<Pressed | "error" | "slow"> {
    return this.opened<Pressed>(at, path, PRESS_FRAME, () => {
      const n = ++this.n;
      let asked = false;
      return {
        heard: (m, frame, end) => {
          if (m.type === "pressed" && m.n === n) end(m);
          if (m.type !== "hello") return;
          // Another document in the frame: the page left, and what it shows is of no step asked for.
          if (asked) return end("slow");
          asked = true;
          frame.contentWindow?.postMessage(
            {
              twinfork: 1,
              pair: this.host.pair,
              type: "press",
              n,
              steps,
              ...(rest ? { rest } : {}),
            },
            at.app[at.side],
          );
        },
      };
    });
  }

  /** The page as it shows itself; «error» — the version's server is down; «slow» — it did not draw in time, or was closed. */
  look(at: At, path: string): Promise<Opened | "error" | "slow"> {
    const view = this.host.document.defaultView as Window;
    return this.opened<Opened>(at, path, PLACE_FRAME, () => {
      let said: Opened | null = null;
      let calm: number | undefined;
      return {
        heard: (m, _frame, end) => {
          if (m.type !== "place-look") return;
          const { snapshot, facts, wrote } = m;
          said = { snapshot, facts, ...(wrote ? { wrote } : {}) };
          view.clearTimeout(calm);
          calm = view.setTimeout(() => said && end(said), CALM_MS);
        },
        late: () => {
          view.clearTimeout(calm);
          return said;
        },
      };
    });
  }

  /** The person is done, or the pages were closed meanwhile. */
  async quiet(): Promise<void> {
    const { closed } = this;
    while (this.host.busy?.() && closed === this.closed) {
      const t0 = performance.now();
      this.waiting ??= new Promise((r) => setTimeout(r, WAIT_MS)).then(() => {
        this.idle += performance.now() - t0;
        this.waiting = null;
      });
      await this.waiting;
    }
  }

  /** The person begins to act: every page open now is let go, and opened anew once they are done. */
  yield(): void {
    for (const end of [...this.open.values()]) end("yielded");
  }

  /** A page out of sight at an address until its opening is ended. */
  private async opened<T extends object>(
    at: At,
    path: string,
    name: string,
    begin: () => Opening<T>,
  ): Promise<T | "error" | "slow"> {
    const { closed } = this;
    for (;;) {
      await this.quiet();
      if (closed === this.closed) await this.stock(at);
      if (closed !== this.closed) return "slow";
      // The person began to act while the copy was on its way.
      if (this.host.busy?.()) continue;
      const answer = await this.once(at.app[at.side], path, name, begin());
      if (answer !== "yielded") return answer;
    }
  }

  /**
   * The vault of the search port gets the version's storage as it is now: the two ends of a channel go to the version on
   * screen and to the vault, each to its exact origin, and what passes between them this page never holds.
   */
  private async stock({ app, side }: At): Promise<void> {
    const from = this.host.screen?.(app.service, side);
    if (!from) return;
    const origin = app[side];
    let coming = this.vaults.get(origin);
    if (!coming) {
      coming = this.vaultAt(origin);
      this.vaults.set(origin, coming);
    }
    const vault = await coming;
    if (!vault?.frame.contentWindow) return;
    const { port1, port2 } = new MessageChannel();
    const n = ++this.n;
    const { pair } = this.host;
    const stored = new Promise<void>((done) => {
      vault.stored.set(n, done);
      setTimeout(done, STOCK_MS);
    });
    vault.frame.contentWindow.postMessage(
      { twinfork: 1, pair, side, type: "storage-in", n },
      origin,
      [port2],
    );
    from.window.postMessage({ twinfork: 1, pair, side, type: "storage-out" }, from.origin, [port1]);
    await stored;
    vault.stored.delete(n);
  }

  /** The vault's page, loaded and listening; it stands until `close`. */
  private vaultAt(origin: string): Promise<Vault | null> {
    const { document, pair } = this.host;
    const view = document.defaultView as Window;
    const frame = this.hidden(VAULT_FRAME);
    const vault: Vault = { frame, stored: new Map() };
    return new Promise((done) => {
      const timer = view.setTimeout(() => done(null), STOCK_MS);
      const hear = (e: MessageEvent) => {
        if (!frame.isConnected) return view.removeEventListener("message", hear);
        if (!e.source || e.source !== frame.contentWindow || e.origin !== origin) return;
        if (!isWire(e.data) || e.data.pair !== pair) return;
        const m = e.data as unknown as AgentMessage;
        if (m.type === "stored") vault.stored.get(m.n)?.();
        if (m.type !== "hello") return;
        view.clearTimeout(timer);
        done(vault);
      };
      view.addEventListener("message", hear);
      this.vaultFrames.push(frame);
      frame.src = `${origin}${VAULT_PATH}`;
      document.body.append(frame);
    });
  }

  /** A frame nobody sees and nothing reaches: no focus, no pointer, not read out. */
  private hidden(name: string): HTMLIFrameElement {
    const frame = this.host.document.createElement("iframe");
    frame.name = name;
    frame.title = "a page opened out of sight";
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("data-place-look", "");
    frame.tabIndex = -1;
    frame.inert = true;
    Object.assign(frame.style, {
      position: "fixed",
      left: "-30000px",
      top: "0",
      border: "0",
      pointerEvents: "none",
    });
    return frame;
  }

  private once<T extends object>(
    origin: string,
    path: string,
    name: string,
    { heard, late }: Opening<T>,
  ): Promise<T | "error" | "slow" | "yielded"> {
    const { document, pair, size } = this.host;
    const view = document.defaultView as Window;
    const frame = this.hidden(name);
    const { width, height } = size();
    Object.assign(frame.style, { width: `${width}px`, height: `${height}px` });
    return new Promise((done) => {
      const end = (answer: T | "error" | "slow" | "yielded") => {
        view.clearTimeout(timer);
        view.removeEventListener("message", hear);
        this.open.delete(frame);
        frame.remove();
        done(answer);
      };
      const hear = (e: MessageEvent) => {
        if (!e.source || e.source !== frame.contentWindow || e.origin !== origin) return;
        if (!isWire(e.data) || e.data.pair !== pair) return;
        if ((e.data as { type: string }).type === "down") return end("error");
        heard(e.data as unknown as AgentMessage, frame, end);
      };
      const timer = view.setTimeout(() => end(late?.() ?? "slow"), OPEN_MS);
      view.addEventListener("message", hear);
      this.open.set(frame, end);
      frame.src = `${origin}${path}`;
      document.body.append(frame);
    });
  }

  /** Every page open now is let go, the copies of the versions' storages with them. */
  close(): void {
    this.closed++;
    for (const end of [...this.open.values()]) end("slow");
    for (const frame of this.vaultFrames.splice(0)) frame.remove();
    this.vaults.clear();
  }
}
