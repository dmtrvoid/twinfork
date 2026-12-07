// What a data item is called on the page the screen stands on: an item that lives on several pages names itself by the value
// of the page on screen, so the number the lens draws on that page's element and the headline name one thing.
// Display only: the item's label and values (the first page's) stay as stored — the accept's
// signature and `feedback.md` read those, so a walk to another page changes
// neither.
// One cause is one item that looks the same however many pages were opened — the values of one page (the one on
// screen, where it was seen there), what follows from the cause on that page, and «Seen on» the pages it shows on.
// The echo of every page stays in the root: the package for the agent reads it whole.
import type { ScreenLink } from "../branchmap/templates.js";
import { pathname } from "../text/address.js";
import type { DataRoot, EchoRef, ValuePair } from "./types.js";

/**
 * The element that stands for the root on `page`, when `page` is not the page the root was first
 * found on and the root has a headline element there; else null — the headline stays the root's own
 * (a page where the root has no value of its own, or its own page).
 */
export function headOn(root: DataRoot, rootPage: string, page: string | undefined): EchoRef | null {
  if (page === undefined || page === rootPage) return null;
  return root.echo.find((e) => e.head === true && e.page === page) ?? null;
}

/**
 * What follows from the root on `page`: that page's echo, less the element the root's number sits on there
 * (`headOn` — the headline names it).
 */
export function echoOn(root: DataRoot, rootPage: string, page: string): EchoRef[] {
  const head = headOn(root, rootPage, page);
  return root.echo.filter((e) => e.page === page && e !== head);
}

/**
 * What names the item on `page`: the element the root's number sits on there (its label and numbers), else the
 * root's own label — with its first value where the root is a number on screen (front, unknown); a backend or
 * input root says its values per entity under the headline.
 */
export function headlineOn(
  root: DataRoot,
  rootPage: string,
  page: string | undefined,
): { label: string; value?: ValuePair } {
  const head = headOn(root, rootPage, page);
  if (head) return { label: head.label, value: head.value };
  const own = root.verdict === "front" || root.verdict === "unknown" ? root.values[0] : undefined;
  return own ? { label: root.label, value: own } : { label: root.label };
}

/**
 * The root as `page` shows it, for the
 * strip «Request · Server response · Screen» — the «Screen» stretch holds that page's numbers (the cause's, then
 * what follows from it there), and its echo is that page's. Display only: the stored root stays whole.
 */
export function rootOn(root: DataRoot, rootPage: string, page: string): DataRoot {
  const echo = echoOn(root, rootPage, page);
  const head = headOn(root, rootPage, page);
  const screen = head
    ? { ...root.path.screen, facts: [head.value, ...echo.map((e) => e.value)] }
    : root.path.screen;
  return { ...root, echo, path: { ...root.path, screen } };
}

/**
 * A page of «Seen on»: the one on screen (`here`), one this screen opened with the root on it (`opened`, ✓), one
 * known from the review that this screen has not opened (`known` — a link to open it), or one not opened at all
 * that is the same page of another entity (`guess` — «Infrastructure ?», a link to open it: not checked).
 */
export interface SeenPage {
  page: string;
  /** What it is called: the link it was seen by, else what tells it apart from the other pages (`pageName`). */
  name: string;
  at: "here" | "opened" | "known" | "guess";
}

/**
 * «Seen on» of an element's item, one change in the code —
 * the pages it was seen on (✓; the one on screen — `here`, a dark edge), then the pages the branch map knows its code
 * is on that nobody has opened yet (`more` — `known`, dashed: a link to open).
 */
export function pagesSeen(
  found: readonly string[],
  here: string | undefined,
  more: readonly string[] = [],
  seen: readonly ScreenLink[] = [],
): SeenPage[] {
  const all = [...new Set([...found, ...more])];
  return all.map((page) => ({
    page,
    name: pageName(page, seen, all),
    at: page === here ? "here" : found.includes(page) ? "opened" : "known",
  }));
}

/**
 * The pages the root shows on, in the order it was found on them: its own page, then the pages of its echo.
 * `opened` — the pages this screen found it on. Then the guesses — `same`, the same page of other entities the person saw links to
 * (`samePages`, src/branchmap/templates.ts), but those it was found on and those this screen `checked` (compared
 * there and did not find it: a guess opened and found nothing is no guess any more).
 */
export function seenOn(
  root: DataRoot,
  rootPage: string,
  here: string | undefined,
  opened: readonly string[],
  seen: readonly ScreenLink[] = [],
  same: readonly string[] = [],
  checked: readonly string[] = [],
): SeenPage[] {
  const found = [...new Set([rootPage, ...root.echo.map((e) => e.page)])];
  const paths = new Set(found.map(pathname));
  const guesses = same.filter((p) => !paths.has(pathname(p)) && !checked.includes(p));
  const pages = [...found, ...guesses];
  const at = (page: string): SeenPage["at"] =>
    page === here ? "here" : opened.includes(page) ? "opened" : "known";
  return pages.map((page) => ({
    page,
    name: pageName(page, seen, pages),
    at: guesses.includes(page) ? "guess" : at(page),
  }));
}

/**
 * What a page is called — one name for «Seen on» and the card of a file not
 * drawn («Open Website → Summary»): the words of the first link the person saw to its path (`seen`: «Website»,
 * from «/»), when no other page of `among` is seen by the same link; else what tells it apart from `among`
 * (`pageNames`; alone — its whole address).
 */
export function pageName(
  page: string,
  seen: readonly ScreenLink[],
  among: readonly string[] = [page],
): string {
  const told = (p: string) => seen.find((l) => pathname(l.path) === pathname(p) && l.text.trim());
  const link = told(page);
  if (link && !among.some((p) => p !== page && told(p) === link)) return link.text.trim();
  const all = among.includes(page) ? among : [...among, page];
  return pageNames(all)[all.indexOf(page)] ?? page;
}

/** The parts of an address: the path's segments, then the query as one part. */
const partsOf = (page: string): string[] => {
  const q = page.indexOf("?");
  const path = q < 0 ? page : page.slice(0, q);
  return [...path.split("/").filter(Boolean), ...(q < 0 ? [] : [page.slice(q)])];
};

/**
 * Each address by what tells it apart from the others: the parts all of them share at the same place are left
 * out («/projects/proj-website?tab=summary», «/projects/proj-mobile?tab=summary» → «proj-website», «proj-mobile»).
 * One address alone, or one with nothing of its own left, is said whole.
 */
export function pageNames(pages: readonly string[]): string[] {
  if (pages.length < 2) return [...pages];
  const parts = pages.map(partsOf);
  const shared = (k: number) => parts.every((p) => p[k] !== undefined && p[k] === parts[0]?.[k]);
  return parts.map((p, i) => {
    const own = p.filter((_, k) => !shared(k));
    return own.length ? own.join("/") : (pages[i] ?? "");
  });
}
