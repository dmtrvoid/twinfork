// The page's network as the step engine needs it: fetch, XHR and beacons are wrapped to see
// requests start and end (nothing about them changes), a form the app does not handle counts as a
// request, and realtime channels and workers are told of when opened (data past the
// wrappers).
import type { Started } from "../compare/protocol.js";
import { NETWORK_QUIET_MAX_MS, NETWORK_QUIET_MS, PAGE_LOAD_MAX_MS } from "../text/rules.js";
import { sleep } from "./dom.js";
import { formAction, formMethod } from "./own-dom.js";
import { Polls, pollKey } from "./polls.js";
import { sameOriginPath } from "./step-rules.js";

/** Who hears about requests: the recorder attributes them to the action that is open. */
export interface NetworkSink {
  /** A request started (fetch or XHR). */
  started(request: Started): void;
  /** A form the app does not handle was submitted: a navigation with a request. */
  formSubmitted(request: Started, leaving: string | null): void;
  /** The same start with the stack it was made from (who in the app's code asked). */
  origin?(request: Started, stack: string | undefined): void;
  /** The page opened a channel whose data passes no wrapper here. */
  channel?(kind: ChannelKind, url: string, stack: string | undefined): void;
  /** The last request in flight ended — every request has its answer now. */
  answered?(): void;
  /** The last script the page added has come (`Network.scripts`). */
  scripted?(): void;
}

/** Ways data reaches the page past fetch, XHR and beacons: realtime channels and workers. */
export const CHANNELS = ["WebSocket", "EventSource", "Worker", "SharedWorker"] as const;
export type ChannelKind = (typeof CHANNELS)[number];

export class Network {
  /** Requests in flight the page may wait for: every one but the long polls. */
  private inflight = 0;
  /**
   * Scripts of the app the page added and has not got yet: the code of the page a click leads to (Next, webpack). They pass no
   * wrapper here, and until they come the page stands still, as if the click had done nothing.
   */
  private scripts = 0;
  private polls = new Polls();
  private lastNet = 0;
  /** Requests started so far (fetch, XHR, beacons): a step's window saw one if it grew (Performer). */
  starts = 0;

  /** The page's `fetch` as it was before the app: what the app wraps it in later is not in a request of `ask`. */
  private readonly fetch = window.fetch.bind(window);

  constructor(private sink: NetworkSink) {
    this.watch();
  }

  // ---------- watching ----------

  /** A request starts: `heard` — its answer is in (the page's own handlers may ask again at once), `over` — it has ended. */
  private started(method: string, url: string, beacon = false): { heard(): void; over(): void } {
    const since = performance.now();
    const key = pollKey(method, url);
    const poll = !beacon && this.polls.asked(key, since);
    this.starts += 1;
    if (!poll) {
      this.inflight += 1;
      this.lastNet = since;
    }
    const request = { method: method.toUpperCase(), url, ...(beacon ? { beacon } : {}) };
    this.sink.started(request);
    this.sink.origin?.(request, new Error().stack);
    let [heard, over] = [false, false];
    const hear = () => {
      if (!heard) this.polls.answered(key, since, performance.now());
      heard = true;
    };
    const end = () => {
      hear();
      if (over || poll) return;
      over = true;
      const was = this.inflight;
      this.inflight = Math.max(0, was - 1);
      this.lastNet = performance.now();
      if (was > 0 && this.inflight === 0) this.sink.answered?.();
    };
    return { heard: hear, over: end };
  }

  /** A request a step makes itself, to the page's own origin: heard as any request of the page. */
  ask(path: string, init: RequestInit & { method: string }): Promise<Response> {
    // Joined, not resolved: whatever the path, the origin is this page's.
    const url = location.origin + path;
    const { over } = this.started(init.method, url);
    return this.fetch(url, init).finally(over);
  }

