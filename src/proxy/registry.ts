// Proxies of all pairs, kept by the pair keeper: started when a compare screen first asks for a
// pair, and from then on they follow it (`follow`, the round's decision of src/round/round.ts) —
// closed when the pair goes down (a new round, stopped, a failed step), brought back on their ports
// once it is up, gone with the pair. One proxy per service per version, on the port the pair holds
// for it for its whole life (a closed proxy's port is not given to another pair, whose app a
// tab left open on it would load): the frames a screen has keep their origin over a restart.
// The web apps among the services are found by their answer (text/html on `/`: the `health` step's,
// else asked here; the folder's sign before start-up and the `health` line where the two part —
// src/web-service.ts). What watches the traffic behind them (traces, counters, schema) is the
// PairBackend's: the proxies only report to the hooks it gives, and its watching of a pair closes
// with them.

import { join } from "node:path";
import type { PairBackend } from "../backend/pair-backend.js";
import { pageAnswer, serviceSide } from "../compare/answering.js";
import type { AppView, PairView, ProbeApp, SearchApp, WaitingService } from "../compare/view.js";
import type { Config } from "../config/schema.js";
import type { SwapVariant } from "../data/perturb.js";
import { keptSession, type LoginSession } from "../login-session.js";
import { decide, type ProxyCommand, type RoundMemory } from "../round/round.js";
import { Serial } from "../serial.js";
import { pairKey } from "../state.js";
import { pagesFolder } from "../static-site/index.js";
import { clusterName, guestPoint, type Pair, type Side } from "../types.js";
import { answersHtml, pageMark } from "../web-service.js";
import { type AnswerRule, AnswerRules } from "./answers.js";
import { DataSwap, keysOf, type SwapFile, servedAt, swapFilesOf } from "./data-swap.js";
import { startSideProxy } from "./index.js";
import type { MarkedLines } from "./marks.js";
import { ownOf, sameOwn } from "./own.js";
import { TraceRing } from "./trace.js";
import type { DocumentAnswer, SideProxy, SideProxyOptions } from "./types.js";

export class NotReadyError extends Error {}

interface Probe {
  upstream: number;
  proxy: SideProxy;
}

/** A version's search port: the page config it hands out is the version's own, with this port among what the version is. */
interface Searcher extends Probe {
  agent: SideProxyOptions["agent"];
  /** The branch's changed lines by the address of their module; of base — none. */
  marks: Map<string, readonly MarkedLines[]>;
}

interface Running {
  /** Upstream port the proxy was started for: a restarted pair gets new ports. */
  upstream: number;
  proxy: SideProxy;
  /** The proxy answers "no such service here" — a restarted pair may differ. */
  absent: boolean;
  /** Read by the proxy on every request: changing it here changes the next page's agent. */
  agent: SideProxyOptions["agent"];
  /** The test user's password the proxy hands to the login page; null — none in this mode. */
  secret: { password: string | null; session: LoginSession | null };
}

/**
 * What the versions are opened as: signed in with the test user from config.yml (the default)
 * or as an anonymous visitor. Each mode keeps its own cookies, so switching never signs out.
 */
function asMode(
  { agent, secret }: Pick<Running, "agent" | "secret">,
  pair: Pair,
  config: Config,
  loginOn: boolean,
) {
  // The page gets who and where; the password stays with the proxy (AGENT_LOGIN_PATH).
  const login = loginOn ? config.login : null;
  secret.session = login?.create ? keptSession(pair.sides[agent.side]) : null;
  agent.login = login && {
    path: login.path,
    user: login.user,
    ...(secret.session ? { session: true as const } : {}),
  };
  secret.password = login?.password ?? null;
  // One seed for both sides of one run: a new run of the pair starts its sequence over.
  agent.random = config.random !== "native" ? `${pair.hash}:${pair.createdAt}` : undefined;
  // One jar for every port of `localhost`: another repository's review of a branch of the same name must not read it.
  agent.cookiePrefix = `tf${pairKey(pair)}${agent.side === "base" ? "b" : "r"}${loginOn ? "" : "a"}_`;
  holdOwn(agent, pair);
}

/**
 * The ports and the folder of the version as the pair holds them now — a restarted pair has new ones, and
 * a proxy's port may move right before it listens (`PairManager.proxyPort`). The page's text and the proxy's values mask
 * them; the config is kept as it was when nothing changed.
 */
