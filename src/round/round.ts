// The round of a review: what «the branch got a new commit» means, decided in one place. A pure
// function from an event and what was remembered of the pair to commands — no git, no processes, no
// HTTP; the pair keeper (`PairManager.followTip`), the portal (portal/round.ts) and the proxies of the
// compare screens (`ProxyRegistry.follow`, proxy/registry.ts) are its adapters: they observe, ask git
// what a commit changed, and carry the commands out.
//
// The keeper's side follows the branch: a new tip is announced; a commit of only `.twinfork/` (the agent's
// answers, its scenarios, our own feedback) moves nothing. New code (outside `.twinfork/`), or a new merge-base
// with main (the branch took main in), moves only a pair with nothing on screen — a stopped one that follows the
// branch, one that failed to come up: a version the person may be looking at stays, the line over it offers the
// newer one and they move to it. A tip is taken care of only once it is: a pair that is starting or stopped, or a
// move that failed, gets another look next time.
// The portal's side is the review: a pair on a new commit starts a round, a pair up on its commit
// stamps it «up» (checked it is only once compared and opened — review/checked.ts), and up again on another commit — the second round — the branch map starts
// over, the agent's answers are read and every scenario plays; a tip with only scenarios plays them
// now, as no round will.
// The proxies' side is the frames' addresses: a pair going down (a new round, stopped, a failed step)
// closes its proxies; up again, the proxies it had come back on their ports, so the frames a screen
// has keep their origin.
import type { PairStatus } from "../types.js";

/** What the round remembers of one pair between events; each adapter keeps the fields it feeds. */
export interface RoundMemory {
  /** Keeper: the branch tip last seen; a change is announced from it. */
  seen?: string;
  /** Keeper: the tip last taken care of — followed, or nothing to follow. */
  followed?: string;
  /** Keeper: the tip with newer code left to the person, as a version was on screen (`FollowedPair.held`). */
  waits?: string;
  /** Portal: the branch commit the pair was last seen on; another one starts a round. */
  at?: string;
  /** Portal: the branch commit the pair was last up on; up on another is the next round. */
  up?: string;
  /** Portal: the agent's files the pair was last seen with, not committed yet (`Pair.snapshot.agent`). */
  agent?: string;
  /** Proxies: the pair went down since its proxies were up; up again brings them back. */
  down?: boolean;
}

/** The pair as the keeper's decision reads it. */
export interface FollowedPair {
  /** The commit its branch version is on. */
  sha: string;
  /**
   * Wanted up (not stopped by the person) — or a stopped review the person marked «follow the branch» that has room
   * to start (`Pair.autoFollow`; the keeper says it, as it knows the limit of live reviews).
   */
  running: boolean;
  /** On its way up: a move now would cut the start short. */
  starting: boolean;
  /** Its versions are on screen, or on their way there: newer code waits for the person. */
  held?: boolean;
  /** The note of a move that failed (`Pair.follow`). */
  note?: { tip: string; error: string };
  /**
   * A stopped review marked «follow the branch» with no room to start (`running` is false for that alone): the limit's
   * own words. No move is tried — it would only be refused — but the pair says why the new commit waits.
   */
  full?: string;
  /** The person stopped the branch version on an older commit — the tip is announced, not followed. */
  older?: boolean;
}

export type KeeperEvent =
  /** The keeper read the branch tip. */
  | { type: "look"; tip: string; pair: FollowedPair }
  /**
   * What `tip` is against the pair: `code` — the commits from the pair's commit change code outside
   * `.twinfork/`; `baseMoved` — its merge-base with main is not the pair's base (the branch took main in).
   */
  | { type: "classified"; tip: string; code: boolean; baseMoved: boolean; pair: FollowedPair }
  /** The pair was brought to the commits of `tip`. */
  | { type: "moved"; tip: string; pair: FollowedPair }
  /** The versions on screen stayed on their code (`CreateRequest.follow`): the newer one is left to the person. */
  | { type: "kept"; tip: string; pair: FollowedPair }
  /** Finding out what changed, or the move itself, failed. */
  | { type: "failed"; tip: string; error: string; pair: FollowedPair };

