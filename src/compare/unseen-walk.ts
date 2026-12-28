// The way to a change walked out of sight, in both versions, while the review is got ready: does it lead to its place? The walk is
// the screen's own (replay.ts, its runner, screen.ts, sight.ts), so its verdict and its words are the ones the person would get;
// here is only its host — two pages nobody sees, with no list, no journal and no review behind them: nothing is written.
//
// Those pages are kept from writing, asking and leaving the app (src/agent/walk-apart.ts). So there are three outcomes, not two: the
// place is found, it is not, or that cannot be told here. The last is what a way comes to when a step of it was kept from what it
// does — whatever the page shows then, a place found there included: it may be the page's word on the failure — and when the place
// was not reached on a page that did not come; and whatever is found on a page that was kept from its data as it opened. Pure: messages and the clock in, commands out.

import type { ResultLine } from "../scenarios/replay-types.js";
import { LANDING_MS } from "../text/rules.js";
import { SIGNS_OUT, signsOut } from "../text/sign-out.js";
import { UNSEEN, type Unchecked } from "../text/unseen-words.js";
import { SIDES, type Side } from "../types.js";
import type { Command } from "./engine.js";
import { isDrawn } from "./parts-here.js";
import type { AgentMessage, Withheld } from "./protocol.js";
import { type PlayItem, Replay } from "./replay.js";
import { Resting } from "./resting.js";
import { Screen, settled } from "./screen.js";
import { Sighting } from "./sight.js";
import { signInGate } from "./sign-in.js";
import { commandsOf, isKeeperStep, type Step } from "./steps.js";

/** The line of a way that was not checked. */
export const uncheckedLine = (item: PlayItem, why: Unchecked, ms = 0): ResultLine => ({
  name: item.name,
  ok: false,
  steps: item.steps.length,
  ms,
  unchecked: UNSEEN[why],
});

/** Every step was done, and each place the way names is seen. */
export const isReached = (line: ResultLine): boolean =>
  line.ok && !line.unchecked && !line.looks?.some((x) => !x.found);

/** The step signs the person out: by where it goes, or by the name of what it presses. */
function signsOutBy(s: Step): boolean {
  if (s.type === "goto") return signsOut(s.path);
  const at = "target" in s ? s.target : undefined;
  return [at?.text, at?.testid, at?.id, at?.name].some((name) => SIGNS_OUT.test(name ?? ""));
}

export class UnseenWalk {
  private readonly screen = new Screen();
  private readonly resting = new Resting();
  private readonly sighting = new Sighting();
  private readonly replay: Replay;
  private act = 0;
  /** A step of the way went out, past the opening of its start page: what the page is kept from now, it is kept from by the way. */
  private stepped = false;
  /** What a step was kept from doing. */
  private broken: Unchecked | null = null;
  /** What makes the page another than the person's though no step was kept from anything. */
  private doubt: Unchecked | null = null;
  /** The page in this version wrote to its copy of the browser's storage. */
  private kept: Record<Side, boolean> = { base: false, branch: false };
  /** The version's page came; an address that is no page of the app never says so. */
  private came: Record<Side, boolean> = { base: false, branch: false };
  private loaded: Record<Side, boolean> = { base: false, branch: false };
  /** When the steps were still being taken: a page that has not come or never rests is waited for no longer than a while after. */
  private walked = 0;
  private readonly t0: number;
  private line: ResultLine | null = null;

  constructor(
    private readonly item: PlayItem,
    private readonly now: () => number,
  ) {
    this.t0 = now();
    const { screen, sighting } = this;
    screen.hear(item.screen);
    const resolve = (side: Side, look: Parameters<typeof isDrawn>[0]) =>
      ("entry" in look ? null : screen.anchors(side)?.resolve(look)?.i) ?? null;
    const nodes = () => ({
      base: screen.get("base")?.nodes ?? [],
      branch: screen.get("branch")?.nodes ?? [],
    });
    this.replay = new Replay({
      snap: (side) => screen.get(side),
      signingIn: () => [],
      restless: () => SIDES.filter((s) => this.resting.restless(s, screen.get(s), now())),
      anchorFor: (side, s) => screen.targetIn(side, s),
      nextAct: () => ++this.act,
      goes: () => {},
      walked: () => {},
      acted: () => {},
      asks: () => {},
      // No list here: nothing of it is looked for, nor changed.
      entry: () => undefined,
      uids: () => [],
      askAgain: () => {},
      landed: () => [],
      differs: () => true,
      madeBy: () => null,
      // Nothing is compared here: whether the versions differ there the person's screen tells.
      differsAt: () => true,
      readLogs: () => {},
      ended: () => {},
      held: () => this.now() < this.walked + LANDING_MS && SIDES.some((s) => !this.drawn(s)),
      lone: () => screen.lone,
      leftBehind: () => false,
      drawn: (look) => isDrawn(look, nodes(), resolve),
      bring: (look, anew) => {
        const aim = (side: Side) => {
          if ("entry" in look) return null;
          const at = screen.targetIn(side, { step: { type: "wait", target: look }, urlAfter: "" });
          return at && { look: at };
        };
        return sighting.begin({ base: aim("base"), branch: aim("branch") }, now(), anew);
      },
      sight: () => sighting.result(now()),
      now,
    });
  }

