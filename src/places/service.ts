// The places of each pair's edits, kept by the pair keeper: what the code tells (src/branchmap/places-at.ts), the records known
// and the search for the one an edit shows on (search.ts). The portal's page opens the records; whose difference they show is
// said here. In memory only: a new commit starts it over. It never touches the review: a record opened out of sight shows
// nothing to the person.
import type { BranchPlaces } from "../branchmap/places-at.js";
import { addressesOf, routeOf } from "../branchmap/templates.js";
import { pathname } from "../text/address.js";
import type { Pair } from "../types.js";
import { hasParam, nounOf } from "./addresses.js";
import { PlaceSearch, placeKey } from "./search.js";
import { lookedInto, soughtOut } from "./sought.js";
import type {
  EditPlace,
  EditPlaces,
  Instance,
  PlacesReply,
  PressedWay,
  PressLook,
  PressSearch,
  SearchTask,
  TaskDone,
} from "./types.js";

export interface PlacesDeps {
  /** `BranchMaps.places`. */
  placesOf(pair: Pair): Promise<BranchPlaces | null>;
  broadcast(event: string, data: unknown): void;
}

interface PairPlaces {
  now: BranchPlaces;
  search: PlaceSearch;
  /** The walks by buttons, by `app␟address`, and the way each found to an edit (uid). */
  pressed: Map<string, PressSearch>;
  ways: Map<string, PressedWay>;
  /** The places a page of whose list did not answer: what records stand behind it nobody knows. */
  unlisted: Set<string>;
  /** The edits (uids) the walk saw on a page as it opened: that is no way by buttons, and no «nothing showed» either. */
  opening: Set<string>;
}

export class Places {
  private readonly pairs = new Map<string, PairPlaces>();

  constructor(private readonly deps: PlacesDeps) {}

  /** What is known of the pair now; null — its edits are not known yet. */
  private async of(pair: Pair): Promise<PairPlaces | null> {
    const now = await this.deps.placesOf(pair);
    if (!now) return null;
    let p = this.pairs.get(pair.hash);
    if (p?.now.sha !== now.sha) {
      const fresh: PairPlaces = {
        now,
        pressed: new Map(),
        ways: new Map(),
        unlisted: new Set(),
        opening: new Set(),
        search: new PlaceSearch(
          (app) => fresh.now.templates(app),
          (app, path) => fresh.now.opened.some((o) => o.app === app && o.page === path),
        ),
      };
      p = fresh;
      this.pairs.set(pair.hash, p);
    }
    p.now = now;
    for (const { app, page } of now.opened) p.search.hear(app, [{ path: page, text: "" }]);
    return p;
  }

  async reply(pair: Pair): Promise<PlacesReply> {
    const p = await this.of(pair);
    const edits = p ? p.now.edits.map((e) => editPlaces(e, p)) : [];
    if (p) tellSought(p, edits);
    return {
      sha: pair.sides.branch.sha,
      edits,
      ...(p?.pressed.size ? { pressed: [...p.pressed.values()] } : {}),
    };
  }

  /** Look for records of the place, a portion more; null — stop. False — it is no place of an edit, or is not searched. */
  async search(pair: Pair, place: string | null): Promise<boolean> {
    const p = await this.of(pair);
    if (!p) return false;
    if (place === null) {
      p.search.stop();
      await this.tell(pair);
      return true;
    }
    // Only a place some edit of the branch has: nothing else is opened on a word from outside.
    const own = p.now.edits
      .flatMap((e) => e.where.places)
      .find((x) => placeKey(x.app ?? null, x.template) === place);
    if (!own || !p.search.start(own.app ?? null, own.template)) return false;
    await this.tell(pair);
    return true;
  }

  async next(pair: Pair, done: TaskDone | undefined): Promise<SearchTask | null> {
    const p = await this.of(pair);
    if (!p) return null;
    if (done) {
      const at = p.search.current;
      if (at) p.search.hear(at.app, done.links);
      if (p.search.readList(done.n)) {
        if (done.unread && at) p.unlisted.add(placeKey(at.app, at.template));
      } else
        p.search.looked(
          done.n,
          done.unread || !at
            ? { unread: done.unread ?? "error" }
            : p.now.explain(done.entries ?? [], at.app, at.template),
          done.tabs === true,
        );
    }
    const task = p.search.next();
    if (done || !task) await this.tell(pair);
    return task;
  }

  /**
   * Where the walk by buttons stands, and what the last button showed: the edits (uids) a way to which is known by it. The
   * shorter way stands; one that ends at a button left to the person only where no other is known.
   */
  async pressed(pair: Pair, walk: PressSearch, look: PressLook | undefined): Promise<string[]> {
    const p = await this.of(pair);
    if (!p) return [];
    const { app, path } = walk;
    // Found in the code of another commit, or told after its walk had ended: it says nothing now.
    if (walk.sha !== p.now.sha) return [];
    const key = `${app ?? ""}␟${path}`;
    const had = p.pressed.get(key);
    const late = !!had && had.state !== "looking" && walk.state === "looking" && walk.tried > 0;
    if (!late) p.pressed.set(key, walk);
    // What the page shows as it opens is no way by buttons: its address is.
    if (look && !look.steps.length) await this.seenOpening(p, look, app, path);
    const found = look?.steps.length ? await this.shownBy(p, look, app, path) : new Map();
    for (const [uid, told] of found) {
      const way: PressedWay = { app, path, steps: look?.steps ?? [], ...told };
      const had = p.ways.get(uid);
      const by = had ? doubt(way) - doubt(had) : -1;
      if (by < 0 || (by === 0 && way.steps.length < (had?.steps.length ?? 0))) p.ways.set(uid, way);
    }
    await this.tell(pair);
    return look?.kept ? [] : [...found.keys()];
  }

