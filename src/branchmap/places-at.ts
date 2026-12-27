// The places of a branch's edits with what the pair knows: which addresses the person opened and where a difference of each edit
// was on their screen — and the judge of a record opened out of sight: whose difference it is. Reads what the keeper has;
// writes nothing.
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import type { DrawnReport } from "../compare/drawn-how.js";
import { type Entry, isElement, pagesOf } from "../compare/list.js";
import type { MarkedLines } from "../proxy/marks.js";
import { isEntry } from "../review/subject.js";
import type { EditName, LedBy, Subject } from "../review/types.js";
import type { DiffCode } from "./diff-code.js";
import type { PlacesOfEdit, PlacesVersion } from "./edit-places.js";
import { aloneAmong } from "./edit-ran.js";
import { screenWordsOf } from "./edit-touches.js";
import type { BranchEdit, EditedFile } from "./edits.js";
import { pageFilesOf, seenEdits } from "./edits-seen.js";
import { type ImportGraph, listSources } from "./graph.js";
import { type LinkVersion, visitOf } from "./link.js";
import { MARKUP_FILE } from "./markup.js";
import { besidePages, endpointRoutes, type RouteDef } from "./routes.js";
import { JS_FILE } from "./scopes.js";
import { addressesOf } from "./templates.js";
import type { BranchMap, MapFile } from "./types.js";

/** A component reads an edit's words from its file itself, or through one file more (an index). */
const READS_NEAR = 2;

const HTML_FILE = /\.html?$/i;

const markOf = (p: BranchEdit["parts"][number]): string => `${p.file}:${p.start}-${p.end}`;

function marksOf(edits: ReadonlyArray<Pick<BranchEdit, "tier" | "parts">>) {
  const out = new Map<string, MarkedLines[]>();
  for (const e of edits) {
    if (e.tier !== "item") continue;
    for (const p of e.parts)
      if (p.start <= p.end && JS_FILE.test(p.file))
        out.set(p.file, [...(out.get(p.file) ?? []), { id: markOf(p), from: p.start, to: p.end }]);
  }
  return out;
}

/** A word on a page, with the file (as served) of the component that draws it. */
interface SaidWord {
  file: string;
  text: string;
}

/** Whose difference a record shows. */
export interface Explained {
  /** The edits (uids) it is of. */
  shows: string[];
  /** Those it may be of, where the code names several or none. */
  maybe: string[];
}

export interface BranchPlaces {
  /** The branch's commit. */
  sha: string;
  edits: Array<{
    uid: string;
    where: PlacesOfEdit;
    /** Addresses where its difference was on the person's screen. */
    shownAt: Array<{ app: string | null; page: string }>;
  }>;
  /** The address templates of an app's pages; null — of every app. */
  templates(app: string | null): string[];
  /** Addresses the person opened on this commit in both versions, in that order. */
  opened: Array<{ app: string | null; page: string }>;
  explain(entries: readonly Entry[], app: string | null, template: string): Explained;
  /** The edits (uids) shown by a page pressed out of sight: what the branch drew there with nothing in base to compare. */
  alone(look: DrawnReport, app: string | null): Promise<string[]>;
  /** The edits (uids) whose new words a page shows, each with those words: drawn by a component that reads the edit's file. */
  said(words: readonly SaidWord[], app: string | null): Promise<Map<string, string[]>>;
  /** The edits (uids) of these pieces of code (`MarkedLines.id`). */
  ranIn(ids: readonly string[]): string[];
  /** The changed lines of the branch by file, as its modules are marked (src/proxy/marks.ts). */
  marks: ReadonlyMap<string, readonly MarkedLines[]>;
  /** The person was led to this edit, and the page showed what came of it. */
  led(uid: string, by: LedBy): void;
  /** Everything was looked through for these edits (uids) and no way found (places/sought.ts); `not` — that is not so. */
  sought(uids: readonly string[], not?: readonly string[]): void;
  /** The edits (uids) written in the file of a served address. */
  writtenIn(served: string, app: string | null): Promise<string[]>;
}

/** A version's code as the walk reads it: its folder, its routes, its server's endpoints. */
export function placesVersion(
  dir: string,
  v: LinkVersion,
  webDirs: readonly string[],
  appOf: (path: string) => string | null,
  server: ImportGraph | undefined,
): PlacesVersion {
  const root = realpathSync(dir);
  const drawn = new Set(v.routes.flatMap((r) => r.views?.map((x) => x.file) ?? []));
  // A page written in a language of its own, not one of those a route is known to draw: who takes a file is not all known. An
  // HTML file is one where it is a page itself: what its scripts and classes are, the walk does not read.
  const foreign =
    v.routes.some((r) => !r.server && r.files.some((f) => HTML_FILE.test(f))) ||
    webDirs.some((d) =>
      listSources(root, d, (n) => MARKUP_FILE.test(n) && !HTML_FILE.test(n)).some(
        (f) => !drawn.has(f),
      ),
    );
  return {
    graph: v.graph,
    routes: [...v.routes, ...besidePages(root, v.graph, [...v.routes, ...(v.unread ?? [])])],
    ...(v.unread ? { unread: v.unread } : {}),
    read: (path) => {
      try {
        return readFileSync(join(root, path), "utf8");
      } catch {
        return null;
      }
    },
    ...(server ? { server: { graph: server, routes: endpointRoutes(root, server) } } : {}),
    appOf,
    ...(foreign ? { foreign } : {}),
  };
}

