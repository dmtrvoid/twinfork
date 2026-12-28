// The branch's edits with the items of the list each is shown by: what edit-seen.ts asks of the code comes from the texts of
// both versions (diff-code.ts) and the map. The keeper's side only (it parses with oxc-parser).
import {
  type DataEntry,
  type ElementEntry,
  type Entry,
  explainOf,
  isBackendEntry,
  isElement,
} from "../compare/list.js";
import { linesToTell } from "../compare/rework-words.js";
import type { AnsweredBy, EditMark, EditName, Nowhere } from "../review/types.js";
import { LOOK_COLOURS, LOOK_FONT, LOOK_LAYOUT } from "../text/rules.js";
import { SIDES } from "../types.js";
import type { DiffCode } from "./diff-code.js";
import {
  type CodeFacts,
  type Difference,
  type EditLines,
  type NotRun,
  tiesOf,
} from "./edit-seen.js";
import type { BranchEdit } from "./edits.js";
import { codeOfEntry } from "./entry-code.js";
import type { RouteDef } from "./routes.js";
import { addressesOf, matches, routeOf } from "./templates.js";
import type { MapFile } from "./types.js";

/** An edit, what it is called by and the items (uids) it is seen by. */
export interface MapEdit extends BranchEdit {
  /** The item of the review it is, and what the next round knows it by (edit-subject.ts). */
  uid?: string;
  mark?: EditMark;
  /** Its kind and the nearest words of the screen (src/text/edit-name-words.ts makes the sentence). */
  name: EditName;
  /** A difference on screen that comes from this edit: it was shown. Absent — none yet. */
  shown?: string[];
  /** Differences that come from this edit or from another, and which is not known: they say nothing of it being shown. */
  maybe?: string[];
  /** Of `shown`, those it is said to make because the branch has no other edit (`Tie.byDefault`). */
  byDefault?: string[];
  /** Of either, those no page draws while its own lines draw an element: in neither list (`EditSubject.answered`). */
  answered?: AnsweredBy[];
  /** Of the reworked elements among them, by uid: the lines this edit made of it, and those it or another did. */
  lines?: Record<string, EditLines>;
  /** Of an edit that changes nothing: where Twinfork looked and what it did not find. */
  nowhere?: Nowhere;
}

/** The files the app's router names for an address, of the app that showed it; [] — it names none. */
export type PageFiles = (address: string, app?: string) => readonly string[];

/**
 * By the routes of the branch. Of the files a route is drawn by, those no other route is: `<Guard><Page/></Guard>` is the page's
 * by `Page`. The page for any address (`/*`) is of none.
 */
export function pageFilesOf(
  routes: readonly RouteDef[],
  appOf: (path: string) => string | null,
): PageFiles {
  const pages = routes.filter((r) => !r.layout && !r.api && !/^\/?\*$/.test(r.template));
  // A template drawn into the page's own is a part of it, as what a component imports is.
  const filesOf = (r: RouteDef) => [
    ...r.files,
    ...(r.views ?? []).filter((v) => v.call !== "include").map((v) => v.file),
  ];
  return (address, app) => {
    const own = pages.filter((r) => !app || appOf(r.definedIn) === app);
    const serving = routeOf([...new Set(own.flatMap(addressesOf))], address);
    if (!serving) return [];
    const [here, others] = [new Set<string>(), new Set<string>()];
    for (const r of own)
      for (const f of filesOf(r))
        (routeOf(addressesOf(r), address) === serving ? here : others).add(f);
    const alone = [...here].filter((f) => !others.has(f));
    return alone.length ? alone : [...here];
  };
}

