// The in-page agent, injected by the proxy into every HTML page of both versions. It snapshots
// the page when it settles (and again after HMR or data loads), reports navigation and scroll,
// draws the highlight the portal sends, logs in with the test user and keeps this version's
// cookies apart. It talks only to the portal origin from its config, only via postMessage.
// This file only wires the parts together; each part lives in its own module.

import { type AgentConfig, DATA_FRAME, LOOK_FRAME } from "../compare/protocol.js";
import { signInGate } from "../compare/sign-in.js";
import { watchAsking } from "./asking.js";
import { watchBlocking } from "./blocking.js";
import { watchShadowRoots } from "./capture.js";
import { openChannel } from "./channel.js";
import { readConfig } from "./config.js";
import { isolateCookies } from "./cookies.js";
import { Cursor } from "./cursor.js";
import { startDataLook } from "./data-look.js";
import { here } from "./dom.js";
import { watchFailing } from "./failing.js";
import { forgetStorage } from "./forget.js";
import { forwardHotkeys } from "./hotkeys.js";
import { HoverStates } from "./hover-states.js";
import { locate } from "./locate.js";
import { AutoLogin } from "./login.js";
import { Mirror } from "./mirror.js";
import { DrawnModules, LoadedModules, PassingStates } from "./modules.js";
import { Navigation } from "./navigation.js";
import { Overlay } from "./overlay.js";
import { setOwn } from "./own.js";
import { Page } from "./page.js";
import { installSameRandom } from "./random.js";
import { ReactFacts } from "./react.js";
import { startSecondLook } from "./second-look.js";
import { StatePreview } from "./state-preview.js";
import { pageTint } from "./tint.js";
import { forwardView } from "./view-keys.js";
import { Viewport } from "./viewport.js";

// The config rides on this script's own tag, so it needs no inline script.
const cfg = readConfig(document.currentScript);

if (cfg && window.parent !== window && !(window as { __twinforkAgent?: boolean }).__twinforkAgent) {
  (window as { __twinforkAgent?: boolean }).__twinforkAgent = true;
  isolateCookies(cfg.cookiePrefix);
  // Every frame of a version draws from its one sequence; only the one the person sees moves it on (random.ts).
  const seen = window.name !== LOOK_FRAME && window.name !== DATA_FRAME;
  if (cfg.random) installSameRandom(window, cfg.random, seen);
  // Base's page opened once more out of sight only says what it shows.
  if (window.name === LOOK_FRAME) startSecondLook(cfg);
  // The branch on its probe port walks to a state and says what it shows.
  else if (window.name === DATA_FRAME) startDataLook(cfg);
  else start(cfg);
}