export function branchPlaces(known: {
  sha: string;
  map: BranchMap;
  /** In the order of `named.edits`, which is the map's. */
  where: ReadonlyArray<PlacesOfEdit | null>;
  named: { edits: ReadonlyArray<BranchEdit & { name: EditName }>; code: DiffCode };
  routes: readonly RouteDef[];
  appOf(path: string): string | null;
  subjects: ReadonlyMap<string, Subject>;
  /** Pages as the map keys them (`pageKey`). */
  opened: readonly string[];
  texts: readonly EditedFile[];
  led(uid: string, by: LedBy): void;
  sought: BranchPlaces["sought"];
  /** The changed files a page's report is of, with what of each it drew. */
  drewIn(
    look: DrawnReport,
    app: string | null,
  ): Promise<Map<string, Pick<MapFile, "drew" | "elements">>>;
}): BranchPlaces {
  const { map, where, named, subjects } = known;
  const pageFiles = pageFilesOf(known.routes, known.appOf);
  const texts = new Map(known.texts.map((f) => [f.path, (f.branch ?? "").split("\n")]));
  const says = new Map<Pick<BranchEdit, "parts">, Set<string>>();
  /** The words an edit's lines put on the screen. */
  const wordsOf = (e: Pick<BranchEdit, "parts">): Set<string> => {
    const plus = e.parts.flatMap((p) => texts.get(p.file)?.slice(p.start - 1, p.end) ?? []);
    const had = says.get(e) ?? screenWordsOf([{ plus, minus: [] }]).plus;
    says.set(e, had);
    return had;
  };
  const edits = (map.edits ?? []).flatMap((e, i) => {
    const at = where[i];
    if (!e.uid || !at) return [];
    const shownAt = (e.shown ?? []).flatMap((u) => {
      const s = subjects.get(u);
      if (!s || !isEntry(s) || s.kind === "no-change") return [];
      const pages = isElement(s) ? pagesOf(s).map((p) => p.page) : [s.page];
      return pages.filter(Boolean).map((page) => ({ app: s.app ?? null, page }));
    });
    return [{ uid: e.uid, where: at, shownAt }];
  });
  return {
    sha: known.sha,
    edits,
    templates: (app) => [
      ...new Set(
        known.routes
          .filter((r) => !r.layout && !r.api && (!app || known.appOf(r.definedIn) === app))
          .flatMap(addressesOf),
      ),
    ],
    opened: known.opened.map(visitOf).map(({ app, page }) => ({ app, page })),
    alone: async (look, app) =>
      aloneAmong(named.edits, await known.drewIn(look, app), map.files, known.texts).flatMap(
        (i) => map.edits?.[i]?.uid ?? [],
      ),
    said: async (words, app) => {
      const out = new Map<string, string[]>();
      for (const { file, text } of words) {
        const by = (
          await known.drewIn({ components: [{ file, name: "" }], elements: [] }, app)
        ).keys();
        const reads = new Set(by);
        for (const e of map.edits ?? []) {
          if (!e.uid || e.tier !== "item" || !wordsOf(e).has(text)) continue;
          const near = e.parts.some((p) => {
            const reached = map.files.find((f) => f.path === p.file)?.reachedBy ?? {};
            return [...reads].some((r) => r === p.file || (reached[r] ?? Infinity) <= READS_NEAR);
          });
          if (near) out.set(e.uid, [...(out.get(e.uid) ?? []), text]);
        }
      }
      return out;
    },
    ranIn: (ids) =>
      (map.edits ?? []).flatMap((e) =>
        e.uid && e.tier === "item" && e.parts.some((p) => ids.includes(markOf(p))) ? [e.uid] : [],
      ),
    marks: marksOf(map.edits ?? []),
    led: known.led,
    sought: known.sought,
    writtenIn: async (served, app) => {
      const files = await known.drewIn(
        { components: [{ file: served, name: "" }], elements: [] },
        app,
      );
      return (map.edits ?? []).flatMap((e) =>
        e.uid && e.parts.some((p) => files.has(p.file)) ? [e.uid] : [],
      );
    },
    explain: (entries, app, template) => {
      if (!entries.length) return { shows: [], maybe: [] };
      const tied = seenEdits(entries, named.edits, named.code, map.files, pageFiles);
      const uidOf = (i: number) => map.edits?.[i]?.uid;
      const shows = new Set(
        tied.edits.flatMap((e, i) => (e.shown?.length ? (uidOf(i) ?? []) : [])),
      );
      const maybe = new Set(
        tied.edits.flatMap((e, i) => (e.maybe?.length ? (uidOf(i) ?? []) : [])),
      );
      if (tied.loose.length) {
        // The code of the element names no edit — a number counted elsewhere, an answer of the server. Base opened twice said
        // the same, so the branch made it: one of the edits that lead to this page. The only one there is — it.
        const here = edits.filter(
          ({ where: w }) =>
            w.everywhere ||
            w.untold.length > 0 ||
            w.places.some(
              (p) => addressesOf(p).includes(template) && (!app || !p.app || p.app === app),
            ),
        );
        for (const { uid } of here) (here.length === 1 ? shows : maybe).add(uid);
      }
      return { shows: [...shows], maybe: [...maybe].filter((u) => !shows.has(u)) };
    },
  };
}
