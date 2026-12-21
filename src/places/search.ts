// The search for the record an edit shows on: which page to open next, what was found, when a portion is over. One place at a
// time, a portion at a time; a record opened for one edit answers for every edit of that place. Pure: no browser, no clock of
// its own. Nothing it knows says an edit was shown: that is said by the person's screen alone.
import { routeOf } from "../branchmap/templates.js";
import { pathname } from "../text/address.js";
import { acts, addressOf, farthest, hasParam, listPages, recordAt, statesOf } from "./addresses.js";
import type { Instance, NoSearch, RecordSearch, SearchTask, Unread } from "./types.js";

/** Records opened in one go: then the person is asked whether to go on. */
export const PORTION = 20;
/** Pages read for links in one go at most. */
export const LISTS = 6;
/** Pages opened in one go at most, whatever the records' states are (`?tab=summary`). */
export const OPENS = 40;
/** A search nobody works on for this long has stopped: its tab was closed. */
export const SILENT_MS = 90_000;

/** What an open of a record said. */
export type Looked =
  /** The edits (uids) it shows, and those that may be behind a difference nobody else explains. */
  { shows: string[]; maybe: string[] } | { unread: Unread };

interface PlaceState {
  app: string | null;
  template: string;
  /** Record → its addresses opened (itself, then its states) → what each said. */
  looked: Map<string, Map<string, Looked>>;
  /** Pages read for links. */
  read: Set<string>;
  /** Its records have tabs the search does not press. */
  tabs?: true;
  state: RecordSearch["state"];
}

interface Run {
  place: string;
  /** Records still to open in this portion. */
  left: number;
  lists: number;
  opens: number;
  /** The record on hand: its states are still to be opened. */
  on: string | null;
  /** When its worker was last heard. */
  at: number;
  /** The task given out. */
  out: SearchTask | null;
}

export const placeKey = (app: string | null, template: string): string =>
  `${app ?? ""}␟${template}`;

export class PlaceSearch {
  private readonly places = new Map<string, PlaceState>();
  /** Every address of an app heard of, with what a link to it says. */
  private readonly known = new Map<string | null, Map<string, string>>();
  private run: Run | null = null;
  private serial = 0;

  constructor(
    /** The address templates of an app's pages. */
    private readonly templatesOf: (app: string | null) => readonly string[],
    /** The person has opened this address on this commit in both versions: their screen compared it. */
    private readonly opened: (app: string | null, path: string) => boolean,
    private readonly now: () => number = Date.now,
  ) {}

  /** Links seen on a page of the app, whoever opened it; true — some are new. */
  hear(app: string | null, links: readonly Instance[]): boolean {
    let own = this.known.get(app);
    if (!own) {
      own = new Map();
      this.known.set(app, own);
    }
    const before = own.size;
    for (const l of links) {
      const address = addressOf(l.path);
      if (!address) continue;
      const text = l.text.trim();
      if (!own.get(address)) own.set(address, text);
    }
    return own.size > before;
  }

  private instances(app: string | null): Instance[] {
    return [...(this.known.get(app) ?? [])].map(([path, text]) => ({ path, text }));
  }

  /** The records of a place known so far, each once, in the order they were heard of. */
  records(app: string | null, template: string): Instance[] {
    const templates = this.templatesOf(app);
    const out = new Map<string, string>();
    for (const { path, text } of this.instances(app)) {
      const record = recordAt(template, path, templates);
      if (record && !out.get(record)) out.set(record, text);
    }
    // «Edit» on every row of a list names no record: words are a name while no other record has them.
    const times = new Map<string, number>();
    for (const text of out.values()) times.set(text, (times.get(text) ?? 0) + 1);
    return [...out].map(([path, text]) => ({ path, text: times.get(text) === 1 ? text : "" }));
  }

  /** What a link to a record says; "" — none was seen. */
  wordsOf(app: string | null, path: string): string {
    const template = routeOf(this.templatesOf(app), path);
    return (
      (template && this.records(app, template).find((r) => r.path === pathname(path))?.text) || ""
    );
  }

  static refuses(template: string): NoSearch | undefined {
    if (acts(template)) return "acts";
    return hasParam(template) ? undefined : "one-page";
  }

  /**
   * Look for the records of the place: a portion more. False — this place is not searched. A search of another place is
   * stopped: one at a time, the versions' servers are the person's too.
   */
  start(app: string | null, template: string): boolean {
    if (PlaceSearch.refuses(template)) return false;
    const key = placeKey(app, template);
    if (this.looking && this.run?.place === key) return true;
    this.stop();
    const p = this.places.get(key) ?? {
      app,
      template,
      looked: new Map(),
      read: new Set(),
      state: "looking" as const,
    };
    p.state = "looking";
    // What kept a record from being read may be over: the server is up again, the person has signed in.
    for (const [record, said] of p.looked)
      if ([...said.values()].some((l) => "unread" in l && l.unread !== "writes"))
        p.looked.delete(record);
    this.places.set(key, p);
    this.run = {
      place: key,
      left: PORTION,
      lists: LISTS,
      opens: OPENS,
      on: null,
      at: this.now(),
      out: null,
    };
    return true;
  }

