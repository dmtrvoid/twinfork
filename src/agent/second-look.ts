// The agent in base's second open (`LOOK_FRAME`, src/compare/second-look.ts): nobody sees this page and
// nobody acts on it, so it only says what it shows, once it is drawn and whenever that changes. No step, no cursor, no
// login, no facts. What the page's own script asks of its origin through `fetch` and XHR carries `LOOK_HEADER`, so its proxy
// keeps it apart from the page on screen, and a request of theirs that is not safe is refused here, the server never hears
// of it. Only those: pictures and styles, a request from a Worker and what a server asks as it renders go unmarked and are
// not stopped from writing, and `localStorage` and `BroadcastChannel` are the page on screen's too.
import { type AgentConfig, LOOK_HEADER, unmarkLook } from "../compare/protocol.js";
import { isSafeMethod } from "../http-shape/pairing.js";
import { watchShadowRoots } from "./capture.js";
import { openChannel } from "./channel.js";
import { Network } from "./network.js";
import { setOwn } from "./own.js";
import { Page } from "./page.js";

const ownOrigin = (url: string): boolean => {
  try {
    return new URL(url, location.href).origin === location.origin;
  } catch {
    return false;
  }
};

/** The page's address as the app knows it: the mark was for the proxy, and the app reads its address as it starts. */
function unmark() {
  const clean = unmarkLook(location.href);
  if (clean !== null) history.replaceState(history.state, "", clean);
}

/**
 * `refused` hears of a request that would have written. Under the step engine's wrappers: they see what the page does.
 * `mark` — own-origin requests carry `LOOK_HEADER` (base's second open; the probe's port needs none, its origin is its own).
 * `asks` — whether a request that only asks may go; it hears of each.
 */
export function keepApart(refused: () => void, mark = true, asks = (_url: string) => true) {
  const fetchOf = window.fetch;
  window.fetch = function (input: RequestInfo | URL, init?: RequestInit) {
    const method = (
      init?.method ?? (input instanceof Request ? input.method : "GET")
    ).toUpperCase();
    const url = input instanceof Request ? input.url : String(input);
    if (!isSafeMethod(method) || !asks(url)) {
      refused();
      return Promise.reject(new TypeError("Failed to fetch"));
    }
    if (!mark || !ownOrigin(url)) return fetchOf.call(this, input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : {}));
    headers.set(LOOK_HEADER, "1");
    return fetchOf.call(this, input, { ...init, headers });
  };
  const open = XMLHttpRequest.prototype.open;
  const send = XMLHttpRequest.prototype.send;
  const asked = new WeakMap<XMLHttpRequest, { method: string; url: string }>();
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: unknown[]) {
    asked.set(this, { method: String(args[0]).toUpperCase(), url: String(args[1]) });
    return (open as (...a: unknown[]) => void).apply(this, args);
  };
  XMLHttpRequest.prototype.send = function (
    this: XMLHttpRequest,
    body?: Document | XMLHttpRequestBodyInit | null,
  ) {
    const m = asked.get(this);
    if (m && (!isSafeMethod(m.method) || !asks(m.url))) {
      refused();
      // As a request the network failed: no answer, the page's own error path.
      queueMicrotask(() => {
        this.dispatchEvent(new ProgressEvent("error"));
        this.dispatchEvent(new ProgressEvent("loadend"));
      });
      return;
    }
    if (m && mark && ownOrigin(m.url)) this.setRequestHeader(LOOK_HEADER, "1");
    return send.call(this, body);
  };
  // A beacon has no answer the page reads: left out, nothing of the page changes by it.
  if (navigator.sendBeacon) navigator.sendBeacon = () => true;
}

export function startSecondLook(cfg: AgentConfig) {
  unmark();
  watchShadowRoots();
  setOwn(cfg.own);
  const { post } = openChannel(cfg);
  let wrote = false;
  keepApart(() => {
    wrote = true;
  });
  const net = new Network({
    started: () => {},
    formSubmitted: () => {},
    answered: () => page.answered(),
  });
  const page = new Page({
    side: cfg.side,
    status: cfg.status,
    login: () => "none",
    unanswered: () => net.unanswered,
    publish: (snapshot) => {
      // A page still drawing or still waiting for its data says nothing of what it shows.
      if (snapshot.loading || snapshot.unanswered) return;
      post({ type: "look", snapshot, ...(wrote ? { wrote: true as const } : {}) });
    },
  });
  // Side by side: one after the other, on a page that never rests, the two limits take all the time the open has.
  const go = () => {
    void page.settle();
    void page.drawn(() => net.idle);
  };
  if (document.readyState === "complete") go();
  else addEventListener("load", go, { once: true });
}
