// What the portal's route modules (summary, branch map, compare screen) share: a path under one
// pair, and a row that needs a service the portal may not have. The route table itself stays
// router.ts's; the modules only hand it rows.
import { type PairCtx, type Route, send } from "../router.js";

/** The base of every route about one pair. */
export const PAIR_PATH = "/api/pairs/:hash";

/**
 * A row under the pair that runs with a service; a portal started without it (a status-only
 * portal has no proxies, no backend, no branch maps) answers 503.
 */
export function liveRow<L>(
  live: L | null | undefined,
  method: string,
  name: string,
  run: (ctx: PairCtx, live: L) => Promise<void> | void,
): Route<PairCtx> {
  return {
    method,
    path: `${PAIR_PATH}/${name}`,
    handler: (ctx) =>
      live ? run(ctx, live) : send(ctx.res, 503, { error: "no proxies in this portal" }),
  };
}
