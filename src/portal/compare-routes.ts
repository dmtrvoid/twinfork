// The routes of the compare screen, mounted by the portal under /api/pairs/:hash/…; they need the
// proxies and the backend watching, and a status-only portal answers 503.
//   POST login      {on}: the login mode of the pair — the versions sign in with the test user (`on`)
//                   or open anonymous; a change, so a POST under the token. /view only reads it
//        login/guest {on}: logged out while a change only a guest sees is shown, whatever the mode
//   GET  view       proxies of both versions for the screen
//   GET  answers    what each version's proxy last gave a page request (why its agent is silent)
//   POST answer-rules  {method?, path, state}: a scenario's answer step, from the portal's player — the only way a
//                   rule reaches the pair's proxies (the page of a version could say anything the
//                   agent says); 409 — the pair has no proxies running
//   GET  probe      the branch's probe ports — per web service with a data file the branch changed, `{apps}`
//                   (ProxyRegistry.probeView); 409 — the pair's proxies are not up
//   POST probe-swap {variant}: how the probe ports move the data files from now on (src/data/perturb.ts); 409 — no probe up
//   GET  proxy-trace  the last events of each version's proxies, a line each (src/proxy/trace.ts): a red step
//                   of the tutorial keeps them beside the services' logs
//   POST actions    one observed action (ObservedAction, as the session closed it) → its findings;
//                   a timed-out page load answers once a version's slow page came (backend/observer.ts)
//   POST wrote      {t0, t1}: what each version wrote over that span — writing requests, rows grown (WroteFact; a part
//                   not known is null): the «Decide» journal's «the step wrote nothing» (src/compare/decide-log.ts)
//   POST data-was   {whose, settle?}: the time since the last such word was a play's, nobody's, a sign-in's out of sight or the person's (DataWriter)
//                   → what wrote to the databases so far (DataFacts); null — the versions have none.
//                   `settle` — the requests under way end first (src/backend/data-ledger.ts)
//   POST requests   each version's data requests in its window, what was asked and answered, the
//                   noise of each next to it (the project's marked fields too, noise-routes.ts)
//   GET  schema     schema of base against branch, one change per item
//   GET  basetests  the state of the tests of base on the branch's code: `{on, state}`; POST — run them again;
//        basetests/stop, basetests/mode `{mode}`, basetests/auto `{on}`
import type { IncomingMessage } from "node:http";
import { NOTHING_FOUND } from "../backend/observer.js";
import type { PairBackend } from "../backend/pair-backend.js";
import {
  DATA_WRITERS,
  type ObservedAction,
  type RequestWindows,
  UNKNOWN_DATA,
  type WroteFact,
} from "../backend/types.js";
import type { BaseTestsReply } from "../basetests/types.js";
import { changedFiles, serviceDirs } from "../branchmap/diff.js";
import { detectMobile } from "../compare/mobile-hint.js";
import { loadConfig } from "../config/load.js";
import { readMarks } from "../config/noise.js";
import { parseVariant } from "../data/perturb.js";
import type { BaseTestsRunner } from "../pairs/basetests.js";
import { isTestsMode, setTestsMode } from "../pairs/tests-mode.js";
import { parseRule } from "../proxy/answers.js";
import { NotReadyError, type ProxyRegistry } from "../proxy/registry.js";
import { type PairCtx, type Route, readJson, send } from "../router.js";
import { type Pair, SIDES } from "../types.js";
import { liveRow } from "./pair-route.js";

/** No observer for the pair: nothing of what it wrote is known. */
const UNKNOWN_WROTE: WroteFact = {
  requests: { base: null, branch: null },
  rows: { base: null, branch: null },
};

/** What the compare screen's routes work on (a status-only portal has none of it). */
export interface CompareServices {
  proxies: ProxyRegistry;
  backend: PairBackend;
  /** Tests of base on the branch's code, run in the background by the keeper. */
  basetests: BaseTestsRunner;
}

/**
 * The one origin the portal's pages and the frames of the versions use:
 * `localhost` and the port of the socket the request came in on — not what `Host` says.
 */
export const portalOrigin = (req: IncomingMessage) => `http://localhost:${req.socket.localPort}`;

