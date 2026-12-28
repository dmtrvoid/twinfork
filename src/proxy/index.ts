// Per-version reverse proxy. It sits between the browser and one dev server and makes the
// page embeddable by the portal and observable: the app's own frame blockers are replaced by
// `frame-ancestors 'self' <portal origin>`, the agent script is injected into HTML, cookies are
// namespaced so base and branch (same host, different ports) don't share a jar, and WebSocket
// upgrades (Vite HMR) pass through untouched. It answers only to its own address (`Host`) and
// hands the test user's password to the page standing on the login form, never in the HTML.
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  Agent,
  createServer,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type OutgoingHttpHeaders,
  request,
  type ServerResponse,
} from "node:http";
import type { Socket } from "node:net";
import { dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { createProxyServer } from "http-proxy-3";
import type { AskAgain, Reanswer } from "../backend/types.js";
import {
  AGENT_ANSWERS_PATH,
  AGENT_CODE_PATH,
  AGENT_CONFIG_ATTRIBUTE,
  AGENT_LOGIN_PATH,
  AGENT_SCRIPT_PATH,
  AGENT_SERVED_PATH,
  AGENT_SOURCE_PATH,
  CLOCK_PATH,
  FIRST_VISIT_PATH,
  LOOK_HEADER,
  markLook,
  SESSION_PATH,
  UNSERVED,
  unmarkLook,
  VAULT_PATH,
} from "../compare/protocol.js";
import type { AnswerState } from "../compare/steps.js";
import { canonicalBody, canonicalQuery } from "../data/normalize.js";
import type { Json } from "../data/types.js";
import { type DocumentStart, Epochs } from "../document.js";
import { type HeaderFacts, headerFacts } from "../http-shape/headers.js";
import { isDataRequest, isNoise } from "../http-shape/pairing.js";
import { listenLoopback } from "../ports.js";
import { isOwnHost } from "../refusal.js";
import { LOOPBACK } from "../text/loopback.js";
import {
  LOOPBACK_ATTEMPT_MS,
  MAX_JSON_COPY,
  NETWORK_QUIET_MS,
  REPEAT_TIMEOUT_MS,
  STREAM_AFTER_MS,
} from "../text/rules.js";
import { SHEETS_FENCE_PATH, SHEETS_HELD_PATH } from "../text/sheets-fence.js";
import { ERROR_ANSWER, emptied, multiplied } from "./answers.js";
import { CookiePaths, prefixSetCookie, unprefixCookies } from "./cookies.js";
import { blocksAgentScript, metaPolicies, scriptNonce } from "./csp.js";
import { AgentInjection, aheadOfScripts, injectIntoHtml } from "./inject.js";
import { type Copied, canDecode, copyJson, copyText, decodersFor, NO_SHAPE } from "./json-copy.js";
import { type MarkedLines, withMarks } from "./marks.js";
import { ServerSources } from "./server-source.js";
import { describeError, noteTo, SocketLife, TraceRing } from "./trace.js";
import {
  CLEAR_SITE_DATA,
  type DocumentAnswer,
  type SideProxy,
  type SideProxyOptions,
} from "./types.js";
import { PAGES_PAST_WORKER, WORKER_SCRIPT_PATH, WorkerInjection } from "./worker.js";

/** A dev server compiling a module for the first time takes this long at most; past it the module goes unmarked. */
const MARKED_MS = 20_000;

/** Hop-by-hop headers belong to one connection; Node writes its own framing. */
const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-connection",
  "transfer-encoding",
  "upgrade",
  "te",
  "trailer",
]);

/** A request body larger than this is not copied for the trace (an upload, not a parameter). */
const MAX_REQUEST_BODY = 256 * 1024;

/** Paths a proxy remembers serving; a dev server's module graph stays well under it. */
const MAX_SERVED = 50_000;

/**
 * The browser keeps a version's answer only to ask again (`no-cache`; `no-store` stays as it is): the port is the next
 * review's after the quarantine, and its version must get its own answer at the same address, never the year-long copy
 * of another (Vite's deps: `?v=<hash>`, `max-age=31536000,immutable`). Asked again, a dev server answers 304 by its etag
 * — milliseconds on localhost. In place of `Clear-Site-Data: "cache"` (CLEAR_SITE_DATA): Chrome walks its whole HTTP
 * cache for it, seconds per page on a person's profile, the frames empty until then.
 */
function keptToAskAgain(theirs: string | string[] | undefined): string {
  const value = [theirs ?? []].flat().join(", ");
  return /(^|[\s,])no-store($|[\s,;=])/i.test(value) ? value : "no-cache";
}

// --- HTML injection ----------------------------------------------------------------------

/** JSON that is safe inside <script> and any charset: `<` and non-ASCII become \uXXXX. */
function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(
    /[<\u007f-￿]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}

/**
 * The agent's config for one page: its status and where its document begins (src/document.ts).
 * Not an inline script — a policy without 'unsafe-inline' would stop it — but the `data-`
 * attribute of the agent's own <script src>, which the page's origin serves; the config is JSON, `&`
 * and `"` escaped for the attribute (`<` and non-ASCII already are, by safeJson).
 */
function injection(
  opts: SideProxyOptions,
  status: number,
  { asked, doc }: DocumentStart,
  posted = false,
  nonce: string | null = null,
): string {
  const clock = opts.answers?.clock();
  const config = safeJson({
    ...opts.agent,
    status,
    doc,
    asked,
    ...(posted ? { posted } : {}),
    ...(clock ? { clock } : {}),
  })
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;");
  // The page's own nonce (a strict CSP, csp.ts `scriptNonce`): its policy lets our tag run as it is.
  const own = nonce ? ` nonce="${nonce}"` : "";
  return `<script${own} src="${AGENT_SCRIPT_PATH}" ${AGENT_CONFIG_ATTRIBUTE}="${config}"></script>`;
}

// --- headers -----------------------------------------------------------------------------

function stripFrameAncestors(value: string): string | undefined {
  const policies = value
    .split(",")
    .map((policy) =>
      policy
        .split(";")
        .map((d) => d.trim())
        .filter((d) => d && d.split(/\s+/)[0]?.toLowerCase() !== "frame-ancestors")
        .join("; "),
    )
    .filter(Boolean);
  return policies.length ? policies.join(", ") : undefined;
}

