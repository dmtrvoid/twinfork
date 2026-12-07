// Routes of the scenario layer, mounted by the portal under /api/pairs/:hash/{scenarios,replay}.
//   GET    scenarios                  list: {name, source, start, steps, error?}
//   GET    scenarios/:name            the file
//   PUT    scenarios/:name            save the person's scenario (validated)
//   POST   scenarios/:name/rename     {to}
//   DELETE scenarios/:name            the person's only
//   POST   replay                     «run all» from the CLI: {id}; the compare screen is told by SSE
//   GET    replay                     {pending: {id} | null} — a run nobody took yet (screen opened late)
//   POST   replay/:id/ack             the screen took the job: {accepted} — only the first one does
//   POST   replay/:id/result          the screen's verdict: {results, entries}
//   GET    replay/:id[?wait=1]        {state: waiting-screen | running | done, results?, entries?}
// The replay's life is the ReplayHub's; here only HTTP.
import { HttpError } from "../http-error.js";
import { type PairCtx, type Route, readJson, send } from "../router.js";
import { scenarioDirs } from "./dirs.js";
import type { ReplayHub } from "./replay-hub.js";
import { ResultSchema } from "./replay-hub.js";
import { ScenarioStore } from "./store.js";

export interface ScenarioRoutesDeps {
  /** Main checkout of the reviewed repo (where .twinfork/ lives). */
  root: string;
  hub: ReplayHub;
  /** Server-sent event to every open portal page. */
  broadcast(event: string, data: unknown): void;
}

const decode = (s: string): string => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

export function scenarioRoutes({ root, hub, broadcast }: ScenarioRoutesDeps): Route<PairCtx>[] {
  const storeOf = (ctx: PairCtx) => new ScenarioStore(scenarioDirs(ctx.pair, root));
  /** The pair's store and the scenario name of the route's path. */
  const named = (ctx: PairCtx) => ({ store: storeOf(ctx), name: decode(ctx.params.name ?? "") });
  const files = "/api/pairs/:hash/scenarios";
  const replay = "/api/pairs/:hash/replay";

  /** The run of the route's pair, or a 404 (unknown, expired or another pair's). */
  const runOf = ({ params, pair }: PairCtx): string => {
    const id = params.id ?? "";
    if (!hub.get(pair.hash, id)) throw new HttpError(404, `Run ${id} does not exist or expired`);
    return id;
  };

  return [
    { method: "GET", path: files, handler: (ctx) => send(ctx.res, 200, storeOf(ctx).list()) },
    {
      method: "GET",
      path: `${files}/:name`,
      handler: (ctx) => {
        const { store, name } = named(ctx);
        send(ctx.res, 200, store.read(name));
      },
    },
    {
      method: "PUT",
      path: `${files}/:name`,
      handler: async (ctx) => {
        const { store, name } = named(ctx);
        send(ctx.res, 200, store.save(name, await readJson(ctx.req)));
      },
    },
    {
      method: "DELETE",
      path: `${files}/:name`,
      handler: (ctx) => {
        const { store, name } = named(ctx);
        store.remove(name);
        send(ctx.res, 200, { ok: true });
      },
    },
    {
      method: "POST",
      path: `${files}/:name/rename`,
      handler: async (ctx) => {
        const body = (await readJson(ctx.req)) as { to?: unknown };
        if (typeof body.to !== "string") throw new HttpError(400, "Field “to” required");
        const { store, name } = named(ctx);
        send(ctx.res, 200, store.rename(name, body.to));
      },
    },
    // A screen opened after the command asks whether a run is waiting for it.
    {
      method: "GET",
      path: replay,
      handler: ({ res, pair }) => send(res, 200, { pending: hub.pending(pair.hash) }),
    },
    {
      method: "POST",
      path: replay,
      handler: ({ res, pair }) => {
        const run = hub.create(pair.hash);
        broadcast("replay", { hash: pair.hash, id: run.id });
        send(res, 200, run);
      },
    },
    {
      method: "GET",
      path: `${replay}/:id`,
      handler: async (ctx) => {
        const { res, pair, url } = ctx;
        const id = runOf(ctx);
        if (url.searchParams.get("wait")) {
          // A client that went away must not keep the poll (and its timer) alive.
          const gone = new AbortController();
          res.on("close", () => gone.abort());
          await hub.wait(pair.hash, id, gone.signal);
          if (res.destroyed) return;
        }
        send(res, 200, hub.get(pair.hash, id));
      },
    },
    {
      method: "POST",
      path: `${replay}/:id/ack`,
      handler: (ctx) => send(ctx.res, 200, { accepted: hub.ack(ctx.pair.hash, runOf(ctx)) }),
    },
    {
      method: "POST",
      path: `${replay}/:id/result`,
      handler: async (ctx) => {
        const id = runOf(ctx);
        const body = ResultSchema.safeParse(await readJson(ctx.req));
        if (!body.success) throw new HttpError(400, "Run result has the wrong shape");
        hub.finish(ctx.pair.hash, id, body.data);
        send(ctx.res, 200, { ok: true });
      },
    },
  ];
}
