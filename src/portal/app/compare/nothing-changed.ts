// When the screen says «Nothing changed on this page»: a small mark over the site and the same words in the panel. Only of a page really compared in both frames, and only when the
// comparison read all of it. Where to go is the card's of each change to say (edit-way.ts). Pure.
import { shownOn } from "../../../compare/edit-rows.js";
import { isDifference } from "../../../review/counting.js";
import { pathname, samePage } from "../../../text/address.js";
import type { CompareState } from "./model";
import type { OffPageGroups } from "./panel/off-page-files";
import type { ReviewView } from "./review/state";
import { listSays } from "./screenSays";

type Screen = Parameters<typeof listSays>[0] & Pick<CompareState, "status" | "diverged" | "run">;

/**
 * The page was compared and nothing differs on it. Not while a run goes, nor after one that stopped short (its line says
 * why); one played through is behind — the page it stood on is judged as any other.
 */
function comparedAlike(s: Screen): boolean {
  if (s.status !== "ready" || listSays(s).line !== "match" || s.diverged) return false;
  return !s.run || s.run.status.state === "done";
}

/** The pages with something of the branch the comparison does not read: a canvas, a value it masks. */
const unreadOf = (view: Pick<ReviewView, "edits"> | null): string[] =>
  (view?.edits?.edits ?? []).flatMap(({ subject: s }) => (s.kind === "edit" && s.unread) || []);

/** Of a list of files (a review not made of the branch's edits): those of this page the comparison cannot see, or saw in part. */
export type FilesHere = Pick<OffPageGroups, "cannotSee" | "inPart" | "unshown">;

export function nothingChanged(
  s: Screen,
  view: Pick<ReviewView, "edits"> | null,
  files: FilesHere | null,
): boolean {
  if (!comparedAlike(s)) return false;
  // What no page draws — an answer of the server, what it writes — differs on the page it was asked on all the same.
  if (s.entries.some((e) => isDifference(e) && shownOn(e, s.path))) return false;
  // What differs may be in the part not read: «nothing changed» would be untrue there.
  if (s.entries.some((e) => e.kind === "uncompared" && e.page === s.path)) return false;
  if (unreadOf(view).some((p) => samePage(p, pathname(s.path)))) return false;
  return !files || !(files.cannotSee.length || files.inPart.length || files.unshown.length);
}
