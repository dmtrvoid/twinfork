// The person signs in with their own hand in a window of its own: many sign-ins (Google) do not open inside a frame, and a mailed
// link opens a tab. The window is a page of the version, so what it leaves in the browser — cookies, localStorage — is the
// version's on screen too; what a tab keeps for itself, sessionStorage, is handed to the version's page here, never to the portal.
//
// The two talk over a channel of their origin, not through `opener`: a page of the sign-in's own site may cut that tie
// (Cross-Origin-Opener-Policy). Signed in is not guessed from the page that follows the form — a code may be asked there. The page
// the app kept closed is opened out of sight: it stands at its own address, and no sign-in is on it.
import { type HandSignIn, SIGNED_LOOK_FRAME } from "../compare/protocol.js";
import { bare, signInAddress, signInFields } from "../compare/sign-in.js";
import { realNow } from "./clock.js";

const CHANNEL = "twinfork-hand-sign-in";
const TICK_MS = 300;
/** A page has to stand so long to be judged: an app may lead on by script. */
const STANDS_MS = 1000;
/** The page out of sight answers within this; a page that was not opened is tried again as often. */
const LOOK_MS = 15_000;
const AGAIN_MS = 5000;

type Said =
  /** The window: no sign-in is asked for here. */
  | { tab: string; type: "left" }
  /** The version on screen, while it waits: is this page open now. */
  | { tab: string; type: "look"; at: string }
  | { tab: string; type: "signed"; session: Record<string, string> }
  | { tab: string; type: "go"; next: string | null };

const seen = (el: Element) => el.checkVisibility({ visibilityProperty: true });

/** The page of `w` asks to sign in, or for the code that ends it; a page of another site — it is not over either. */
function asks(w: Window): boolean {
  try {
    const { document: d, location: l } = w;
    const fields = [...d.querySelectorAll("input")].map((i) => ({
      type: i.type,
      autocomplete: i.autocomplete,
      visible: seen(i),
    }));
    return (
      signInAddress(l.pathname, l.hash) ||
      signInFields(fields) ||
      fields.some((f) => f.visible && f.autocomplete.includes("one-time-code"))
    );
  } catch {
    return true;
  }
}

/** The page `at` opens to whoever is signed in here now. */
function opens(at: string): Promise<boolean> {
  const frame = document.createElement("iframe");
  frame.name = SIGNED_LOOK_FRAME;
  frame.setAttribute("aria-hidden", "true");
  // Laid out, so that its fields are seen; out of the person's sight and reach.
  frame.style.cssText =
    "position:fixed;left:-3000px;top:0;width:1200px;height:800px;border:0;pointer-events:none";
  frame.src = at;
  const wanted = bare(new URL(at, location.origin).pathname);
  document.documentElement.append(frame);
  return new Promise((done) => {
    const began = realNow();
    let since = 0;
    const timer = setInterval(() => {
      const w = frame.contentWindow;
      let there = false;
      try {
        there =
          !!w &&
          w.document.readyState === "complete" &&
          w.location.origin === location.origin &&
          bare(w.location.pathname) === wanted &&
          !asks(w);
      } catch {
        // It stands on another site: the app sent it to sign in there.
      }
      if (!there) since = 0;
      else since ||= realNow();
      const open = since > 0 && realNow() - since >= STANDS_MS;
      if (!open && realNow() - began < LOOK_MS) return;
      clearInterval(timer);
      frame.remove();
      done(open);
    }, TICK_MS);
  });
}

/** In every page of the version that is no frame: the window the portal opened, or the tab a mailed link did. */
export function watchHandSignIn() {
  const tab = crypto.randomUUID();
  const line = new BroadcastChannel(CHANNEL);
  const say = (said: Said) => line.postMessage(said);
  let since = 0;
  let looking = false;
  let told = { href: "", at: 0 };
  setInterval(() => {
    if (document.readyState !== "complete" || asks(window)) {
      since = 0;
      return;
    }
    since ||= realNow();
    if (looking || realNow() - since < STANDS_MS) return;
    if (told.href === location.href && realNow() - told.at < AGAIN_MS) return;
    told = { href: location.href, at: realNow() };
    say({ tab, type: "left" });
  }, TICK_MS);
  line.addEventListener("message", (e: MessageEvent<Said>) => {
    const said = e.data;
    if (said.tab !== tab) return;
    if (said.type === "look" && !looking) {
      looking = true;
      void opens(said.at).then((open) => {
        looking = false;
        told.at = realNow();
        if (open) say({ tab, type: "signed", session: { ...sessionStorage } });
      });
    } else if (said.type === "go") {
      if (said.next) location.replace(said.next);
      else window.close();
    }
  });
}

/** The version on screen while the person signs in elsewhere; `signed` — they did. */
export class HandSigning {
  private line: BroadcastChannel | null = null;

  constructor(private readonly signed: () => void) {}

  /** null — nobody signs in any more. */
  wait(ask: HandSignIn | null) {
    this.line?.close();
    this.line = null;
    if (!ask) return;
    const line = new BroadcastChannel(CHANNEL);
    this.line = line;
    const say = (said: Said) => line.postMessage(said);
    line.addEventListener("message", (e: MessageEvent<Said>) => {
      const said = e.data;
      if (said.type === "left") say({ tab: said.tab, type: "look", at: ask.at });
      if (said.type !== "signed") return;
      for (const [k, v] of Object.entries(said.session)) sessionStorage.setItem(k, v);
      say({ tab: said.tab, type: "go", next: ask.next });
      this.wait(null);
      this.signed();
    });
  }
}