function holdOwn(agent: SideProxyOptions["agent"], pair: Pair) {
  const own = ownOf(pair.sides[agent.side]);
  if (!sameOwn(agent.own, own)) agent.own = own;
}

/**
 * The services that may be web apps of the pair: those with a port, and in at least one version —
 * a service neither has is nothing to compare, whatever answers on its port;
 * one in a single version stays, its other version's page says it is not there.
 */
function candidates(pair: Pair, config: Config): string[] {
  const { base, branch } = pair.sides;
  return Object.keys(config.services).filter(
    (service) =>
      branch.ports[service] !== undefined &&
      !(base.absent?.includes(service) && branch.absent?.includes(service)),
  );
}

/** The pair keeper's word on its pairs, as the proxies follow it (the events of PairManager). */
export interface PairLife {
  on(event: "change", listener: (pair: Pair) => void): unknown;
  on(event: "removed", listener: (hash: string) => void): unknown;
}

/**
 * A change of a pair's proxies the keeper made by itself failed: said in the keeper's log. Nothing
 * else to do — a screen's view starts what is missing; a pair down again meanwhile is no failure.
 */
const said = (hash: string, what: string) => (e: unknown) => {
  if (!(e instanceof NotReadyError))
    console.error(`twinfork: ${what} of the proxies of pair ${hash}: ${(e as Error).message ?? e}`);
};

export class ProxyRegistry {
  private running = new Map<string, Running>();
  private html = new Map<string, boolean>();
  /** Per pair: the versions open signed in (the default) or anonymous. Set by `setLogin`. */
  private loginModes = new Map<string, boolean>();
  /** Per pair: opened logged out to show a change only a guest sees, whatever the mode (`setGuest`). */
  private guests = new Map<string, boolean>();
  /** Per pair: the portal origin its proxies were made for — after a restart they come back for it. */
  private framedBy = new Map<string, string>();
  /** Per pair: what the round remembers of it for its proxies (`follow`). */
  private rounds = new Map<string, RoundMemory>();
  /**
   * Per hash: how many pairs of it were removed so far. An `open` begun before a removal finds the
   * number moved in its turn and makes nothing: the pair it was for is gone, its round with it.
   */
  private removals = new Map<string, number>();
  /** Per pair: the changes of its proxies, one at a time (`inLine`). */
  private line = new Serial();
  /** Per pair: what the keeper does with its proxies on its events, in their order (`settled`). */
  private carried = new Serial();
  /**
   * Per pair: its answer rules (a scenario's answer step) — one object for every
   * proxy of both versions, so a rule the player sets (`setAnswer`) holds in both. Gone with the pair's proxies.
   */
  private answerRules = new Map<string, AnswerRules>();
  /** Per pair and web service, the branch's probe proxy (`probeView`); per pair, its swap. Gone with the proxies. */
  private probes = new Map<string, Probe>();
  private swaps = new Map<string, DataSwap>();
  /** The search ports of both versions by the key of their proxy (`searchView`). Gone with the proxies. */
  private searchers = new Map<string, Searcher>();

  /**
   * Per pair and version: the standing trace of its proxies (src/proxy/trace.ts). It outlives a
   * restart of the proxies — the story of a pair that went down and came back stays in one place —
   * and goes with the pair's removal.
   */
  private traces = new Map<string, TraceRing>();

  private ringOf(hash: string, side: Side): TraceRing {
    const key = `${hash}:${side}`;
    let ring = this.traces.get(key);
    if (!ring) {
      ring = new TraceRing();
      this.traces.set(key, ring);
    }
    return ring;
  }

  /** The last events of each version's proxies, one line each, oldest first (empty — none yet). */
  traceOf(hash: string): Record<Side, string[]> {
    return {
      base: this.traces.get(`${hash}:base`)?.lines() ?? [],
      branch: this.traces.get(`${hash}:branch`)?.lines() ?? [],
    };
  }

  private rulesOf(hash: string): AnswerRules {
    let rules = this.answerRules.get(hash);
    if (!rules) {
      rules = new AnswerRules();
      this.answerRules.set(hash, rules);
    }
    return rules;
  }

