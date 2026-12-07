// Points of the pair's databases, mounted under /api/pairs/:hash:
//   POST points         {name?}: save both databases as a new point → {point}
//   POST points/reset   {point}: reset both databases to that point → {point}
// Both answer once both versions are up again on their databases (the services restart). The list of
// points comes with the pair itself (`Pair.points`, the keeper's events).
import type { PairManager } from "../pairs/manager.js";
import { type PairCtx, type Route, readJson, send } from "../router.js";
import { POINT_NAME_MAX as NAME_MAX } from "../text/points-words.js";
import { PAIR_PATH } from "./pair-route.js";

export function pointRoutes(manager: Pick<PairManager, "savePoint" | "resetTo">): Route<PairCtx>[] {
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
  ];
}
