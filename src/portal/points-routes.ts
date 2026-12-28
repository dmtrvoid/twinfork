// Points of the pair's databases, mounted under /api/pairs/:hash:
//   POST points         {name?}: save both databases as a new point → {point}
//   POST points/reset   {point}: reset both databases to that point → {point}
//   POST data-step      {side, table, rows}: a scenario's data step in one version, from the portal's player — rows into that
//                       version's own database (src/db/rows.ts); 409 — it has none, 422 — Postgres refused, in its words
// Both answer once both versions are up again on their databases (the services restart). The list of
// points comes with the pair itself (`Pair.points`, the keeper's events).
import type { PairManager } from "../pairs/manager.js";
import { type PairCtx, type Route, readJson, send } from "../router.js";
import { DataStepSchema } from "../scenarios/format.js";
import { POINT_NAME_MAX as NAME_MAX } from "../text/points-words.js";
import type { Side } from "../types.js";
import { PAIR_PATH } from "./pair-route.js";

/** The keeper is about to write to a version's database itself; the result — it is done (`PairObserver.onWriting`). */
export type Writing = (hash: string, side: Side) => () => void;

export function pointRoutes(
  manager: Pick<PairManager, "savePoint" | "resetTo" | "putRows">,
  writing: Writing,
): Route<PairCtx>[] {
  return [
    {
      method: "POST",
      path: `${PAIR_PATH}/points`,
      handler: async ({ req, res, pair }) => {
        const { name } = (await readJson(req)) as { name?: unknown };
        if (name !== undefined && (typeof name !== "string" || name.length > NAME_MAX)) {
          return send(res, 400, { error: `name: text of up to ${NAME_MAX} characters` });
        }
        send(res, 200, { point: await manager.savePoint(pair.hash, name) });
      },
    },
    {
      method: "POST",
      path: `${PAIR_PATH}/points/reset`,
      handler: async ({ req, res, pair }) => {
        const { point } = (await readJson(req)) as { point?: unknown };
        if (typeof point !== "string" || !point) return send(res, 400, { error: "point required" });
        send(res, 200, { point: await manager.resetTo(pair.hash, point) });
      },
    },
    {
      method: "POST",
      path: `${PAIR_PATH}/data-step`,
      handler: async ({ req, res, pair }) => {
        const body = (await readJson(req)) as { side?: unknown };
        const { side } = body;
        const step = DataStepSchema.safeParse(body);
        if (side !== "base" && side !== "branch")
          return send(res, 400, { error: "side — base or branch" });
        if (!step.success)
          return send(res, 400, { error: step.error.issues[0]?.message ?? "not a data step" });
        const wrote = writing(pair.hash, side);
        const put = await manager
          .putRows(pair.hash, side, step.data.table, step.data.rows)
          .finally(wrote);
        send(res, 200, { put });
      },
    },
  ];
}
