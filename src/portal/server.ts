// Portal HTTP API: the page, the pairs as JSON, live updates over SSE, and the actions
// behind the buttons. Localhost only, no accounts; what
// changes something is taken from the portal's own page or the CLI only (guard.ts).
// Every API route is one row of the route table below; the HTTP policy (JSON replies, body
// limits, errors → statuses) is router.ts's. The rows of a module come from its own file: the
// scenarios' (scenarios/routes.ts), the review's (review/routes.ts), «Summary» (summary-routes.ts),
// the branch map (branchmap-routes.ts), the compare screen (compare-routes.ts) and the points of
// the pair's databases (points-routes.ts); the pair's
// life and the page stay here.

import { existsSync, readFileSync } from "node:fs";
import { createServer, type Server, type ServerResponse } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { ADAPTERS } from "../adapters/registry.js";
import type { AgentSession } from "../adapters/types.js";
import { testsProof } from "../basetests/proof.js";
import { BranchMaps } from "../branchmap/service.js";
import { parseChoice } from "../compare/device-choice.js";
import { loadConfig } from "../config/load.js";
import { listBranches } from "../git/branches.js";
import { branchCommits, branchKnown, branchTip, localName, mainRef } from "../git/index.js";
import { type BaseTestsRunner, keyOf } from "../pairs/basetests.js";
import { readDevice, writeDevice } from "../pairs/device-setting.js";
import { LimitError } from "../pairs/manager.js";
import { Places } from "../places/service.js";
import { openUrl, tailFile } from "../proc.js";
import { reviewRoutes } from "../review/routes.js";
import { dropSelfAccept } from "../review/self-accept.js";
import { Reviews } from "../review/service.js";
import {
  notAllowed,
  type PairCtx,
  type RequestCtx,
  type Route,
  RouteTable,
  readJson,
  segments,
  send,
  sendError,
} from "../router.js";
import { scenarioDirs } from "../scenarios/dirs.js";
import type { ReplayHub } from "../scenarios/replay-hub.js";
import { scenarioRoutes } from "../scenarios/routes.js";
import { stateDir } from "../state.js";
import { type Pair, SIDES, type Side, STEP_IDS, type StepId } from "../types.js";
import { updateAvailable } from "../update/check.js";
import { packageVersion } from "../version.js";
import { branchmapRoutes } from "./branchmap-routes.js";
import { appLink, chatOf } from "./chat.js";
import { type CompareServices, compareRoutes, portalOrigin } from "./compare-routes.js";
import { newToken, refusal, tokenMeta } from "./guard.js";
import type { ManagerPort } from "./manager-port.js";
import { mapWrites } from "./map-writes.js";
import { noiseRoutes } from "./noise-routes.js";
import { placesRoutes } from "./places-routes.js";
import { pointRoutes } from "./points-routes.js";
import { followRounds } from "./round.js";
import { summaryRoutes } from "./summary-routes.js";
import { rootMeta } from "./token.js";
import { startAgent, wakeStateOf } from "./wake.js";

/** The built React app (dist/portal/app next to the compiled server). */
const APP_DIR = fileURLToPath(new URL("./app/", import.meta.url));

/** The runner's state of the tests when it is of the pair's commits as they are now. */
const testsOfPair = (r: Pick<BaseTestsRunner, "get">, p: Pair) => {
  const t = r.get(p.hash);
  return t?.key === keyOf(p) ? t : undefined;
};

/**
 * `Host` names the machine by its address rather than `localhost`. The guard lets only these two
 * names in (refusal.ts), so 127.0.0.1 is the only other one that reaches a page.
 */
const onNumericLoopback = (host: string | undefined) => host?.startsWith("127.0.0.1:") ?? false;

const TYPES: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8",
};

export type { CompareServices };

/** How often the keeper looks whether its reviews' drafts are still on disk. */
const DRAFT_CHECK_MS = 2_000;

