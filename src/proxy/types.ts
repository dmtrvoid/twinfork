// Contract of the per-version proxy (src/proxy/index.ts implements it).
import type { AskAgain, Reanswer, Trace } from "../backend/types.js";
import type { PageAnswer } from "../compare/answering.js";
import type { AgentConfig } from "../compare/protocol.js";
import type { LoginSession } from "../login-session.js";
import type { Side } from "../types.js";
import type { AnswerRules } from "./answers.js";
import type { MarkedLines } from "./marks.js";
import type { TraceRing } from "./trace.js";

export interface SideProxyOptions {
  /** Upstream origin of the app's dev server, e.g. http://localhost:41002. */
  target: string;
  /** Port to listen on (allocated by the caller from 41000–48999); 0 — any free port. */
  port: number;
  /** File served at AGENT_SCRIPT_PATH (dist/agent/agent.js). */
  agentScript: string;
  /**
   * Injected as the `data-` attribute of the agent's <script> tag into every HTML page;
   * `status`, `doc` (the page's epoch) and `posted` are filled per response. `cookiePrefix` is also what the proxy adds to cookie names;
   * `portalOrigin` is the only origin allowed to frame the version (read per response: the
   * registry updates it).
   */
  agent: Omit<AgentConfig, "status" | "doc" | "posted">;
  /**
   * The standing trace (src/proxy/trace.ts): the ring of the last events of this version's proxies —
   * page requests, upgrades, ends of sockets, 502s — shared by its services; absent — a ring of its
   * own, which nobody reads. `service` names the proxy in its lines.
   */
  trace?: TraceRing;
  service?: string;
  /** The version's folder (its worktree): a Server Component's chunk and map are read there only (AGENT_SOURCE_PATH). */
  root?: string;
  /**
   * The test user's password, kept here and handed to the page on the login form only
   * (AGENT_LOGIN_PATH); null — none (no login, or the anonymous mode). Read per request.
   */
  loginPassword?(): string | null;
  /** The user's session (SESSION_PATH), of the same mode; null — none. Read per request. */
  loginSession?(): LoginSession | null;
  /**
   * This version has no such service (the branch added it, or removed it): every page answers 404
   * with a plain explanation, the agent injected, instead of a "server does not answer" 502.
   */
  absent?: { service: string; side: Side };
  /**
   * The pair's answer rules — one object for every proxy of both versions, read per
   * request. A request a rule names is answered in its state (src/proxy/answers.ts) and traced as
   * `answered`; the scenario player sets the rules through the keeper (ProxyRegistry.setAnswer), never
   * the page. Absent — every answer is real.
   */
  answers?: AnswerRules;
  /**
   * A request (not the agent script, not a WebSocket upgrade) reached the proxy; `page` — the
   * browser asks for a page (a document or a frame's document), not for a part of one.
   */
  onRequest?(t0: number, page: boolean): void;
  /**
   * The page request that started at `t0` got its answer's head at `at` — for a page the
   * agent went into, its epoch (AgentConfig.doc); a page request nobody answered (the client gave up,
   * the connection broke) is told when it closes. Exactly once per page request, before its trace.
   */
  onPage?(t0: number, at: number): void;
  /**
   * The request that started at `t0` turned out to be a stream — an event stream by its
   * header, or a chunked body still open after STREAM_AFTER_MS; at most once per request, before
   * its trace (which then carries `stream: true`).
   */
  onStream?(t0: number): void;
  /**
   * That request ended: completed, failed (502) or abandoned by the client; exactly one call
   * per `onRequest`. JSON responses carry their shape; nothing is buffered for the browser.
   * `again` (noise by experience) — for a safe request of the app's data (a GET
   * that is not a page, not a stream, not a file): asks the server the same once more when called.
   * `inBase` — for such a request, when the proxy has `askBase`: asks base the same.
   */
  onTrace?(t: Omit<Trace, "side">, again?: AskAgain, inBase?: AskAgain): void;
  /**
   * (The branch's proxies only.) Base's proxy of this service asks base's server a GET of `url` — the
   * check of a request base never made in the session (src/backend/observer.ts, `alone`). Null — no answer.
   */
  askBase?(url: string): Promise<Reanswer | null> | null;
  /**
   * (Base's proxies only.) A request of base's second open of a page (`LOOK_MARK`, `LOOK_HEADER`) reached the
   * proxy. It is no request of the page on screen: it goes to the server as any other and none of the hooks above hears of it,
   * but it is a request in flight of the version. The result is called once, when it ends. Absent — no request is one.
   */
  onLook?(method: string, path: string): () => void;
  /**
   * (The branch's probe port only, ProxyRegistry.probeView.) Every request here is of a page nobody sees: in flight of the
   * version, and no action's. The result is called when it ends; once more says nothing.
   */
  onHidden?(method: string, path: string): () => void;
  /**
   * (The branch's search port only, ProxyRegistry.searchView.) The lines of a served module an edit has: it goes to the hidden
   * page with marks that say which of them ran (src/proxy/marks.ts). Undefined — none: the module goes as it is.
   */
  marks?(pathname: string): readonly MarkedLines[] | undefined;
  /** (The search ports only.) An empty page at VAULT_PATH, the agent alone in it: it holds the version's storage (src/agent/vault.ts). */
  vault?: true;
  /**
   * (The branch's probe port only, ProxyRegistry.probeView.) A GET of a data file the branch changed is
   * answered with its values moved (src/proxy/data-swap.ts), the dev server not asked. Absent — every file is the server's.
   */
  swap?: {
    answer(
      pathname: string,
      search: string,
      dest: string | undefined,
    ): { type: string; body: string } | null;
  };
  /**
   * Asked when the app's answer to a page (or to a service worker's script) is
   * about to go to the browser — true once if the proxy's port is new to its version (`PairManager.clearSite`): that
   * answer carries `Clear-Site-Data` (CLEAR_SITE_DATA), and the origin starts without what another version left in the
   * browser. Absent — never.
   */
  clearSite?(): boolean;
}

