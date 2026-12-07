// The compare screen's real controller and the real stage (two iframes) in a page of its
// own, with a fake keeper that gives the view the test set up — real proxies in front of a page
// whose agent starts, a page under a CSP that blocks it, or no server at all. Built and driven by
// src/portal/app/compare/unavailable.ui.test.ts; not part of the portal: nothing imports it.
// The banners over the site too, and the keeper's pair events the test sends
// (`__fakeKeeper.pair`, `__fakeKeeper.removed`); «Restart» is counted in `__fakeKeeper.starts`.
// The screen that waits for a web app to answer «/» (`Unavailable`).
import { createRoot } from "react-dom/client";
import "../../index.css";
import type { Pair } from "../../../../types.js";
import type { KeeperEvents } from "../../../keeper";
import { Banners } from "../Banners";
import { createCompareController } from "../controller";
import { fakeKeeperClient, fakePair } from "../fake-keeper";
import { provideCompareStore, useCompare } from "../model";
import { Site } from "../Site";
import { Unavailable } from "../Unavailable";

const HASH = "aaaa1111";
const json = (path: string) => fetch(path).then((r) => r.json());
const never = () => new Promise<never>(() => {});

const listeners = new Set<Partial<KeeperEvents>>();
const fake = {
  starts: 0,
  /** The keeper says the pair changed. */
  pair(p: Pair) {
    for (const l of listeners) l.pair?.(p);
  },
  /** The keeper says the pair is removed. */
  removed(hash: string) {
    for (const l of listeners) l.removed?.({ hash });
  },
};
(window as unknown as { __fakeKeeper: typeof fake }).__fakeKeeper = fake;

const keeper = fakeKeeperClient({
  view: async () => ({ state: "ready", view: await json("/fake/view") }),
  answers: () => json("/fake/answers"),
  schema: async () => [],
  requests: async () => ({ base: [], branch: [] }),
  observe: async () => ({ findings: [], unmeasured: false }),
  review: { get: never, seen: never },
  branchmap: { get: never, loaded: async () => ({ ok: true }) },
  pairs: {
    start: async () => {
      fake.starts++;
      return { state: "started", pair: fakePair({ hash: HASH }) };
    },
  },
  events: {
    subscribe: (h: Partial<KeeperEvents>) => {
      listeners.add(h);
      return () => listeners.delete(h);
    },
  },
});

const store = createCompareController(HASH, keeper);
provideCompareStore(store);
store.attach?.();

/** The screen in place of the site while it waits for a web app (or fails). */
function Screen() {
  const { state } = useCompare();
  if (state.status !== "ready" && state.status !== "loading") return <Unavailable hash={HASH} />;
  return (
    <div className="flex h-dvh flex-col">
      <Banners />
      <Site />
    </div>
  );
}

const root = document.getElementById("root");
if (root) createRoot(root).render(<Screen />);
