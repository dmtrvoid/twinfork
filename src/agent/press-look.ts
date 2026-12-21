// The agent in a page pressed out of sight (`PRESS_FRAME`, src/places/press.ts): it takes the steps it is given, one state of
// the app after another, and says what each shows. Nobody sees it and nothing of the person's may change by it: a request that
// would write is refused, as in the other unseen pages (second-look.ts); what the app keeps in the browser — storage, cookies,
// its databases — is a copy that goes with the page; a question to the person (`confirm`) is never answered yes; a form is not
// sent and no other document is opened. What was stopped is told with the step: the press is the person's to make.
import { type AgentConfig, MARK, type PortalMessage, type Pressed } from "../compare/protocol.js";
import { DRAWN_MAX_MS, PAGE_QUIET_MS } from "../text/rules.js";
import { watchShadowRoots } from "./capture.js";
import { openChannel, type PortalHandlers } from "./channel.js";
import { Network } from "./network.js";
import { setOwn } from "./own.js";
import { keepBrowserToItself } from "./own-browser.js";
import { Page } from "./page.js";
import { Performer } from "./performer.js";
import { ReactFacts } from "./react.js";
import { keepApart } from "./second-look.js";

/** How long one step may look for its target: the state it was found in is there by then, or it is not. */
const STEP_TIMEOUT_MS = 1500;

type Press = Extract<PortalMessage, { type: "press" }>;

export function startPressLook(cfg: AgentConfig) {
  watchShadowRoots();
  setOwn(cfg.own);
  let stopped: Pressed["stopped"];
  /** A step is being taken: what the page asks for of its own, as it opens, is refused and blamed on no button. */
  let pressing = false;
  const stop = (why: NonNullable<Pressed["stopped"]>) => {
    if (pressing) stopped ??= why;
  };
  /** Pieces of the branch's changed code that ran (src/proxy/marks.ts), and those that ran first at the last step. */
  const ran = new Set<string>();
  let fresh: Set<string> | null = null;
  (window as unknown as Record<string, unknown>)[MARK] = (id: string) => {
    if (!ran.has(id)) fresh?.add(id);
    ran.add(id);
  };
  keepApart(() => stop("writes"), false);
  keepBrowserToItself();
  keepToItself(stop);
  const { post, listen } = openChannel(cfg);
  const net = new Network({
    started: () => {},
    formSubmitted: () => {},
    answered: () => page.answered(),
  });
  const react = new ReactFacts(() => {});
  /** What waits for the page to rest after the steps. */
  let due: Pick<Pressed, "n" | "failed"> | null = null;
  const page = new Page({
    side: cfg.side,
    status: cfg.status,
    login: () => "none",
    unanswered: () => net.unanswered,
    publish: (snapshot) => {
      if (!due || snapshot.loading || snapshot.unanswered) return;
      const said = {
        ...due,
        ...(stopped ? { stopped } : {}),
        ...(fresh?.size ? { ran: [...fresh] } : {}),
      };
      due = null;
      const visible = (i: number) => !!snapshot.nodes[i]?.visible;
      const places = react.written(page.refs, visible).catch(() => []);
      void react
        .collect(page.seq, page.refs)
        .then(async (facts) => ({ ...facts, places: await places }))
        .catch(() => null)
        .then((facts) =>
          post({
            type: "pressed",
            ...said,
            snapshot,
            facts: facts?.seq === snapshot.seq ? facts : null,
          }),
        );
    },
  });
  let failure = false;
  const performer = new Performer({
    post: (m) => {
      if (m.type === "performed" && !m.ok) failure = true;
    },
    page,
    net,
    login: () => "none",
    navigate: () => {
      failure = true;
    },
  });
  const loaded = new Promise<void>((done) => {
    const go = () => {
      void page.settle();
      void page.drawn(() => net.idle);
      done();
    };
    if (document.readyState === "complete") go();
    else addEventListener("load", go, { once: true });
  });

  /** Nothing on the page has changed for PAGE_QUIET_MS from now on, and what moved has come to its place. */
  async function atRest() {
    const end = performance.now() + DRAWN_MAX_MS;
    for (let from = performance.now(); from < end; from = performance.now()) {
      await page.nextChange(PAGE_QUIET_MS);
      if (page.lastMutation < from) break;
    }
    await page.settle();
  }

  async function press({ n, steps, rest }: Press) {
    await loaded;
    await net.quiet();
    let failed: number | undefined;
    pressing = true;
    for (const [at, step] of steps.entries()) {
      failure = false;
      if (at === steps.length - 1) fresh = new Set();
      await performer.perform({
        type: "perform",
        act: at + 1,
        step,
        timeoutMs: STEP_TIMEOUT_MS,
        fresh: false,
      });
      if (failure) failed = at;
      if (failure || stopped) break;
    }
    await net.quiet();
    if (rest) await atRest();
    pressing = false;
    due = { n, ...(failed === undefined ? {} : { failed }) };
    page.capture(true);
  }

  listen({ press: (m: Press) => void press(m) } as unknown as PortalHandlers);
  post({ type: "hello", status: cfg.status, href: location.href, doc: cfg.doc, asked: cfg.asked });
}

/** What the app does besides requests stays in this page: said by `stop` where the person would have been asked, or sent away. */
function keepToItself(stop: (why: NonNullable<Pressed["stopped"]>) => void) {
  // What goes down a socket is not told a question from a word to keep: none of it goes. The dev server's own line is not the app's.
  const { send } = WebSocket.prototype;
  WebSocket.prototype.send = function (data) {
    if (/hmr|hot/i.test(`${this.protocol} ${this.url}`)) return send.call(this, data);
    stop("writes");
  };
  // `location.href = …`, `location.reload()`: the page would be gone, and another asked for — a «sign out» among them.
  const { navigation } = window as {
    navigation?: EventTarget;
  };
  navigation?.addEventListener("navigate", (e) => {
    const to = e as Event & { destination: { sameDocument: boolean }; hashChange: boolean };
    if (to.destination.sameDocument || to.hashChange) return;
    if (e.cancelable) e.preventDefault();
    stop("leaves");
  });
  window.alert = () => {};
  window.confirm = () => {
    stop("asks");
    return false;
  };
  window.prompt = () => {
    stop("asks");
    return null;
  };
  window.open = () => {
    stop("leaves");
    return null;
  };
  HTMLFormElement.prototype.submit = () => stop("writes");
  // After the app's own handlers: a form it takes on itself is its own business, and its requests are watched.
  addEventListener("submit", (e) => {
    if (e.defaultPrevented) return;
    e.preventDefault();
    stop("writes");
  });
  addEventListener("click", (e) => {
    const link = e.target instanceof Element ? e.target.closest("a[href]") : null;
    if (e.defaultPrevented || !(link instanceof HTMLAnchorElement)) return;
    const to = new URL(link.href, location.href);
    if (to.origin === location.origin && to.pathname === location.pathname && to.hash) return;
    e.preventDefault();
    stop("leaves");
  });
}