  /** The place searched now; null — none. A search its worker left is none. */
  get looking(): string | null {
    const run = this.run;
    if (!run) return null;
    if (this.now() - run.at <= SILENT_MS) return run.place;
    this.stop();
    return null;
  }

  /** The app and the template searched now. */
  get current(): { app: string | null; template: string } | null {
    const key = this.looking;
    return (key && this.places.get(key)) || null;
  }

  stop(): void {
    const p = this.run && this.places.get(this.run.place);
    if (p) p.state = "stopped";
    this.run = null;
  }

  /** The worker's next page; null — the portion is over, or there is no search. A task not answered is given again. */
  next(): SearchTask | null {
    if (!this.looking || !this.run) return null;
    const run = this.run;
    run.at = this.now();
    const p = this.places.get(run.place) as PlaceState;
    run.out ??= this.task(run, p);
    if (!run.out) {
      p.state = "done";
      this.run = null;
    }
    return run.out;
  }

  private task(run: Run, p: PlaceState): SearchTask | null {
    const at = { place: run.place, app: p.app, n: ++this.serial };
    if (run.opens <= 0) return null;
    // The record on hand first, in each of its states: an edit of its second tab shows on no record as it opens.
    const [state] = run.on === null ? [] : this.left(p, run.on);
    if (state) return { kind: "look", path: state, ...at };
    run.on = null;
    if (run.left <= 0) return null;
    const records = this.records(p.app, p.template);
    const open = new Map(records.map((r) => [r.path, this.left(p, r.path)[0]]));
    const left = [...open.values()].filter((a) => a !== undefined).length;
    // A list that says fewer records than a portion is read on: its next page, the page above.
    const [list] = left < run.left && run.lists > 0 ? this.lists(p) : [];
    if (list) return { kind: "list", path: list, ...at };
    const record = farthest(records, (r) => open.get(r.path) === undefined);
    const path = record && open.get(record.path);
    if (!path) return null;
    run.on = record.path;
    run.left--;
    return { kind: "look", path, ...at };
  }

  /**
   * The addresses of a record nobody opened yet: itself, then its states — not those the person's screen compared. None of a
   * record that said nothing as it opened, nor of one whose address acts.
   */
  private left(p: PlaceState, record: string): string[] {
    const { app, template } = p;
    const had = p.looked.get(record);
    if (acts(record) || (had && [...had.values()].some((l) => "unread" in l))) return [];
    const states = statesOf(template, this.instances(app), this.templatesOf(app));
    return [record, ...states.map((q) => `${record}${q}`)].filter(
      (a) => !acts(a) && !had?.has(a) && !this.opened(app, a),
    );
  }

  private lists = (p: PlaceState): string[] =>
    listPages(p.template, this.instances(p.app), this.templatesOf(p.app), p.read);

  /** A page read for its links (`hear` them first). False — it is not the task given out. */
  readList(n: number): boolean {
    const t = this.answered(n, "list");
    if (!t || !this.run) return false;
    this.places.get(t.place)?.read.add(t.path);
    this.run.lists--;
    return true;
  }

  looked(n: number, said: Looked, tabs = false): boolean {
    const t = this.answered(n, "look");
    if (!t || !this.run) return false;
    const p = this.places.get(t.place);
    const record = pathname(t.path);
    const had = p?.looked.get(record) ?? new Map<string, Looked>();
    had.set(t.path, said);
    p?.looked.set(record, had);
    if (p && tabs) p.tabs = true;
    this.run.opens--;
    return true;
  }

  private answered(n: number, kind: SearchTask["kind"]): SearchTask | null {
    const run = this.run;
    if (!run?.out || run.out.n !== n || run.out.kind !== kind) return null;
    const task = run.out;
    run.out = null;
    run.at = this.now();
    return task;
  }

  /** What the search of a place says of an edit; undefined — nobody asked. */
  of(app: string | null, template: string, uid: string): RecordSearch | undefined {
    const p = this.places.get(placeKey(app, template));
    if (!p) return undefined;
    void this.looking;
    const words = new Map(this.records(app, template).map((r) => [r.path, r.text]));
    const having = (kind: "shows" | "maybe"): Instance[] =>
      [...words.keys()].flatMap((record) => {
        const states = p.looked.get(record) ?? [];
        const at = [...states].find(([, l]) => !("unread" in l) && l[kind].includes(uid));
        return at ? [{ path: at[0], text: words.get(record) ?? "" }] : [];
      });
    const unread: Partial<Record<Unread, number>> = {};
    let looked = 0;
    for (const states of p.looked.values()) {
      const [first] = [...states.values()];
      if (first && "unread" in first) unread[first.unread] = (unread[first.unread] ?? 0) + 1;
      else looked++;
    }
    const maybe = having("maybe");
    return {
      state: p.state,
      looked,
      shows: having("shows"),
      ...(maybe.length ? { maybe } : {}),
      ...(Object.keys(unread).length ? { unread } : {}),
      ...(p.tabs ? { tabs: true as const } : {}),
      more:
        this.records(app, template).some((r) => this.left(p, r.path).length > 0) ||
        this.lists(p).length > 0,
    };
  }
}