function start(cfg: AgentConfig) {
  // Before the app's modules define their web components: closed shadow roots are only counted.
  watchShadowRoots();
  // A native dialog's answer is the person's — a click that asked is no step of no effect; a page that failed after
  // a click broke, it did not part from the other version by a choice.
  watchAsking();
  watchFailing();
  watchBlocking();
  // What this version listens on and runs in, before the first snapshot is taken.
  setOwn(cfg.own);
  const channel = openChannel(cfg);
  const { post } = channel;
  const overlay = new Overlay();
  const preview = new StatePreview(overlay.root);
  const modules = new LoadedModules();
  const drawn = new DrawnModules();
  // A press or a key of the person is a step (a hover is none); a performed step
  // is one from its start — the snapshot it brings may come before its answer.
  const passing = new PassingStates();
  // What of that the pointer or the focus brought here.
  const hovering = new HoverStates();
  const step = () => {
    passing.step();
    hovering.step();
  };
  for (const type of ["pointerdown", "keydown"] as const) {
    addEventListener(type, (e) => e.isTrusted && step(), { capture: true, passive: true });
  }
  addEventListener("pointerdown", (e) => e.isTrusted && overlay.lift(), {
    capture: true,
    passive: true,
  });
  addEventListener("click", (e) => e.isTrusted && hovering.clicked(), {
    capture: true,
    passive: true,
  });
  // Each started request is told at once, not with the next snapshot's facts.
  const react = new ReactFacts((origin) => post({ type: "origin", origin }));
  const login = new AutoLogin(cfg, (state) => {
    post({ type: "login", state });
    page.schedule();
  });

  // The colour of the device's status bar over this page (tint.ts), told when it changes.
  let tinted = "";
  const tell = () => {
    const t = pageTint();
    const key = `${t.color}|${t.dark}`;
    if (key === tinted) return;
    tinted = key;
    post({ type: "tint", ...t });
  };
  // The scheme of the system flips the page's colours without a change of its content.
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => tell());

  /** The person's typing or action here is not reported yet (Mirror.ahead). */
  let ahead = () => false;
  /** A request of the page has no answer yet (Mirror.unanswered). */
  let unanswered = () => false;
  // The page: the current snapshot, sent to the portal whenever its content changes.
  const page = new Page({
    side: cfg.side,
    status: cfg.status,
    login: () => login.state,
    unanswered: () => unanswered(),
    publish: (snapshot) => {
      passing.published(snapshot);
      tell();
      post({
        type: "snapshot",
        snapshot: {
          ...snapshot,
          ...(ahead() ? { ahead: true as const } : {}),
          // The element shown as in another state (`StatePreview`) is the portal's moment, as a hover is.
          ...(hovering.published(snapshot, performance.now()) || preview.active
            ? { hovered: true as const }
            : {}),
        },
      });
      // A page not drawn (blank, an error overlay over it, the app's own printed error) or a sign-in form where the
      // app should be (`signInGate`) is no page seen: what it loaded waits for the snapshot that draws this page — not
      // the next page's (`hold`) — and the branch map does not count its files as compared.
      if (snapshot.broken || signInGate(snapshot)) {
        modules.hold(snapshot.path);
        return;
      }
      readFacts();
      const urls = modules.take(snapshot.path);
      if (urls) post({ type: "modules", path: snapshot.path, urls });
    },
    captured: () => viewport.applyHighlight(),
    mutated: () => {
      overlay.schedule();
      login.check();
      // A tick of a clock moves only `lastMutation`.
      if (page.lastChange === page.lastMutation) hovering.changed(page.lastChange);
    },
  });
  const viewport = new Viewport(page, overlay, post);

  // The components behind the published snapshot, read while the tree is what it shows;
  // one reading at a time, and after a slow one only the newest snapshot is read.
  let reading = false;
  let again = false;
  const readFacts = () => {
    if (reading) {
      again = true;
      return;
    }
    reading = true;
    const at = page.snapshot?.path;
    const inPassing = passing.take();
    void react
      .collect(page.seq, page.refs)
      .then((facts) => {
        post({ type: "facts", facts });
        // What the page drew, for the branch map.
        if (at === undefined) return;
        const urls = drawn.take(at, facts, inPassing);
        if (urls) post({ type: "drawn", path: at, urls, ...(inPassing ? { passing: true } : {}) });
      })
      // An observer must never hurt the page: no facts this time.
      .catch(() => {})
      .finally(() => {
        reading = false;
        if (again) {
          again = false;
          readFacts();
        }
      });
  };

  // Mirrored actions and steps (mirror.ts) and the split view's ghost cursor (cursor.ts).
  const mirror = new Mirror({
    cfg,
    post,
    page,
    login: () => login.state,
    navigate: (path, fresh) => navigation.go(path, fresh),
    onRequest: (r, stack) => react.request(r, stack),
    onChannel: (_kind, _url, stack) => react.channel(stack),
    onAnswered: () => page.answered(),
  });
  ahead = () => mirror.ahead;
  unanswered = () => mirror.unanswered;
  const cursor = new Cursor(
    {
      post,
      page,
      touched: () => hovering.touch(performance.now(), unanswered()),
      settled: () => hovering.settled(performance.now(), () => page.capture()),
    },
    overlay.root,
  );

  const navigation = new Navigation(page, (at, moved, traversed) => {
    const path = here();
    // Caused by an action or a performed step: it travels with that (told at once as its «nav»).
    if (moved && !mirror.absorbNav(path))
      post({ type: "nav", href: location.href, path, at, ...(traversed ? { traversed } : {}) });
    login.check();
    page.schedule();
  });

  /** The portal's view is zoomed past its cell: space held is its grab (view-keys.ts). */
  let pannable = false;
  channel.listen({
    navigate: (m) => navigation.go(m.path),
    scrollTo: (m) => viewport.follow(m),
    highlight: (m) => viewport.setHighlight(m),
    focus: (m) => {
      viewport.focus(m);
      const el = m.state ? page.element(m.seq, m.i) : null;
      if (el && m.state) preview.show(el, m.state);
      else preview.clear();
    },
    blur: () => {
      viewport.blur();
      preview.clear();
    },
    zoom: (m) => {
      pannable = m.pan === true;
      overlay.setZoom(m.k);
      preview.setZoom(m.k);
      if (m.panel) overlay.setPanel(m.panel);
      cursor.setZoom(m.k);
    },
    resnapshot: () => page.capture(true),
    "login-retry": () => login.retry(),
    forget: () => forgetStorage(),
    perform: (m) => {
      step();
      overlay.lift();
      void mirror.perform(m);
    },
    // Said only to the probe's unseen frame (src/agent/data-look.ts), never to a version on screen.
    "data-steps": () => {},
    mode: (m) => cursor.setMode(m.split),
    "click-tag": (m) => cursor.setClickTag(m.on),
    "cursor-map": (m) => cursor.setMap(m),
    ghost: (m) => cursor.setGhost(m),
    "ghost-off": (m) => cursor.ghostOff(m.release === true),
    caret: (m) => cursor.setCaret(m),
    "caret-off": () => cursor.caretOff(),
    // Answered against the snapshot published now — the portal drops an answer of an older one.
    locate: (m) =>
      post({
        type: "located",
        seq: page.seq,
        found: m.queries.map((q) => ({ id: q.id, i: locate(q.css, (el) => page.nodeOf(el)) })),
      }),
  });
  forwardHotkeys(post);
  forwardView(post, () => pannable);

  // The document's epoch, as its proxy stamped the page — where its requests begin — and
  // when its page was asked for (the app's server may ask itself for the page meanwhile).
  const [load] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  post({
    type: "hello",
    status: cfg.status,
    href: location.href,
    doc: cfg.doc,
    asked: cfg.asked,
    ...(cfg.posted ? { posted: true } : {}),
    // Back or Forward loaded this document.
    ...(load?.type === "back_forward" ? { traversed: true } : {}),
  });
  if (cfg.login) setInterval(() => login.check(), 1000);
  const go = () => {
    // Then, once DOM and network are both quiet, the snapshot that says it is drawn.
    void page.settle().then(() => {
      login.settled();
      void page.drawn(() => mirror.networkIdle);
    });
  };
  if (document.readyState === "complete") go();
  else addEventListener("load", go, { once: true });
}