  constructor(
    private agentScript: string,
    /**
     * The port the proxy of a service of a version listens on: the pair's, free and reserved for
     * this keeper — asked again when it turns out taken at the listen (PairManager.proxyPort).
     */
    private portOf: (pair: Pair, side: Side, service: string) => Promise<number>,
    /** Where the traffic of the proxies is reported; its watching of a pair closes with them. */
    private backend: Pick<PairBackend, "hooksFor" | "closePair">,
    /**
     * Asked as a page of the version goes to the browser — true once if the proxy's port is new to the
     * version (PairManager.clearSite): that page clears the origin's storage. Absent — never.
     */
    private clearSite?: (hash: string, side: Side, service: string) => boolean,
  ) {}

  private key = (hash: string, side: Side, service: string) => `${hash}:${side}:${service}`;
  /** The pair, the version and the service a key of `running` names (`key`). */
  private partsOf = (k: string) => k.split(":") as [string, Side, string];

  /**
   * The proxies of a pair start and close one change at a time. A screen's view and the keeper
   * bringing the proxies back hear that the pair is up at the same moment: the second must find the
   * first one's proxies, not start its own on the same port (on a lazily opened
   * connection: keep the promise of the open).
   */
  private inLine<T>(hash: string, change: () => Promise<T>): Promise<T> {
    return this.line.run(hash, change);
  }

  /** In line (`inLine`) only. */
  private async proxyFor(
    pair: Pair,
    side: Side,
    service: string,
    config: Config,
    portalOrigin: string,
  ): Promise<SideProxy> {
    const loginOn = this.loginOn(pair);
    const upstream = pair.sides[side].ports[service];
    if (upstream === undefined) throw new NotReadyError(`no port for ${service}`);
    const absent = pair.sides[side].absent?.includes(service) ?? false;
    const key = this.key(pair.hash, side, service);
    const have = this.running.get(key);
    if (have && have.upstream === upstream && have.absent === absent) {
      // The proxy sits in frames of one portal origin, fixed when it was made: a second
      // origin would take the frames away from the tab that has them. The portal sends one.
      if (have.agent.portalOrigin !== portalOrigin) {
        throw new Error(
          `the proxy of ${side} ${service} was made for ${have.agent.portalOrigin}, not ${portalOrigin}`,
        );
      }
      // Kept by its upstream, the proxy hands the page config.yml as it is now, not as at its start.
      asMode(have, pair, config, loginOn);
      return have.proxy;
    }
    if (have) await have.proxy.close(); // its port stays the pair's: the new one listens there
    const agent: SideProxyOptions["agent"] = {
      side,
      pair: pair.hash,
      run: pair.createdAt,
      portalOrigin,
      cookiePrefix: "",
      login: null,
    };
    const secret: Running["secret"] = { password: null, session: null };
    asMode({ agent, secret }, pair, config, loginOn);
    const hooks = this.backend.hooksFor(pair, config);
    // The page's first request must find a baseline sample read back before it.
    await hooks.ready();
    const proxy = await this.listen(pair, side, service, {
      target: `http://localhost:${upstream}`,
      port: 0,
      agentScript: this.agentScript,
      agent,
      trace: this.ringOf(pair.hash, side),
      service,
      root: pair.sides[side].dir,
      loginPassword: () => secret.password,
      loginSession: () => secret.session,
      ...(absent ? { absent: { service, side } } : {}),
      answers: this.rulesOf(pair.hash),
      clearSite: () => this.clearSite?.(pair.hash, side, service) ?? false,
      onRequest: (t0, page) => hooks.onRequest(side, t0, page),
      onPage: (t0, at) => hooks.onPage(side, t0, at),
      onStream: (t0) => hooks.onStream(side, t0),
      onTrace: (t, again, inBase) => hooks.onTrace({ ...t, side }, again, inBase),
      // A request base never made is asked of base's proxy of the same service.
      ...(side === "branch"
        ? {
            askBase: (url: string) =>
              this.running.get(this.key(pair.hash, "base", service))?.proxy.ask(url) ?? null,
          }
        : // Only base is opened again: the branch's code cannot hide a request of its own by this.
          { onLook: (method: string, path: string) => hooks.onLook("base", method, path) }),
    });
    this.running.set(key, { upstream, absent, proxy, agent, secret });
    this.framedBy.set(pair.hash, portalOrigin);
    return proxy;
  }

