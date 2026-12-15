// Words of an item whose change is in hidden content: its way in the card's chip, and the callout
// where nothing known opens it.
export const HIDDEN = {
  /** The card's chip: the clicks that open it, played when the item is picked — «↪ tab “Privacy”». */
  way: (words: string) => `↪ ${words}`,
  /** Hidden, nothing known opens it (a key, a script): the chip and the callout. */
  none: "Hidden on this page — open it yourself",
} as const;
