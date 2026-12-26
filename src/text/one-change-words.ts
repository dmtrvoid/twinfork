// The words of an item that is one change in the code on several pages. «differs by page» is the item's own; «Seen on» is
// the data card's (`SEEN_ON`, data-words.ts). The accept is one «✓ Accept» whatever the pages: the edit is the key, not a page.

export const ONE_CHANGE = {
  /** The tail of the line under the title: one change in the code, another result on another page. */
  differs: "differs by page",
  /** The property of the selected item: the line of code that draws its element. */
  code: "Code",
  /** …and when there is none — the item is the element of its route; `prod` — because React's build is a production one. */
  noLine: (prod: boolean) => `no line of code${prod ? " (a production build)" : ""}`,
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