  /**
   * The proxy on the pair's port for it. A stranger may still take it between the check and the
   * listen (a program outside Twinfork): asked again, the pair gives another one, not a broken
   * screen.
   */
  private async listen(
    pair: Pair,
    side: Side,
    service: string,
    opts: SideProxyOptions,
  ): Promise<SideProxy> {
    for (let attempt = 0; ; attempt++) {
      const port = await this.portOf(pair, side, service);
      holdOwn(opts.agent, pair); // the port may be a new one: the first page already carries it
      try {
        return await startSideProxy({ ...opts, port });
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EADDRINUSE" || attempt >= 3) throw e;
      }
    }
  }

  /**
   * Does each service answer HTML on «/»: as the pair's `health` step heard it, else as it answers
   * now (a port's answer is kept); null — it has not answered (its first page compiles).
   */
  private probe(pair: Pair, services: string[]): Promise<Array<boolean | null>> {
    return Promise.all(
      services.map(async (service) => {
        const heard = pageAnswer(pair, service);
        if (heard !== undefined) return heard;
        const port = pair.sides[serviceSide(pair, service)].ports[service] as number;
        const k = `${pair.hash}:${service}:${port}`;
        const kept = this.html.get(k);
        if (kept !== undefined) return kept;
        const isHtml = await answersHtml(port);
        if (isHtml !== null) this.html.set(k, isHtml);
        return isHtml;
      }),
    );
  }

  /**
   * Services of the pair that serve pages, for its branch map: those that answer text/html on «/»,
   * and while «/» is silent — those whose folder has a web app's sign (the map
   * need not wait for a first compile; the screen does, `view`).
   */
  async webServices(pair: Pair, config: Config): Promise<string[]> {
    const services = candidates(pair, config);
    const html = await this.probe(pair, services);
    return services.filter((service, n) => {
      const folder = pagesFolder(config.services[service]);
      return html[n] ?? pageMark(join(pair.sides[serviceSide(pair, service)].dir, folder)) !== null;
    });
  }

  /**
   * Of `paths`, those a proxy of this version of the pair served — of `app`, or without it of any
   * of the version's. A frame's report of what its document loaded is checked by this: the frame
   * runs the branch's own code, which can post that report too.
   */
  served(hash: string, side: Side, app: string | undefined, paths: string[]): string[] {
    const proxies = [...this.running]
      .filter(([k]) => (app ? k === this.key(hash, side, app) : k.startsWith(`${hash}:${side}:`)))
      .map(([, r]) => r.proxy);
    return paths.filter((p) => proxies.some((proxy) => proxy.served(p)));
  }

  private loginOn = (pair: Pair) => !this.asGuest(pair) && (this.loginModes.get(pair.hash) ?? true);

  /** Of a keeper started anew the databases say it: without the user nobody signs in. */
  private asGuest = (pair: Pair) =>
    this.guests.get(pair.hash) ?? (!!pair.onPoint && guestPoint(pair)?.id === pair.onPoint);

  /**
   * The login mode of the pair: the versions sign in with the test user (`on`, the default) or
   * open anonymous. The last screen to set it decides for the pair, its pages load in that mode
   * from then on — over a restart too, until the pair is removed; running proxies switch at once.
   * A change, so a POST of the portal (view only reads).
   */
  setLogin(pair: Pair, config: Config, on: boolean) {
    this.loginModes.set(pair.hash, on);
    this.reopen(pair, config);
  }

  /** The versions open logged out while a change only a guest sees is shown, and in the pair's own mode again after it. */
  setGuest(pair: Pair, config: Config, on: boolean) {
    this.guests.set(pair.hash, on);
    this.reopen(pair, config);
  }

  private reopen(pair: Pair, config: Config) {
    for (const [k, r] of this.running)
      if (k.startsWith(`${pair.hash}:`)) asMode(r, pair, config, this.loginOn(pair));
  }

