// «Sign in myself»: where neither Twinfork nor the agent gets through the app's sign-in, the person signs in once, in a window of
// its own — inside a frame Google and many others show none. Base first, then the same window goes on to the branch. That they did
// is told by the version's own page (src/agent/hand-sign-in.ts); what they type there never comes here.
import type { HandSignIn, PortalMessage } from "../../../compare/protocol.js";
import { SIDES, type Side } from "../../../types.js";

/** Whose sign-in is waited for; `blocked` — the browser did not open the window. */
export interface HandSigningIn {
  side: Side;
  blocked?: true;
}

/** What is waited for: the sign-in page of each version, and the page the app keeps closed behind it. */
export interface HandAsked {
  signIn: Record<Side, string>;
  behind: string;
}

export interface HandSignInHost {
  set(now: HandSigningIn | null): void;
  tell(side: Side, msg: PortalMessage): void;
  open(url: string): Window | null;
  /** Both versions are signed in: they open anew at `behind`. */
  done(behind: string): void;
}

export class HandSignInFlow {
  private asked: HandAsked | null = null;
  private side: Side = "base";
  private tab: Window | null = null;

  constructor(private readonly host: HandSignInHost) {}

  /** A press of the person: only then does the browser open a window. */
  begin(asked: HandAsked) {
    this.asked = asked;
    this.wait("base");
    this.again();
  }

  /** The window was closed, or lost behind the others. */
  again() {
    const { asked, side } = this;
    if (!asked) return;
    const alive = this.tab && !this.tab.closed;
    if (alive) this.tab?.focus();
    else this.tab = this.host.open(asked.signIn[side]);
    this.host.set({ side, ...(this.tab ? {} : { blocked: true as const }) });
  }

  cancel() {
    if (!this.asked) return;
    this.end();
    this.host.set(null);
  }

  signed(side: Side) {
    const { asked } = this;
    if (!asked || side !== this.side) return;
    const next = SIDES[SIDES.indexOf(side) + 1];
    if (next) {
      this.wait(next);
      this.host.set({ side: next });
      return;
    }
    this.end();
    this.host.set(null);
    this.host.done(asked.behind);
  }

  /** The frame of `side` has a new document: it does not know that it is to wait. */
  hello(side: Side) {
    if (this.asked && side === this.side) this.wait(side);
  }

  private wait(side: Side) {
    const { asked } = this;
    if (!asked) return;
    this.side = side;
    const next = SIDES[SIDES.indexOf(side) + 1];
    const ask: HandSignIn = { at: asked.behind, next: next ? asked.signIn[next] : null };
    this.host.tell(side, { type: "hand-sign-in", ask });
  }

  private end() {
    this.asked = null;
    for (const side of SIDES) this.host.tell(side, { type: "hand-sign-in", ask: null });
    this.tab?.close();
    this.tab = null;
  }
}
