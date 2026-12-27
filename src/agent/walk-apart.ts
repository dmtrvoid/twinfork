// A page a change's way is walked in out of sight (`WALK_FRAME`): the agent there is the one of the page on screen, and what the
// app does is done to this page alone. A request that would write is refused, what it keeps in the browser is a copy that goes with
// the document, nobody is asked. It may go on to another page of the app, as its links do. What it was kept from is told: after it
// the page may show what the person's would not, and nothing is concluded from that (src/compare/unseen-walk.ts).
//
// A page of the app within it (an editor, a preview in a frame) is kept so too, and is told of by the page it stands in.
import { type AgentConfig, WALK_FRAME, type Withheld } from "../compare/protocol.js";
import { acts } from "../places/addresses.js";
import { signsOut } from "../text/sign-out.js";
import { openChannel } from "./channel.js";
import { keepToItself } from "./keep-to-itself.js";
import { keepBrowserToItself } from "./own-browser.js";
import { keepApart } from "./second-look.js";

type Walked = Window & { __twinforkWalk?: (what: Withheld) => void };

/** The walked page this document is, or stands in; null — neither. */
export function walkAround(w: Window): Window | null {
  try {
    for (let at = w; at !== at.parent; at = at.parent) if (at.name === WALK_FRAME) return at;
  } catch {
    // Another origin's page above: the portal, or a site that is not the app.
  }
  return null;
}

export function keepWalkApart(cfg: AgentConfig, walked: Window) {
  const { post } = openChannel(cfg);
  if (walked === window)
    (window as Walked).__twinforkWalk = (what) => post({ type: "withheld", what });
  const tell = (what: Withheld) => (walked as Walked).__twinforkWalk?.(what);
  const once = (what: Withheld) => {
    let told = false;
    return () => {
      if (!told) tell(what);
      told = true;
    };
  };
  // The cookies are the version's on screen too: it would be signed out with this page.
  let unsent = false;
  keepApart(
    () => tell("writes"),
    false,
    (url) => {
      if (unsent) tell("unsent");
      if (!signsOut(url)) return true;
      tell("acts");
      return false;
    },
  );
  keepBrowserToItself({
    wrote: once("kept"),
    cookie: () => {
      unsent = true;
    },
    empty: once("empty"),
  });
  // One history is of the whole window: a step back is the last page's of any frame — the other version's, the portal's own.
  History.prototype.go = () => tell("back");
  History.prototype.back = () => tell("back");
  History.prototype.forward = () => tell("back");
  keepToItself(tell, (to) => {
    if (!acts(`${to.pathname}${to.search}`) && !signsOut(to.href)) return true;
    tell("acts");
    return false;
  });
}
