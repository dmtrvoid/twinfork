// «Summary» of the review, mounted by the portal under /api/pairs/:hash/summary:
//   GET  summary/input   what «Summary» would send; no call to the API
//   POST summary         {hash}: the summary of the review (Anthropic API)
import type { Reviews } from "../review/service.js";
import { type PairCtx, type Route, readJson, send } from "../router.js";
import { PAIR_PATH } from "./pair-route.js";

export interface SummaryRoutesDeps {
  reviews: Pick<Reviews, "summary" | "summaryPreview">;
}

export function summaryRoutes({ reviews }: SummaryRoutesDeps): Route<PairCtx>[] {
  return [
    {
      method: "GET",
      path: `${PAIR_PATH}/summary/input`,
      handler: async ({ res, pair }) => send(res, 200, await reviews.summaryPreview(pair)),
    },
    {
      method: "POST",
      path: `${PAIR_PATH}/summary`,
      handler: async ({ req, res, pair }) => {
        // The hash of the text the person was shown: «exactly what goes».
        const { hash } = (await readJson(req)) as { hash?: unknown };
        if (typeof hash !== "string" || !hash) {
          return send(res, 400, { error: "hash of the shown text required" });
        }
        send(res, 200, await reviews.summary(pair, hash));
      },
    },
  ];
}