  /**
   * The proxies of the pair's web apps for frames of `portalOrigin`, started where there are none,
   * and the services that have not answered «/» yet. A pair the keeper has said is down meanwhile
   * gets none: its going down closed them.
   */
  private async open(
    pair: Pair,
    config: Config,
    portalOrigin: string,
  ): Promise<{ apps: AppView[]; waiting: WaitingService[] }> {
    // Which services are web apps: probe them all at once (each may take seconds to answer).
    const life = this.removals.get(pair.hash);
    const services = candidates(pair, config);
    const html = await this.probe(pair, services);
    const waiting = services
      .filter((_, n) => html[n] === null)
      .map((service) => ({ service, cwd: config.services[service]?.cwd ?? "." }));
    const apps = await this.inLine(pair.hash, async () => {
      if (this.removals.get(pair.hash) !== life) throw new NotReadyError("pair is removed");
      if (this.rounds.get(pair.hash)?.down) throw new NotReadyError("pair is going down");
      // Proxies start one by one: each takes a port the next one must not get.
      const apps: AppView[] = [];
      for (const [n, service] of services.entries()) {
        if (!html[n]) continue;
        const base = await this.proxyFor(pair, "base", service, config, portalOrigin);
        const branch = await this.proxyFor(pair, "branch", service, config, portalOrigin);
        apps.push({ service, base: base.origin, branch: branch.origin });
      }
      return apps;
    });
    return { apps, waiting };
  }

  /** What the compare screen needs; starts the proxies of a ready pair on first call. */
  async view(pair: Pair, config: Config, portalOrigin: string): Promise<PairView> {
    if (pair.status !== "ready") throw new NotReadyError(`pair is ${pair.status}`);
    const { apps, waiting } = await this.open(pair, config, portalOrigin);
    const hasDb = config.database !== null;
    const sideView = (side: Side) => ({
      sha: pair.sides[side].sha,
      db: hasDb ? { cluster: clusterName(pair.hash, side), port: pair.sides[side].dbPort } : null,
    });
    return {
      hash: pair.hash,
      branch: pair.branch,
      subject: pair.subject,
      apps,
      waiting,
      routes: config.routes,
      login: config.login && {
        user: config.login.user,
        on: this.loginOn(pair),
        path: config.login.path,
        ...(this.asGuest(pair) ? { guest: true as const } : {}),
      },
      sides: { base: sideView("base"), branch: sideView("branch") },
      secondLook: true,
    };
  }

  /**
   * What each running proxy of the pair last gave a page request, by version and service
   * — why a version's agent may stay silent. A service without a proxy is not listed.
   */
  answers(hash: string): Record<Side, Record<string, DocumentAnswer | null>> {
    const out: Record<Side, Record<string, DocumentAnswer | null>> = { base: {}, branch: {} };
    for (const [k, r] of this.running) {
      const [h, side, service] = this.partsOf(k);
      if (h === hash) out[side][service] = r.proxy.lastDocument();
    }
    return out;
  }

  /**
   * The branch's probe ports for a hidden load (src/compare: the data look) — per web service whose
   * folder holds a data file of `changed` (the branch's changed files, repository-relative), the same dev server behind a
   * proxy of its own origin: its module cache and its storage are not the frame's on screen, and only there a data file is
   * answered moved (`setSwap`). The pair's proxies must be up (`view`): a probe is never the first proxy of a pair. Its
   * cookies are the branch's (the same prefix): the probe opens the state the branch is in, signed in as the branch is.
   */
  async probeView(pair: Pair, config: Config, changed: string[]): Promise<ProbeApp[]> {
    return this.inLine(pair.hash, async () => {
      const swap = this.swapOf(pair.hash);
      const hooks = this.backend.hooksFor(pair, config);
      const all: SwapFile[] = [];
      const out: ProbeApp[] = [];
      for (const [k, running] of this.running) {
        const [hash, side, service] = this.partsOf(k);
        if (hash !== pair.hash || side !== "branch" || running.absent) continue;
        const files = swapFilesOf(
          changed,
          pagesFolder(config.services[service]),
          pair.sides.branch.dir,
        );
        if (!files.length) continue;
        all.push(...files);
        const pk = `${pair.hash}:${service}`;
        const have = this.probes.get(pk);
        let proxy = have?.upstream === running.upstream ? have.proxy : null;
        if (!proxy) {
          if (have) await have.proxy.close();
          let fresh = true;
          proxy = await startSideProxy({
            target: `http://localhost:${running.upstream}`,
            port: 0,
            agentScript: this.agentScript,
            // The branch's page config, read per request as the branch's proxy reads it: the same login and cookies.
            agent: running.agent,
            loginPassword: () => running.secret.password,
            loginSession: () => running.secret.session,
            answers: this.rulesOf(pair.hash),
            swap,
            // A page nobody sees: the database's work for it is no step of the person's.
            onHidden: (method, path) => hooks.onLook("branch", method, path),
            // A port the machine gave out may have served another pair before: its first page starts the origin clean.
            clearSite: () => {
              const was = fresh;
              fresh = false;
              return was;
            },
          });
          this.probes.set(pk, { upstream: running.upstream, proxy });
        }
        out.push({
          service,
          origin: proxy.origin,
          files: [...new Set(files.map((f) => f.path))],
          keys: keysOf(files),
        });
      }
      swap.setFiles(all);
      return out;
    });
  }

