// The keeper's places of an edit as its card's row «Where» says them: one line of
// state a place, its name in the screen's words, the record to open, and whether to look further. Pure — the card draws it, the
// controller starts the search by `searchKeyOf`. What the search found is never «shown»: only `shownOn` is.
import { nounOf } from "../../../places/addresses.js";
import type {
  EditPlace,
  EditPlaces,
  Instance,
  PlacesReply,
  PressSearch,
  Unread,
} from "../../../places/types.js";
import { PLACE_WORDS } from "../../../text/place-words.js";
import type { CompareState } from "./model";

export type PlaceState =
  /** The person's screen showed it there. */
  | { kind: "shown"; on: Instance }
  /** The search opens records now; what it found so far may be there already. */
  | { kind: "looking"; looked: number; known: number; shows: Instance[] }
  /** The search found records it shows on. */
  | { kind: "found"; looked: number; known: number; shows: Instance[] }
  /** Something differs on a record, and whose it is the code does not say: no «shows on». */
  | { kind: "maybe"; on: Instance; more: boolean }
  /** Looked through and not found; `more` — there is more to open; `stopped` — the search was stopped. */
  | { kind: "missed"; looked: number; known: number; more: boolean; stopped: boolean }
  /** No record of it is known: no link to one anywhere. */
  | { kind: "no-records" }
  /** The person opened one of it, and it was not there. */
  | { kind: "not-on"; on: Instance }
  /** Its address acts as it opens: Twinfork does not open it. */
  | { kind: "acts" }
  | { kind: "unopened" };

export interface PlaceView {
  key: string;
  name: string;
  /** The address line: the template, or «no address · opens on …». */
  at: string;
  /** «3 known»; absent — one page, or a dialog. */
  count?: string;
  state: PlaceState;
  /** What did not open, by why; the search did not count it as looked. */
  unread?: string;
  /** The records have tabs the search does not press. */
  tabs: boolean;
  /** The record to open — where it was found, else one known; absent — nowhere to lead. */
  open?: Instance;
  /** «Look further», «Look through N known»: a portion more of the search. */
  look?: string;
  /** The search goes on: «Stop». */
  stop: boolean;
}

/** A place the search may look through: not shown on the person's screen, and its address is one to open. */
const searchableOf = (p: EditPlace): boolean => !p.shownOn && !p.noSearch;

export const placesOfEdit = (places: PlacesReply | null, uid: string): EditPlaces | undefined =>
  places?.edits.find((e) => e.uid === uid);

/** «Project page», «Project report», «“Edit expense” dialog», «Stats»: the place as the screen would call it. */
export function placeName(p: Pick<EditPlace, "template" | "screen">): string {
  if (p.screen) return PLACE_WORDS.dialog(p.screen.name);
  const noun = nounOf(p.template);
  const segs = p.template.split("/").filter(Boolean);
  if (!noun) return segs.length ? capital(segs.join(" ").replace(/[-_]/g, " ")) : "Home";
  const one = capital(singular(noun).replace(/[-_]/g, " "));
  const after = segs.slice(segs.indexOf(noun) + 2).filter((s) => !s.startsWith(":"));
  return PLACE_WORDS.page(one, after.length ? after.join(" ").replace(/[-_]/g, " ") : "page");
}

const capital = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
const singular = (w: string) =>
  w.endsWith("ies")
    ? `${w.slice(0, -3)}y`
    : w.endsWith("s") && !w.endsWith("ss")
      ? w.slice(0, -1)
      : w;

const UNREAD: Record<Unread, string> = {
  "sign-in": "sign-in",
  error: "error",
  slow: "did not draw in time",
  writes: "writes as it opens",
};

export function placeState(p: EditPlace): PlaceState {
  if (p.shownOn) return { kind: "shown", on: p.shownOn };
  const s = p.search;
  if (s) {
    const { looked, shows } = s;
    const known = Math.max(p.known, looked);
    if (s.state === "looking") return { kind: "looking", looked, known, shows };
    if (shows.length) return { kind: "found", looked, known, shows };
    const [maybe] = s.maybe ?? [];
    if (maybe) return { kind: "maybe", on: maybe, more: s.more };
    if (s.state === "done" && looked === 0 && p.known === 0 && !s.unread)
      return { kind: "no-records" };
    return { kind: "missed", looked, known, more: s.more, stopped: s.state === "stopped" };
  }
  if (p.notOn) return { kind: "not-on", on: p.notOn };
  if (p.noSearch === "acts") return { kind: "acts" };
  return { kind: "unopened" };
}

