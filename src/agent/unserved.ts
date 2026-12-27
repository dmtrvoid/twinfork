// A script or a style of the page the proxy could not get from the version's server: the document came, the file is the
// proxy's own 502. The browser drops the module with everything that imports it and says no error — the page stays blank, the
// dev server's client sees no restart (its socket lives), and nothing ever loads the page again. The proxy marks such an
// answer (`UNSERVED`), the browser hands the mark to the page with the file's timing, and the page is loaded anew once the
// server gives the file. The page of a document that got a 502 does the same by itself (`downScript`, src/proxy/index.ts).
import { AGENT_SERVED_PATH, UNSERVED } from "../compare/protocol.js";

/** Before the first ask, and the longest pause between two: each pause is twice the one before. */
const ASK_MS = 500;
const ASK_MAX_MS = 8_000;

const nativeFetch = typeof window === "undefined" ? undefined : window.fetch.bind(window);

let file: string | undefined;
/** The first file the page did not get, as an address of the version; undefined — it got them all. */
export const unservedFile = (): string | undefined => file;

/** Watches the page's files from its first one; `found` — one was not served, `again` — it is now. */
export function watchUnserved(found: () => void, again: () => void = () => location.reload()) {
  if (typeof PerformanceObserver === "undefined") return;
  const watch = new PerformanceObserver((list) => {
    for (const e of list.getEntries() as PerformanceResourceTiming[]) {
      if (file !== undefined || !e.serverTiming?.some((t) => t.name === UNSERVED)) continue;
      const { pathname, search } = new URL(e.name);
      file = pathname + search;
      watch.disconnect();
      found();
      void served(file).then(again);
    }
  });
  watch.observe({ type: "resource", buffered: true });
}

/** Resolves once the version's server gives the file. */
async function served(url: string): Promise<void> {
  for (let pause = ASK_MS; ; pause = Math.min(pause * 2, ASK_MAX_MS)) {
    await new Promise((r) => setTimeout(r, pause));
    const ok = await nativeFetch?.(`${AGENT_SERVED_PATH}?url=${encodeURIComponent(url)}`, {
      cache: "no-store",
    }).then(
      (r) => r.status === 204,
      () => false,
    );
    if (ok) return;
  }
}
