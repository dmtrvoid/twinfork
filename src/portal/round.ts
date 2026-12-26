// The portal's side of the round (src/round/round.ts decides): what the pair keeper says — a pair
// changed, the branch tip moved — goes in as events, after git has said what a moved tip changed;
// the commands come out to the review, the branch map, the scenarios' pages and the replays.
import type { BranchMaps } from "../branchmap/service.js";
import { changedPaths } from "../git/index.js";
import { newCode } from "../review/commit-work.js";
import type { Reviews } from "../review/service.js";
import {
  type Decision,
  decide,
  type PortalCommand,
  type PortalEvent,
  type RoundMemory,
} from "../round/round.js";
import { AGENT_REASONS, AGENT_SCENARIOS } from "../twinfork-files.js";
import type { Pair } from "../types.js";
import type { ManagerPort } from "./manager-port.js";

export interface RoundDeps {
  /** Main checkout of the reviewed repo. */
  root: string;
  reviews: Reviews;
  /** The branch maps; a status-only portal has none. */
  branchmaps: BranchMaps | null;
  broadcast(event: string, data: unknown): void;
  /** Every scenario plays in the open compare screens (as `twinfork replay` does). */
  play(hash: string): void;
  /**
   * The map of the pair's commits computed and its files written into the review now — the
   * keeper's own work, which a read of the map or the review waits for (server.ts, `MapWrites`).
   */
  mapNow(p: Pair): void;
}

export function followRounds(manager: Pick<ManagerPort, "list" | "on">, deps: RoundDeps): void {
  // The pairs as the portal found them: their commits are the rounds the screens open on.
  const rounds = new Map(
    manager.list().flatMap((p): Array<[string, RoundMemory]> => {
      const sha = p.sides?.branch?.sha;
      // A pair on an older commit is not in a round of its commit: its round is the tip's.
      return sha && !p.older ? [[p.hash, { at: sha, up: sha, agent: p.snapshot?.agent }]] : [];
    }),
  );
  const run = (p: Pair, event: PortalEvent) => {
    const { memory, commands }: Decision<PortalCommand> = decide(rounds.get(p.hash) ?? {}, event);
    rounds.set(p.hash, memory);
    for (const c of commands) perform(p, c);
  };
  const perform = (p: Pair, c: PortalCommand) => {
    switch (c.type) {
      case "start-round":
        return void deps.reviews.startRound(p).catch(() => {});
      case "mark-up":
        return void deps.reviews.markUp(p).catch(() => {});
      case "absorb":
        return void deps.reviews.absorbAgent(p).catch(() => {});
      case "reread-reasons":
        return deps.broadcast("reasons", { hash: p.hash });
      case "reread-scenarios":
        return deps.broadcast("scenarios", { hash: p.hash });
      case "play":
        return deps.play(p.hash);
      case "forget-map":
        return deps.branchmaps?.forget(p.hash);
      case "compute-map":
        return deps.mapNow(p);
    }
  };

  manager.on("change", (p) => {
    run(p, {
      type: "pair",
      sha: p.sides.branch.sha,
      status: p.status,
      older: p.older !== undefined,
      agent: p.snapshot?.agent,
    });
    // Not the round's business (new code): the databases' new life drops the old clicks' items; a Postgres that was
    // down and is up again drops what the screen found meanwhile.
    void deps.reviews.dbFilled(p).catch(() => {});
    void deps.reviews.dbRevived(p).catch(() => {});
  });
  // A removed pair is forgotten: a review of the same branch later starts as a new pair, not as a
  // second round of the old one — and with a map of its own: the same hash, other ports,
  // maybe another review.
  manager.on("removed", (hash) => {
    rounds.delete(hash);
    deps.branchmaps?.forget(hash);
  });
  // The agent committed: what changed decides — its answers, its scenarios, new code. A git that
  // cannot say is taken as «nothing to play now»: no scenarios, or new code whose round plays them.
  manager.on("tip", (p, { from, to }) => {
    void (async () => {
      const own = await changedPaths(deps.root, from, to, [AGENT_SCENARIOS, AGENT_REASONS]).catch(
        (): string[] => [],
      );
      const reasons = own.includes(AGENT_REASONS);
      const scenarios = own.some((path) => path !== AGENT_REASONS);
      // The work of a snapshot, not committed or committed since, is no new code: no round of it comes.
      const code = await newCode(deps.root, p.sides.branch.sha, to).catch(() => true);
      run(p, { type: "tip", from, to, code, scenarios, reasons });
    })();
  });
}