/**
 * Only a browser's requests carry the version's namespaced cookies. Every browser sends
 * Sec-Fetch-Site; a server calling itself through its Host (Next checking the session via
 * http://<host>/api/me with the cookies it already got unprefixed), curl or a script do not —
 * their cookies, in and out, pass untouched.
 */
export const fromBrowser = (headers: IncomingHttpHeaders) =>
  headers["sec-fetch-site"] !== undefined;

function applyCookie(headers: IncomingHttpHeaders, prefix: string) {
  const cookie = headers.cookie ? unprefixCookies(headers.cookie, prefix) : undefined;
  if (cookie) headers.cookie = cookie;
  else delete headers.cookie;
}

/** Absolute Location pointing at the upstream (any loopback spelling) → the proxy origin. */
export function rewriteLocation(value: string, target: URL, proxyOrigin: string): string {
  const authority = /^https?:\/\/[^/?#]+/i.exec(value)?.[0];
  if (!authority) return value;
  let url: URL;
  try {
    url = new URL(authority);
  } catch {
    return value;
  }
  const port = url.port || (url.protocol === "https:" ? "443" : "80");
  const targetPort = target.port || (target.protocol === "https:" ? "443" : "80");
  const ours = LOOPBACK.test(url.hostname) || url.hostname === target.hostname;
  if (!ours || port !== targetPort) return value;
  return proxyOrigin + value.slice(authority.length);
}

// --- responses ---------------------------------------------------------------------------

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
}

const SIDE_IN: Record<string, string> = { base: "base", branch: "the branch" };

/** The honest page for a service the version does not have: not a failure, a difference. */
function absentPage(opts: SideProxyOptions, start: DocumentStart): string {
  const { service, side } = opts.absent as NonNullable<SideProxyOptions["absent"]>;
  const where = SIDE_IN[side] ?? side;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${where} has no such service</title></head><body style="font:16px system-ui;margin:2rem;max-width:40rem"><h1>${where} has no such service</h1><p>Service <code>${escapeHtml(service)}</code> exists in the other version, but this one has no folder for it — Twinfork did not start it. This is not a start error, it is a difference between the versions.</p></body></html>`;
  return injectIntoHtml(html, injection(opts, 404, start));
}

/**
 * Who may frame a version's page, in our own pages as in the app's: the portal, and the version's own pages (an app
 * that nests its documents — an editor in three frames — opens; a browser asks every ancestor, the portal included). `'self'`
 * is the origin of the page it came with, port and all: the other version, the app's other services and any foreign page are
 * no ancestor of it. What a nested document of the site may say to the portal is the portal's to judge (it hears the
 * version's frame only, `onMessage` of the compare controller).
 */
const frameAncestors = (portalOrigin: string) => `frame-ancestors 'self' ${portalOrigin}`;

/** How long the 502 page in a frame waits before it asks the version again. */
const DOWN_RETRY_MS = 2000;

/**
 * The 502 page has no agent, so it tells the portal itself (the agent's envelope, the
 * portal's exact origin) — the compare screen says which version is down at once. Only inside a
 * frame; opened in a tab of its own it is a plain page.
 */
function downScript(agent: SideProxyOptions["agent"], error: string): string {
  const msg = { twinfork: 1, pair: agent.pair, side: agent.side, type: "down", status: 502, error };
  // A version that answers 502 while its dev server warms up answers 200 a minute later; the page in the
  // frame asks again, so the compare screen's pause lifts by itself (the frame's next document says hello).
  return `<script>if(window.parent!==window){window.parent.postMessage(${safeJson(msg)},${safeJson(agent.portalOrigin)});setTimeout(function(){location.reload()},${DOWN_RETRY_MS})}</script>`;
}

function fail(res: ServerResponse, opts: SideProxyOptions, e: unknown) {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  const { target } = opts;
  const error = describeError(e);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>The version's server is not responding</title>${downScript(opts.agent, error)}</head><body style="font:16px system-ui;margin:2rem;max-width:40rem"><h1>The version's server is not responding</h1><p>The server of this version of the app at <code>${escapeHtml(target)}</code> is not responding.</p><p>Error: <code>${escapeHtml(error)}</code></p></body></html>`;
  res.writeHead(502, {
    "content-type": "text/html; charset=utf-8",
    "content-length": Buffer.byteLength(html),
    "cache-control": "no-store",
    "content-security-policy": frameAncestors(opts.agent.portalOrigin),
  });
  res.end(html);
}

async function serveAgent(res: ServerResponse, file: string) {
  try {
    const body = await readFile(file);
    res.writeHead(200, {
      "content-type": "text/javascript; charset=utf-8",
      "content-length": body.length,
      "cache-control": "no-store",
    });
    res.end(body);
  } catch (e) {
    const text = `Twinfork: agent script is not available at ${file} (${describeError(e)}) — run npm run build`;
    res.writeHead(404, {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
    });
    res.end(text);
  }
}

/** Does the browser expect a page here? fetch()/XHR fragments must stay untouched. */
function wantsDocument(req: IncomingMessage): boolean {
  if (req.method !== "GET") return false;
  const dest = req.headers["sec-fetch-dest"];
  if (dest !== undefined) return dest === "document" || dest === "iframe" || dest === "frame";
  return (req.headers.accept ?? "").includes("text/html");
}

/**
 * The browser sends a form and shows what answers it: a document that no GET asked for. The server may answer with
 * a page (a form with its errors) or a redirect — a page is known by the answer. Only the browser's own word is taken
 * (`Sec-Fetch-Dest`): a fetch that posts and accepts HTML is the page's own request.
 */
function postsDocument(req: IncomingMessage): boolean {
  const dest = req.headers["sec-fetch-dest"];
  return req.method === "POST" && (dest === "document" || dest === "iframe" || dest === "frame");
}

/** The browser asks for the script of the app's Service Worker. */
const wantsWorker = (req: IncomingMessage): boolean =>
  req.method === "GET" && req.headers["sec-fetch-dest"] === "serviceworker";

/** `text/html; charset=utf-8` → `text/html`. */
const mediaType = (contentType: string) => contentType.split(";")[0]?.trim().toLowerCase() ?? "";
/** The answer's media type, lower case, parameters included. */
const contentType = (res: IncomingMessage) =>
  String(res.headers["content-type"] ?? "").toLowerCase();

