// What an accept is an accept of: the item's content as the person saw it — its kind, its name and
// «before → after» — without what only moves around (live, node indexes, the route, the anchor, the
// timings of a slower request). An accept holds while the item is the same, as Percy's approval
// holds while the diff is. Pure and browser-safe: the store
// signs an accept, the screens and `feedback.md` read the verdict.
import { describeStep, type Step } from "../compare/steps.js";
import type { FieldChange } from "../compare/types.js";
import { sizeSteps } from "../text/rules.js";
import type { Side } from "../types.js";
import type { EditEvidence, Subject } from "./types.js";

export { CHANGED_WORD } from "../text/review-words.js";

/**
 * The words a «diverged» entry of a step was saved with before a step
 * done in one version only was said in new words: its name and its line, by the step, the version
 * that could not do it and why.
 */
export const legacyStepWords = (e: { step: Step; side: Side; reason: string }) => ({
  label: describeStep(e.step).replace(/^./, (c) => c.toUpperCase()),
  detail: `versions diverged · ${e.side}: ${e.reason}`,
});

interface Changed {
  changes: FieldChange[];
  children?: Changed[];
}

/**
 * A side or a place an ordinary element measured (`compare/geometry.ts`): an accept of it stands on where the element
 * went, in the steps the fingerprint notices — not on a pixel, as a slower request's does not stand on its timing — and
 * the agent taking it further opens the accept.
 */
const measured = (c: FieldChange) =>
  c.field === "place" || (c.field === "size" && c.name !== undefined);

/** The changes of a diff item and of its inner items (a reworked element), as plain arrays. */
function changesOf(item: Changed): unknown[] {
  const own = item.changes.map((c) =>
    measured(c)
      ? [c.field, c.name ?? "", sizeSteps(Number(c.before)), sizeSteps(Number(c.after))]
      : [c.field, c.name ?? "", c.before ?? "", c.after ?? "", ...(c.digest ? [c.digest] : [])],
  );
  return [own, ...(item.children ?? []).map(changesOf)];
}

/** The part of a subject an accept stands on. */
export function contentOf(s: Subject): unknown {
  switch (s.kind) {
    case "file":
      // The diff of the file against base; `group` is where the map puts it, not what it is.
      return [s.kind, s.path, s.digest ?? `+${s.added} −${s.removed}`];
    case "data":
      // A noise item's numbers are base's own variation: new ones each visit, as a
      // measurement — an accept of it stands on the field, not on them.
      return s.root.verdict === "noise"
        ? [s.kind, s.label]
        : [s.kind, s.label, s.root.values.map((v) => [v.what, v.base, v.branch])];
    case "slower":
    case "queries":
      // The numbers are measurements: a slower request stays the same finding at other timings.
      return [s.kind, s.method, s.path];
    case "api-shape":
    case "api-status":
    case "api-headers":
    case "writes":
      return [s.kind, s.method, s.path, s.before, s.after];
    case "schema":
      // `from` only on a rename: other items keep the signature they were stored with.
      return [
        s.kind,
        s.object,
        s.change,
        s.before ?? "",
        s.after ?? "",
        ...(s.from === undefined ? [] : [s.from]),
      ];
    case "test":
      // An accept stands on the test file, what the branch did to it and what failed — the agent bending the
      // test again, or another test going red, opens it. The runner's output is its words, not the content.
      // The names of what failed, not the runner's message (a stack carries line numbers that move).
      return [
        s.kind,
        s.file,
        s.change,
        s.didNotLoad,
        s.failing.map((f) => f.name),
        s.branchTests,
        s.diff,
      ];
    case "diverged": {
      // A step done in one version only is said in new words; it signs
      // with the words it was saved with before them, so an accept of it holds (no stored review moves).
      const words = s.oneVersion ? legacyStepWords(s) : s;
      return [s.kind, words.label, words.detail, s.reason];
    }
    case "new-page":
    case "rewritten": {
      // A page accepted whole stands on the page: the agent changing it again opens the accept. An entry without a content, and the
      // page as an entry saved before pages had one was first seen again, sign as that code signed:
      // its accept holds until the page is really edited (no migration of stored reviews).
      return [s.kind, s.label, s.detail, ...contentWords(s.content, s.first)];
    }
    case "edit":
      // Its own lines, wherever they stand now: lines moved by another edit open nothing, nor does another result on screen
      // (another change gave it). What it showed is signed beside (`valuesOf`), for the round's tab.
      return [s.kind, s.tier, s.mark.content];
    case "task": {
      // What was asked and of which element; the link to the changes (phase 2) is where it is now.
      const t = s.target;
      return [s.kind, s.detail, s.page.app, s.page.path, t.css, t.label, t.text ?? ""];
    }
    default: {
      if (!("item" in s)) return [s.kind, s.label, s.detail];
      // One change in the code on pages that show it otherwise (h1 → the project's
      // name) stands on every page's result — a page with a new one opens the accept. The same result on every page
      // signs as one page did: an accept of one page holds on the others, and accepts signed before an element had several pages hold.
      const results = new Set(s.on?.map((p) => p.content) ?? []);
      return results.size > 1 ? [s.kind, BY_PAGE, [...results].sort()] : ownContent(s);
    }
  }
}

