// The agent in the branch's probe frame (`DATA_FRAME`) — the branch opened once more out of sight on its
// probe port, where a data file the branch changed is answered with its values moved (src/proxy/data-swap.ts). Nobody sees it and
// nobody acts on it: it walks the steps it is given from the page's address to the state on screen (the step engine of the
// versions, Performer), then says once what the page shows. A request that would write is refused here, as in base's second
// open (src/agent/second-look.ts): the probe shares the branch's server and its cookies, and must change nothing there.
import type { AgentConfig, PortalMessage } from "../compare/protocol.js";
import { watchShadowRoots } from "./capture.js";
import { openChannel, type PortalHandlers } from "./channel.js";
import { Network } from "./network.js";
import { setOwn } from "./own.js";
import { Page } from "./page.js";
import { Performer } from "./performer.js";
import { probePointer } from "./repeat.js";
import { keepApart } from "./second-look.js";

/** How long one step may look for its target: the page on screen found it, so it is there or it is not. */
const STEP_TIMEOUT_MS = 5000;

type DataSteps = Extract<PortalMessage, { type: "data-steps" }>;

export function startDataLook(cfg: AgentConfig) {
  watchShadowRoots();
  setOwn(cfg.own);
  const channel = openChannel(cfg);
  let wrote = false;
  keepApart(() => {
    wrote = true;
  }, false);
  const net = new Network({
    started: () => {},
    formSubmitted: () => {},
    answered: () => page.answered(),
  });
  /** The look asked for and walked to: its snapshot goes out once the page rests. */
  let due: { n: number; failed?: string } | null = null;
  const page = new Page({
    side: cfg.side,
    status: cfg.status,
    login: () => "none",
    unanswered: () => net.unanswered,
    publish: (snapshot) => {
      if (!due || snapshot.loading || snapshot.unanswered) return;
      const { n, failed } = due;
      due = null;
      channel.post({
        type: "data-look",
        n,
        snapshot,
        ...(failed ? { failed } : {}),
        ...(wrote ? { wrote: true as const } : {}),
      });
    },
  });
  /** What a step said when it was done; the step engine posts it, here it is only read. */
  let failure: string | null = null;
  const performer = new Performer({
    post: (m) => {
      if (m.type === "performed" && !m.ok) failure = `${m.reason}: ${m.detail}`;
    },
    page,
    net,
    pointer: probePointer(),
    login: () => "none",
    // A step that would load another document ends this frame's agent: such a state is not reached here.
    navigate: () => {
      failure = "a step loads another page";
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

  async function walk(m: DataSteps) {
    await loaded;
    failure = null;
    let act = 0;
    for (const step of m.steps) {
      // The frame opened at the trail's address: its first `goto` is done; a later one would leave this document.
      if (step.type === "goto" && act === 0) continue;
      act += 1;
      await performer.perform({
        type: "perform",
        act,
        step,
        timeoutMs: STEP_TIMEOUT_MS,
        fresh: false,
      });
      if (failure) break;
    }
    await net.quiet();
    due = failure ? { n: m.n, failed: failure } : { n: m.n };
    page.capture(true);
  }

  channel.listen({ "data-steps": (m: DataSteps) => void walk(m) } as unknown as PortalHandlers);
}