/** A span of time in each version, as the session sends it; the cursor `after`, if any, a number. */
const isWindows = (w: unknown): w is RequestWindows =>
  typeof w === "object" &&
  w !== null &&
  SIDES.every((s) => {
    const x = (w as Record<string, { t0?: unknown; t1?: unknown; after?: unknown } | undefined>)[s];
    return (
      typeof x?.t0 === "number" &&
      typeof x.t1 === "number" &&
      (x.after === undefined || typeof x.after === "number")
    );
  });

/** An observed action as the session closed it (the body of POST actions, whole). */
const isObservedAction = (a: unknown): a is ObservedAction => {
  if (typeof a !== "object" || a === null) return false;
  const { act, windows, oneSided, timedOut, noElement } = a as Record<string, unknown>;
  return (
    typeof act === "number" &&
    isWindows(windows) &&
    typeof oneSided === "boolean" &&
    (timedOut === undefined || timedOut === true) &&
    (noElement === undefined ||
      (typeof noElement === "object" &&
        noElement !== null &&
        typeof (noElement as { subject?: unknown }).subject === "string"))
  );
};

/** The pair's tests run (the config's `test`, or the project's own with no line there); a config that does not read says no. */
function testsOn(runner: BaseTestsRunner, pair: Pair): boolean {
  try {
    return !!runner.testOf(pair);
  } catch {
    return false;
  }
}

