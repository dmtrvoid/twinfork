// POST /api/pairs/:hash/service-logs {since: {base, branch: service → bytes} | null} → PairLogs: where the log of each service ends,
// and — asked with `since` — what it wrote after that place. For a change that is seen only there (compare/service-log.ts).
import { z } from "zod";
import type { PairLogs, ServiceLogs } from "../compare/service-log.js";
import { readServiceLogs } from "../pairs/service-logs.js";
import { type PairCtx, type Route, readJson, send } from "../router.js";
import { PAIR_PATH } from "./pair-route.js";

const Marks = z.record(z.string(), z.number().int().min(0));
const Body = z.object({ since: z.object({ base: Marks, branch: Marks }).nullable() });

export function serviceLogRoutes(): Route<PairCtx>[] {
  return [
    {
      method: "POST",
      path: `${PAIR_PATH}/service-logs`,
      handler: async ({ req, res, pair }) => {
        const body = Body.safeParse(await readJson(req));
        if (!body.success)
          return send(res, 400, { error: "since — bytes by service for base and branch, or null" });
        const { since } = body.data;
        const [base, branch] = await Promise.all(
          (["base", "branch"] as const).map(
            (side): Promise<ServiceLogs> =>
              readServiceLogs(pair.sides[side].logs, since?.[side] ?? null),
          ),
        );
        send(res, 200, { base, branch } as PairLogs);
      },
    },
  ];
}
