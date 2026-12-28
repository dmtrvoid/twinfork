// The step engine inside one version, in four parts:
// - Network (network.ts): sees requests start and end;
// - Recorder (recorder.ts): what the person does here becomes a Step addressed by an anchor;
// - ActionWindow (action-window.ts): the step goes to the portal at once, to be repeated, and again
//   when its window closes, with the requests it started and the navigation it caused;
// - Performer (performer.ts): a Step from the portal is done here the way a person would.
// Synthetic events of a performed step are untrusted, so the recorder never records them back.
// This file only joins the four.

import type { AgentConfig, PortalMessage, Started } from "../compare/protocol.js";
import type { Step } from "../compare/steps.js";
import { ActionWindow, placeIn } from "./action-window.js";
import { askedSince } from "./asking.js";
import { blockedIn } from "./blocking.js";
import { here } from "./dom.js";
import { failedSince } from "./failing.js";
import { Network, type NetworkSink } from "./network.js";
import { Performer, type PerformerHost } from "./performer.js";
import { Recorder } from "./recorder.js";
import { installStandIn } from "./stand-in.js";

export interface MirrorHost extends Omit<PerformerHost, "net"> {
  cfg: AgentConfig;
  /** Every request the page starts, with the stack it was made from. */
  onRequest?(request: Started, stack: string | undefined): void;
  /** A realtime channel or a worker the page opened. */
  onChannel?: NetworkSink["channel"];
  /** Every request of the page has its answer now (Network.unanswered went false). */
  onAnswered?: NetworkSink["answered"];
  /** Every script the page added has come (Network.unanswered may have gone false). */
  onScripted?: NetworkSink["scripted"];
}

export class Mirror {
  private net: Network;
  private actionWindow: ActionWindow;
  private performer: Performer;
  private recorder: Recorder;

  constructor(host: MirrorHost) {
    const { cfg, page } = host;
    this.actionWindow = new ActionWindow({
      post: host.post,
      quiet: () => this.net.quiet(),
      placeOf: (el, publish) => placeIn(page, el, publish),
      here,
      changedSince: (t) => page.lastChange >= t,
      content: () => page.fresh().hash,
      contentChangedSince: (t, content) => page.contentChangedSince(t, content),
      askedSince,
      failedSince,
      blockedSince: (t) => blockedIn(page, t),
      reported: () => page.capture(true),
    });
    this.net = new Network({
      started: (r) => this.actionWindow.noteRequest(r),
      formSubmitted: (r, leaving) => this.actionWindow.noteForm(r, leaving),
      origin: host.onRequest,
      channel: host.onChannel,
      answered: host.onAnswered,
      scripted: host.onScripted,
    });
    this.performer = new Performer({ ...host, net: this.net });
    // A page's own focus() while the person is in the other version is held, not taken from them (stand-in.ts).
    installStandIn(() => this.performer.busy);
    this.recorder = new Recorder({
      cfg,
      post: host.post,
      page,
      actionWindow: this.actionWindow,
      performing: () => this.performer.busy,
    });
    // A real page load ends this document before the action's window does: report it now,
    // or the other version never hears of the click that led away.
    addEventListener("beforeunload", () => {
      const step = this.performer.doing;
      host.post({ type: "leaving", ...(step ?? {}) });
    });
    addEventListener("pagehide", () => {
      this.recorder.settleTyping();
      this.actionWindow.leave();
    });
  }

  perform(m: Extract<PortalMessage, { type: "perform" }>): Promise<void> {
    return this.performer.perform(m);
  }

  /** The element a step would be done on (Performer.aimOf). */
  aimOf(step: Step, timeoutMs: number): Promise<Element | null> {
    return this.performer.aimOf(step, timeoutMs);
  }

  /** The leading version's field as the person types it, shown here (Performer.echo). */
  echo(m: Extract<PortalMessage, { type: "echo" }>) {
    this.performer.echo(m.target, m.value);
  }

  /**
   * The page is ahead of the steps the portal knows — the person is typing or holds the pointer
   * down, or an action is not reported yet. A snapshot taken now says so; the one after the report does not.
   */
  get ahead(): boolean {
    return this.recorder.typingNow || this.recorder.holding || this.actionWindow.busy;
  }

  /**
   * The page is about to stand at another address: typing not settled yet becomes its step here, on the page it was typed
   * on, and its window closes — the move is no doing of the typing (it is told on its own, or with the step that made it).
   */
  leaving() {
    if (this.recorder.settleTyping()) this.actionWindow.cut();
  }

  /** The page went to another address by itself: the code of that part of the app may be on its way (Network.codeComes). */
  moved() {
    void this.net.codeComes();
  }

  /** The page's network is quiet (Page.drawn). */
  get networkIdle(): boolean {
    return this.net.idle;
  }

  /** A request of the page has no answer yet (Snapshot.unanswered). */
  get unanswered(): boolean {
    return this.net.unanswered;
  }

  /** The auto login begins: what the page does from now on is no doing of the step open here, which is told as it stands. */
  signingIn() {
    this.actionWindow.cut();
    this.performer.cut();
  }

  /**
   * A navigation while an action or a performed step is open belongs to it; in its window it is
   * told at once as well (a «nav» of its act).
   */
  absorbNav(path: string, href = location.href): boolean {
    return this.actionWindow.absorbNav(path, href) || this.performer.absorbNav(path, href);
  }
}