export function compareRoutes(
  root: string,
  compare: CompareServices | undefined,
): Route<PairCtx>[] {
  return [
    liveRow(compare, "POST", "login", async ({ req, res, pair }, live) => {
      const { on } = (await readJson(req)) as { on?: unknown };
      if (typeof on !== "boolean") return send(res, 400, { error: "on: true or false required" });
      live.proxies.setLogin(pair, loadConfig(root), on);
      send(res, 200, { ok: true });
    }),
    liveRow(compare, "POST", "login/guest", async ({ req, res, pair }, live) => {
      const { on } = (await readJson(req)) as { on?: unknown };
      if (typeof on !== "boolean") return send(res, 400, { error: "on: true or false required" });
      live.proxies.setGuest(pair, loadConfig(root), on);
      send(res, 200, { ok: true });
    }),
    liveRow(compare, "GET", "view", async ({ req, res, pair }, live) => {
      try {
        send(res, 200, await live.proxies.view(pair, loadConfig(root), portalOrigin(req)));
      } catch (e) {
        if (e instanceof NotReadyError) return send(res, 409, { error: e.message });
        throw e;
      }
    }),
    // Does the base's web service look like a phone's app: asked of its own port, never through the proxy.
    liveRow(compare, "GET", "mobile-hint", async ({ req, res, pair }, live) => {
      void live;
      const service = new URL(req.url ?? "", "http://x").searchParams.get("service") ?? "";
      const port = Object.hasOwn(pair.sides.base.ports, service)
        ? pair.sides.base.ports[service]
        : undefined;
      if (port === undefined) return send(res, 404, { error: "no such service" });
      send(res, 200, { reason: await detectMobile(port) });
    }),
    liveRow(compare, "GET", "answers", async ({ res, pair }, live) =>
      send(res, 200, live.proxies.answers(pair.hash)),
    ),
    liveRow(compare, "POST", "answer-rules", async ({ req, res, pair }, live) => {
      const rule = parseRule(await readJson(req));
      if (typeof rule === "string") return send(res, 400, { error: `not an answer rule: ${rule}` });
      if (!live.proxies.setAnswer(pair.hash, rule))
        return send(res, 409, { error: "the pair's proxies are not running" });
      send(res, 200, { ok: true });
    }),
    liveRow(compare, "POST", "clock", async ({ req, res, pair }, live) => {
      const { shift } = ((await readJson(req)) ?? {}) as { shift?: unknown };
      if (shift !== null && !Number.isSafeInteger(shift))
        return send(res, 400, { error: "shift — how far the clock is moved, ms, or null" });
      if (!live.proxies.setClock(pair.hash, shift as number | null))
        return send(res, 409, { error: "the pair's proxies are not running" });
      send(res, 200, { ok: true });
    }),
    liveRow(compare, "GET", "probe", async ({ res, pair }, live) => {
      try {
        const config = loadConfig(root);
        const changed = await changedFiles(
          root,
          pair.sides.base.sha,
          pair.sides.branch.sha,
          serviceDirs(config.services),
        );
        const paths = changed.filter((f) => f.status !== "deleted").map((f) => f.path);
        const apps = await live.proxies.probeView(pair, config, paths);
        send(res, 200, { apps });
      } catch (e) {
        if (e instanceof NotReadyError) return send(res, 409, { error: e.message });
        throw e;
      }
    }),
    liveRow(compare, "POST", "probe-swap", async ({ req, res, pair }, live) => {
      const variant = parseVariant((await readJson(req)) as unknown);
      if (!variant) return send(res, 400, { error: "not a swap variant" });
      if (!live.proxies.setSwap(pair.hash, variant))
        return send(res, 409, { error: "the pair has no probe port up" });
      send(res, 200, { ok: true });
    }),
    liveRow(compare, "GET", "proxy-trace", async ({ res, pair }, live) =>
      send(res, 200, live.proxies.traceOf(pair.hash)),
    ),
    liveRow(compare, "POST", "actions", async ({ req, res, pair }, live) => {
      const action = await readJson(req);
      if (!isObservedAction(action)) return send(res, 400, { error: "bad action" });
      const observer = live.backend.observer(pair.hash);
      send(res, 200, observer ? await observer.observe(action) : NOTHING_FOUND);
    }),
    liveRow(compare, "POST", "wrote", async ({ req, res, pair }, live) => {
      const { t0, t1 } = (await readJson(req)) as { t0?: unknown; t1?: unknown };
      if (typeof t0 !== "number" || typeof t1 !== "number" || t1 < t0)
        return send(res, 400, { error: "t0 and t1 — numbers, t0 ≤ t1" });
      const observer = live.backend.observer(pair.hash);
      send(res, 200, observer ? await observer.wrote({ t0, t1 }) : UNKNOWN_WROTE);
    }),
    liveRow(compare, "POST", "data-was", async ({ req, res, pair }, live) => {
      const { whose, settle } = (await readJson(req)) as { whose?: unknown; settle?: unknown };
      const is = DATA_WRITERS.find((w) => w === whose);
      if (!is) return send(res, 400, { error: `whose — ${DATA_WRITERS.join(", ")}` });
      const observer = live.backend.observer(pair.hash);
      send(res, 200, observer ? await observer.dataWas(is, settle === true) : UNKNOWN_DATA);
    }),
    liveRow(compare, "POST", "requests", async ({ req, res, pair }, live) => {
      const { windows } = (await readJson(req)) as { windows?: unknown };
      if (!isWindows(windows)) return send(res, 400, { error: "bad windows" });
      const observer = live.backend.observer(pair.hash);
      // The project's marked noisy fields go next to the answers (noise-routes.ts).
      const facts = observer ? await observer.requests(windows, () => readMarks(root)) : null;
      send(res, 200, facts ?? { base: [], branch: [] });
    }),
    liveRow(compare, "GET", "schema", async ({ res, pair }, live) =>
      send(res, 200, await live.backend.schema(pair, loadConfig(root))),
    ),
    liveRow(compare, "GET", "basetests", async ({ res, pair }, live) => {
      const state = live.basetests.get(pair.hash);
      const reply: BaseTestsReply = {
        on: testsOn(live.basetests, pair),
        ...(state ? { state } : {}),
      };
      send(res, 200, reply);
    }),
    liveRow(compare, "POST", "basetests", async ({ res, pair }, live) => {
      if (!testsOn(live.basetests, pair))
        return send(res, 409, { error: "the project has no test command" });
      live.basetests.again(pair);
      send(res, 200, { ok: true });
    }),
    // «■ Stop», the repository's mode (All / Affected — the pair runs again in it), the pair's «Run on every commit»
    liveRow(compare, "POST", "basetests/stop", async ({ res, pair }, live) => {
      live.basetests.stop(pair.hash);
      send(res, 200, { ok: true });
    }),
    liveRow(compare, "POST", "basetests/mode", async ({ req, res, pair }, live) => {
      if (!testsOn(live.basetests, pair))
        return send(res, 409, { error: "the project has no test command" });
      const { mode } = (await readJson(req)) as { mode?: unknown };
      if (!isTestsMode(mode)) return send(res, 400, { error: "mode: all or affected required" });
      setTestsMode(root, mode);
      live.basetests.modeChanged(pair);
      send(res, 200, { ok: true });
    }),
    liveRow(compare, "POST", "basetests/auto", async ({ req, res, pair }, live) => {
      const { on } = (await readJson(req)) as { on?: unknown };
      if (typeof on !== "boolean") return send(res, 400, { error: "on: true or false required" });
      live.basetests.setAuto(pair.hash, on);
      send(res, 200, { ok: true });
    }),
  ];
}
