// What a version keeps in the browser, for its pages nobody sees. They stand on a port of their own (ProxyRegistry.searchView),
// so `localStorage` is empty there and an app that keeps its session in it opens signed out. The version on screen hands a copy
// down a port of its own to an empty page of the same search port — the vault —, and an unseen page takes it from there as its
// document begins, before any script of the app: a page of one origin reads another beside it at once.
// The copy has the person's sign-in in it. It is in the vault's memory only and goes with it: never in a storage (the browser
// writes those to disk), an address, a request or a message the portal's code reads. The other version's pages stand on another
// origin: the browser refuses them the vault. Nothing goes the other way.
import type { AgentConfig } from "../compare/protocol.js";
import { openChannel, type PortalHandlers } from "./channel.js";

type Pairs = Array<[string, string]>;
/** The version's `localStorage` and `sessionStorage`, without what Twinfork itself keeps there. */
export interface Kept {
  local: Pairs;
  session: Pairs;
}

/** Where the vault's window holds it, with when it came. */
const SLOT = "__twinforkVault";
type Held = Kept & { at: number };

const pairsOf = (of: () => Storage): Pairs => {
  try {
    return Object.entries(of()).filter(([key]) => !key.startsWith("__twinfork")) as Pairs;
  } catch {
    return []; // storage is off for this page
  }
};

/** What this page's origin keeps now. */
export const keptHere = (): Kept => ({
  local: pairsOf(() => window.localStorage),
  session: pairsOf(() => window.sessionStorage),
});

/** The version on screen: a copy goes down the port, once, and the port is closed. */
export function giveStorage(port: MessagePort | undefined) {
  port?.postMessage(keptHere());
  port?.close();
}

/** The vault itself: it takes each newer copy and says that it has it. */
export function startVault(cfg: AgentConfig) {
  const { post, listen } = openChannel(cfg);
  listen({
    "storage-in": (m: { n: number }, [port]: readonly MessagePort[]) => {
      if (!port) return;
      port.onmessage = (e: MessageEvent<Kept>) => {
        const held: Held = { ...e.data, at: performance.timeOrigin + performance.now() };
        (window as unknown as Record<string, unknown>)[SLOT] = held;
        port.close();
        post({ type: "stored", n: m.n });
      };
    },
  } as unknown as PortalHandlers);
  post({ type: "hello", status: cfg.status, href: location.href, doc: cfg.doc, asked: cfg.asked });
}

/** The copy of this page's version, from the vault beside it, the newest of two searches' vaults; null — there is none. */
export function fromVault(): Kept | null {
  let newest: Held | null = null;
  for (let i = 0; i < window.parent.length; i++) {
    try {
      const held = (window.parent[i] as unknown as Record<string, Held | undefined>)[SLOT];
      if (held && held.at > (newest?.at ?? 0)) newest = held;
    } catch {
      // a page of another origin: the portal's other frames
    }
  }
  return newest;
}