export interface PortalOptions {
  /** Folder of the built app; tests point it at dist-test/portal/app (scripts/build-web.ts). */
  appDir?: string;
  /** Proxies and backend watching for the compare screen; without them its routes answer 503. */
  compare?: CompareServices;
  /** Replays started by `twinfork replay`: one hub per portal. */
  replays: ReplayHub;
  /**
   * What a changing request must carry (guard.ts); the keeper writes it to daemon.json for the
   * CLI. Without one the portal makes its own — the page gets it either way.
   */
  token?: string;
}

/**
 * A hashed asset of the app, or index.html for every page route (the app routes itself), with
 * the portal's token in it.
 */
function serveApp(
  res: ServerResponse,
  appDir: string,
  pathname: string,
  token: string,
  root: string,
) {
  if (pathname.startsWith("/assets/")) {
    const file = normalize(join(appDir, pathname));
    if (!file.startsWith(appDir) || !existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      "content-type": TYPES[extname(file)] ?? "application/octet-stream",
      "cache-control": "public, max-age=31536000, immutable",
    });
    res.end(readFileSync(file));
    return;
  }
  const index = join(appDir, "index.html");
  if (!existsSync(index)) {
    res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
    res.end(`portal is not built: ${index} is missing — run npm run build`);
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  res.end(
    readFileSync(index, "utf8").replace("<head>", `<head>${tokenMeta(token)}${rootMeta(root)}`),
  );
}