/**
 * What an accept of a page or an added block stands on besides its words: its content — none when there is none, or when it is the one an entry saved before contents existed (`first`) knew.
 */
const contentWords = (content: string | undefined, first: string | undefined): string[] =>
  content === undefined || content === first ? [] : [content];

/** The part of `contentOf` that says a result differs by page (never a label: `[kind, label, …]` has a string there). */
const BY_PAGE = 0;

export interface OnePage {
  kind: string;
  label: string;
  detail: string;
  item: Changed & {
    repeat?: {
      values?: Array<{ row: string; before: string; after: string }>;
      changes?: FieldChange[][];
    };
    content?: string;
    /** `DiffItem.signedAs`. */
    signedAs?: { label: string; detail: string };
  };
  /** `ElementEntry.first`: the block's content an accept signed before blocks had one knew. */
  first?: string;
}

/** An element as one page shows it: its kind, name and «before → after», its changes; an added block's content. */
function ownContent(s: OnePage): unknown {
  // A «values differ» item stands on every row's values; others
  // keep the form they were signed with.
  const rows = s.item.repeat?.values?.map((r) => [r.row, r.before, r.after]);
  // A fold whose elements changed each its own way: every one of them, as its own changes sign.
  const each = s.item.repeat?.changes?.map((changes) => changesOf({ changes }));
  // Its line under the name says the pixels: its changes say the same in steps.
  const { label, detail } = s.item.signedAs ?? s;
  const own = s.item.changes.some(measured)
    ? [s.kind, label, changesOf(s.item)]
    : [s.kind, label, detail, changesOf(s.item)];
  // An added block stands on what is inside it: the agent
  // editing it opens the accept. One without a content, and the block as an entry saved before blocks had one was
  // first seen again, sign as that code signed: its accept holds until the block is really edited (no migration).
  return [
    ...own,
    ...(rows ? [rows] : []),
    ...(each ? [each] : []),
    ...contentWords(s.item.content, s.first),
  ];
}

/**
 * What an accept of an element stands on as one page shows it (`PageResult.content`) — the signature the
 * element had before it was on more than one page, so an accept signed then holds.
 */
export const resultOf = (s: OnePage): string => hash(JSON.stringify(ownContent(s)));

/**
 * The result without an added block's content —
 * what «differs by page» compares. A block one code draws with each page's data is the same words on every page.
 */
export const wordsOf = (s: OnePage): string =>
  resultOf({ ...s, item: { ...s.item, content: undefined } });

/** One change inside an element's item, as a mark on it reads it — its id and what an accept of it stands on. */
export interface Part {
  /** `DiffItem.part`: what a mark on it is said by. */
  id: string;
  /** The change's name, for the history and `feedback.md` («Status»). */
  label: string;
  /** Its kind, name, «before → after» and field changes, hashed (`resultOf`): another content opens its mark. */
  content: string;
}

/**
 * The changes inside an element's item one may accept one by one — those of the diff
 * item it keeps (the page it was last seen on: «K of N» counts the page on screen). None — not a reworked element, or
 * one saved before its changes had a `part` (accepted whole only).
 */
export function partsOf(s: Subject): Part[] {
  const had = parted.get(s);
  if (had) return had;
  const kids = "item" in s ? s.item.children : undefined;
  const pages = byPage(s);
  const parts =
    !kids?.length || kids.some((c) => !c.part)
      ? []
      : kids.map((c) => ({
          id: c.part ?? "",
          label: c.label,
          content: pages
            ? hash(JSON.stringify([BY_PAGE, c.part, pages]))
            : resultOf({ kind: c.kind, label: c.label, detail: c.detail, item: c }),
        }));
  // Every verdict reads it (readiness, each mark): once per subject — subjects are replaced, never changed.
  parted.set(s, parts);
  return parts;
}

const parted = new WeakMap<Subject, Part[]>();

/**
 * The results of an element's pages when they differ (sorted), as `contentOf` signs it; none
 * — one page, or one result on all. A page keeps no changes inside of its own (`PageResult`), so a part of such an
 * element signs as its id over the pages' results: which page holds the item now does not open its mark, a page whose
 * result changed does (it opens every part — the pages' results say no more).
 */
