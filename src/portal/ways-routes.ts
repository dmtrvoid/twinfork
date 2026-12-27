// Where the ways to the agent's changes led, tried out of sight by the panel that gets the review ready (use-ways.ts), under
// /api/pairs/:hash/ways:
//   GET  ways   {tried}: the last of them, {of, led}; null — none tried yet
//   POST ways   {of, led}: they were tried; `of` — what: the versions as they were started, and the ways of the telling
// In memory, one per pair: a window opened later does not try them again. It is no part of the review: nothing is written.
import { LED, type Led } from "../reasons/way.js";
import { type PairCtx, type Route, readJson, send } from "../router.js";
import { PAIR_PATH } from "./pair-route.js";

export interface TriedWays {
  of: string;
  led: Led[];
}

const MOST = 2000;
const isLed = (x: unknown): x is Led => (LED as readonly unknown[]).includes(x);

const unknown = (led: readonly Led[]) => led.filter((x) => x === "unchecked").length;

/** The rows, and what forgets a pair that is gone. */
export function waysRoutes(): { routes: Route<PairCtx>[]; forget(hash: string): void } {
  const tried = new Map<string, TriedWays>();
  const path = `${PAIR_PATH}/ways`;
  return {
    forget: (hash) => void tried.delete(hash),
    routes: [
      {
        method: "GET",
        path,
        handler: ({ res, pair }) => send(res, 200, { tried: tried.get(pair.hash) ?? null }),
      },
      {
        method: "POST",
        path,
        handler: async ({ req, res, pair }) => {
          const { of, led } = (await readJson(req)) as Record<string, unknown>;
          if (typeof of !== "string" || !of || of.length > 300)
            return send(res, 400, { error: "of: what was tried" });
          if (!Array.isArray(led) || led.length > MOST || !led.every(isLed))
            return send(res, 400, { error: `led: a list of ${LED.join(", ")}` });
          // Of one thing tried twice the word that knows more stands: a window left in the middle says «not checked» of the rest.
          const had = tried.get(pair.hash);
          if (had?.of !== of || unknown(led) < unknown(had.led)) tried.set(pair.hash, { of, led });
          send(res, 200, { ok: true });
        },
      },
    ],
  };
}