/**
 * What a page on a port new to its version clears of its origin: the storage — localStorage, sessionStorage, IndexedDB,
 * Cache Storage, Service Worker registrations. Not `"cache"`: Chrome walks its whole HTTP cache for it (seconds per page
 * on a person's profile, milliseconds on a fresh one — the review's frames stood empty until then); another version's
 * copies are never fresh instead, the proxy lets the browser keep an answer only to ask again (index.ts,
 * `keptToAskAgain`). Never `"cookies"`: cookies are kept by host, not by origin, and on `localhost` that is every port —
 * the portal's and every other version's (a version's cookies are told apart by their prefix, src/proxy/cookies.ts). Not `"executionContexts"` either: the page that carries the header
 * is the one loading — a reload would only load it twice.
 */
export const CLEAR_SITE_DATA = '"storage"';

export interface SideProxy {
  port: number;
  /** http://localhost:<port> */
  origin: string;
  /** What the proxy last gave a document request (a frame's page); null — none yet. */
  lastDocument(): DocumentAnswer | null;
  /**
   * The proxy answered a GET of this path (no query) with a success or a 304, while it ran: what a
   * document of the version really loaded — a frame's report of its files is checked by it.
   */
  served(path: string): boolean;
  /**
   * A GET of `url` straight to this version's server — with the headers of the version's latest
   * data request of the browser (its own cookies, as its server sees them) — read as a trace reads an answer, nothing to
   * the browser. Null — no answer.
   */
  ask(url: string): Promise<Reanswer | null>;
  close(): Promise<void>;
}

/**
 * The proxy's answer to a page request, kept to say why a version's agent stayed silent:
 * not HTML (nothing to inject into), the app's CSP blocks the agent script, or the agent went in
 * and still did not start.
 */
export interface DocumentAnswer extends PageAnswer {
  path: string;
  /** When the answer went out (ms since the epoch). */
  at: number;
}
