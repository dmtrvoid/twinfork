// The branch map, mounted by the portal under /api/pairs/:hash/{branchmap,loaded,drawn}:
//   GET  branchmap   changed files of the branch and where they show; writes nothing — a GET needs no token, any page
//                    can send it: the files reach the review from the keeper's own work
//                    (the pair up, a frame's report under the token, a change of the review); the map the keeper is
//                    writing now is waited for, so no reader sees files the review does not have yet (map-writes.ts)
//   POST loaded      {side, path, urls, app?}: files a document of a version loaded on a page
//   POST drawn       {side, path, urls, app?, passing?}: files of the React components it drew there; `passing` — only in a passing snapshot, a hover
//   POST parted      {on}: the versions diverged on the screen, or no longer are: while they are, no
//                    page becomes seen
// A portal without branch maps (status only) answers 503.
import type { BranchMaps } from "../branchmap/service.js";
import { type PairCtx, type Route, readJson, send } from "../router.js";
import { SIDES, type Side } from "../types.js";
import { liveRow } from "./pair-route.js";

/** The agent's report of a page's paths, in which app: `loaded` and `drawn` take the same body. */
const report =
  (to: "loaded" | "drawn") =>
  async ({ req, res, pair }: PairCtx, live: BranchMaps) => {
    const body = (await readJson(req)) as Record<string, unknown>;
    const side = body.side as Side;
    const urls = body.urls;
    if (!SIDES.includes(side) || typeof body.path !== "string" || !Array.isArray(urls)) {
      return send(res, 400, { error: "bad report" });
    }
    const app = typeof body.app === "string" ? body.app : undefined;
    // Drawn only in a passing snapshot (a hover).
    if (to === "drawn")
      await live.drawn(pair, side, body.path, urls.map(String), app, body.passing === true);
    else await live.loaded(pair, side, body.path, urls.map(String), app);
    send(res, 200, { ok: true });
  };

/** `written` — settles once the map the keeper is writing for the pair is in its review (MapWrites, map-writes.ts). */
export function branchmapRoutes(
  maps: BranchMaps | null,
  written: (hash: string) => Promise<void> = async () => {},
): Route<PairCtx>[] {
  return [
    liveRow(maps, "GET", "branchmap", async ({ res, pair }, live) => {
      await written(pair.hash);
      send(res, 200, await live.get(pair, true));
    }),
    liveRow(maps, "POST", "loaded", report("loaded")),
    liveRow(maps, "POST", "drawn", report("drawn")),
    liveRow(maps, "POST", "parted", async ({ req, res, pair }, live) => {
      const body = (await readJson(req)) as Record<string, unknown>;
      if (typeof body.on !== "boolean") return send(res, 400, { error: "on — true or false" });
      await live.parted(pair, body.on);
      send(res, 200, { ok: true });
    }),
  ];
}