const isJsonType = (contentType: string) => {
  const type = mediaType(contentType);
  return type === "application/json" || type.endsWith("+json");
};

/** The answer's content encodings, in the order to undo them. */
const encodingsOf = (res: IncomingMessage) =>
  String(res.headers["content-encoding"] ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e && e !== "identity")
    .reverse();

/** Headers a second ask leaves out: the connection's own, and those that would make it a 304 or a part. */
const NOT_ASKED_AGAIN = [
  ...HOP_BY_HOP,
  "content-length",
  "if-none-match",
  "if-modified-since",
  "if-match",
  "if-unmodified-since",
  "if-range",
  "range",
];

/** A request in flight, from its arrival until its response closes. */
interface Flight {
  /** When the request reached the proxy. */
  t0: number;
  /** The page request got its answer at `at` (said at most once). */
  served(at: number): void;
  /** The request is a stream (said once, and only while it is open). */
  stream(): void;
  /** Run when the response closes, in the proxy's one `close` listener. */
  closing: Array<() => void>;
  /** The copy of its JSON answer (shape and value), if one is being read. */
  answer?: Promise<Copied>;
  /** The copy of its own body, if one is being read. */
  body?: Promise<string | null>;
  /** The headers it went to the server with (cookies as the server sees them): a second ask sends them. */
  headers: IncomingHttpHeaders;
  /** An answer rule named it — its answer is the rule's, not the server's. */
  answered?: true;
  /** The cookies and CORS headers of the server's answer, as the trace keeps them. */
  facts?: HeaderFacts;
  /** Base's second open asks it, no page on screen: its mark goes on through a redirect, no hook hears of it. */
  look?: true;
}

/**
 * The request is one of base's second open, and goes on without what says so: the page's address loses its
 * mark, a request its header. Neither reaches the app.
 */
function lookOf(req: IncomingMessage): boolean {
  const told = req.headers[LOOK_HEADER] !== undefined;
  delete req.headers[LOOK_HEADER];
  const clean = unmarkLook(req.url ?? "/");
  if (clean === null) return told;
  req.url = clean;
  return true;
}

/** Where a page of the second open sends it on, still marked; another origin's address stays as it is. */
function markedOn(location: string, origin: string): string {
  try {
    return new URL(location, origin).origin === origin ? markLook(location) : location;
  } catch {
    return location;
  }
}