export type KeeperCommand =
  /** Tell the portal the branch moved (`tip`). */
  | { type: "announce"; from: string; to: string }
  /** Ask git what changed between the two commits (answered with `classified` or `failed`). */
  | { type: "classify"; from: string; to: string }
  /** Bring the pair to the branch's commits — the next round (answered with `moved`, `kept` or `failed`). */
  | { type: "move"; tip: string }
  /** The pair says why `tip` was not taken up. */
  | { type: "note"; tip: string; error: string }
  /** The note of an earlier failure is no longer true. */
  | { type: "clear-note" };

export type PortalEvent =
  /**
   * The branch tip moved; `code` — since the commit the review stands on (`reviewedCommit`), `scenarios` — in
   * `.twinfork/scenarios/` since `from`, `reasons` — in `.twinfork/reasons.json` since `from`.
   */
  | { type: "tip"; from: string; to: string; code: boolean; scenarios: boolean; reasons: boolean }
  /**
   * The keeper says the pair changed: its branch commit and status now; `older` — on an older commit the person chose:
   * no round of its own, the review is not touched; `agent` — the agent's own files, not committed, it is read with.
   */
  | { type: "pair"; sha: string; status: PairStatus; older?: boolean; agent?: string };

export type PortalCommand =
  /** The review of the pair goes to a round of its commit (a review nobody opened has none). */
  | { type: "start-round" }
  /**
   * The pair is up on its commit: the round of that commit is the code a merge may take — once the round is checked,
   * compared and its screen opened (review/checked.ts); being up is not that.
   */
  | { type: "mark-up" }
  /** The agent's copy of the review (`.twinfork/state.json`) joins it. */
  | { type: "absorb" }
  /** The open pages read the branch's reasons again: a commit of only them moves no pair, so none would. */
  | { type: "reread-reasons" }
  /** The open pages list the scenarios again. */
  | { type: "reread-scenarios" }
  /** Every scenario plays in the open compare screens. */
  | { type: "play" }
  /** The branch map computed for the pair's old commits is forgotten. */
  | { type: "forget-map" }
  /**
   * The pair is up — the map of its commits is the keeper's to compute now and give the review its
   * files, before any page reads the map or the review (a read writes nothing). Last, after `forget-map`.
   */
  | { type: "compute-map" };

/** The keeper says the pair changed: up (`ready`) or not. */
export type ProxyEvent = { type: "life"; up: boolean };

export type ProxyCommand =
  /** The pair's proxies close, and the watching of the traffic behind them: its versions are going. */
  | { type: "close-proxies" }
  /** The pair is up again: the proxies it had come back on their ports, for the frames that have them. */
  | { type: "reopen-proxies" };

export interface Decision<C> {
  memory: RoundMemory;
  commands: C[];
}

export function decide(memory: RoundMemory, event: KeeperEvent): Decision<KeeperCommand>;
export function decide(memory: RoundMemory, event: PortalEvent): Decision<PortalCommand>;
export function decide(memory: RoundMemory, event: ProxyEvent): Decision<ProxyCommand>;
export function decide(
  memory: RoundMemory,
  event: KeeperEvent | PortalEvent | ProxyEvent,
): Decision<KeeperCommand> | Decision<PortalCommand> | Decision<ProxyCommand> {
  switch (event.type) {
    case "look":
    case "classified":
    case "moved":
    case "kept":
    case "failed":
      return follow(memory, event);
    case "tip":
    case "pair":
      return review(memory, event);
    case "life":
      return proxies(memory, event);
  }
}

/** The tip is taken care of: nothing more to do about it, nor about an earlier failure. */
const takenUp = (
  memory: RoundMemory,
  tip: string,
  pair: FollowedPair,
): Decision<KeeperCommand> => ({
  memory: { ...memory, followed: tip },
  commands: pair.note ? [{ type: "clear-note" }] : [],
});