export function seenEdits(
  entries: readonly Entry[],
  edits: ReadonlyArray<BranchEdit & { name: EditName }>,
  code: DiffCode,
  mapped: readonly MapFile[],
  pageFiles: PageFiles,
  notRun?: NotRun,
): { edits: MapEdit[]; loose: string[] } {
  const places = placesOf(mapped);
  /** Of a new page: its own files, and the rest that may be on it — a file of other pages alone was only loaded there. */
  const ledTo = (e: Entry): Pick<Difference, "led"> => {
    if (e.kind !== "new-page") return {};
    const rest = mapped.filter(
      (f) =>
        places.onPage(f.path, e.page) &&
        (f.everywhere || !f.routes.length || f.routes.some((r) => matches(r, e.page))),
    );
    return { led: { own: pageFiles(e.page, e.app), rest: rest.map((f) => f.path) } };
  };
  const differences = entries.flatMap((e): Difference[] => {
    if ("checking" in e && e.checking) return [];
    // A step of the person's the other version did not do, a page not compared: no difference the branch made.
    if (e.kind === "diverged" || e.kind === "unrepeated" || e.kind === "uncompared") return [];
    if (e.afterStep !== undefined) return [];
    const code = codeOfEntry(e, mapped);
    const is = isElement(e) ? lookOf(e) : undefined;
    return [
      {
        uid: e.uid,
        kind: e.kind,
        label: e.label,
        detail: e.detail,
        page: e.page,
        ...(e.app ? { app: e.app } : {}),
        ...(isElement(e) ? { texts: textsOf(e), ...classesOf(e) } : {}),
        ...(isElement(e) && e.item.says ? { inside: e.item.says } : {}),
        ...(e.kind === "reworked" ? { lines: linesToTell(explainOf(e)) } : {}),
        ...(code && "of" in code ? { code } : isElement(e) ? { selector: e.item.key } : {}),
        ...(isElement(e) && waits(e) ? { waits: true as const } : {}),
        ...(is ? { look: is } : {}),
        ...(isElement(e) && e.wears ? { wears: e.wears } : {}),
        ...(e.kind === "data" ? askedBy(e.root) : {}),
        ...("under" in e && e.under ? { under: e.under } : {}),
        ...ledTo(e),
      },
    ];
  });
  const ties = tiesOf(differences, edits, { ...code, ...places, ...(notRun ? { notRun } : {}) });
  const out = edits.map((e): MapEdit => ({ ...e }));
  const offScreen = new Set(entries.filter(isOffScreen).map((e) => e.uid));
  const drawing = new Map<MapEdit, boolean>();
  // The one place that says what an edit was seen by: a difference no page draws is no look at an element of its.
  const tell = (e: MapEdit, uid: string, how: "shown" | "maybe") => {
    const draws = offScreen.has(uid) && (drawing.get(e) ?? code.draws(e.parts));
    if (offScreen.has(uid)) drawing.set(e, draws);
    if (draws)
      e.answered = [
        ...(e.answered ?? []),
        { uid, ...(how === "maybe" ? { unsure: true as const } : {}) },
      ];
    else e[how] = [...(e[how] ?? []), uid];
  };
  for (const [uid, tie] of ties) {
    for (const i of tie.edits) {
      const e = out[i] as MapEdit;
      tell(e, uid, "shown");
      if (tie.byDefault) e.byDefault = [...(e.byDefault ?? []), uid];
    }
    for (const i of tie.maybe ?? []) tell(out[i] as MapEdit, uid, "maybe");
    for (const [i, lines] of tie.lines ?? [])
      (out[i] as MapEdit).lines = { ...out[i]?.lines, [uid]: lines };
  }
  return { edits: out, loose: differences.map((d) => d.uid).filter((u) => !ties.has(u)) };
}

/** Where it stands was asked of each version that has it, and one has not answered yet (`ElementCode.by`). */
const waits = ({ code, item }: ElementEntry): boolean =>
  !!code?.by && SIDES.some((s) => item[s] !== undefined && code.by?.[s] === undefined);

/** What the server answers and what the database keeps: no page draws it as it is. */
const isOffScreen = (e: Entry): boolean => isBackendEntry(e) || e.kind === "schema";

/** How an element looks is all that differs of it (`Difference.look`); undefined — its words or what is in it do too. */
function lookOf({ item }: ElementEntry): Difference["look"] {
  if (!item.changes.length || item.children?.length) return undefined;
  const kinds = item.changes.map((c) => {
    if (c.field === "size" || c.field === "place") return "place";
    if (c.name === LOOK_COLOURS) return "paint";
    if (c.name === LOOK_LAYOUT) return "place";
    return c.field === "class" || c.field === "visible" || c.name === LOOK_FONT ? "any" : null;
  });
  const [first, ...more] = new Set(kinds);
  if (!first || more.includes(null)) return undefined;
  return more.length ? "any" : first;
}

/** A data root's request, as `path.request` names it; of a root whose cause is not known — every request of its page. */
const askedBy = (root: DataEntry["root"]): Pick<Difference, "request" | "unsure"> =>
  root.verdict === "unknown"
    ? { unsure: root.path.request.facts.map((f) => f.what) }
    : root.request
      ? { request: `${root.request.method} ${root.request.path}` }
      : {};

/** What an element says of itself, in both versions. */
const textsOf = (e: ElementEntry): string[] =>
  [
    e.anchor.base?.text,
    e.anchor.branch?.text,
    e.item.key,
    ...e.item.changes.flatMap((c) => [c.before, c.after]),
  ].filter((t): t is string => typeof t === "string" && t !== "");

/** The classes one version alone gives it. */
const classesOf = ({ item }: ElementEntry): Pick<Difference, "classes"> => {
  const own = item.changes.filter((c) => c.field === "class");
  const classes = own
    .flatMap((c) => `${c.before ?? ""} ${c.after ?? ""}`.split(" "))
    .filter(Boolean);
  return classes.length ? { classes } : {};
};

/** A file is of a page: above every page, loaded on it, or its routes lead there; of others alone — it is of some, not of this. */
export function placesOf(mapped: readonly MapFile[]): Pick<CodeFacts, "onPage" | "elsewhere"> {
  const places = new Map(mapped.map((f) => [f.path, f]));
  const onPage = (file: string, page: string): boolean => {
    const f = places.get(file);
    return (
      !!f && (f.everywhere || f.loadedOn.includes(page) || f.routes.some((r) => matches(r, page)))
    );
  };
  return {
    onPage,
    elsewhere: (file, page) => {
      const f = places.get(file);
      return !!f && f.loadedOn.length + f.routes.length > 0 && !onPage(file, page);
    },
  };
}
