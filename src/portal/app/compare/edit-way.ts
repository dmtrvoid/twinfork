// The way to an edit of the branch that is not on screen: to the place it was seen at, else the page whose code it is in, else
// what the person does on this very page. One answer for its card and for the walk that takes it (J, a click). Pure.
import {
  addressesFor,
  addressesOf,
  elsewhereOf,
  matches,
  type PageScreen,
  type StateWay,
} from "../../../branchmap/templates.js";
import type { MapFile } from "../../../branchmap/types.js";
import { type EditRow, leadOf } from "../../../compare/edit-rows.js";
import { isLive, isOffPage } from "../../../compare/list.js";
import { stepsAfterOpening } from "../../../compare/steps.js";
import { pageName } from "../../../data/head.js";
import type { PlacesReply, PressedWay } from "../../../places/types.js";
import type { ScenarioInfo } from "../../../scenarios/format.js";
import type { CompareActions, CompareState } from "./model";
import { foundOf, placesOfEdit } from "./places-view";
import { cardAddresses } from "./review/state";

export type Way =
  /** Where it was seen: `steps` — what is done there once the page is open (a dialog opened); 0 — the address shows it. */
  | { kind: "place"; page: string; steps: number }
  /** A page its code is on, of the web app `app` when that is not the one on screen. */
  | { kind: "page"; page: string; name?: string; app?: string }
  /** It was seen on this page, in a state the person has left: the same steps lead back. */
  | { kind: "back"; steps: number }
  /** Its page is on screen and does not show it; the agent left a way on this page nobody has played. */
  | { kind: "agent"; scenario: string; steps: number }
  /** Another state of the page on screen, which its links or tabs name: «Website → Summary». */
  | { kind: "state"; name: string; way: StateWay }
  /** The app's buttons lead to it, found by pressing them out of sight (src/places/press.ts). */
  | { kind: "pressed"; way: PressedWay }
  /** Its page is on screen and shows no difference. */
  | { kind: "action" };

/** What the way is read off: the page on screen, its links and tabs, the branch's files, the pages opened before. */
export interface Around extends PageScreen {
  path: string;
  files: readonly MapFile[];
  visited: readonly string[];
  /** The web app on screen, and all the pair's: an edit of another one is on its pages. */
  app?: string | null;
  apps?: readonly string[];
  /** The agent's scenarios not played on this screen yet. */
  left?: readonly Pick<ScenarioInfo, "name" | "start" | "steps">[];
  /** Where each edit shows, by its own lines, and the records the search found (src/places/); absent — not known yet. */
  places?: PlacesReply | null;
}

export const aroundOf = (
  s: Pick<CompareState, "path" | "links" | "tabs" | "seen" | "branchmap" | "visited"> &
    Partial<Pick<CompareState, "app" | "view" | "scenarios" | "places">>,
  scenarios: readonly ScenarioInfo[] = [],
): Around => ({
  path: s.path,
  links: s.links,
  tabs: s.tabs,
  seen: s.seen,
  files: s.branchmap?.files ?? [],
  visited: s.visited ?? [],
  app: s.app ?? null,
  apps: s.view?.apps.map((a) => a.service) ?? [],
  left: scenarios.filter(
    (x) => x.source === "agent" && !x.error && x.steps > 0 && !s.scenarios?.verdicts[x.name],
  ),
  places: s.places ?? null,
});

/** One of its differences was on screen, here or on another page. */
export const seen = ({ edit }: Pick<EditRow, "edit">): boolean =>
  edit.shown.length > 0 || !!edit.been || !!edit.alone || !!edit.led;