export async function startSideProxy(opts: SideProxyOptions): Promise<SideProxy> {
  const target = new URL(opts.target);
  const sockets = new Set<Socket>();
  // No keep-alive: a dev server that restarts must not leave us with dead pooled sockets. The next
  // address of `localhost` is tried when this one refuses, never by a timer (LOOPBACK_ATTEMPT_MS).
  const agent = new Agent({
    keepAlive: false,
    autoSelectFamilyAttemptTimeout: LOOPBACK_ATTEMPT_MS,
  });
  const proxy = createProxyServer({
    target: opts.target,
    agent,
    selfHandleResponse: true,
    ws: true,
  });
  // http-proxy rethrows any error nobody listens to — a WebSocket reset by a navigating
  // iframe (EPIPE, ECONNRESET) would crash the pair keeper. Requests report their own errors
  // through the callbacks below; a dead socket needs nothing more than being closed.
  proxy.on("error", () => {});
  // The standing trace (src/proxy/trace.ts): the version's ring when the keeper gave one, else our own.
  const note = noteTo(opts.trace ?? new TraceRing(), opts.service ?? "proxy");
  /** The upgraded sockets open now, and the one each upgrade request belongs to (for `proxyReqWs`). */
  const lives = new Set<SocketLife>();
  const lifeOf = new WeakMap<IncomingMessage, SocketLife>();
  proxy.on("proxyReqWs", (proxyReq, req) => lifeOf.get(req)?.toServer(proxyReq));
  let origin = "";
  let port = 0;
  /** The last page request's answer (why a frame's agent may stay silent). */
  let lastDocument: DocumentAnswer | null = null;
  const noteDocument = (req: IncomingMessage, a: Omit<DocumentAnswer, "path" | "at">) => {
    if (!(wantsDocument(req) || postsDocument(req)) || flights.get(req)?.look) return;
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    lastDocument = { path, at: Date.now(), ...a };
  };
  /** Where each page served with the agent begins (src/document.ts). */
  const epochs = new Epochs();
  const cookiePaths = new CookiePaths();
  /**
   * Paths of GETs answered with a success or a 304, the most recent last (the
   * frame's report of its files is checked by them). Bounded: an old path makes room.
   */
  const servedPaths = new Set<string>();
  const noteServed = (req: IncomingMessage, res: ServerResponse, path: string) => {
    if (req.method !== "GET" || !res.headersSent || res.statusCode >= 400) return;
    servedPaths.delete(path);
    servedPaths.add(path);
    if (servedPaths.size > MAX_SERVED) servedPaths.delete(servedPaths.values().next().value ?? "");
  };
  /** The scripts the browser asked for and has not got whole yet, and when the last one ended (`AGENT_CODE_PATH`). */
  const code = { inflight: 0, last: 0 };
  /** What `track` keeps for a request until its response closes. */
  const flights = new WeakMap<IncomingMessage, Flight>();
  /** The headers of the latest data GET of the browser (its cookies as the server sees them); null — none yet. */
  let lastAsked: IncomingHttpHeaders | null = null;
  /** Tells that a page request got its answer, at most once (see SideProxyOptions.onPage). */
  const pageServed = (req: IncomingMessage, at: number) => flights.get(req)?.served(at);
  /** The scripts and styles of pages answered with our 502 and not given by the server since (`serveServed`). */
  const unserved = new Set<string>();
  /**
   * Whether the version's server gives this file now: asked past the browser's requests, so it is no request of the page.
   * Only of a file we answered 502 for; one given since (another window asked) — yes.
   */
  function serveServed(search: string, res: ServerResponse) {
    const url = new URLSearchParams(search).get("url") ?? "";
    const say = (status: number) => {
      if (status === 204) unserved.delete(url);
      if (!res.headersSent) res.writeHead(status, { "cache-control": "no-store" }).end();
    };
    if (!unserved.has(url)) return say(204);
    const ask = request(
      new URL(target.origin + url),
      { agent, headers: { accept: "*/*" }, signal: AbortSignal.timeout(REPEAT_TIMEOUT_MS) },
      (answer) => {
        answer.resume();
        say(204);
      },
    );
    ask.on("error", () => say(503));
    ask.end();
  }
  /** The 502 page, noted as the page this request got. */
  const failed = (req: IncomingMessage, res: ServerResponse, e: unknown) => {
    note(
      "failed",
      ["method", req.method],
      ["url", req.url],
      ["answer", res.headersSent ? "cut" : 502],
      ["error", describeError(e)],
    );
    const dest = req.headers["sec-fetch-dest"];
    if (!res.headersSent && (dest === "script" || dest === "style") && req.url) {
      // The page is told, and loads itself anew once the server gives the file (src/agent/unserved.ts).
      unserved.add(req.url);
      if (unserved.size > MAX_SERVED) unserved.delete(unserved.values().next().value ?? "");
      res.setHeader("server-timing", UNSERVED);
    }
    if (!res.headersSent) {
      noteDocument(req, {
        status: 502,
        type: "text/html",
        injected: false,
        cspBlocksAgent: false,
      });
      pageServed(req, Date.now());
    }
    fail(res, opts, e);
  };

  /**
   * Headers for the browser: upstream's with its own frame blockers replaced by the portal as the
   * only page that may frame the version, with cookies and Location fixed.
   */
  function outgoingHeaders(
    from: IncomingHttpHeaders,
    { headers: asked, url = "/" }: IncomingMessage,
  ): OutgoingHttpHeaders {
    const browser = fromBrowser(asked);
    const out: OutgoingHttpHeaders = {};
    for (const [name, value] of Object.entries(from)) {
      if (value === undefined || HOP_BY_HOP.has(name) || name === "x-frame-options") continue;
      if (name === "content-security-policy") continue; // below, with ours
      if (name === "content-security-policy-report-only") {
        const csp = stripFrameAncestors(String(value));
        if (csp) out[name] = csp;
      } else if (name === "location") {
        out[name] = rewriteLocation(String(value), target, origin);
      } else if (name === "set-cookie" && browser) {
        const cookies = [value].flat().map((c) => prefixSetCookie(c, opts.agent.cookiePrefix));
        for (const c of cookies) cookiePaths.handed(c, url);
        out[name] = cookies;
      } else if (name !== "cache-control" && name !== "expires") {
        out[name] = value;
      }
    }
    out["cache-control"] = keptToAskAgain(from["cache-control"]);
    // A separate policy is enforced on top of the app's own, directive by directive.
    const own = frameAncestors(opts.agent.portalOrigin);
    const theirs = from["content-security-policy"];
    const kept = theirs === undefined ? undefined : stripFrameAncestors(String(theirs));
    out["content-security-policy"] = kept ? `${kept}, ${own}` : own;
    return out;
  }

  async function respond(proxyRes: IncomingMessage, req: IncomingMessage, res: ServerResponse) {
    const status = proxyRes.statusCode ?? 502;
    const headers = outgoingHeaders(proxyRes.headers, req);
    // The first page of the app on a port new to its version — or the script of a service worker that
    // another version registered here — clears what the browser kept for this origin.
    const clears = (wantsDocument(req) || wantsWorker(req)) && opts.clearSite?.() === true;
    if (clears) headers["clear-site-data"] = CLEAR_SITE_DATA;
    const encodings = encodingsOf(proxyRes);
    // A form's redirect is no page: the GET after it is, as it always was.
    const posted = postsDocument(req) && (status < 300 || status >= 400);
    const rewrite =
      status !== 204 &&
      status !== 304 &&
      (wantsDocument(req) || posted) &&
      String(proxyRes.headers["content-type"] ?? "")
        .toLowerCase()
        .startsWith("text/html") &&
      canDecode(encodings);

    // A stream is told as such — at once by its type, or when an answer without a
    // length is still open after a while. The bytes flow as before.
    const flight = flights.get(req);
    if (flight?.look && typeof headers.location === "string")
      headers.location = markedOn(headers.location, origin);
    // The server's own headers, as they came (the cookies have not got the version's prefix
    // there): the trace keeps the cookies' names and attributes, never their values.
    if (flight && opts.onTrace && !flight.look)
      flight.facts = headerFacts(proxyRes.headers, opts.agent.own);
    if (flight && req.method !== "HEAD" && status !== 204 && status !== 304) {
      if (contentType(proxyRes).startsWith("text/event-stream")) flight.stream();
      else if (!rewrite && proxyRes.headers["content-length"] === undefined) {
        const timer = setTimeout(flight.stream, STREAM_AFTER_MS);
        timer.unref();
        flight.closing.push(() => clearTimeout(timer));
      }
    }

    if (
      opts.onTrace &&
      !flight?.look &&
      req.method !== "HEAD" &&
      status !== 204 &&
      status !== 304 &&
      isJsonType(String(proxyRes.headers["content-type"] ?? ""))
    ) {
      if (flight) flight.answer = copyJson(proxyRes, encodings, opts.agent.own);
    }

    if (wantsWorker(req) && status === 200 && canDecode(encodings)) {
      for (const h of ["content-encoding", "content-length", "etag", "last-modified"])
        delete headers[h];
      res.writeHead(status, proxyRes.statusMessage, headers);
      await pipeline([proxyRes, ...decodersFor(encodings), new WorkerInjection(), res]);
      return;
    }

    const answer = {
      status,
      type: mediaType(String(proxyRes.headers["content-type"] ?? "")),
      injected: rewrite,
    };
    const headerPolicy = proxyRes.headers["content-security-policy"];
    const headerNonce = scriptNonce(headerPolicy);
    const headerBlocks = blocksAgentScript(headerPolicy, headerNonce);
    if (wantsDocument(req) || posted)
      noteDocument(req, { ...answer, cspBlocksAgent: headerBlocks });

    if (!rewrite) {
      pageServed(req, Date.now());
      res.writeHead(status, proxyRes.statusMessage, headers);
      res.flushHeaders();
      await pipeline(proxyRes, res);
      return;
    }

    let doc = 0;
    const page = new AgentInjection({
      before: (before) => {
        const nonce = headerNonce ?? scriptNonce(metaPolicies(before));
        const own = nonce ? ` nonce="${nonce}"` : "";
        const clock = opts.answers?.clock();
        const moved = clock
          ? `<script${own} src="${CLOCK_PATH}" data-shift="${clock}"></script>`
          : "";
        return aheadOfScripts(before, `${moved}<script${own} src="${SHEETS_FENCE_PATH}"></script>`);
      },
      snippet: (before) => {
        // The page goes out now — this moment is its document's epoch.
        // A posted page's load begins with its answer: what the server did of the form is the step's, as before a redirect.
        const start = epochs.start(posted ? undefined : flight?.t0);
        doc = start.doc;
        // A policy in a <meta> before the agent stops it as a header does — said again,
        // now that the page is read (the record of this document is replaced).
        const meta = metaPolicies(before);
        const nonce = headerNonce ?? scriptNonce(meta);
        if (!headerBlocks && blocksAgentScript(meta, nonce)) {
          noteDocument(req, { ...answer, cspBlocksAgent: true });
        }
        return injection(opts, status, start, posted, nonce);
      },
      open: (length) => {
        for (const h of [
          "content-encoding",
          "content-length",
          "etag",
          "last-modified",
          "expires",
        ]) {
          delete headers[h];
        }
        headers["cache-control"] = "no-store";
        if (length !== undefined) headers["content-length"] = length;
        pageServed(req, doc);
        res.writeHead(status, proxyRes.statusMessage, headers);
      },
    });
    const decoders = decodersFor(encodings);
    await pipeline([proxyRes, ...decoders, page, res]);
  }

  proxy.on("proxyRes", (proxyRes, req, res) => {
    respond(proxyRes, req, res).catch((e) => failed(req, res, e));
  });
  proxy.on("open", (proxySocket) => {
    sockets.add(proxySocket);
    proxySocket.on("close", () => sockets.delete(proxySocket));
  });

  /**
   * A copy of the request body for the trace, read alongside the pipe to the server. It is
   * attached right after `proxy.web` sets the pipe up, in the same tick — before any chunk can
   * flow, so none is missed and nothing waits on us. Only small text bodies.
   */
  function copyBody(req: IncomingMessage, t0: number): Promise<string | null> {
    const size = Number(req.headers["content-length"] ?? 0);
    const type = String(req.headers["content-type"] ?? "").toLowerCase();
    const texty =
      !type || isJsonType(type) || type.startsWith("text/") || type.includes("form-urlencoded");
    if (req.method === "GET" || req.method === "HEAD" || size > MAX_REQUEST_BODY || !texty) {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      const chunks: Buffer[] = [];
      let total = 0;
      req.on("data", (c: Buffer) => {
        total += c.length;
        if (total <= MAX_REQUEST_BODY) chunks.push(c);
      });
      req.once("end", () =>
        resolve(
          total > MAX_REQUEST_BODY
            ? null
            : canonicalBody(Buffer.concat(chunks).toString("utf8"), t0, opts.agent.own),
        ),
      );
      req.once("close", () => resolve(null));
      req.once("error", () => resolve(null));
    });
  }

  /**
   * The same GET of `url` once more, straight to the server with the headers it went with, the
   * answer read as a trace reads one (shape, masked value) and thrown away. Null — no answer.
   */
  function askAgain(url: string, asked: IncomingHttpHeaders): AskAgain {
    return () =>
      new Promise<Reanswer | null>((resolve) => {
        let settled = false;
        const settle = (r: Reanswer | null) => {
          if (settled) return;
          settled = true;
          resolve(r);
        };
        const headers = { ...asked };
        for (const name of NOT_ASKED_AGAIN) delete headers[name];
        const ask = request(
          new URL(url, target),
          { method: "GET", headers, agent, timeout: REPEAT_TIMEOUT_MS },
          (res) => {
            const status = res.statusCode ?? 502;
            const copy = isJsonType(contentType(res))
              ? copyJson(res, encodingsOf(res), opts.agent.own)
              : Promise.resolve(NO_SHAPE);
            res.resume();
            res.once("error", () => {});
            void copy.then(({ shape, value, noValue }) =>
              settle({
                status,
                shape,
                ...(value !== undefined ? { value } : {}),
                ...(noValue ? { noValue } : {}),
              }),
            );
          },
        );
        ask.once("timeout", () => ask.destroy());
        ask.once("error", () => settle(null));
        ask.end();
      });
  }

  /** A module of the branch with marks in its changed code; null — it is none, or could not be read: it goes as it is. */
  async function marked(
    req: IncomingMessage,
    lines: readonly MarkedLines[],
  ): Promise<{ type: string; body: string } | null> {
    try {
      const headers = new Headers({ accept: req.headers.accept ?? "*/*" });
      const { cookie } = req.headers;
      // The version's own, under its own names, as any request of the page goes on (`applyCookie`).
      const own =
        cookie && fromBrowser(req.headers)
          ? unprefixCookies(cookie, opts.agent.cookiePrefix)
          : cookie;
      if (own) headers.set("cookie", own);
      const answer = await fetch(new URL(req.url ?? "/", opts.target), {
        headers,
        redirect: "manual",
        signal: AbortSignal.timeout(MARKED_MS),
      });
      const type = answer.headers.get("content-type") ?? "";
      if (answer.status !== 200 || !/javascript/.test(type)) return null;
      const body = withMarks(await answer.text(), lines);
      return body === null ? null : { type, body };
    } catch {
      return null;
    }
  }

  /** One trace per request, whichever way it ends (the response closes in every case). */
  function track(
    req: IncomingMessage,
    res: ServerResponse,
    t0: number,
    path: string,
    search: string,
    look = false,
  ) {
    const page = wantsDocument(req) && !look;
    // Base's second open is no page on screen: none of the hooks hears of it, only that it is in flight.
    const ended = (look ? opts.onLook : opts.onHidden)?.(req.method ?? "GET", path);
    if (!look) opts.onRequest?.(t0, page);
    // A page is told once — at its answer's head, or when it closed unanswered.
    let told = !page;
    const tell = (at: number) => {
      if (told) return;
      told = true;
      opts.onPage?.(t0, at);
    };
    let stream = false;
    let closed = false;
    const flight: Flight = {
      t0,
      served: tell,
      stream: () => {
        if (stream || closed) return;
        stream = true;
        ended?.();
        if (!look) opts.onStream?.(t0);
      },
      closing: [],
      headers: { ...req.headers },
      ...(look ? { look: true as const } : {}),
    };
    flights.set(req, flight);
    if (req.headers["sec-fetch-dest"] === "script") {
      code.inflight += 1;
      flight.closing.push(() => {
        code.inflight -= 1;
        code.last = Date.now();
      });
    }
    // The proxy's one `close` listener on a response: `pipeline` adds seven of its own, http-proxy
    // one — past ten Node warns on every response.
    res.once("close", () => {
      closed = true;
      for (const f of flight.closing) f();
      tell(Date.now());
      ended?.();
      if (look) return;
      noteServed(req, res, path);
      if (opts.onTrace) traceOf(req, res, flight, t0, path, search, stream, opts.onTrace);
    });
    return flight;
  }

  /** The request's trace, once its copies (the answer's, the request body's) are read. */
  function traceOf(
    req: IncomingMessage,
    res: ServerResponse,
    flight: Flight,
    t0: number,
    path: string,
    search: string,
    stream: boolean,
    onTrace: NonNullable<SideProxyOptions["onTrace"]>,
  ) {
    const ms = Date.now() - t0;
    // Closed before any header went out: the client gave up first.
    const status = res.headersSent ? res.statusCode : 499;
    Promise.all([
      flight.answer ?? Promise.resolve(NO_SHAPE),
      flight.body ?? Promise.resolve(null),
    ]).then(([{ shape, value, noValue }, body]) => {
      try {
        const trace = {
          t0,
          ms,
          method: req.method ?? "GET",
          path,
          status,
          shape,
          ...(noValue ? { noValue } : {}),
        };
        // Noise by experience: a safe ask of the app's data — a GET, not a page,
        // a stream, a file or the client giving up — can be asked again; a mutation never is.
        // An answer a rule set is the same in both versions: nothing to learn of it.
        const safe =
          trace.method === "GET" &&
          !opts.absent &&
          !flight.answered &&
          !stream &&
          status !== 499 &&
          !wantsDocument(req) &&
          isDataRequest(trace) &&
          !isNoise(trace);
        const url = req.url ?? path;
        // The version's own headers for a GET the other version asks of it (`ask`).
        if (safe && fromBrowser(flight.headers)) lastAsked = flight.headers;
        const askBase = opts.askBase;
        onTrace(
          {
            ...trace,
            // Only a data request's query is worth canonicalizing.
            query: isDataRequest(trace) ? canonicalQuery(search, t0, opts.agent.own) : "",
            body,
            ...(value !== undefined ? { value } : {}),
            ...(flight.facts ? { headers: flight.facts } : {}),
            ...(stream ? { stream: true as const } : {}),
            ...(flight.answered ? { answered: true as const } : {}),
          },
          // A second answer too large to read would teach nothing of the first.
          safe && noValue !== "too-large" ? askAgain(url, flight.headers) : undefined,
          safe && askBase ? async () => (await askBase(url)) ?? null : undefined,
        );
      } catch {
        // An observer must never hurt the page it observes.
      }
    });
  }

  /** `Host` of a request to this proxy: `localhost:<port>` or `127.0.0.1:<port>`, nothing else. */
  const ownHost = (req: IncomingMessage) => isOwnHost(req.headers.host, port);

  /**
   * The test user's password, to a page of this version only: the browser says the request is same-origin (a page of
   * another site cannot make it say so). Any page of it, not only `login.path`: an app may draw its sign-in form over
   * every page, and a referrer path is no guard — the page's own script names any referrer of its origin
   * (`fetch(url, { referrer: "/login" })`). A wall against other sites, not against a local process: curl or the app's
   * own server sends no Sec-Fetch-Site by itself, but can write one (docs/SECURITY.md says so).
   */
  function serveLogin(req: IncomingMessage, res: ServerResponse) {
    const login = opts.agent.login ?? opts.agent.signIn;
    const password = opts.loginPassword?.() ?? null;
    const head = { "content-type": "application/json", "cache-control": "no-store" };
    if (!login || password === null) {
      res.writeHead(404, head).end('{"error":"no login"}');
    } else if (req.headers["sec-fetch-site"] !== "same-origin") {
      res.writeHead(403, head).end('{"error":"not from a page of this version"}');
    } else {
      res.writeHead(200, head).end(JSON.stringify({ password }));
    }
  }

  /**
   * FIRST_VISIT_PATH: the browser lets go of all the version keeps there, then goes on to the page asked for. Not at another
   * site's word: a page of one could sign the version out.
   */
  function serveFirstVisit(req: IncomingMessage, search: string, res: ServerResponse) {
    if (req.headers["sec-fetch-site"] === "cross-site") {
      res.writeHead(403, { "cache-control": "no-store" }).end();
      return;
    }
    const gone = cookiePaths.gone(
      req.headers.cookie ?? "",
      opts.agent.cookiePrefix,
      Number(new URL(origin).port),
    );
    servePass(res, search, {
      "clear-site-data": CLEAR_SITE_DATA,
      ...(gone.length ? { "set-cookie": gone } : {}),
    });
  }

  /** A page of Twinfork's own that does its work, `script`, and goes on to `to`, a page of the app. */
  function servePass(
    res: ServerResponse,
    search: string,
    headers: OutgoingHttpHeaders,
    script = "",
  ) {
    const to = new URLSearchParams(search).get("to") ?? "/";
    const nonce = randomUUID();
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}'; ${frameAncestors(opts.agent.portalOrigin)}`,
      ...headers,
    });
    // An address of the app only: `//host` and `javascript:` are taken as paths of this origin.
    res.end(
      `<!doctype html><title>Twinfork</title><script nonce="${nonce}">${script}location.replace(location.origin + ${safeJson(to.startsWith("/") ? to : `/${to}`)})</script>`,
    );
  }

  /**
   * SESSION_PATH: the user's session goes into the browser, then the page asked for opens. To a page of this version only, as the
   * password (`serveLogin`).
   */
  function serveSession(req: IncomingMessage, search: string, res: ServerResponse) {
    const session = opts.loginSession?.() ?? null;
    if (!session || req.headers["sec-fetch-site"] !== "same-origin") {
      res.writeHead(session ? 403 : 404, { "cache-control": "no-store" }).end();
      return;
    }
    const cookies = session.cookies.map((c) =>
      prefixSetCookie(
        `${c.name}=${c.value}; Path=${c.path}; SameSite=Lax${c.script ? "" : "; HttpOnly"}`,
        opts.agent.cookiePrefix,
      ),
    );
    for (const c of cookies) cookiePaths.handed(c, "/");
    const keep = safeJson([session.localStorage, session.sessionStorage]);
    servePass(
      res,
      search,
      cookies.length ? { "set-cookie": cookies } : {},
      `const [l,s]=${keep};for(const k in l)localStorage.setItem(k,l[k]);for(const k in s)sessionStorage.setItem(k,s[k]);`,
    );
  }

  /**
   * The address an older agent told its proxy a scenario's answer step at. The page runs
   * the branch's code on this origin and can say whatever the agent says, so the proxy takes no rule from
   * it: the scenario player sets the pair's rules through the keeper (`answer-rules` under the portal's
   * token). Refused in words, not handed to the app: no trace.
   */
  function refuseAnswers(req: IncomingMessage, res: ServerResponse) {
    req.resume();
    res
      .writeHead(403, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" })
      .end("Twinfork: answer rules are set by the portal's scenario player, not by the page");
  }

  /**
   * A request the page's fence held (src/text/sheets-fence.ts): refused in the shape Google refuses one. A form sent here
   * gets no content, so the page it was sent from stays.
   */
  function refuseSheets(req: IncomingMessage, res: ServerResponse) {
    req.resume();
    if (req.headers["sec-fetch-mode"] === "navigate") {
      res.writeHead(204, { "cache-control": "no-store" }).end();
      return;
    }
    const message = "Twinfork: a review does not write to your real Google Sheets";
    res
      .writeHead(403, { "content-type": "application/json", "cache-control": "no-store" })
      .end(JSON.stringify({ error: { code: 403, status: "PERMISSION_DENIED", message } }));
  }

  const sources = opts.root ? new ServerSources(opts.root) : null;
  /** A Server Component frame's original place (AGENT_SOURCE_PATH): read on the version's own disk, not asked of the app. */
  async function serveSource(search: string, res: ServerResponse) {
    const q = new URLSearchParams(search);
    const place = await sources?.place(
      q.get("file") ?? "",
      Number(q.get("line")),
      Number(q.get("column")),
    );
    // A proxy that knows no folder of its version cannot read one: not found, not «no place».
    res
      .writeHead(sources ? 200 : 404, {
        "content-type": "application/json",
        "cache-control": "no-store",
      })
      .end(JSON.stringify(place ?? null));
  }

  /** The answer a state makes of a real one; null — the real one stays (nothing to make it of). */
  const stated = (state: AnswerState, real: Json): Json | null =>
    state === "empty" ? emptied(real) : multiplied(real);

  /**
   * A request an answer rule names. «500» is answered here, the server not asked;
   * «empty» and «many rows» ask the server (with the request as it came) and change its JSON answer —
   * one that is not a JSON success goes to the page as it is. The trace says `answered` either way.
   */
  function substitute(state: AnswerState, req: IncomingMessage, res: ServerResponse, f: Flight) {
    f.answered = true;
    const send = (status: number, headers: OutgoingHttpHeaders, body: Buffer, copy: Copied) => {
      f.answer = Promise.resolve(copy);
      res.writeHead(status, {
        ...headers,
        "content-length": body.length,
        "cache-control": "no-store",
      });
      res.end(req.method === "HEAD" ? undefined : body);
    };
    const json = { "content-type": "application/json; charset=utf-8" };
    if (state === "error") {
      req.resume();
      const text = JSON.stringify(ERROR_ANSWER);
      return send(500, json, Buffer.from(text), copyText(text, opts.agent.own));
    }
    const headers: IncomingHttpHeaders = { ...req.headers, "accept-encoding": "identity" };
    for (const name of NOT_ASKED_AGAIN) if (name !== "content-length") delete headers[name];
    const ask = request(
      new URL(req.url ?? "/", target),
      { method: req.method, headers, agent },
      (up) => {
        const chunks: Buffer[] = [];
        up.on("data", (c: Buffer) => chunks.push(c));
        up.once("error", (e) => failed(req, res, e));
        up.once("end", () => {
          const body = Buffer.concat(chunks);
          const out = outgoingHeaders(up.headers, req);
          const status = up.statusCode ?? 502;
          const isJson = isJsonType(contentType(up)) && canDecode(encodingsOf(up));
          let real: Json | undefined;
          try {
            if (isJson && status < 300 && body.length <= MAX_JSON_COPY)
              real = JSON.parse(body.toString("utf8")) as Json;
          } catch {}
          const made = real === undefined ? null : stated(state, real);
          if (made === null) {
            const text = body.toString("utf8");
            return send(status, out, body, isJson ? copyText(text, opts.agent.own) : NO_SHAPE);
          }
          for (const h of ["content-encoding", "etag", "last-modified", "expires"]) delete out[h];
          const text = JSON.stringify(made);
          send(status, { ...out, ...json }, Buffer.from(text), copyText(text, opts.agent.own));
        });
      },
    );
    ask.once("error", (e) => failed(req, res, e));
    req.pipe(ask);
  }

  const server = createServer((req, res) => {
    const t0 = Date.now();
    if (!ownHost(req)) {
      // A page of another site rebound to this port reads nothing of the app.
      res.writeHead(421, {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
      });
      res.end("Twinfork: foreign address (Host)");
      return;
    }
    const look = opts.onLook ? lookOf(req) : false;
    const { pathname, search } = new URL(req.url ?? "/", "http://localhost");
    if (pathname === AGENT_LOGIN_PATH && req.method === "GET") {
      serveLogin(req, res);
      return;
    }
    if (pathname === AGENT_SCRIPT_PATH && (req.method === "GET" || req.method === "HEAD")) {
      void serveAgent(res, opts.agentScript);
      return;
    }
    if (pathname === SHEETS_FENCE_PATH && req.method === "GET") {
      void serveAgent(res, join(dirname(opts.agentScript), "sheets-fence.js"));
      return;
    }
    if (pathname === CLOCK_PATH && req.method === "GET") {
      void serveAgent(res, join(dirname(opts.agentScript), "clock.js"));
      return;
    }
    if (pathname === SHEETS_HELD_PATH) {
      refuseSheets(req, res);
      return;
    }
    if (pathname === WORKER_SCRIPT_PATH && req.method === "GET") {
      res.writeHead(200, { "content-type": "text/javascript", "cache-control": "no-store" });
      res.end(PAGES_PAST_WORKER);
      return;
    }
    if (pathname === FIRST_VISIT_PATH && req.method === "GET") {
      serveFirstVisit(req, search, res);
      return;
    }
    if (pathname === SESSION_PATH && req.method === "GET") {
      serveSession(req, search, res);
      return;
    }
    if (opts.vault && pathname === VAULT_PATH && req.method === "GET") {
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "content-security-policy": `default-src 'none'; script-src 'self'; frame-ancestors ${opts.agent.portalOrigin}`,
      });
      res.end(
        `<!doctype html><title>Twinfork</title>${injection(opts, 200, { asked: t0, doc: t0 })}`,
      );
      return;
    }
    if (pathname === AGENT_ANSWERS_PATH) {
      refuseAnswers(req, res);
      return;
    }
    if (pathname === AGENT_SERVED_PATH && req.method === "GET") {
      serveServed(search, res);
      return;
    }
    if (pathname === AGENT_CODE_PATH && req.method === "GET") {
      const coming = code.inflight > 0 || Date.now() - code.last < NETWORK_QUIET_MS;
      res.writeHead(coming ? 202 : 204, { "cache-control": "no-store" }).end();
      return;
    }
    if (pathname === AGENT_SOURCE_PATH && req.method === "GET") {
      void serveSource(search, res);
      return;
    }
    if (wantsDocument(req) || postsDocument(req)) {
      // Who began this load is read from the headers (src/proxy/trace.ts, the head of the file).
      note(
        "document",
        ["url", pathname + search],
        ["cache-control", req.headers["cache-control"]],
        ["dest", req.headers["sec-fetch-dest"]],
        ["mode", req.headers["sec-fetch-mode"]],
        ["site", req.headers["sec-fetch-site"]],
        ["look", look || undefined],
      );
    }
    if (opts.absent) {
      track(req, res, t0, pathname, search, look);
      const start = epochs.start(t0);
      const html = absentPage(opts, start);
      noteDocument(req, { status: 404, type: "text/html", injected: true, cspBlocksAgent: false });
      pageServed(req, start.doc);
      res.writeHead(404, {
        "content-type": "text/html; charset=utf-8",
        "content-length": Buffer.byteLength(html),
        "cache-control": "no-store",
        "content-security-policy": frameAncestors(opts.agent.portalOrigin),
      });
      res.end(req.method === "HEAD" ? undefined : html);
      return;
    }
    if (fromBrowser(req.headers)) applyCookie(req.headers, opts.agent.cookiePrefix);
    if (wantsDocument(req) || postsDocument(req) || wantsWorker(req)) {
      // We rewrite the body: it must arrive whole and uncompressed, never as a 304.
      req.headers["accept-encoding"] = "identity";
      delete req.headers["if-none-match"];
      delete req.headers["if-modified-since"];
      delete req.headers.range;
    }
    // The probe port answers a data file of the branch with its values moved; a page never (it carries the agent).
    const method = req.method ?? "GET";
    const dest = req.headers["sec-fetch-dest"];
    const swapped =
      opts.swap && !wantsDocument(req) && (method === "GET" || method === "HEAD")
        ? opts.swap.answer(pathname, search, typeof dest === "string" ? dest : undefined)
        : null;
    if (swapped) {
      req.resume();
      res.writeHead(200, {
        "content-type": swapped.type,
        "content-length": Buffer.byteLength(swapped.body),
        "cache-control": "no-store",
      });
      res.end(method === "HEAD" ? undefined : swapped.body);
      return;
    }
    const flight = track(req, res, t0, pathname, search, look);
    // A page is never substituted: the rules are about the app's data.
    const state = wantsDocument(req) ? null : opts.answers?.match(req.method ?? "GET", pathname);
    if (state) {
      substitute(state, req, res, flight);
      if (opts.onTrace) flight.body = copyBody(req, t0);
      return;
    }
    const lines = method === "GET" && !wantsDocument(req) ? opts.marks?.(pathname) : undefined;
    if (lines?.length) {
      void marked(req, lines).then((m) => {
        if (!m) return proxy.web(req, res, {}, (e) => failed(req, res, e));
        res.writeHead(200, {
          "content-type": m.type,
          "content-length": Buffer.byteLength(m.body),
          "cache-control": "no-store",
        });
        res.end(m.body);
      });
      return;
    }
    proxy.web(req, res, {}, (e) => failed(req, res, e));
    if (opts.onTrace) flight.body = copyBody(req, t0);
  });

  server.on("upgrade", (req, socket, head) => {
    if (!ownHost(req)) {
      socket.end("HTTP/1.1 421 Misdirected Request\r\nconnection: close\r\n\r\n");
      return;
    }
    if (opts.absent) {
      note("ws-refused", ["why", "this service is absent in the version"]);
      socket.destroy();
      return;
    }
    if (fromBrowser(req.headers)) applyCookie(req.headers, opts.agent.cookiePrefix);
    socket.on("error", () => {});
    const life = new SocketLife(note, req, socket, (l) => lives.delete(l));
    lives.add(life);
    lifeOf.set(req, life);
    proxy.ws(req, socket, head, {}, (e) => {
      life.end("proxy", `upgrade to the dev server failed: ${describeError(e)}`);
      socket.destroy();
    });
  });
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });

  // The frame opens http://localhost:<port>: both loopback addresses, or a stranger on ::1 gets it.
  const listening = await listenLoopback(server, opts.port).catch((e) => {
    agent.destroy();
    throw e;
  });
  port = listening.port;
  origin = `http://localhost:${port}`;
  note("proxy-open", ["port", port], ["target", opts.target]);
  return {
    port,
    origin,
    lastDocument: () => lastDocument,
    served: (path) => servedPaths.has(path),
    ask: (url) => askAgain(url, lastAsked ?? { accept: "application/json" })(),
    close: async () => {
      note("proxy-close", ["port", port], ["sockets", sockets.size], ["websockets", lives.size]);
      for (const life of [...lives]) life.end("proxy", "the proxy closed");
      const closed = listening.close();
      for (const s of sockets) s.destroy();
      agent.destroy();
      await closed;
    },
  };
}
