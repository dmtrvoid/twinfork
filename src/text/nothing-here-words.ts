// The words of the canvas's plate «Nothing changed on this page»: where the eye is, the middle of the canvas, instead of
// a small line at the right of the panel. A leaf: plain strings, no imports.

export const NOTHING_HERE = {
  title: "Nothing changed on this page",
  /** The branch's file whose edit shows after an action on this page (the branch map's «behind-action», not opened). */
  afterAction: {
    lead: "The branch changes",
    tail: "— it shows after an action (a modal, a menu, a filled form). Get there in both versions and it will be compared.",
  },
  /** A file of the branch no compared page loaded: its page is another one. */
  elsewhere: {
    lead: "The branch changes",
    tail: "— it is on another page. Open it, both versions go there and it will be compared.",
  },
  /** Only pages of the config's `routes` not viewed: nothing names the file. */
  routes: (n: number) =>
    `${n === 1 ? "1 branch page is" : `${n} branch pages are`} not viewed yet — the change may be there.`,
  /** More files wait beside the one named. */
  more: (n: number) => ` And ${n === 1 ? "1 more file" : `${n} more files`} of the branch.`,
  record: "Show the way — record (R)",
  /** The first page's button says «Open»; the rest are their addresses. */
  open: (path: string) => `Open ${path}`,
  /**
   * The way past the comparison: the file's card in the panel, where the person accepts it — named as its button is
   * («✓ Looked, accept» behind an action, «✓ Accept without viewing» of a page not opened).
   */
  looked: {
    lead: "Or look at the code and accept it unseen:",
    link: "Looked, accept",
    tail: "in the panel →",
  },
  blind: {
    lead: "Or accept it without opening the page:",
    link: "Accept without viewing",
    tail: "in the panel →",
  },
  close: "Close (Esc)",
} as const;
