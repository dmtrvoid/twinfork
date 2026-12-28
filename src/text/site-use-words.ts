// The words of whose a click in the site is: the review's frames on the page, or the site in use.

/** The key held for one click to go to the site is ⌘ on a Mac, where Ctrl + click is the context menu; Ctrl elsewhere. */
export const isMac = (platform: string): boolean => /Mac/.test(platform);
export const holdCap = (platform: string): string => (isMac(platform) ? "⌘" : "Ctrl");

export const SITE_USE = {
  use: "Use the site",
  back: "Back to changes",
  orHold: "or hold",
  /** At the foot of the sites while they are in use; `mirrored` — a click is repeated in the other version. */
  now: (mirrored: boolean) =>
    mirrored ? "Your clicks go to the site, in both versions" : "Your clicks go to the site",
  hint: {
    ask: "Want to press the site’s own button?",
    hold: "Hold",
    click: "and click",
    or: "or switch:",
  },
  all: (n: number | null) => {
    if (n === null) return "All changes on this page";
    if (n === 0) return "No changes on this page";
    return n === 1 ? "The only change on this page" : `All ${n} changes on this page`;
  },
  pick: "Click one to open it",
  backTo: (n: number | null) => (n === null ? "back" : `back to ${n}`),
} as const;
