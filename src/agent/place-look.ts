// The agent in a record's page opened out of sight (`PLACE_FRAME`, src/places/) — one of the records of a place, where the edit
// may show. Nobody sees it and nobody acts on it: it says what the page shows and which components draw it, once it is drawn
// and whenever that changes. A request of its script that would write is refused here, as in base's second open
// (src/agent/second-look.ts); its port is its own, so no mark is needed. What the app keeps in the browser is a copy of the
// version's on screen and goes with the page (own-browser.ts).
import type { AgentConfig } from "../compare/protocol.js";
import { watchShadowRoots } from "./capture.js";
import { openChannel } from "./channel.js";
import { Network } from "./network.js";
import { setOwn } from "./own.js";
import { keepBrowserToItself } from "./own-browser.js";
import { Page } from "./page.js";
import { ReactFacts } from "./react.js";
import { keepApart } from "./second-look.js";

export function startPlaceLook(cfg: AgentConfig) {
  watchShadowRoots();
  setOwn(cfg.own);
  const { post } = openChannel(cfg);
  let wrote = false;
  keepApart(() => {
    wrote = true;
  }, false);
  keepBrowserToItself();
  const net = new Network({
    started: () => {},
    formSubmitted: () => {},
    answered: () => page.answered(),
  });
  const react = new ReactFacts(() => {});
  const page = new Page({
    side: cfg.side,
    status: cfg.status,
    login: () => "none",
    unanswered: () => net.unanswered,
    publish: (snapshot) => {
      // A page still drawing or still waiting for its data says nothing of what it shows.
      if (snapshot.loading || snapshot.unanswered) return;
      const say = (facts: Awaited<ReturnType<ReactFacts["collect"]>> | null) =>
        post({
          type: "place-look",
          snapshot,
          facts: facts?.seq === snapshot.seq ? facts : null,
          ...(wrote ? { wrote: true as const } : {}),
        });
      void react.collect(page.seq, page.refs).then(say, () => say(null));
    },
  });
  const go = () => {
    void page.settle();
    void page.drawn(() => net.idle);
  };
  if (document.readyState === "complete") go();
  else addEventListener("load", go, { once: true });
}
