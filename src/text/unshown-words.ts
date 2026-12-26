// The words of the lines of a file no item shows — the card in «Decide», the head's
// «N lines to look at», the merge dialog and `feedback.md`. The lines themselves are the rule of branchmap/unshown.ts.

// No imports: the tutorial (plain Node, which does not map `.js` to `.ts`) reads this file as it is, like review-words.ts.
const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** A run of changed lines: «line 5», «lines 4–5». */
export const linesWord = (line: number, end: number): string =>
  end > line ? `lines ${line}–${end}` : `line ${line}`;

export const UNSHOWN = {
  /** The section's head over the cards (drawn in capitals): «CODE · 2 LINES NO ITEM SHOWS». */
  section: (lines: number): string => `Code · ${counted(lines, "line", "lines")} no item shows`,
  /** The head's line («2 lines to look at»). */
  head: (lines: number): string => `${counted(lines, "line", "lines")} to look at`,
  /** A card's title: the file and where in it. */
  title: (path: string, where: string): string => `${path} · ${where}`,
  /**
   * What the card says of its lines; with the address parameter they read, the second sentence. Lines of
   * a server file that took a field out of an answer the web code still reads say that instead (`stillRead`).
   */
  why: (
    lines: number,
    param?: string,
    reads?: StillReadWords,
    partly?: readonly string[],
  ): string => {
    if (reads) return UNSHOWN.stillRead(reads);
    const one = lines === 1;
    // A stylesheet's line an item's colour came from that changes more: what no item says (branchmap/unshown.ts `lookRest`).
    if (partly?.length)
      return `An item above shows the colour or the font ${one ? "this line" : "these lines"} set; no item shows ${partly.join(", ")}.`;
    const first = `No item on the open pages comes from ${one ? "this line" : "these lines"}.`;
    return param
      ? `${first} ${one ? "It reads" : "They read"} ${param} from the address — a value past the last page was not tried.`
      : first;
  },
  /**
   * What the screen cannot prove of a run (review/types.ts `Beyond`, written out: this file imports nothing) — the tag over
   * its lines in the card and the merge dialog: «Not provable here · touch in Safari», «Not seen by eye · after a timer».
   */
  beyondTag: (b: BeyondWords): string =>
    b.kind === "device"
      ? `Not provable here · ${environment(b.on)}`
      : "Not seen by eye · after a timer",
  /** Beside the tag: why. */
  beyondWhy: (b: BeyondWords): string =>
    b.kind === "device"
      ? b.on.includes(TOP_LEVEL)
        ? "the browser allows this only in a window of its own; here the version is in a frame — open the version in its own tab"
        : "this preview is desktop Chromium with a mouse"
      : "a race between clicks does not show by eye",
  /** The head's line when runs the screen cannot prove wait: «3 not provable here». */
  beyondHead: (n: number): string => `${n} not provable here`,
  /** The merge dialog's title then: «Merge? 3 things here the screen cannot prove». */
  beyondTitle: (n: number): string =>
    `Merge? ${counted(n, "thing", "things")} here the screen cannot prove`,
  /** Over those runs in the merge dialog. */
  beyondBlock: "Not proven — the screen cannot show these",
  /** Under them: what to do instead of looking. */
  beyondDo: (device: boolean, topLevelOnly = false): string =>
    device && topLevelOnly
      ? "Open the version in its own tab and try it, or send it back and ask the agent for a test."
      : device
        ? "Try it on a phone or that browser, or send it back and ask the agent for a test."
        : "Send it back and ask the agent for a test.",
  /**
   * The merge dialog's tick under them: «I checked these 3 myself», and under it how and where it goes (`how` — `checkedHow`).
   * «Merge anyway» stays grey until it is ticked.
   */
  checked: (n: number): string =>
    n === 1 ? "I checked this myself" : `I checked these ${n} myself`,
  checkedNote: (how: string): string =>
    `${how} — goes to the review log as «checked by the person»`,
  /** One place in the dialog's list and the command line's refusal: the file, where in it. */
  place: (path: string, line: number, end: number): string => `${path} · ${linesWord(line, end)}`,
  /**
   * The merge refused while such places wait (`twinfork merge` without --force); `where` — the review's compare screen, null —
   * asked from it. The places follow, one a line.
   */
  refusal: (n: number, where: string | null): string =>
    `Not merged: ${counted(n, "thing", "things")} here the screen cannot prove — try ${n === 1 ? "it" : "them"} on a phone or in that browser, or send the branch back and ask the agent for a test` +
    (where === null
      ? ". “I checked these myself” in the merge dialog merges it."
      : ` (the review: ${where}), or merge as it is: twinfork merge --force`),
  /** The rest of the open decisions under them, folded: «Also 9 decisions not made». */
  beyondRest: (n: number): string => `Also ${counted(n, "decision", "decisions")} not made`,
  /**
   * The merge dialog, open under them: a comment of the person's the agent has not answered. After the name of what it is on,
   * in quotes, goes `noReply`.
   */
  noAnswer: "Your comment has no answer yet",
  noReply: "the agent has not replied",
  leftUnanswered: "Merging now leaves it unanswered.",
  /** The way to try it: the address with the parameter, in both versions; the person writes the value. */
  open: (address: string): string => `Open ${address} in both`,
  /** The merge dialog: over the lines of a file not yet decided. */
  notChecked: (lines: number): string =>
    `Not checked — no item shows ${lines === 1 ? "this line" : "these lines"}`,
  /** The merge dialog, beside «ready to merge»: files accepted by a look. */
  byEye: (n: number): string => `${n} accepted by eye`,
  /** `feedback.md`: a file whose changed lines no item shows. */
  feedback: (rows: string): string =>
    `No item on the open pages comes from ${rows}. The person looks at the code and accepts; a scenario that shows it would make it an item.`,
  /**
   * The field an answer lost and the file that still reads it — the words of the
   * API item («field … removed») and of «API format» («another client of this endpoint … would break»), with the reader named.
   */
  stillRead: (r: StillReadWords): string =>
    `Field ${r.field} removed from ${r.at}, and ${r.file}:${r.line} still reads it: another client of this endpoint would break.`,
} as const;

