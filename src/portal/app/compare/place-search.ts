// The screen's hands for the search of a record an edit shows on (src/places/): one
// `PlaceRunner` a screen, started by itself when an edit nothing of which was seen is chosen (rung 0 of the ladder: Twinfork
// looks itself), by «Look further», stopped by «Stop», by the screen going away and by a new commit. The links the person's
// screen shows go to the keeper, so that what records there are is known before anything is opened. While the person acts,
// a page of theirs loads or a run plays, the search waits (`busy`): the work of the versions then is theirs to measure.
import type { BranchMap } from "../../../branchmap/types.js";
import { canPlay } from "../../../compare/answering.js";
import { pickedEdit, pickedEntry } from "../../../compare/rows.js";
import type { PlacesClient } from "../../../places/client.js";
import { Presser } from "../../../places/page/presser.js";
import { PlaceRunner } from "../../../places/page/runner.js";
import type { Subject } from "../../../review/types.js";
import type { Side } from "../../../types.js";
import { nothingSeen } from "./ladder";
import type { CompareState } from "./model";
import { firstOf, placesOfEdit, pressFrom, searchesOf, searchKeyOf } from "./places-view";
import { editsOf } from "./review/state";

export interface PlaceSearchDeps {
  hash: string;
  client: PlacesClient;
  get(): CompareState;
  document: Document;
  /** The window the versions have on screen. */
  size(): { width: number; height: number };
  busy(): boolean;
  /** The window and origin of a version, while this web app is the one on screen. */
  screen(service: string, side: Side): { window: Window; origin: string } | null;
  /** The places read anew, with what the links told of them. */
  readPlaces(): Promise<void>;
  /** The keeper's word on the links is on the screen (`telling`). */
  changed(): void;
}

export interface PlaceSearch {
  /** After any change of the screen's state: links to tell, a search to start by itself. */
  tick(): void;
  /** Links of the page in front are on their way to the keeper: an edit's record they name is in no place read so far. */
  telling(): boolean;
  search(key: string): void;
  /** The person begins to act: no page out of sight loads beside them. */
  yield(): void;
  stop(): void;
}

/** Nothing of the edit was seen, and nothing stands for a look: Twinfork looks for it itself. */
const soughtFor = (subject: Subject | undefined): boolean =>
  subject?.kind === "edit" && nothingSeen(subject) && !subject.tested?.length;

/** The edit in hand that Twinfork looks for, with its places; null — none is, or it is looked at. */
function soughtInHand(s: CompareState) {
  const uid = pickedEdit(s.selection);
  if (!uid || pickedEntry(s.selection)) return null;
  const subject = editsOf(s.review)?.edits.find((i) => i.id === uid)?.subject;
  return soughtFor(subject) ? { uid, mine: placesOfEdit(s.places, uid) } : null;
}

/** The edit in hand whose search starts by itself: chosen, nothing of it on screen or ever seen, with something to look for. */
export function autoSearch(s: CompareState): { uid: string; key: string } | null {
  const hand = soughtInHand(s);
  // Found, or still looking: nothing more to start. Else the next place not searched yet — one after the other, so that every
  // place of it is looked through and the card can say «not found» and go to the next rung.
  if (hand?.mine?.places.some((p) => p.search?.shows.length || p.search?.state === "looking"))
    return null;
  const key = hand && searchKeyOf(hand.mine);
  return key ? { uid: hand.uid, key } : null;
}

/**
 * Where the walk by buttons starts by itself for the edit in hand: nothing of it was seen, no record of it is left to look
 * through, and no way to it is known. Null — there is none to start.
 */
export function autoPress(s: CompareState): { app: string | null; path: string } | null {
  const hand = soughtInHand(s);
  if (!hand || !s.places || hand.mine?.way || !canPlay(s.answering)) return null;
  const { found, looking } = searchesOf(hand.mine);
  return found || looking || searchKeyOf(hand.mine) ? null : pressFrom(hand.mine, firstOf(s));
}

/** The edits nothing of which was seen and no way to which is known. */
const wantedOf = (s: CompareState): ReadonlySet<string> =>
  new Set(
    (editsOf(s.review)?.edits ?? []).flatMap(({ id, subject }) =>
      soughtFor(subject) && !placesOfEdit(s.places, id)?.way ? [id] : [],
    ),
  );

/** A page of another width may show other buttons: told by the widths layouts change at, not by every pixel of a resize. */
const layoutOf = (width: number): number => [640, 1024].filter((w) => width >= w).length;

export function placeSearch(d: PlaceSearchDeps): PlaceSearch {
  const mapNow = async (): Promise<Pick<BranchMap, "files" | "apps">> => {
    const map = d.get().branchmap;
    return {
      files: map?.files ?? [],
      ...(map?.apps ? { apps: map.apps } : {}),
    };
  };
  const runner = new PlaceRunner({
    document: d.document,
    pair: d.hash,
    size: d.size,
    client: d.client,
    map: mapNow,
    busy: d.busy,
    screen: d.screen,
  });
  const presser = new Presser({
    document: d.document,
    pair: d.hash,
    size: d.size,
    client: d.client,
    map: mapNow,
    busy: d.busy,
    screen: d.screen,
    wanted: () => wantedOf(d.get()),
  });
  /** The links last told, the last of them the keeper has, and the places of edits a search was started on by itself this commit. */
  let told: unknown = null;
  let heard: unknown = null;
  let started = new Set<string>();
  let sha: string | undefined;
  const search = (key: string) => void runner.search(key).catch(() => {});
  return {
    tick() {
      const s = d.get();
      if (s.status !== "ready") return;
      const now = s.pair?.sides.branch.sha;
      if (now !== sha) {
        // A new commit: the keeper stopped the search; each edit may be looked for anew.
        sha = now;
        started = new Set();
        presser.cancel();
      }
      if (s.seen !== told && s.seen.length) {
        const links = s.seen;
        told = links;
        // A keeper that did not answer knows no more of them: the screen waits for it no longer either.
        void d.client
          .links(d.hash, s.app, links)
          .catch(() => {})
          .then(d.readPlaces)
          .then(() => {
            heard = links;
            d.changed();
          });
      }
      const auto = autoSearch(s);
      const at = auto ? `${auto.uid}␟${auto.key}` : null;
      if (auto && at && !started.has(at)) {
        started.add(at);
        search(auto.key);
      }
      const press = autoPress(s);
      const from = press ? `${press.app ?? ""}␟${press.path}␟${layoutOf(d.size().width)}` : null;
      if (press && from && sha && !started.has(from)) {
        started.add(from);
        void presser.walk(sha, press.app, press.path).catch(() => {});
      }
    },
    search,
    telling: () => d.get().seen.length > 0 && heard !== d.get().seen,
    yield: () => {
      runner.yield();
      presser.yield();
    },
    stop: () => {
      void runner.stop().catch(() => {});
      void presser.stop().catch(() => {});
    },
  };
}
