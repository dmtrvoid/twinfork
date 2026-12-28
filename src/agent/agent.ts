// The in-page agent, injected by the proxy into every HTML page of both versions. It snapshots
// the page when it settles (and again after HMR or data loads), reports navigation and scroll,
// draws the highlight the portal sends, logs in with the test user and keeps this version's
// cookies apart. It talks only to the portal origin from its config, only via postMessage.
// This file only wires the parts together; each part lives in its own module.
import {
  type AgentConfig,
  DATA_FRAME,
  LOOK_FRAME,
  type PictureLook,
  PLACE_FRAME,
  type PortalMessage,
  PRESS_FRAME,
  SIGN_IN_FRAME,
  SIGNED_LOOK_FRAME,
  VAULT_FRAME,
  WALK_FRAME,
} from "../compare/protocol.js";
import { signInGate } from "../compare/sign-in.js";
import { watchAsking } from "./asking.js";
import { watchBlocking } from "./blocking.js";
import { watchShadowRoots } from "./capture.js";
import { openChannel } from "./channel.js";
import { realNow, shiftClock } from "./clock.js";
import { readConfig } from "./config.js";
import { isolateCookies } from "./cookies.js";
import { Cursor } from "./cursor.js";
import { startDataLook } from "./data-look.js";
import { here } from "./dom.js";
import { watchFailing } from "./failing.js";
import { HandSigning, watchHandSignIn } from "./hand-sign-in.js";
import { forwardHotkeys } from "./hotkeys.js";
import { HoverStates } from "./hover-states.js";
import { locate } from "./locate.js";
import { AutoLogin, pageEnv } from "./login.js";
import { Mirror } from "./mirror.js";
import { DrawnModules, LoadedModules } from "./modules.js";
import { Navigation } from "./navigation.js";
import { Overlay } from "./overlay.js";
import { setOwn } from "./own.js";
import { Page } from "./page.js";
import { watchPicks } from "./pick.js";
import { PictureScroll } from "./picture-scroll.js";
import { startPlaceLook } from "./place-look.js";
import { Pointing, seenOf } from "./pointing.js";
import { startPressLook } from "./press-look.js";
import { installSameRandom } from "./random.js";
import { ReactFacts } from "./react.js";
import { startSecondLook } from "./second-look.js";
import { installSheetsFence } from "./sheets-fence.js";
import { drawWindow } from "./snapshot.js";
import { StatePreview } from "./state-preview.js";
import { pageTint } from "./tint.js";
import { watchUnserved } from "./unserved.js";
import { giveStorage, startVault } from "./vault.js";
import { forwardView } from "./view-keys.js";
import { Viewport } from "./viewport.js";
import { keepWalkApart, walkAround } from "./walk-apart.js";

// The config rides on this script's own tag, so it needs no inline script.
const cfg = readConfig(document.currentScript);

// Before the app's requests can go out, in every document of a version — one opened in a tab of its own too.
const sheets = cfg && installSheetsFence();

if (cfg && window.parent !== window && !(window as { __twinforkAgent?: boolean }).__twinforkAgent) {
  (window as { __twinforkAgent?: boolean }).__twinforkAgent = true;
  isolateCookies(cfg.cookiePrefix, cfg.clock);
  if (cfg.clock) shiftClock(window, cfg.clock);
  // Each sign-in out of sight has a name of its own: the tab keeps what the one before came to.
  const frame = window.name.startsWith(SIGN_IN_FRAME) ? SIGN_IN_FRAME : window.name;
  // Every frame of a version draws from its one sequence; only the one the person sees moves it on (random.ts).
  const seen = ![
    LOOK_FRAME,
    DATA_FRAME,
    PLACE_FRAME,
    PRESS_FRAME,
    VAULT_FRAME,
    SIGN_IN_FRAME,
    SIGNED_LOOK_FRAME,
    WALK_FRAME,
  ].includes(frame);
  if (cfg.random) installSameRandom(window, cfg.random, seen);
  // Base's page opened once more out of sight only says what it shows.
  if (window.name === LOOK_FRAME) startSecondLook(cfg);
  // The branch on its probe port walks to a state and says what it shows.
  else if (window.name === DATA_FRAME) startDataLook(cfg);
  // A record of a place, opened to see whether the edit shows on it.
  else if (window.name === PLACE_FRAME) startPlaceLook(cfg);
  // An empty page that holds a copy of the version's storage for those two.
  else if (window.name === VAULT_FRAME) startVault(cfg);
  // A page pressed to find what its buttons lead to.
  else if (window.name === PRESS_FRAME) startPressLook(cfg);
  // The test user signs in out of sight, by the agent and the rules of a version on screen.
  else if (frame === SIGN_IN_FRAME) start({ ...cfg, login: cfg.signIn ?? null }, window.name);
  // Opened by the window the person signs in in, which reads it itself.
  else if (frame === SIGNED_LOOK_FRAME) {
  } else {
    // A change's way walked out of sight: the same agent too, on a page nothing outlasts.
    const walked = walkAround(window);
    if (walked) keepWalkApart(cfg, walked);
    start(cfg);
  }
}

