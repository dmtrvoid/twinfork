// Which files of its own origin this document loaded: module scripts (a Vite dev server serves
// every source file separately), chunks and stylesheets. Read from Resource Timing — exactly this
// document, whatever other tab shows the same version. The portal maps
// the URLs to source files of the branch (src/branchmap/modules.ts).

import type { FrontFacts } from "../data/types.js";

/** Resource Timing keeps 250 entries by default; a dev server's module graph is larger. */
const BUFFER = 20_000;

export class LoadedModules {
  private seen = new Set<string>();
  private fresh: string[] = [];
  /** Pages already reported by this document. */
  private pages = new Set<string>();
  /**
   * What a page loaded while it was not drawn (`hold`), by page: it is that page's, told only when a snapshot draws
   * it — never with the next page the person opens (a white `/behave` gave its file to `/plain`, «no difference»).
   */
  private held = new Map<string, string[]>();

  constructor() {
    try {
      performance.setResourceTimingBufferSize(BUFFER);
      const take = (list: PerformanceEntryList) => {
        for (const e of list) this.note(e.name);
      };
      take(performance.getEntriesByType("resource"));
      new PerformanceObserver((l) => take(l.getEntries())).observe({
        type: "resource",
        buffered: true,
      });
    } catch {
      // no Resource Timing: the branch map falls back to the import graph
    }
  }

  /** @internal A resource the document loaded — the observer's, and a test's. */
  note(name: string) {
    let url: URL;
    try {
      url = new URL(name);
    } catch {
      return;
    }
    if (url.origin !== location.origin) return;
    if (
      !/\.(m?[jt]sx?|[cm]js|css|scss|sass|less|vue|svelte)$/.test(url.pathname) &&
      !url.pathname.startsWith("/@fs/")
    ) {
      return;
    }
    const key = url.pathname;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.fresh.push(key);
  }

  /**
   * What to report on `page`: the paths loaded since the last report; on a page not reported yet,
   * even none — a page reached inside the app loads nothing new, and the branch map must still
   * know it was shown. Null — nothing to report.
   */
  take(page: string): string[] | null {
    const kept = this.held.get(page) ?? [];
    this.held.delete(page);
    const out = [...kept, ...this.fresh];
    if (!out.length && this.pages.has(page)) return null;
    this.fresh = [];
    this.pages.add(page);
    return out;
  }

  /**
   * `page` is on screen and not drawn (`Snapshot.broken`, a sign-in form where the app should be): what it loaded so far
   * is its own, kept for the snapshot that draws it (`take` on the same page).
   */
  hold(page: string): void {
    if (!this.fresh.length) return;
    this.held.set(page, [...(this.held.get(page) ?? []), ...this.fresh]);
    this.fresh = [];
  }
}

/**
 * The files of the React components this document drew on each page (the
 * `src` of `FrontFacts.comps`, as served: «/src/components/X.tsx»), told once each per page — the branch
 * map tells «loaded, not drawn» from «drawn, nothing differs» by them. Facts of
 * a passing snapshot (`PassingStates`) tell their new files as passing; a file told so is told again once a kept
 * snapshot draws it.
 */
export class DrawnModules {
  /** Page → file → told only as passing so far. */
  private told = new Map<string, Map<string, boolean>>();

  /**
   * What to report on `page` after these facts: the files not told there yet (`passing` — the facts are of a passing
   * snapshot; else also the files told there only as passing); on a page not reported yet, even none (it drew no
   * component of the app). Null — nothing to report, or no sources to tell (a production build, no React).
   */
  take(page: string, facts: Pick<FrontFacts, "react" | "comps">, passing = false): string[] | null {
    if (facts.react !== "dev") return null;
    const had = this.told.get(page);
    const files = new Map(had);
    const fresh: string[] = [];
    for (const c of facts.comps) {
      const file = c.src?.file;
      if (!file?.startsWith("/")) continue;
      const was = files.get(file);
      if (was === false || (was === true && passing)) continue;
      files.set(file, passing);
      fresh.push(file);
    }
    if (had && !fresh.length) return null;
    this.told.set(page, files);
    return fresh;
  }
}

/**
 * Which snapshots of this document show a state a
 * route can reach — kept: the page while it is drawn and as it opens once drawn (`Snapshot.loading` gone), a state after
 * a step of the person or of the portal — and which are passing: changed after the page was drawn with no step since
 * (a hover, a tooltip). Scenarios have no hover step, so what only a passing snapshot draws is on no screen the review
 * keeps. Facts are read for the newest snapshot, several at once when a reading was busy: a reading that covers a kept
 * snapshot is kept — never a component of the page as it opens told as passing. A route
 * is drawn anew from its first snapshot (`path`, as `here()`: path and search), not only from a `loading` one — a route
 * the app drew before the debounced capture has none.
 */
export class PassingStates {
  /** The page has been drawn since its route last changed: the first snapshot without `loading` came. */
  private drawn = false;
  /** A step since then. */
  private acted = false;
  /** A kept snapshot was published since the last reading. */
  private kept = false;
  /** The route of the last snapshot. */
  private path: string | undefined;

  /** The person pressed or typed here, or the portal performs a step. */
  step(): void {
    this.acted = true;
  }

  published(snapshot: { path: string; loading?: true }): void {
    // Another route: drawn anew, even with no `loading` snapshot of it.
    if (snapshot.path !== this.path) this.drawn = false;
    this.path = snapshot.path;
    if (snapshot.loading) this.drawn = false;
    else if (!this.drawn) {
      this.drawn = true;
      this.acted = false;
    } else if (!this.acted) return;
    this.kept = true;
  }

  /** Facts are read now: true — every snapshot since the last reading was passing. */
  take(): boolean {
    const passing = !this.kept;
    this.kept = false;
    return passing;
  }
}