/** What the card says of a place; `here` — the address on screen: a record already open is not offered again. */
export function placeView(p: EditPlace, here: string): PlaceView {
  const state = placeState(p);
  const s = p.search;
  const unread = Object.entries(s?.unread ?? {}).filter(([, n]) => (n ?? 0) > 0);
  const lost = unread.reduce((n, [, k]) => n + (k ?? 0), 0);
  const open =
    state.kind === "shown" || state.kind === "acts"
      ? undefined
      : state.kind === "found" || state.kind === "looking"
        ? (state.shows[0] ?? p.example)
        : p.example;
  const searchable = searchableOf(p);
  const going = s?.state === "looking";
  const look =
    !searchable || going
      ? undefined
      : s
        ? s.more && !s.shows.length
          ? PLACE_WORDS.lookFurther
          : undefined
        : PLACE_WORDS.lookFor(p.known);
  return {
    key: p.key,
    name: placeName(p),
    at: p.screen ? PLACE_WORDS.noAddress(p.template) : p.template,
    ...(p.screen || !p.noun ? {} : { count: PLACE_WORDS.known(p.known) }),
    state,
    ...(lost
      ? {
          unread: `${lost} did not open (${unread.map(([w, n]) => `${UNREAD[w as Unread]} ${n}`).join(", ")})`,
        }
      : {}),
    tabs: !!s?.tabs && (state.kind === "missed" || state.kind === "maybe"),
    ...(open && open.path !== here ? { open } : {}),
    ...(look ? { look } : {}),
    stop: going,
  };
}

/** The words of a place's state line. */
export function stateWords(s: PlaceState): string {
  switch (s.kind) {
    case "shown":
      return PLACE_WORDS.shownOn(s.on.text || s.on.path);
    case "looking":
      return PLACE_WORDS.looking(s.looked, s.known);
    case "found": {
      const [first] = s.shows;
      return PLACE_WORDS.found(s.looked, s.known, s.shows.length, first?.text || first?.path || "");
    }
    case "maybe":
      return PLACE_WORDS.maybe(s.on.text || s.on.path);
    case "missed":
      if (s.stopped) return PLACE_WORDS.stopped(s.looked, s.known);
      return s.looked ? PLACE_WORDS.missed(s.looked, s.known) : PLACE_WORDS.noneOpened(s.known);
    case "no-records":
      return PLACE_WORDS.noRecords;
    case "not-on":
      return PLACE_WORDS.notOn(s.on.text || s.on.path);
    case "acts":
      return PLACE_WORDS.acts;
    case "unopened":
      return PLACE_WORDS.notOpened;
  }
}

/**
 * The place the search starts on by itself when an edit nothing of which was seen is chosen: the first not shown, searchable and
 * not searched yet. Null — none: it was shown, every place was searched, or none is a place with records.
 */
export function searchKeyOf(places: EditPlaces | undefined): string | null {
  const p = places?.places.find((x) => searchableOf(x) && !x.search);
  return p?.key ?? null;
}

/** The app on screen and its first page: where an edit the code names no address of is looked for. */
export const firstOf = (s: Pick<CompareState, "app" | "view">) => ({
  app: s.app,
  first: s.view?.routes[0] ?? "/",
});

/**
 * Where the walk by the app's buttons starts for an edit nothing of which was seen: a page of it, else the app's first page —
 * the code names no address of it, or any page has it. Null — its page acts as it opens.
 */
export function pressFrom(
  places: EditPlaces | undefined,
  at: { app: string | null; first: string },
): { app: string | null; path: string } | null {
  if (!places) return null;
  const own = places.places.find((p) => p.example && p.noSearch !== "acts");
  if (own?.example) return { app: own.app ?? at.app, path: own.example.path };
  return places.places.length ? null : { app: at.app, path: at.first };
}

/** That walk, as the keeper has it; undefined — not begun. */
export const pressedFrom = (
  places: PlacesReply | null,
  from: { app: string | null; path: string } | null,
): PressSearch | undefined =>
  from ? places?.pressed?.find((p) => p.app === from.app && p.path === from.path) : undefined;

/** The record the search found that the screen can lead to: the first found, of a place not shown; null — none. */
export function foundOf(
  places: EditPlaces | undefined,
  here: string,
): (Instance & { app: string | null }) | null {
  for (const p of places?.places ?? []) {
    if (p.shownOn) continue;
    const at = p.search?.shows.find((r) => r.path !== here);
    if (at) return { ...at, app: p.app };
  }
  return null;
}

/** What the searches of an edit's places came to: a record found, one still looking, or every searchable one ended with none. */
export function searchesOf(places: EditPlaces | undefined): {
  found: boolean;
  looking: boolean;
  missed: boolean;
} {
  const open = (places?.places ?? []).filter(searchableOf);
  const found = open.some((p) => !!p.search?.shows.length);
  const looking = open.some((p) => p.search?.state === "looking");
  const missed =
    open.length > 0 &&
    open.every(
      (p) => p.search && p.search.state !== "looking" && !p.search.shows.length && !p.search.more,
    );
  return { found, looking, missed };
}