/**
 * How the person checks the places, from their reasons, in the order they are said: «on a device, in Safari, the timer» —
 * the touch, a phone, its keyboard and a native app are «on a device»; a browser is «in» it; a top-level window is «in its own
 * tab»; a timer is «the timer».
 */
export function checkedHow(reasons: readonly BeyondWords[]): string {
  const out: string[] = [];
  const add = (w: string) => {
    if (!out.includes(w)) out.push(w);
  };
  for (const b of reasons) {
    if (b.kind === "timer") continue;
    for (const on of b.on) {
      if (BROWSERS.includes(on)) add(`in ${on}`);
      else if (on === TOP_LEVEL) add("in its own tab");
      else add("on a device");
    }
  }
  if (reasons.some((b) => b.kind === "timer")) add("the timer");
  return out.join(", ");
}

const BROWSERS: readonly string[] = ["Safari", "Firefox"];

/** The environment word of the APIs only a top-level window may use (Document Picture-in-Picture, fullscreen, `window.open`). */
export const TOP_LEVEL = "a top-level window";

/** «touch in Safari»: an input on a browser or a device reads as one; the rest one after another. */
function environment(on: readonly string[]): string {
  const input: string[] = on.filter((w) => w === "touch" || w === "the on-screen keyboard");
  const place = on.filter((w) => !input.includes(w));
  if (input.length && place.length) return `${input.join(", ")} in ${place.join(", ")}`;
  return on.join(", ");
}

/** What `beyondTag` names (review/types.ts `Beyond`, written out). */
type BeyondWords = { kind: "device"; on: readonly string[] } | { kind: "timer" };

/** What `stillRead` names (review/types.ts `StillRead`, written out: this file imports nothing). */
interface StillReadWords {
  field: string;
  at: string;
  file: string;
  line: number;
}

/** The address the card opens: the page's own path (no query, no fragment — as `text/address.ts` `pathname`) with the parameter — «/?page=». */
export const addressOf = (path: string, param: string): string =>
  `${path.split(/[?#]/)[0] || "/"}?${param}=`;