  private watch() {
    const self = this;
    const orig = window.fetch;
    window.fetch = function (input: RequestInfo | URL, init?: RequestInit) {
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      const url = input instanceof Request ? input.url : String(input);
      const { over } = self.started(method, url);
      return orig.call(this, input, init).finally(over);
    };
    const open = XMLHttpRequest.prototype.open;
    const send = XMLHttpRequest.prototype.send;
    const meta = new WeakMap<XMLHttpRequest, { method: string; url: string }>();
    XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: unknown[]) {
      meta.set(this, { method: String(args[0]), url: String(args[1]) });
      return (open as (...a: unknown[]) => void).apply(this, args);
    };
    XMLHttpRequest.prototype.send = function (
      this: XMLHttpRequest,
      body?: Document | XMLHttpRequestBodyInit | null,
    ) {
      const m = meta.get(this) ?? { method: "GET", url: "" };
      const { heard, over } = self.started(m.method, m.url);
      this.addEventListener("readystatechange", () => this.readyState === 4 && heard());
      this.addEventListener("loadend", over, { once: true });
      return send.call(this, body);
    };
    // A beacon has no answer to wait for: it starts and ends at once.
    const beacon = navigator.sendBeacon?.bind(navigator);
    if (beacon) {
      navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) => {
        self.started("POST", String(url), true).over();
        return beacon(url, data);
      };
    }
    // Channels are only told of: constructed as before (the same class for `instanceof`, the same
    // statics), never waited for — a socket open for the page's life is no request.
    const g = globalThis as unknown as Record<
      ChannelKind,
      (new (...a: unknown[]) => object) | undefined
    >;
    for (const kind of CHANNELS) {
      const Orig = g[kind];
      if (typeof Orig !== "function") continue;
      g[kind] = new Proxy(Orig, {
        construct(target, args, newTarget) {
          try {
            self.sink.channel?.(kind, String(args[0]), new Error().stack);
          } catch {
            // telling must not break the page's own construction
          }
          return Reflect.construct(target, args, newTarget);
        },
      });
    }
    // In time for the script's own events: the observer is heard before the task that added it ends.
    const added = new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) this.script(n);
    });
    added.observe(document.head ?? document.documentElement, { childList: true });
    const inBody = () => document.body && added.observe(document.body, { childList: true });
    if (document.body) inBody();
    else addEventListener("DOMContentLoaded", inBody, { once: true });
    // A form the app does not handle is a navigation with a request: count it as started.
    addEventListener("submit", (e) => {
      const f = e.target as HTMLFormElement;
      const by = (e as SubmitEvent).submitter;
      const url = by?.hasAttribute("formaction")
        ? (by as HTMLButtonElement).formAction
        : formAction(f);
      const method = (by?.getAttribute("formmethod") || formMethod(f) || "GET").toUpperCase();
      queueMicrotask(() => {
        if (e.defaultPrevented) return;
        // A request of the page as any other: a click that sends a form did something, however late the answer is.
        this.starts += 1;
        this.sink.formSubmitted({ method, url }, sameOriginPath(url, location.href));
      });
    });
  }

  /** A script of the app's own that the page added by itself (`async`, as every one made by code is): waited for till it comes. */
  private script(n: Node) {
    if (!(n instanceof HTMLScriptElement) || !n.src || !n.async || n.noModule) return;
    if (sameOriginPath(n.src, location.href) === null) return;
    this.scripts += 1;
    this.lastNet = performance.now();
    let over = false;
    const end = () => {
      if (over) return;
      over = true;
      this.scripts -= 1;
      this.lastNet = performance.now();
      if (this.scripts === 0) this.sink.scripted?.();
    };
    n.addEventListener("load", end, { once: true });
    n.addEventListener("error", end, { once: true });
    // A type the browser does not run has no event at all.
    setTimeout(end, PAGE_LOAD_MAX_MS);
  }

  /** Nothing the page asked for is on its way. */
  private get still(): boolean {
    return this.inflight === 0 && this.scripts === 0;
  }

  /**
   * A request of the page (fetch, XHR) has no answer yet, or a script it added has not come — what the page shows may still
   * wait for it. A beacon ends at once, and nothing waits for a long poll (polls.ts): neither counts.
   */
  get unanswered(): boolean {
    return !this.still;
  }

  /** No request in flight, and none ended or started for NETWORK_QUIET_MS. */
  get idle(): boolean {
    return this.still && performance.now() - this.lastNet >= NETWORK_QUIET_MS;
  }

  /** Wait until no request is in flight for NETWORK_QUIET_MS (at most NETWORK_QUIET_MAX_MS from the call). */
  async quiet(): Promise<number> {
    const t0 = performance.now();
    await sleep(NETWORK_QUIET_MS);
    while (performance.now() - t0 < NETWORK_QUIET_MAX_MS) {
      if (this.still && performance.now() - this.lastNet >= NETWORK_QUIET_MS) break;
      await sleep(100);
    }
    return Date.now();
  }
}
