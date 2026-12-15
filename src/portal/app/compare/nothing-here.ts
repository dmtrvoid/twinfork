// When the canvas says «Nothing changed on this page» and what its plate holds. The hint where to go was a small line at
// the right of the panel that the eye did not find, and a person who did not see the edit sent good branches back; the
// plate stands where the person looks. Its words are what Twinfork already knows — the branch map (behind an action, not seen), the config's
// routes not viewed — never a new guess. Pure.

import { matches, type ScreenLink } from "../../../branchmap/templates.js";
import type { MapFile } from "../../../branchmap/types.js";
import { pathname, samePage } from "../../../text/address.js";
import type { Side } from "../../../types.js";
import type { CompareState } from "./model";
import type { OffPageGroups } from "./panel/off-page-files";
import { cardAddresses } from "./review/state";
import { listSays } from "./screenSays";

/** Buttons of pages on the plate, at most. */
const PLATE_PAGES = 3;

export interface NothingHere {
  /** The page the plate speaks of (it is dismissed per page). */
  path: string;
  /** The branch's file it names, and why it was not compared here; null — only pages not viewed name where to go. */
  file: { path: string; why: "after-action" | "elsewhere" } | null;
  /** Files of the branch that wait beside the named one. */
  more: number;
  /** Pages to open, the first the likeliest: the named files' pages, then the config's routes not viewed. */
  pages: string[];
  /** The config's routes not viewed (the words when no file is named). */
  routes: number;
}

type Screen = Parameters<typeof listSays>[0] &
  Pick<
    CompareState,
    | "status"
    | "diverged"
    | "run"
    | "recording"
    | "lens"
    | "lensGroup"
    | "testCard"
    | "codePanel"
    | "dataBand"
    | "openFile"
    | "sheet"
  >;

/** What the plate reads besides the screen: the files that still wait (not accepted) by their block, and the routes left. */
export interface Elsewhere {
  /** The groups of «Off the page» (`offPageGroups`), of the files that still wait (`unseenFiles`). */
  groups: Pick<OffPageGroups, "afterAction" | "unseen" | "cannotSee" | "inPart" | "unshown">;
  /** The config's routes nobody viewed (`unviewedRoutes`). */
  unviewed: readonly string[];
  links: Record<Side, ScreenLink[]>;
}

/** A file of the other app of the pair: its page is not this app's. */
const ofOtherApp = (f: MapFile, app: string | null): boolean =>
  !!f.service && !!app && f.service !== app;

/**
 * The plate over the canvas, or null — none. Only on a page the comparison really compared in both frames and found
 * nothing on (`listSays` «match»: not while the frames are on the page before or still capturing, not on pause,
 * not where the login hides the page), with nothing else over the canvas, and with somewhere else to go. Not where an
 * edit of this page is one the comparison cannot see or saw in part: «nothing changed» would be untrue there.
 */
export function nothingHere(s: Screen, e: Elsewhere): NothingHere | null {
  if (s.status !== "ready" || listSays(s).line !== "match") return null;
  // A run going, or one that stopped short (its line says why): the plate waits. A run played through is behind — the
  // page it stood on is judged as any other (an agent's scenario walked on opening).
  if (s.diverged || (s.run && s.run.status.state !== "done") || s.recording) return null;
  if (s.lens || s.lensGroup || s.testCard || s.codePanel || s.dataBand || s.openFile || s.sheet)
    return null;
  const { groups } = e;
  if (groups.cannotSee.length || groups.inPart.length || groups.unshown.length) return null;
  const here = (p: string) => samePage(p, s.path);
  const after = groups.afterAction.filter((f) => !ofOtherApp(f, s.app));
  const routes = e.unviewed.filter((r) => !here(r));
  // A file not seen leads somewhere by an address of its own; with none a link of the screen gives, a configured page
  // its URL pattern serves is its page (`/projects/proj-website/report` of `/projects/:id/report`) — the map's pattern and
  // the person's list, not a guess.
  const unseen = groups.unseen.flatMap((f) => {
    if (ofOtherApp(f, s.app)) return [];
    const template = f.at.group === "unseen" ? f.at.template : null;
    const open =
      cardAddresses(f, e.links).open.find((p) => !here(p)) ??
      (template ? routes.find((r) => matches(template, pathname(r))) : undefined);
    return open ? [{ f, open }] : [];
  });
  if (!after.length && !unseen.length && !routes.length) return null;
  const pages: string[] = [];
  for (const p of [...unseen.map((x) => x.open), ...routes])
    if (!pages.some((q) => samePage(q, p))) pages.push(p);
  const named = after[0]
    ? { path: after[0].path, why: "after-action" as const }
    : unseen[0]
      ? { path: unseen[0].f.path, why: "elsewhere" as const }
      : null;
  return {
    path: s.path,
    file: named,
    more: named ? after.length + unseen.length - 1 : 0,
    pages: pages.slice(0, PLATE_PAGES),
    routes: routes.length,
  };
}