export function createPortal(
  manager: ManagerPort,
  meta: { repo: string; root: string },
  opts: PortalOptions,
): Server {
  const appDir = opts.appDir ?? APP_DIR;
  const installed = packageVersion();
  const token = opts.token ?? newToken();
  const compare = opts.compare;
  const clients = new Set<ServerResponse>();
  const broadcast = (event: string, data: unknown) => {
    const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const c of clients) c.write(msg);
  };
  // A pair's word goes out once what the keeper did with its proxies on it is done (they are in
  // line, so its words keep their order): a screen loads its frames anew on «up again» at the
  // addresses they had, and the proxies must be back there by then (ProxyRegistry.settled). The
  // pair is said as it was at the event.
  const sayOf = (hash: string, event: string, data: unknown) => {
    const msg = structuredClone(data);
    if (!compare) return broadcast(event, msg);
    void compare.proxies.settled(hash).then(() => broadcast(event, msg));
  };
  manager.on("change", (p) => sayOf(p.hash, "pair", p));
  /** The pairs whose branch «Discard» deletes: their screens must not say that it stays. */
  const discarding = new Set<string>();
  manager.on("removed", (hash) =>
    sayOf(hash, "removed", { hash, ...(discarding.has(hash) ? { discarded: true } : {}) }),
  );
  /** Every scenario plays in the open compare screens (as `twinfork replay` does). */
  const playScenarios = (hash: string) => {
    const run = opts.replays.create(hash);
    broadcast("replay", { hash, id: run.id });
  };

  const sessions = new Map<string, AgentSession>();
  const agentState = (agent: string) => join(stateDir(meta.root, "adapters"), agent);
  const wakeAs = (p: Pair) => wakeStateOf(sessions.values(), p.branch, agentState);
  // «accept such edits by themselves» is gone — its file is put away
  // as the keeper starts; what it accepted goes back to the decisions as each review loads (Reviews, `takeBackByItself`).
  dropSelfAccept(meta.root);
  const reviews = new Reviews({
    root: meta.root,
    scenarioDirs: (p) => scenarioDirs(p, meta.root),
    // Only a discard asks: the branch is deleted already.
    removePair: (hash) => {
      discarding.add(hash);
      return manager.remove(hash).finally(() => discarding.delete(hash));
    },
  });
  const branchmaps = compare
    ? new BranchMaps({
        root: meta.root,
        config: () => loadConfig(meta.root),
        webServices: (p) => compare.proxies.webServices(p, loadConfig(meta.root)),
        served: (p, side, app, paths) => compare.proxies.served(p.hash, side, app, paths),
        // The map opens the review for a read — its GET needs no token; what the map
        // writes into the review (its files, `comparedAt`) comes from its own recomputes only.
        reviewOf: (p) => reviews.look(p),
        broadcast,
        // What the pair's observer saw — the map ties an API file to the pages by them.
        requestsSeen: (p, side, from, to) =>
          compare.backend.observer(p.hash)?.requestsBetween(side, from, to) ?? [],
        documentAfter: (p, side, t) => compare.backend.observer(p.hash)?.documentAfter(side, t),
        tests: {
          // The run of the pair's commits once it ended: an edit's proof changes with it.
          key: (p) => {
            const t = testsOfPair(compare.basetests, p);
            return t ? `${t.phase}:${t.endedAt ?? ""}` : "";
          },
          proof: (p, files) => testsProof(files, testsOfPair(compare.basetests, p)),
        },
      })
    : null;
  // A run of the tests ended: what they say of each edit goes to the review (basetests/proof.ts).
  if (compare && branchmaps) compare.basetests.on("change", (hash) => branchmaps.retest(hash));
  const maps = mapWrites(branchmaps);
  const places = branchmaps
    ? new Places({ placesOf: (p) => branchmaps.places(p), broadcast })
    : null;
  manager.on("removed", (hash) => places?.forget(hash));
  // The round: a new commit of the branch, the pair up on it (src/round/round.ts decides).
  followRounds(manager, {
    root: meta.root,
    reviews,
    branchmaps,
    broadcast,
    play: playScenarios,
    mapNow: maps.now,
  });
  // A pair found up at the keeper's start says no «change» — the map of its round is the keeper's
  // to write now, as for a pair that comes up (`compute-map`), not at the first frame's report. One on an older commit is
  // looked at, not reviewed.
  for (const p of manager.list()) if (p.status === "ready" && !p.older) maps.now(p);

  /** A start's answer: the pair, or 409 naming the oldest live pair when the limit is reached. */
  const started = async (res: ServerResponse, start: () => Promise<Pair>) => {
    try {
      send(res, 200, { state: "started", pair: await start() });
    } catch (e) {
      if (!(e instanceof LimitError)) throw e;
      send(res, 409, { state: "limit", error: e.message, oldest: e.oldest, live: e.live });
    }
  };

  const pairs = "/api/pairs";
  const pair = `${pairs}/:hash`;
  /** How many of the branch's newest commits the commit pill lists. */
  const COMMITS_LISTED = 50;
  // A POST that only acts on the pair and answers {ok: true}.
  const act = (name: string, run: (ctx: PairCtx) => Promise<void> | void): Route<PairCtx> => ({
    method: "POST",
    path: `${pair}/${name}`,
    handler: async (ctx) => {
      await run(ctx);
      send(ctx.res, 200, { ok: true });
    },
  });

  const table = new RouteTable().add(
    {
      method: "GET",
      path: "/api/health",
      handler: ({ res }) => send(res, 200, { ok: true, root: meta.root }),
    },
    {
      method: "GET",
      path: "/api/meta",
      handler: async ({ res }) =>
        send(res, 200, {
          ...meta,
          running: manager.runningCount(),
          login: loadConfig(meta.root).login?.user ?? null,
          update: await updateAvailable({ installed, background: true }),
        }),
    },
    {
      method: "GET",
      path: "/api/device",
      handler: ({ res }) => send(res, 200, readDevice(meta.root)),
    },
    {
      method: "POST",
      path: "/api/device",
      handler: async ({ req, res }) => {
        const body = await readJson(req);
        // Read back as the screen reads it: an unknown model or a size out of limits is not stored as it came.
        const choice = parseChoice(JSON.stringify(body));
        try {
          writeDevice(meta.root, choice);
        } catch {
          return send(res, 500, { error: "the choice could not be saved" });
        }
        send(res, 200, choice);
      },
    },
    {
      method: "GET",
      path: "/api/events",
      handler: ({ req, res }) => {
        res.writeHead(200, {
          "content-type": "text/event-stream",
          "cache-control": "no-cache",
          connection: "keep-alive",
        });
        res.write(`event: pairs\ndata: ${JSON.stringify(manager.list())}\n\n`);
        clients.add(res);
        const ping = setInterval(() => res.write(": ping\n\n"), 15_000);
        req.on("close", () => {
          clearInterval(ping);
          clients.delete(res);
        });
      },
    },
    { method: "GET", path: pairs, handler: ({ res }) => send(res, 200, manager.list()) },
    // The branches a review can start from (the screen «Branches»).
    {
      method: "GET",
      path: "/api/branches",
      handler: async ({ res }) => {
        // A branch with an agent on it is listed, and says so, before its first change.
        const on = [...sessions.values()];
        const list = await listBranches(meta.root, new Set(on.map((s) => s.branch)));
        const agents = (b: string) =>
          on.filter((s) => s.branch === b).map(({ id, agent, seenAt }) => ({ id, agent, seenAt }));
        send(
          res,
          200,
          list.map((b) => ({ ...b, agents: agents(b.name) })),
        );
      },
    },
    // Is the branch in the repository at all (local, or a remote's): `/review/<branch>` with no review says «not found»
    // for a branch that is not.
    {
      method: "GET",
      path: "/api/branches/known",
      handler: async ({ res, url }) =>
        send(res, 200, { known: await branchKnown(meta.root, url.searchParams.get("name") ?? "") }),
    },
    // Agent sessions (adapters say which branch a session works on; the narrow window warns
    // when it shows another one).
    {
      method: "PUT",
      path: "/api/sessions/:id",
      handler: async ({ req, res, params }) => {
        const body = (await readJson(req)) as Record<string, unknown>;
        if (typeof body.branch !== "string" || typeof body.agent !== "string") {
          return send(res, 400, { error: "branch and agent required" });
        }
        const chat = appLink(body.agent, body.chat);
        const s: AgentSession = {
          id: params.id ?? "",
          agent: body.agent,
          dir: typeof body.dir === "string" ? body.dir : "",
          branch: body.branch,
          seenAt: Date.now(),
          ...(chat ? { chat } : {}),
        };
        sessions.set(s.id, s);
        send(res, 200, s);
      },
    },
    // The session ended (its agent's SessionEnd): the branch no longer has it.
    {
      method: "DELETE",
      path: "/api/sessions/:id",
      handler: ({ res, params }) => {
        sessions.delete(params.id ?? "");
        send(res, 200, {});
      },
    },
    {
      method: "GET",
      path: "/api/sessions/:id",
      handler: ({ res, params }) => {
        const s = sessions.get(params.id ?? "");
        return s ? send(res, 200, s) : send(res, 404, { error: "no session" });
      },
    },
    // Start a review of a branch: `twinfork review`, the agent adapters and «Start review».
    {
      method: "POST",
      path: pairs,
      handler: async ({ req, res }) => {
        const body = (await readJson(req)) as Record<string, unknown>;
        if (typeof body.branch !== "string" || !body.branch) {
          return send(res, 400, { error: "branch required" });
        }
        await started(res, () =>
          manager.create({
            branch: body.branch as string,
            mode: body.mode === "recreate" ? "recreate" : "reuse",
            stop: typeof body.stop === "string" ? body.stop : undefined,
            ...(body.committed === true ? { committed: true } : {}),
          }),
        );
      },
    },
    { method: "GET", path: pair, handler: ({ res, pair }: PairCtx) => send(res, 200, pair) },
    ...scenarioRoutes({
      root: meta.root,
      hub: opts.replays,
      broadcast,
    }),
    ...reviewRoutes({
      root: meta.root,
      broadcast,
      storeOf: (p) => reviews.storeOf(p),
      look: (p) => reviews.look(p),
      written: (p) => maps.written(p.hash),
      ...(branchmaps ? { unsee: (p: Pair) => branchmaps.unsee(p) } : {}),
      returnWork: async (p, o) => {
        const woke = wakeAs(p);
        const done = await reviews.returnWork(p, o);
        // Nobody listens and the session ended: the comments are in the branch now, continue it —
        // and say if that failed (an expired login, say), the person types the command instead.
        const agent = woke === "start" ? await startAgent(p.branch, agentState) : null;
        return agent ? { ...done, agent } : done;
      },
      wakeState: async (p) => wakeAs(p),
      agentOf: (p) => {
        const on =
          [...sessions.values()].some((x) => x.branch === p.branch) || wakeAs(p) !== "none";
        if (on) return { on, connect: [] };
        // What this machine still lacks for an agent to show up; nothing lacks — how to install it at all.
        const root = fileURLToPath(new URL("../..", import.meta.url));
        const lacks = ADAPTERS.flatMap((a) => a.check?.(root) ?? []);
        return {
          on,
          connect: lacks.length ? lacks : ADAPTERS.flatMap((a) => a.install?.(root) ?? []),
        };
      },
      hasChat: (p) => chatOf(sessions.values(), p.branch) !== null,
      openChat: async (p) => {
        const link = chatOf(sessions.values(), p.branch);
        return link ? openUrl(link) : false;
      },
      // A refusal of a round not checked names the review's compare screen, on the origin the portal is reached at —
      // to the command line; a page of the portal (it sends an Origin, the guard let only its own in) is that screen.
      merge: (p, force, req, seen, checked) =>
        reviews.merge(
          p,
          force,
          req.headers.origin === undefined ? `${portalOrigin(req)}/pair/${p.hash}/compare` : null,
          seen,
          req.headers.origin !== undefined,
          checked,
        ),
      discard: (p) => reviews.discard(p),
    }),
    ...summaryRoutes({ reviews }),
    ...pointRoutes(manager),
    ...branchmapRoutes(branchmaps, maps.written),
    ...placesRoutes(meta.root, places && compare ? { places, proxies: compare.proxies } : null),
    ...compareRoutes(meta.root, compare),
    ...noiseRoutes(meta.root, (hash) => compare?.backend.observer(hash)?.noisyFields() ?? []),
    // /logs/:side/:name — full log of a step or a service
    {
      method: "GET",
      path: `${pair}/logs/:side/:name`,
      handler: ({ res, pair, params }: PairCtx) => {
        const side = params.side as Side;
        const name = params.name ?? "";
        if (!SIDES.includes(side) || !/^[a-z0-9-]+$/.test(name)) {
          return send(res, 400, { error: "bad log" });
        }
        const file = join(pair.sides[side].logs, `${name}.log`);
        res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
        res.end(tailFile(file, 2000).join("\n"));
      },
    },
    act("stop", ({ pair }) => manager.stop(pair.hash)),
    {
      method: "POST",
      path: `${pair}/start`,
      handler: async ({ req, res, pair }: PairCtx) => {
        const body = (await readJson(req)) as Record<string, unknown>;
        const stop = typeof body.stop === "string" ? body.stop : undefined;
        await started(res, () => manager.start(pair.hash, stop));
      },
    },
    // «Follow the branch» — a stopped review starts itself on the branch's new code.
    {
      method: "POST",
      path: `${pair}/auto-follow`,
      handler: async ({ req, res, pair }: PairCtx) => {
        const body = (await readJson(req)) as Record<string, unknown>;
        if (typeof body.on !== "boolean") return send(res, 400, { error: "on — true or false" });
        send(res, 200, await manager.setAutoFollow(pair.hash, body.on));
      },
    },
    // «Always show latest» — the keeper takes the folder's quiet edits as a snapshot.
    {
      method: "POST",
      path: `${pair}/follow-edits`,
      handler: async ({ req, res, pair }: PairCtx) => {
        const body = (await readJson(req)) as Record<string, unknown>;
        if (typeof body.on !== "boolean") return send(res, 400, { error: "on — true or false" });
        send(res, 200, await manager.setFollowEdits(pair.hash, body.on));
      },
    },
    // `clean`: the pair goes, then its review to the archive; the answer says what was archived.
    {
      method: "POST",
      path: `${pair}/delete`,
      handler: async ({ res, pair }: PairCtx) => {
        await manager.remove(pair.hash);
        const tip = (await branchTip(meta.root, pair.branch)) ?? pair.sides.branch.sha;
        send(res, 200, { ok: true, archived: reviews.archive(pair, tip) ?? undefined });
      },
    },
    // The branch's commits for the commit pill, newest first — `main..tip`.
    {
      method: "GET",
      path: `${pair}/commits`,
      handler: async ({ res, pair }: PairCtx) => {
        const [main, tip] = await Promise.all([
          mainRef(meta.root),
          branchTip(meta.root, pair.branch),
        ]);
        if (!tip) return send(res, 404, { error: `no branch ${pair.branch}` });
        const commits = await branchCommits(meta.root, tip, main, COMMITS_LISTED);
        send(res, 200, { tip, main: localName(main), commits });
      },
    },
    // The branch version goes to an older commit of the branch (`sha`) or back to its tip (`sha: null`).
    {
      method: "POST",
      path: `${pair}/hold`,
      handler: async ({ req, res, pair }: PairCtx) => {
        const body = (await readJson(req)) as Record<string, unknown>;
        const sha = body.sha;
        if (sha !== null && (typeof sha !== "string" || !/^[0-9a-f]{4,40}$/.test(sha))) {
          return send(res, 400, { error: "sha — a commit of the branch, or null for its tip" });
        }
        await started(res, () =>
          manager.create({ branch: pair.branch, mode: "reuse", ...(sha ? { at: sha } : {}) }),
        );
      },
    },
    {
      method: "POST",
      path: `${pair}/retry`,
      handler: async ({ req, res, pair }: PairCtx) => {
        const body = (await readJson(req)) as Record<string, unknown>;
        const side = body.side as Side;
        const step = body.step as StepId;
        if (!SIDES.includes(side) || !STEP_IDS.includes(step)) {
          return send(res, 400, { error: "bad step" });
        }
        // Answered once the pair's turn came: a pair removed meanwhile is a 404, not «ok».
        await manager.retry(pair.hash, side, step);
        send(res, 200, { ok: true });
      },
    },
  );

  /** A request no row fits: the app's page, or the reason it has no answer. */
  const unmatched = ({ req, res, url }: RequestCtx) => {
    const parts = segments(url.pathname);
    if (parts[0] !== "api") {
      if (req.method !== "GET") return notAllowed(res);
      // One address for the pages: the portal origin is what the versions' frames
      // are allowed to sit in, so a tab at 127.0.0.1 would pull the frames away from one at localhost.
      if (onNumericLoopback(req.headers.host)) {
        res.writeHead(302, { location: `${portalOrigin(req)}${req.url ?? "/"}` });
        return void res.end();
      }
      return serveApp(res, appDir, url.pathname, token, meta.root);
    }
    if (parts[1] !== "pairs") return send(res, 404, { error: "not found" });
    const hash = parts[2] ?? "";
    if (!manager.get(hash)) return send(res, 404, { error: `no pair ${hash}` });
    send(res, 404, { error: `unknown action ${parts[3]}` });
  };

  const server = createServer(async (req, res) => {
    // No page of another site frames the portal: «Merge» and «Discard» are not for clicking blind.
    res.setHeader("content-security-policy", "frame-ancestors 'none'");
    res.setHeader("x-frame-options", "DENY");
    try {
      const why = refusal(req, req.socket.localPort ?? 0, token);
      if (why) return send(res, 403, { error: `Refused: ${why}` });
      const url = new URL(req.url ?? "/", "http://localhost");
      const found = table.match(req.method ?? "GET", url.pathname);
      const ctx: RequestCtx = { req, res, url, params: found?.params ?? {} };
      if (!found) return await unmatched(ctx);
      // A path with `:hash` is about that pair, and says so when there is none — whatever the method.
      if (ctx.params.hash !== undefined) {
        const target = manager.get(ctx.params.hash);
        if (!target) return send(res, 404, { error: `no pair ${ctx.params.hash}` });
        (ctx as PairCtx).pair = target;
      }
      // The path is there, but under other methods.
      if (!found.route) return notAllowed(res);
      await found.route.handler(ctx);
    } catch (e) {
      sendError(res, e);
    }
  });
  // The drafts of the reviews this keeper holds are looked at as the keeper looks at its daemon.json (`keep` in
  // src/daemon.ts): one that `git clean -fdx` took is written back from memory. A look at what the keeper holds is a
  // file's existence: nothing to it.
  const keepDrafts = setInterval(() => void reviews.restoreGone(), DRAFT_CHECK_MS);
  keepDrafts.unref();
  server.on("close", () => clearInterval(keepDrafts));
  return server;
}
