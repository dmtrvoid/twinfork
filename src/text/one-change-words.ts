// The words of an item that is one change in the code on several pages. «Accept on all N pages» and «differs by
// page» are the item's own; «Seen on» is the data card's (`SEEN_ON`, data-words.ts).

const ONE_CHANGE_ACCEPT_ALL = (n: number) => `Accept on all ${n} pages`;

export const ONE_CHANGE = {
  /**
   * The primary button of an item on N ≥ 2 pages: one action accepts the change on every page — the panel's, and the
   * site's callout (the focus message carries N, the agent writes this word).
   */
  acceptAll: (n: number) => `✓ ${ONE_CHANGE_ACCEPT_ALL(n)}`,
  /** …and its name where the look is a sign (the narrow bar's «✓»). */
  acceptAllName: (n: number) => ONE_CHANGE_ACCEPT_ALL(n),
  /** The tail of the line under the title: one change in the code, another result on another page. */
  differs: "differs by page",
  /** The property of the selected item: the line of code that draws its element. */
  code: "Code",
  /** …and when there is none: a production build (or no React) — the item is the element of its route. */
  noLine: "no line of code (a production build)",
  byRoute: (route: string) => `one item for the pages of ${route}`,
  /** Under the lines of the file whose component draws the element, in a production build (`OwnLines`). */
  ownLines: "this file’s edit — a production build names no line of the element",
  /** Past the lines the card shows of that file. */
  ownMore: (n: number) => `${n} more changed ${n === 1 ? "line" : "lines"} in this file`,
  /**
   * What an accept keeps for the history (`PersonVerdict.was`, «you accepted: …») of an item
   * on N ≥ 2 pages — the result of the page it names, then the pages.
   */
  pages: (n: number) => `${n} pages`,
  /** `feedback.md`: the item's other pages, each with its own result, under the page it names. */
  alsoOn: (n: number) =>
    `Also on ${n} more ${n === 1 ? "page" : "pages"} (one change in the code):`,
  /** `feedback.md`, «Accepted»: the page it names and how many more. */
  andMore: (n: number) => `and ${n} more ${n === 1 ? "page" : "pages"}`,
} as const;