/** null — nothing is known to open, or there is nothing to look for. */
export function wayOf(row: EditRow, at: Around): Way | null {
  const lead = leadOf(row);
  const steps = lead?.route ? stepsAfterOpening(lead.route) : 0;
  if (lead && !isOffPage(lead) && lead.page !== at.path)
    return { kind: "place", page: lead.page, steps };
  if (lead && !isLive(lead) && lead.route) return { kind: "back", steps };
  const { checks, drawn, tier } = row.edit;
  const mine = placesOfEdit(at.places ?? null, row.uid);
  const pressed = mine?.way && pressedWay(mine.way, at);
  // Seen where the branch alone can be, and left: the same buttons lead back.
  if ((row.edit.alone || row.edit.led) && !lead && !row.here && pressed) return pressed;
  if (seen(row) || checks?.length || drawn || tier === "nothing") return null;
  // The search found a record it shows on: that one, before anything the files say.
  const found = foundOf(mine, at.path);
  if (found) return pageWay(found, found.app, at);
  if (pressed) return pressed;
  const own = new Set(row.edit.parts.map((p) => p.file));
  // Its page is open and compared, and nothing of it shows: another state of the page has it. Its places by its own lines, when
  // the keeper told them; else by its files.
  const everywhere = mine ? !!mine.everywhere : row.edit.everywhere;
  const templates = mine ? mine.places.flatMap(addressesOf) : row.edit.places;
  const files = at.files.filter((x) => own.has(x.path));
  const onIt = (path: string) => everywhere || templates.some((r) => matches(r, path));
  const app = appOf(files, at);
  if (!app && onIt(at.path)) {
    for (const f of files) {
      // Several tabs — which one has it is not known: the person looks.
      const [way, ...more] = elsewhereOf(f, at.path, at)?.ways ?? [];
      const words = way?.kind === "tab" ? way.label : way?.text;
      if (way && words && !more.length)
        return { kind: "state", name: `${pageName(at.path, at.seen)} → ${words}`, way };
    }
    const [played, ...others] = (at.left ?? []).filter((s) => onIt(s.start));
    // Of several which one leads to it is not known.
    return played && !others.length
      ? { kind: "agent", scenario: played.name, steps: played.steps }
      : { kind: "action" };
  }
  const there = { kind: "page" as const, ...(app ? { app } : {}) };
  for (const f of files) {
    // A link on screen leads to a record of the page; else a page of it opened before, else one without a record.
    const links = f.routes.flatMap((r) => addressesFor(r, at.links));
    const [link] = links;
    if (link) {
      // «Open» on every row of a table names no record: the address does.
      const names = links.filter((l) => l.text === link.text).length === 1 && link.text !== "";
      return { ...there, page: link.path, ...(names ? { name: `“${link.text}”` } : {}) };
    }
    const [open] = cardAddresses(f, at.links).open;
    if (open) return { ...there, page: open };
    const been = at.visited.find((v) => f.routes.some((r) => matches(r, v)));
    if (been) return { ...there, page: been };
  }
  const { open } = row.edit;
  if (open && (app || open !== at.path)) return { ...there, page: open };
  // A record of one of its places the keeper knows — by a link seen anywhere: a style worn on one page, a route with a record
  // nobody linked to on this screen.
  const known = mine?.places.find(
    (p) => !p.shownOn && p.noSearch !== "acts" && p.example && p.example.path !== at.path,
  );
  return known?.example ? pageWay(known.example, known.app, at) : null;
}

/** The buttons' way, or its page first when it is of another web app. */
const pressedWay = (way: PressedWay, at: Around): Way => {
  const away = otherApp(way.app, at);
  return "app" in away ? { kind: "page", page: way.path, ...away } : { kind: "pressed", way };
};

/** What Twinfork takes of the way by itself as the edit is chosen: not a button it leaves to the person. */
export const ownSteps = ({ steps, kept }: PressedWay) => (kept ? steps.slice(0, -1) : steps);

/** The way to a record of a place: its address, named by its link's words, of its web app when that is not on screen. */
const pageWay = (record: { path: string; text: string }, app: string | null, at: Around): Way => ({
  kind: "page",
  page: record.path,
  ...(record.text ? { name: `“${record.text}”` } : {}),
  ...otherApp(app, at),
});
/** The web app of a place when it is not the one on screen and the pair has it. */
const otherApp = (app: string | null, at: Around) =>
  app && app !== at.app && at.apps?.includes(app) ? { app } : {};

/** The other web app of the pair all of the edit's files are of; undefined — it is of the one on screen, or of no single one. */
function appOf(files: readonly MapFile[], at: Around): string | undefined {
  const of = new Set(files.map((f) => f.service));
  const [app] = of;
  return of.size === 1 && app && app !== at.app && at.apps?.includes(app) ? app : undefined;
}

/**
 * Go the way to an edit chosen with nothing of it on screen: its page, the page's own tab. Not the agent's scenario — that one
 * does things in the app, the person plays it —, and not where it was seen: choosing it goes there (`CompareSession.select`).
 * false — there is nowhere to go.
 */
export function takeWay(
  uid: string,
  way: Way | null,
  path: string,
  actions: Pick<CompareActions, "open" | "openTab" | "setApp" | "walkTo">,
): boolean {
  if (way?.kind === "pressed") {
    const steps = ownSteps(way.way);
    // Its page is on screen, and the button is the person's to press: nothing to take.
    if (!steps.length && path === way.way.path) return false;
    actions.walkTo(uid, way.way.path, steps);
    return true;
  }
  if (way?.kind === "page") {
    if (way.app) actions.setApp(way.app, way.page);
    else actions.open(way.page);
  } else if (way?.kind === "state") {
    if (way.way.kind === "link") actions.open(way.way.path);
    else actions.openTab(uid, path, way.way.label);
  } else return false;
  return true;
}