  /**
   * The search ports (src/places/): each web service of both versions once more, behind a proxy of its own origin, for records
   * opened out of sight. The page on screen shares nothing with them but the server and the cookies (the same prefix: signed in
   * as the version is). What they ask is told to the observer as a hidden page's and to nobody else — no trace, no page of the
   * branch map. The pair's proxies must be up (`view`).
   */
  async searchView(
    pair: Pair,
    config: Config,
    /** The branch's changed lines by file (repository path): marked in the branch's modules (`SideProxyOptions.marks`). */
    lines: ReadonlyMap<string, readonly MarkedLines[]> = new Map(),
  ): Promise<SearchApp[]> {
    return this.inLine(pair.hash, async () => {
      const hooks = this.backend.hooksFor(pair, config);
      const origins = new Map<string, Partial<Record<Side, string>>>();
      for (const [k, running] of [...this.running]) {
        const [hash, side, service] = this.partsOf(k);
        if (hash !== pair.hash || running.absent) continue;
        const have = this.searchers.get(k);
        let s = have?.upstream === running.upstream ? have : null;
        if (!s) {
          if (have) await have.proxy.close();
          const agent = { ...running.agent };
          const marks = new Map<string, readonly MarkedLines[]>();
          let fresh = true;
          const proxy = await startSideProxy({
            target: `http://localhost:${running.upstream}`,
            port: 0,
            agentScript: this.agentScript,
            agent,
            // Only its page that signs in asks for it (`AgentConfig.signIn`): the person's screen may be none.
            loginPassword: () => running.secret.password,
            loginSession: () => running.secret.session,
            answers: this.rulesOf(pair.hash),
            onHidden: (method, path) => hooks.onSearch(side, method, path),
            marks: (path) => marks.get(path),
            vault: true,
            // A port the machine gave out may have served another pair before.
            clearSite: () => {
              const was = fresh;
              fresh = false;
              return was;
            },
          });
          s = { upstream: running.upstream, proxy, agent, marks };
          this.searchers.set(k, s);
        }
        // The lines of the commit the branch is on now, by the address its dev server gives each file.
        s.marks.clear();
        const folder = pagesFolder(config.services[service]);
        if (side === "branch")
          for (const [path, of] of lines) {
            const url = servedAt(path, folder);
            if (url) s.marks.set(url, of);
          }
        // The version as it is now — its login mode, its ports —, and this port: a page may print its own address.
        const { own, login } = running.agent;
        Object.assign(s.agent, running.agent, {
          login: null,
          signIn: login ?? undefined,
          ...(own ? { own: { ...own, ports: [...own.ports, s.proxy.port] } } : {}),
        });
        origins.set(service, { ...origins.get(service), [side]: s.proxy.origin });
      }
      if (!origins.size) throw new NotReadyError("the pair's proxies are not up");
      return [...origins].flatMap(([service, { base, branch }]) =>
        base && branch ? [{ service, base, branch }] : [],
      );
    });
  }

  /** How the probe ports move the data files from now on; false — the pair has no probe up. */
  setSwap(hash: string, variant: SwapVariant): boolean {
    if (![...this.probes.keys()].some((k) => k.startsWith(`${hash}:`))) return false;
    this.swapOf(hash).variant = variant;
    return true;
  }

  private swapOf(hash: string): DataSwap {
    let swap = this.swaps.get(hash);
    if (!swap) {
      swap = new DataSwap();
      this.swaps.set(hash, swap);
    }
    return swap;
  }

  /**
   * A scenario's answer step, from the portal's player (the keeper's route under the token) — the one
   * way a rule reaches the pair's proxies. False — the pair has no proxies running: nothing a rule would hold in.
   */
  setAnswer(hash: string, rule: AnswerRule): boolean {
    return this.ruled(hash, (rules) => rules.set(rule));
  }

  /** A scenario's date step, on the same terms (`AnswerRules.setClock`). */
  setClock(hash: string, shift: number | null): boolean {
    return this.ruled(hash, (rules) => rules.setClock(shift));
  }

