// Navigation of the app's page: noticing it (history API, popstate, hashchange) and doing it
// (`go`: a pushState the app's router follows, a real load as the fallback).
import { realNow } from "./clock.js";
import { here } from "./dom.js";
import type { Page } from "./page.js";

/**
 * The address names a file — its last segment ends in a
 * dot and letters (`widget.html`, `tickets.json`, `logo.png`). A router follows any address it is handed and draws its
 * own 404 for a file only the server has (React Router asks `<path>.data` of the server: 404), so a file is never a route
 * to go to by history: it is loaded for real, as the browser's own address bar would. A real load is always right for a
 * route too, only the page's state is lost — nothing a file address could keep.
 */
export function namesFile(path: string): boolean {
  const pathname = path.split(/[?#]/, 1)[0] ?? "";
  return /\.[a-z][a-z0-9]{0,7}$/i.test(pathname.slice(pathname.lastIndexOf("/") + 1));
}

/**
 * The address carries a `#fragment`. A hash router (Compiler Explorer's layout in `#g:!(…)`) reads its state from the
 * fragment when its document loads and hears no `pushState`, so such an address is loaded for real, as the browser's own
 * address bar would: the fragment reaches the app as typed.
 */
export const hasFragment = (path: string): boolean => path.includes("#");

/**
 * The page is SvelteKit's: its router keeps its mark in the history's state. A popstate without that mark is not a move to
 * it: it takes the address in — the title, the menu's current link — and leaves the old page under them. Half a move looks
 * like a page drawn, so an address is loaded for real there.
 */
const isSvelteKit = (): boolean =>
  Object.keys(history.state ?? {}).some((key) => key.startsWith("sveltekit:"));

/**
 * The page is Vue Router's (Nuxt's too): it keeps the address itself in the history's state and reads it back from there
 * at the next move. A state that is not its own has no address in it, and every link of the app throws from then on; an
 * entry with no state at all it takes for a move by hand and writes its own into.
 */
const isVueRouter = (): boolean =>
  typeof history.state?.current === "string" && typeof history.state.position === "number";

/**
 * The page is Next.js's: `__NA` — its App Router's mark in the history's state, `__N` — its Pages Router's. Next writes the
 * tree of the page it stands on into every state pushed, ours too: told to go back to that state, the App Router draws the old
 * page at the new address, its breadcrumbs moved. The Pages Router hears no state but its own. The address is loaded for real.
 */
const isNext = (): boolean =>
  history.state !== null &&
  typeof history.state === "object" &&
  ("__NA" in history.state || "__N" in history.state);

/** The page's router is known to answer a move by history with the old page: the address is loaded for real. */
const deafToMoves = (): boolean => isSvelteKit() || isNext();

/** A real load of `path`; a fragment-only difference moves the browser inside the document, so it is reloaded after. */
const loadFor = (path: string): void => {
  const here = new URL(location.href);
  const to = new URL(path, here);
  const sameDocument =
    to.origin === here.origin && to.pathname + to.search === here.pathname + here.search;
  location.assign(path);
  if (sameDocument && hasFragment(path)) location.reload();
};

export class Navigation {
  /** Where the page stood at the last navigation: a change of the hash only is not another route. */
  private at = here();
  /** The whole address then: a history call that keeps it moved nothing, whatever state it wrote. */
  private href = location.href;

  /**
   * `changed` runs after every history call and move the page makes, by the app or by `go`; `at` — when it
   * happened (Date.now(): the page's requests start from then, whenever the portal hears); `moved` — the
   * address changed, that is a navigation: a router writing its own state over the same address is none (React Router
   * does it once on start; told as one, it cut the page load's window in two); `traversed` — the browser's
   * history took it to another route (Back, Forward).
   */
  constructor(
    private page: Page,
    report: (at: number, moved: boolean, traversed: boolean) => void,
    /** A real load of `path`: a new document (a seam for the tests, whose own document must stay). */
    private load: (path: string) => void = loadFor,
    /** The address is about to be told as moved: what the person did on the page before settles there first. */
    leaving: () => void = () => {},
  ) {
    const changed = (at: number, byHistory = false) => {
      const now = here();
      const route = now !== this.at;
      const moved = location.href !== this.href;
      if (moved) leaving();
      // Another route is drawn anew — its snapshots say `loading` until it is.
      if (route) page.navigated();
      this.at = now;
      this.href = location.href;
      report(at, moved, byHistory && route);
    };
    for (const name of ["pushState", "replaceState"] as const) {
      const orig = history[name];
      history[name] = function (this: History, ...args: Parameters<History["pushState"]>) {
        const r = orig.apply(this, args);
        const at = realNow();
        queueMicrotask(() => changed(at));
        return r;
      };
    }
    // Only the browser's own is trusted: `go` below and a router's dispatch are not a move of the history.
    addEventListener("popstate", (e) => changed(realNow(), e.isTrusted));
    addEventListener("hashchange", () => changed(realNow()));
  }

  /**
   * SPA navigation with a real load as fallback; `fresh` — always a real load, and so is a move of a page that is still
   * starting (`Page.starting`): it has no state to lose, and its start would be taken for a router's answer. A router
   * that drew the address changed what the comparison sees (`lastChange`); a clock ticking or a transition ending on a
   * server's page (`lastMutation`) is no proof the page went anywhere — it is loaded for real. Until then the old page
   * at the new address tells nothing (`Page.away`). Nothing of the page's own environment is wrapped to tell a router:
   * the agent never changes what the app runs on.
   */
  go(path: string, fresh = false) {
    if (fresh || namesFile(path) || hasFragment(path)) {
      this.load(path);
      return;
    }
    if (here() === path) return;
    if (this.page.starting || deafToMoves()) {
      this.load(path);
      return;
    }
    const before = this.page.lastChange;
    this.page.sentAway();
    const state = isVueRouter() ? null : {};
    history.pushState(state, "", path);
    dispatchEvent(new PopStateEvent("popstate", { state }));
    // A router that ignored the synthetic popstate leaves the page alone: load for real. So it is for one that marked itself
    // only now: a server's page stands quiet, as if drawn, until its code comes, and what changed is that code's start.
    setTimeout(() => {
      if (this.page.lastChange !== before && !deafToMoves()) return;
      this.page.leave();
      this.load(path);
    }, 500);
  }
}
