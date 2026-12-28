// What the compare screen asks the pair keeper for: GET /api/pairs/:hash/view.
import type { Side } from "../types.js";

/** One web app of the pair, served through the proxies of both versions. */
export interface AppView {
  /** Service name from config.yml. */
  service: string;
  /** Proxy origins, e.g. http://localhost:41020. */
  base: string;
  branch: string;
}

/** A service of the pair that has not answered `/` yet: its name and folder (config `cwd`). */
export interface WaitingService {
  service: string;
  cwd: string;
}

export interface SideView {
  sha: string;
  /** Own Postgres of the version: `cluster_name` and port; null when the project has no db. */
  db: { cluster: string; port: number } | null;
}

export interface PairView {
  hash: string;
  branch: string;
  subject: string;
  /** Services that answer text/html on `/`; the first one is opened by default. */
  apps: AppView[];
  /**
   * Services that have not answered `/` yet (a first page compiles past the probe's wait): each
   * may still be a web app. With no app yet, the screen waits for them.
   */
  waiting: WaitingService[];
  /** Start routes from config.yml. */
  routes: string[];
  /**
   * The test user from config.yml and whether the versions are signed in with it; null — none. `guest` — they are not for the
   * time of a change only a guest sees (`ReasonScenario.signedOut`): the next one is shown signed in.
   */
  login: { user: string; on: boolean; path?: string; guest?: true } | null;
  sides: Record<Side, SideView>;
  /** The pair's proxies tell the requests of base's second open from the page's (`LOOK_HEADER`); absent — no. */
  secondLook?: true;
}

/** The search ports of a web service (ProxyRegistry.searchView): both versions again, for pages nobody sees. */
export interface SearchApp {
  service: string;
  base: string;
  branch: string;
}

/** A probe port of the pair — the branch's web service again, its changed data files answered moved. */
export interface ProbeApp {
  service: string;
  origin: string;
  /** The data files it answers for, as the repository names them. */
  files: string[];
  /** The top-level keys of those files worth telling apart (src/compare/data-look.ts `topKeys`). */
  keys: string[];
}