function follow(memory: RoundMemory, event: KeeperEvent): Decision<KeeperCommand> {
  const { tip, pair } = event;
  switch (event.type) {
    case "look": {
      const m = { ...memory, seen: tip };
      const commands: KeeperCommand[] =
        memory.seen && memory.seen !== tip
          ? [{ type: "announce", from: memory.seen, to: tip }]
          : [];
      if (m.followed === tip) return { memory: m, commands };
      if (tip === pair.sha) {
        const done = takenUp(m, tip, pair);
        return { memory: done.memory, commands: [...commands, ...done.commands] };
      }
      if (pair.held && m.waits === tip) return { memory: m, commands };
      // No room (`full`): git is still asked what the tip changed — the limit is told only where a move would have been.
      if ((!pair.running && !pair.full) || pair.starting || pair.older)
        return { memory: m, commands };
      return { memory: m, commands: [...commands, { type: "classify", from: pair.sha, to: tip }] };
    }
    case "classified":
      // A new base is new code too, even with the same tree: what the branch changes against it
      // is another change.
      if (!event.code && !event.baseMoved) return takenUp(memory, tip, pair);
      // The move without room would only be refused: the pair says why the tip waits, once for the same words.
      if (!pair.running && pair.full) {
        const said = pair.note?.tip === tip && pair.note.error === pair.full;
        return { memory, commands: said ? [] : [{ type: "note", tip, error: pair.full }] };
      }
      return { memory, commands: [{ type: "move", tip }] };
    case "moved":
      return takenUp(memory, tip, pair);
    case "kept":
      // Not taken care of: off the screen, the pair goes to it.
      return {
        memory: { ...memory, waits: tip },
        commands: pair.note ? [{ type: "clear-note" }] : [],
      };
    case "failed": {
      const said = pair.note?.tip === tip && pair.note.error === event.error;
      return { memory, commands: said ? [] : [{ type: "note", tip, error: event.error }] };
    }
  }
}

function review(memory: RoundMemory, event: PortalEvent): Decision<PortalCommand> {
  if (event.type === "tip") {
    const commands: PortalCommand[] = [{ type: "absorb" }];
    if (event.reasons) commands.push({ type: "reread-reasons" });
    if (event.scenarios) {
      commands.push({ type: "reread-scenarios" });
      // New code the pair is not on yet: its round plays them once it is up.
      if (!event.code) commands.push({ type: "play" });
    }
    return { memory, commands };
  }
  const { sha, status } = event;
  // An older commit is looked at, not reviewed — back on the tip, the pair is in the round it left.
  if (event.older) return { memory, commands: [] };
  const commands: PortalCommand[] = [];
  let m = memory;
  if (sha !== memory.at) {
    m = { ...m, at: sha };
    commands.push({ type: "start-round" });
  }
  // Told anew over the same code (or committed since): no round says it to the open pages.
  if (event.agent !== memory.agent) {
    m = { ...m, agent: event.agent };
    commands.push({ type: "reread-reasons" }, { type: "reread-scenarios" });
  }
  if (status !== "ready") return { memory: m, commands };
  commands.push({ type: "mark-up" });
  m = { ...m, up: sha };
  // Up again on other commits: the second round. The first time up (or as the portal found it)
  // is the round the screen opens on by itself.
  if (memory.up !== undefined && memory.up !== sha) {
    commands.push({ type: "forget-map" }, { type: "absorb" }, { type: "play" });
  }
  commands.push({ type: "compute-map" });
  return { memory: m, commands };
}

/**
 * Every word that the pair is not up closes its proxies again: a view asked just before may have
 * started them meanwhile. Up again brings back the ones it had, once.
 */
function proxies(memory: RoundMemory, { up }: ProxyEvent): Decision<ProxyCommand> {
  if (!up) return { memory: { ...memory, down: true }, commands: [{ type: "close-proxies" }] };
  if (!memory.down) return { memory, commands: [] };
  return { memory: { ...memory, down: false }, commands: [{ type: "reopen-proxies" }] };
}
