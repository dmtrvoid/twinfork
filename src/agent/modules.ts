// Which files of its own origin this document loaded: module scripts (a Vite dev server serves
// every source file separately), chunks and stylesheets. Read from Resource Timing — exactly this
// document, whatever other tab shows the same version. The portal maps
// the URLs to source files of the branch (src/branchmap/modules.ts).

import { ALL_NAMED, type DrawnComponent, type DrawnElement } from "../compare/protocol.js";
import type { FrontFacts } from "../data/types.js";
import type { ShownBy } from "./hover-states.js";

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
 * The React components this document drew on each page (`FrontFacts.comps`: the name, the file as served —
 * «/src/components/X.tsx» — and the line), told once each per page — the branch map tells «loaded, not drawn» from «drawn,
 * nothing differs» by them, component by component: a file with a page and its closed dialog drew the page alone. One whose file
 * the page does not know is told by its name alone (`FrontFacts.unplaced`), and that all are named — by `ALL_NAMED`. Facts of
 * a hover's snapshot (`HoverStates.take`) tell their new components as passing; one told so is told again once a kept
 * snapshot draws it — not one `beside` the hover, which draws the hover's own as well.
 */
export class DrawnModules {
  /** Page → component → told only as passing so far. */
  private told = new Map<string, Map<string, boolean>>();
  /** The pages told to be read in part. */
  private cut = new Set<string>();
  /** The same of the elements. */
  private toldElements = new Map<string, Map<string, boolean>>();

  /**
   * What to report on `page` after these facts: the components not told there yet (`by` — what the snapshot shows; one of the
   * page itself tells also those told there only as passing); on a page not reported yet, even none (it drew no
   * component of the app), nor on one `cut` — larger than is read — for the first time. Null — nothing to report, or no sources to tell (a production build, no React).
   */
  take(
    page: string,
    facts: Pick<FrontFacts, "react" | "comps" | "unplaced">,
    by: ShownBy = "kept",
    cut = false,
  ): DrawnComponent[] | null {
    if (facts.react !== "dev") return null;
    const had = this.told.get(page);
    const placed = facts.comps.flatMap(({ name, src }): DrawnComponent[] =>
      src?.file.startsWith("/")
        ? // A line of the served file says nothing of the source: the name alone is told then.
          [{ file: src.file, name, ...(src.unmapped ? {} : { line: src.line }) }]
        : [],
    );
    const { names = [], all } = facts.unplaced ?? {};
    const named = names.map((c) => ({ file: "", ...c }));
    const drew = [...placed, ...named, ...(all ? [ALL_NAMED] : [])];
    const fresh = untold(this.told, page, drew, by);
    const news = cut && !this.cut.has(page);
    if (news) this.cut.add(page);
    return had && !fresh.length && !news ? null : fresh;
  }

  /** Of the elements drawn on `page` (`ReactFacts.written`), those not told there yet; `by` — as in `take`. */
  elements(page: string, drawn: readonly DrawnElement[], by: ShownBy = "kept"): DrawnElement[] {
    return untold(this.toldElements, page, drawn, by);
  }
}

/** What of `drawn` was not told on `page` yet, told now; what was told as passing is told again once it is kept. */
function untold<T>(
  all: Map<string, Map<string, boolean>>,
  page: string,
  drawn: readonly T[],
  by: ShownBy,
): T[] {
  const told = all.get(page) ?? new Map<string, boolean>();
  all.set(page, told);
  return drawn.filter((d) => {
    const key = JSON.stringify(d);
    const was = told.get(key);
    if (was === false || (was === true && by !== "kept")) return false;
    told.set(key, by === "hover");
    return true;
  });
}