  private ruled(hash: string, set: (rules: AnswerRules) => void): boolean {
    if (![...this.running.keys()].some((k) => k.startsWith(`${hash}:`))) return false;
    set(this.rulesOf(hash));
    return true;
  }

  /**
   * The proxies follow the keeper's pairs — the round's third adapter (src/round/round.ts decides):
   * a pair going down closes them and the watching behind them; up again, the ones it had come back
   * on their ports with `config` as it is then, in the pair's login mode, for the portal origin they
   * were made for — the frames a screen has keep their address. A removed pair takes all of it.
   */
  follow(pairs: PairLife, config: () => Config) {
    pairs.on("change", (pair) => {
      const event = { type: "life", up: pair.status === "ready" } as const;
      const { memory, commands } = decide(this.rounds.get(pair.hash) ?? {}, event);
      this.rounds.set(pair.hash, memory);
      const done = Promise.all(
        commands.map((c) => this.carry(pair, c, config).catch(said(pair.hash, c.type))),
      );
      void this.carried.run(pair.hash, () => done);
    });
    pairs.on("removed", (hash) => {
      this.removals.set(hash, (this.removals.get(hash) ?? 0) + 1);
      this.rounds.delete(hash);
      const done = this.forget(hash).catch(said(hash, "forget"));
      void this.carried.run(hash, () => done);
    });
  }

  /**
   * What the keeper has done with the pair's proxies on its events so far is done — up again, they
   * are back on their ports. The portal tells the screens a pair changed only then (portal/server.ts):
   * their frames load anew on that word, without asking for the view. Never fails; the promises of
   * a pair resolve in the order they were asked for.
   */
  settled(hash: string): Promise<void> {
    return this.carried.settled(hash);
  }

  private async carry(pair: Pair, c: ProxyCommand, config: () => Config): Promise<unknown> {
    switch (c.type) {
      case "close-proxies":
        return this.down(pair.hash);
      case "reopen-proxies": {
        // Only a pair a screen has asked for has proxies to bring back.
        const origin = this.framedBy.get(pair.hash);
        return origin && this.open(pair, config(), origin);
      }
    }
  }

  /**
   * The pair went down: its proxies close (all at once, out of the map first), and the watching
   * behind them. The ports stay the pair's (and reserved for it): only its removal gives them back.
   */
  private down(hash: string, removed = false): Promise<void> {
    return this.inLine(hash, async () => {
      const mine = [...this.running].filter(([k]) => k.startsWith(`${hash}:`));
      for (const [k] of mine) this.running.delete(k);
      const probes = [...this.probes].filter(([k]) => k.startsWith(`${hash}:`));
      for (const [k] of probes) this.probes.delete(k);
      const searchers = [...this.searchers].filter(([k]) => k.startsWith(`${hash}:`));
      for (const [k] of searchers) this.searchers.delete(k);
      this.swaps.delete(hash);
      // No scenario outlives the proxies it played through: the pair comes back with real answers.
      this.answerRules.delete(hash);
      for (const k of this.html.keys()) if (k.startsWith(`${hash}:`)) this.html.delete(k);
      // Independent: a backend that fails to close must not leave the proxies running.
      const settled = await Promise.allSettled([
        this.backend.closePair(hash, removed),
        ...mine.map(([, r]) => r.proxy.close()),
        ...[...probes, ...searchers].map(([, p]) => p.proxy.close()),
      ]);
      const failed = settled.find((r) => r.status === "rejected");
      if (failed) throw failed.reason;
    });
  }

  /** The pair is removed: a new pair of the same branch (the same hash) starts with nothing of it. */
  private async forget(hash: string): Promise<void> {
    this.loginModes.delete(hash);
    this.guests.delete(hash);
    this.framedBy.delete(hash);
    try {
      await this.down(hash, true);
    } finally {
      // After the proxies closed: an `open` in its turn before the removal wrote to the ring up to then.
      this.traces.delete(`${hash}:base`);
      this.traces.delete(`${hash}:branch`);
    }
  }

  async closeAll() {
    const all = [...this.running.values()].map((r) => r.proxy);
    for (const kept of [this.probes, this.searchers])
      all.push(...[...kept.values()].map((p) => p.proxy));
    this.running.clear();
    this.probes.clear();
    this.searchers.clear();
    await Promise.all(all.map((p) => p.close()));
  }
}