  private async seenOpening(p: PairPlaces, look: PressLook, app: string | null, path: string) {
    const template = routeOf(p.now.templates(app), path) ?? path;
    const { maybe } = p.now.explain(look.entries, app, template);
    for (const uid of [...(await this.shownBy(p, look, app, path)).keys(), ...maybe])
      p.opening.add(uid);
  }

  /** The edits a button showed, with what told each; a button left to the person — those written where it is. */
  private async shownBy(
    p: PairPlaces,
    look: PressLook,
    app: string | null,
    path: string,
  ): Promise<Map<string, Pick<PressedWay, "by" | "kept">>> {
    const out = new Map<string, Pick<PressedWay, "by" | "kept">>();
    const add = (uid: string, told: Pick<PressedWay, "by" | "kept">) => {
      if (!out.has(uid)) out.set(uid, told);
    };
    if (look.kept) {
      const { kept } = look;
      for (const uid of look.file ? await p.now.writtenIn(look.file, app) : []) add(uid, { kept });
      return out;
    }
    const template = routeOf(p.now.templates(app), path) ?? path;
    for (const uid of p.now.explain(look.entries, app, template).shows) add(uid, {});
    for (const uid of await p.now.alone(look.alone, app)) add(uid, {});
    for (const [uid, words] of await p.now.said(look.words ?? [], app))
      add(uid, { by: { how: "words", words } });
    for (const uid of p.now.ranIn(look.ran ?? [])) add(uid, { by: { how: "ran" } });
    return out;
  }

  /** The person was led to the edit and looks at what came of it; only by a way known here, and told by no difference of its own. */
  async arrived(pair: Pair, uid: string): Promise<boolean> {
    const p = await this.of(pair);
    const by = p?.ways.get(uid)?.by;
    if (!p || !by) return false;
    p.now.led(uid, by);
    return true;
  }

  /** The changed lines of the branch, as its modules are marked for the pages pressed out of sight. */
  async marks(pair: Pair): Promise<BranchPlaces["marks"]> {
    return (await this.of(pair))?.now.marks ?? new Map();
  }

  /** Links the person's screen shows. */
  async links(pair: Pair, app: string | null, links: readonly Instance[]): Promise<void> {
    const p = await this.of(pair);
    if (p?.search.hear(app, links)) await this.tell(pair);
  }

  private async tell(pair: Pair): Promise<void> {
    this.deps.broadcast("places", { hash: pair.hash, ...(await this.reply(pair)) });
  }

  /** The pair went away. */
  forget(hash: string): void {
    this.pairs.delete(hash);
  }
}

/**
 * Tell the branch of which edits everything was looked through and no way found (sought.ts), and of which that is not so — only
 * of those this keeper has looked into.
 */
function tellSought(p: PairPlaces, edits: readonly EditPlaces[]): void {
  const walks = [...p.pressed.values()];
  const out: string[] = [];
  const not: string[] = [];
  for (const e of edits) {
    const doubt = p.opening.has(e.uid) || e.places.some((x) => x.search && p.unlisted.has(x.key));
    if (!doubt && soughtOut(e, walks)) out.push(e.uid);
    else if (doubt || lookedInto(e, walks)) not.push(e.uid);
  }
  p.now.sought(out, not);
}

/** How sure a way is: shown there; told by words, by code that ran; behind a button nobody pressed. */
const doubt = ({ by, kept }: PressedWay): number => (kept ? 3 : by?.how === "ran" ? 2 : by ? 1 : 0);

function editPlaces(
  { uid, where, shownAt }: BranchPlaces["edits"][number],
  { now, search, ways }: PairPlaces,
): EditPlaces {
  const places = where.places.map((place): EditPlace => {
    const { app = null, template, also, source, screen } = place;
    const templates = now.templates(app);
    const here = (at: { app: string | null; page: string }) =>
      (!app || !at.app || at.app === app) &&
      addressesOf(place).includes(routeOf(templates, at.page) ?? "");
    const records = search.records(app, template);
    const said = (path: string): Instance => ({
      path,
      text: records.find((r) => r.path === pathname(path))?.text ?? "",
    });
    const shown = shownAt.filter(here).at(-1);
    const notOn = now.opened
      .filter((o) => here(o) && !shownAt.some((s) => s.page === o.page))
      .at(-1);
    const looked = search.of(app, template, uid);
    const plain = !hasParam(template);
    const noSearch = PlaceSearch.refuses(template);
    const noun = nounOf(template);
    const example =
      (shown && said(shown.page)) ??
      looked?.shows[0] ??
      (plain ? { path: template, text: "" } : records[0]);
    return {
      key: placeKey(app, template),
      app,
      template,
      ...(also ? { also } : {}),
      source,
      ...(screen ? { screen } : {}),
      known: plain ? 1 : records.length,
      ...(noun ? { noun } : {}),
      ...(shown ? { shownOn: said(shown.page) } : {}),
      ...(notOn ? { notOn: said(notOn.page) } : {}),
      ...(example ? { example } : {}),
      ...(looked ? { search: looked } : {}),
      ...(noSearch ? { noSearch } : {}),
    };
  });
  const way = ways.get(uid);
  return {
    uid,
    places,
    ...(where.everywhere ? { everywhere: where.everywhere } : {}),
    untold: where.untold,
    ...(way ? { way } : {}),
  };
}
