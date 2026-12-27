// Whether an edit was looked for everywhere the keeper can look: its pages, their records, the buttons from them. Until it was, the
// edit is still to be shown, not «cannot be shown» (review/pile-rule.ts). It errs one way only: with any doubt — a search going
// on, cut short or never run, a page that did not answer, something nobody opened — the answer is no, and the edit waits. Pure.
import type { EditPlace, EditPlaces, PressSearch } from "./types.js";

/**
 * The walks by buttons that are of this edit: from a page of it; an edit the code names no page of — every one. A page that
 * acts as it opens is opened by nobody: of an edit with no other page no walk is its own.
 */
function ownWalks(e: EditPlaces, walks: readonly PressSearch[]): PressSearch[] {
  if (!e.places.length) return [...walks];
  return walks.filter((w) =>
    e.places.some(
      (p) => p.noSearch !== "acts" && (!p.app || w.app === p.app) && w.path === p.example?.path,
    ),
  );
}

/** The place was opened, all of it, and the edit is on none of it. */
function emptyOf(p: EditPlace): boolean {
  // A page of one address is not searched: the person's own screen had it.
  if (p.noSearch === "one-page") return !!p.notOn;
  const s = p.search;
  return (
    !!s &&
    s.state === "done" &&
    !s.more &&
    !s.shows.length &&
    !s.maybe &&
    !s.unread &&
    !s.tabs &&
    // Of no record anybody opened nothing is known: there may be none only because no link to one was read.
    (s.looked > 0 || !!p.notOn)
  );
}

export function soughtOut(e: EditPlaces, walks: readonly PressSearch[]): boolean {
  // A route whose address is made as the app runs is a page nobody can open.
  if (e.way || e.untold.includes("computed") || e.places.some((p) => p.shownOn)) return false;
  if (!e.places.filter((p) => p.noSearch !== "acts").every(emptyOf)) return false;
  const own = ownWalks(e, walks);
  return own.every((w) => w.state !== "looking") && own.some((w) => w.state === "done");
}

/**
 * The keeper has looked into the edit since it started, so what it says of it now counts. Before that it has no word — and
 * what it found before a restart, kept with the branch map, stands.
 */
export const lookedInto = (e: EditPlaces, walks: readonly PressSearch[]): boolean =>
  !!e.way || e.places.some((p) => p.search || p.shownOn) || ownWalks(e, walks).length > 0;