  private drawn(side: Side): boolean {
    const s = this.screen.get(side);
    return !!s && settled(s);
  }

  /** What came of it; null — it goes on. */
  get result(): ResultLine | null {
    return this.line;
  }

  start(): Command[] {
    const { start, steps } = this.item;
    if (this.item.log !== undefined) return this.end("log");
    if (commandsOf(steps).length) return this.end("command");
    if (steps.some(isKeeperStep)) return this.end("data");
    if (steps.some((s) => s.type === "request")) return this.end("writes");
    // The cookies are the version's on screen too: signed out here, the person is.
    if (signsOut(start) || steps.some(signsOutBy)) return this.end("acts");
    return this.out(this.replay.playScenarios([this.item], "all"));
  }

  onAgent(side: Side, m: AgentMessage): Command[] {
    if (this.line) return [];
    switch (m.type) {
      case "hello":
        if (this.came[side] && this.kept[side]) this.doubt ??= "kept";
        this.came[side] = true;
        this.kept[side] = false;
        this.screen.set(side, null);
        this.resting.hello(side);
        this.sighting.hello(side);
        break;
      case "snapshot":
        this.screen.set(side, m.snapshot);
        break;
      case "leaving":
        this.resting.leaving(side, this.now());
        break;
      case "sighted":
        this.sighting.said(side, m);
        break;
      case "withheld":
        this.withheld(side, m.what);
        break;
    }
    return this.out([...this.replay.onAgent(side, m), ...this.replay.update()]);
  }

  private withheld(side: Side, what: Withheld) {
    if (what === "kept") this.kept[side] = true;
    else if (what === "unsent" || what === "empty") this.doubt ??= "kept";
    else if (this.stepped) this.broken ??= what;
    else this.doubt ??= what;
  }

  poll(): Command[] {
    return this.line ? [] : this.out(this.replay.poll());
  }

  /** The version's server is down. */
  down(): void {
    this.end("down");
  }

  /** No time is left for it, nobody waits for it any more, or the window it is in is not seen: a page draws nothing there. */
  drop(why: "over" | "hidden" = "over"): void {
    this.end(why);
  }

  private end(why: Unchecked): Command[] {
    this.line ??= uncheckedLine(this.item, why, this.now() - this.t0);
    return [];
  }

  private out(cmds: Command[]): Command[] {
    if (this.replay.walking) this.walked = this.now();
    // No need to wait for a way that will not be judged.
    if (this.broken) return this.end(this.broken);
    const line = this.replay.queueView.summary?.results[0];
    if (line) {
      // A page kept from its data may show the very place — «nothing here», «could not load» — where the person's shows the data.
      const why = this.doubt ?? (isReached(line) ? null : this.unsure());
      if (why) return this.end(why);
      this.line = line;
      return [];
    }
    if (cmds.some((c) => c.msg.type === "perform" && c.msg.step.type !== "goto"))
      this.stepped = true;
    return cmds;
  }

  /** The way did not lead to its place: why that may be this page's doing and not the way's. */
  private unsure(): Unchecked | null {
    if (SIDES.some((s) => signInGate(this.screen.get(s)))) return "signIn";
    const run = this.replay.run?.status;
    const late = run?.state === "stopped" && run.reason === "timeout";
    // The start opened, and it is no page of the app: nothing there will ever answer.
    if (late && run.at === 0 && SIDES.some((s) => this.loaded[s] && !this.came[s])) return null;
    // The page the way ends on has not come, or still waits for what it shows.
    const coming = SIDES.some((s) => !this.drawn(s) || this.resting.going(s, this.now()));
    return late || coming ? "slow" : null;
  }

  /** The browser has loaded what the address gave, a page of the app or not. */
  opened(side: Side): void {
    this.loaded[side] = true;
  }
}