function byPage(s: Subject): string[] | undefined {
  if (!("on" in s) || !s.on || s.on.length < 2) return undefined;
  const results = new Set(s.on.map((p) => p.content));
  return results.size > 1 ? [...results].sort() : undefined;
}

/** cyrb53: a short, stable hash of a string — enough to tell two contents apart, not a secret. */
export function hash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const signed = new WeakMap<Subject, string>();

/**
 * The mark a data item's signature carries while its source is not determined (`unknown`): an accept
 * of it comes off once a verdict is found. A mark, not a part of the hash: accepts signed before it hold, nothing is reset.
 */
const UNDETERMINED = "~unknown";

/**
 * An element over pages that shows one result on all of them signs as that result — what an
 * accept of one page is signed with (`PageResult.content`). The same as its own content always was, but it holds when
 * the diff item it keeps is of a page that has left it (the item was last on screen there).
 */
function oneResult(s: Subject): string | undefined {
  if (!("on" in s) || !s.on?.length) return undefined;
  const results = new Set(s.on.map((p) => p.content));
  return results.size === 1 ? [...results][0] : undefined;
}

/** The signature an accept carries (`PersonVerdict.sig`); subjects are replaced, never changed. */
export function signatureOf(s: Subject): string {
  let sig = signed.get(s);
  if (sig === undefined) {
    sig = oneResult(s) ?? hash(JSON.stringify(contentOf(s)));
    if (s.kind === "data" && s.root.verdict === "unknown") sig += UNDETERMINED;
    signed.set(s, sig);
  }
  return sig;
}

const unmarked = (sig: string) =>
  sig.endsWith(UNDETERMINED) ? sig.slice(0, -UNDETERMINED.length) : sig;

/**
 * What each difference an edit was seen by showed, as its accept keeps it: «which␟what»; one another edit may change, or
 * one that changes by itself — not. Without the mark of a source not determined: the edit is the source, found or not.
 */
const resultsOf = (shown: readonly EditEvidence[]): string[] =>
  shown.flatMap((e) =>
    e.shared || e.itself ? [] : [`${hash(e.uid)}\u241f${unmarked(e.content)}`],
  );

/**
 * An accept of an edit that saw these results holds over what it is seen by now: no place the person saw shows another
 * result. A place it is found on later opens nothing — one look at an edit is enough, wherever else it is.
 */
export function resultsHold(saw: readonly string[], shown: readonly EditEvidence[]): boolean {
  const had = new Map(saw.map((v) => v.split("\u241f") as [string, string]));
  return shown.every((e) => {
    const was = e.shared || e.itself ? undefined : had.get(hash(e.uid));
    return was === undefined || unmarked(was) === unmarked(e.content);
  });
}

/** Each result an accept of an edit saw (`resultsOf`) is of one of these items; none — it signed no result. */
export function sawOnly(saw: readonly string[], uids: readonly string[]): boolean {
  const of = new Set(uids.map(hash));
  return saw.length > 0 && saw.every((v) => of.has(v.split("\u241f")[0] ?? ""));
}

/**
 * Each value of a data item, signed apart (`PersonVerdict.vals`): an accept of a cause that showed several values holds
 * while the item shows only values it accepted — the branch dropping one of them (`reset --hard`, a revert) leaves
 * nothing new to look at. A value is its «before → after» alone: its `what` is the row's name, and that follows how the
 * rows fold («Text changed in 2 rows · values differ» over two, «Text “$100.00”» over the one left). None — not a data
 * item, or a noise one (its numbers are no part of what it stands on).
 */
export function valuesOf(s: Subject): string[] | undefined {
  if (s.kind === "edit") return resultsOf(s.shown);
  if (s.kind !== "data" || s.root.verdict === "noise") return undefined;
  return s.root.values.map((v) => hash(JSON.stringify([v.base, v.branch])));
}

/**
 * An accept signed `sig` still holds over the item as it is now: the same signature (an edit: its own lines alone) — or, for a data
 * item, the same content where only the mark differs and the accept was not of an undetermined
 * source (a determined verdict that became undetermined, or an accept signed before the mark) — or, for a data item
 * whose accept signed its values (`vals`), only values the accept saw, under the same rule for the mark.
 */
export function acceptHolds(sig: string, s: Subject, vals?: readonly string[]): boolean {
  const now = signatureOf(s);
  if (s.kind === "edit") return sig === now;
  if (sig === now) return true;
  if (s.kind !== "data") return false;
  // An accept of an undetermined source carries the mark, and `unmarked` never does.
  if (sig === unmarked(now)) return true;
  if (!vals?.length || sig.endsWith(UNDETERMINED)) return false;
  const left = valuesOf(s);
  return !!left?.length && left.every((v) => vals.includes(v));
}