// A window of its own: the person's, to sign in in or to look at a version. Its scripts keep cookies where the frames read them.
if (cfg && window.parent === window) {
  isolateCookies(cfg.cookiePrefix, cfg.clock);
  watchHandSignIn();
}

/** `signIn` — the name of the sign-in out of sight this document is of. */
function start(cfg: AgentConfig, signIn?: string) {
  // Before the app's modules define their web components: closed shadow roots are only counted.
  watchShadowRoots();
  // A native dialog's answer is the person's — a click that asked is no step of no effect; a page that failed after
  // a click broke, it did not part from the other version by a choice.
  watchAsking();
  watchFailing();
  watchUnserved(() => page.schedule());
  watchBlocking();
  // What this version listens on and runs in, before the first snapshot is taken.
  setOwn(cfg.own);
  const channel = openChannel(cfg);
  const { post } = channel;
  sheets?.listen((what) => post({ type: "sheets-held", what }));
  const overlay = new Overlay();
  // Before every other listener here: what opens a change is no press of the page.
  watchPicks(overlay, {
    pick: (p) => post({ type: "pick", seq: page.seq, ...p }),
    aim: (n) => post({ type: "aim", n }),
    endsShow: () => pointing.ends(),
  });
  const preview = new StatePreview(overlay.root);
  const modules = new LoadedModules();
  const drawn = new DrawnModules();
  // A press or a key of the person is a step (a hover is none); a performed step
  // is one from its start — the snapshot it brings may come before its answer.
  const hovering = new HoverStates();
  const step = () => hovering.step();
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
  const login = new AutoLogin(
    cfg,
    (state, at, visit) => {
      if (state === "trying") signingIn();
      post({
        type: "login",
        state,
        ...(at === undefined ? {} : { at, path: here() }),
        ...(visit ? { visit: true as const } : {}),
        ...(login.sent ? { sent: true as const } : {}),
      });
      page.schedule();
    },
    pageEnv(
      (path) => navigation.go(path),
      () => (unanswered() ? null : answered),
      cfg.login?.session,
    ),
    (on) => post({ type: "signs-in", on }),
    signIn,
  );
  const signing = new HandSigning(() => post({ type: "hand-signed" }));
  /** When every request of the page had its answer last (Date.now). */
  let answered = 0;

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
  /** The auto login begins (Mirror.signingIn). */
  let signingIn = () => {};
  // The page: the current snapshot, sent to the portal whenever its content changes.
  const page = new Page({
    side: cfg.side,
    status: cfg.status,
    login: () => login.state,
    unanswered: () => unanswered(),
    publish: (snapshot) => {
      tell();
      post({
        type: "snapshot",
        snapshot: {
          ...snapshot,
          ...(ahead() ? { ahead: true as const } : {}),
          // The element shown as in another state (`StatePreview`) is the portal's moment, as a hover is.
          ...(hovering.published(snapshot, performance.now(), preview.active)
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
      login.check(answered);
      // A tick of a clock moves only `lastMutation`.
      if (page.lastChange === page.lastMutation) hovering.changed(page.lastChange);
    },
    // A hover's colour that eases in: its end's capture is the hover's, not the page's own look.
    restyled: () => hovering.changed(performance.now()),
  });
  const viewport = new Viewport(page, overlay, post);
  const picture = new PictureScroll();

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
    const by = hovering.take();
    // Both read the tree now, while it is what the snapshot shows.
    const nodes = page.snapshot?.nodes;
    const large = !!page.snapshot?.truncated;
    const written = react.written(page.refs, (i) => !!nodes?.[i]?.visible).catch(() => []);
    void react
      .collect(page.seq, page.refs)
      .then(async (facts) => {
        const places = await written;
        post({ type: "facts", facts: places.length ? { ...facts, places } : facts });
        // What the page drew, for the branch map.
        if (at === undefined) return;
        const cut = large || !!facts.cut;
        const components = drawn.take(at, facts, by, cut);
        const elements = places.map(({ nodes: _nodes, ...at }) => at);
        const fresh = drawn.elements(at, elements, by);
        if (components || fresh.length)
          post({
            type: "drawn",
            path: at,
            components: components ?? [],
            ...(fresh.length ? { elements: fresh } : {}),
            ...(by === "hover" ? { passing: true } : {}),
            ...(cut ? { cut: true } : {}),
          });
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
    navigate: (path, fresh) => {
      login.led(path);
      navigation.go(path, fresh);
    },
    pointer: { hold: (el, at) => cursor.hold(el, at), carry: (el, at) => cursor.carry(el, at) },
    onRequest: (r, stack) => {
      hovering.asked(performance.now());
      react.request(r, stack);
    },
    onChannel: (_kind, _url, stack) => react.channel(stack),
    onAnswered: () => {
      answered = realNow();
      page.answered();
    },
    onScripted: () => page.answered(),
  });
  ahead = () => mirror.ahead;
  unanswered = () => mirror.unanswered;
  signingIn = () => mirror.signingIn();
  const cursor = new Cursor(
    {
      post,
      page,
      touched: (byScroll) => hovering.touch(performance.now(), unanswered(), byScroll),
      settled: () => hovering.settled(performance.now(), () => page.capture()),
      released: () => {
        step();
        page.schedule();
      },
    },
    overlay.root,
  );

  const navigation = new Navigation(
    page,
    (at, moved, traversed) => {
      const path = here();
      // Caused by an action or a performed step: it travels with that (told at once as its «nav»).
      if (moved && !mirror.absorbNav(path))
        post({ type: "nav", href: location.href, path, at, ...(traversed ? { traversed } : {}) });
      if (moved) mirror.moved();
      login.check(at);
      page.schedule();
    },
    undefined,
    () => mirror.leaving(),
  );

  // What a show of a change points at (pointing.ts): the element its step would be done on.
  const pointing = new Pointing({
    post,
    find: (step, timeoutMs) => mirror.aimOf(step, timeoutMs),
    bring: (el, centre, at) => viewport.bring(el, centre, at),
  });

  /** The place asked to be kept in sight under the portal's strip of code; a later ask answers instead of it. */
  let uncovering = 0;
  const uncover = async (m: Extract<PortalMessage, { type: "uncover" }>) => {
    uncovering = m.n;
    await viewport.uncover(null, m.room);
    const found = m.step && (await mirror.aimOf(m.step, m.timeoutMs));
    if (uncovering !== m.n) return;
    const el = found ? seenOf(found) : null;
    if (el) await viewport.uncover(el, m.room);
    if (uncovering !== m.n) return;
    const r = el?.getBoundingClientRect();
    post({
      type: "uncovered",
      n: m.n,
      rect: r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null,
    });
  };

  /** The portal's view is zoomed past its cell: space held is its grab (view-keys.ts). */
  let pannable = false;
  channel.listen({
    navigate: (m) => {
      login.led(m.path);
      navigation.go(m.path);
    },
    scrollTo: (m) => viewport.follow(m),
    highlight: (m) => viewport.setHighlight(m),
    focus: (m) => {
      picture.reset();
      viewport.focus(m);
      const el = m.state ? page.element(m.seq, m.i) : null;
      if (el && m.state) preview.show(el, m.state);
      else preview.clear();
    },
    soft: (m) => overlay.setSoft(m.on),
    aimed: (m) => overlay.setAimed(m.n),
    blur: () => {
      picture.reset();
      viewport.blur();
      preview.clear();
    },
    zoom: (m) => {
      pannable = m.pan === true;
      overlay.setZoom(m.k);
      preview.setZoom(m.k);
      if (m.panel) overlay.setPanel(m.panel);
      cursor.setZoom(m.k);
      cursor.setTouch(m.touch === true);
    },
    resnapshot: () => page.capture(true),
    snap: (m) => {
      if (m.by) picture.by(m.by.dy, m.by.x, m.by.y);
      let look: PictureLook = { moved: 0, over: 0, left: null };
      void drawWindow(m.scale, (copy) => {
        viewport.muteScroll();
        const taken = picture.during(copy, () => viewport.standsAt());
        look = taken.look;
        return taken.out;
      }).then((drawn) =>
        post({ type: "snapped", seq: m.seq, ...drawn, w: innerWidth, h: innerHeight, look }),
      );
    },
    "login-retry": () => login.retry(),
    "hand-sign-in": (m) => signing.wait(m.ask),
    perform: (m) => {
      step();
      overlay.lift();
      void mirror.perform(m);
    },
    echo: (m) => mirror.echo(m),
    // Said only to the probe's unseen frame (src/agent/data-look.ts), never to a version on screen.
    "data-steps": () => {},
    "storage-out": (_, [port]) => giveStorage(port),
    // Said to the vault alone (vault.ts).
    "storage-in": () => {},
    // Nor this: it is said to the page pressed out of sight (press-look.ts).
    press: () => {},
    point: (m) => void pointing.point(m),
    "point-off": () => pointing.off(),
    sight: (m) => void pointing.sight(m),
    uncover: (m) => void uncover(m),
    "uncover-off": () => {
      uncovering = 0;
      viewport.uncovered();
    },
    mode: (m) => cursor.setMode(m.split),
    "click-tag": (m) => cursor.setClickTag(m.on),
    "cursor-map": (m) => cursor.setMap(m),
    ghost: (m) => cursor.setGhost(m),
    "ghost-off": (m) => cursor.ghostOff(m.release === true, m.resting === true),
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
    ...(login.signsIn ? { signsIn: true } : {}),
    ...(cfg.clock ? { dated: true } : {}),
  });
  if (cfg.login) setInterval(() => login.check(answered), 1000);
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
