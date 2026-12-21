// The list of one tab and the review the pair keeper keeps, kept in step: what the keeper knows
// joins the list (found in another tab or session), what the list finds or loses goes to the
// keeper. Only real changes travel: node indexes of the current snapshots and `live` are this
// tab's business and do not count as a change.
//
// What the keeper has is known only from what it said: its answer to an update of this tab, or
// its review. An update is in flight until answered; a lost one goes again. When this tab and the
// keeper hold different versions of an entry, the keeper wins: the tab sends its own again only
// once it changes.
import { isEntry } from "../review/subject.js";
import type { ReviewItem, SeenUpdate } from "../review/types.js";
import { type Entry, isChecking, isElement, isLive, portable } from "./list.js";
import type { DiffItem } from "./types.js";

const bare = (item: DiffItem): unknown => {
  const { base: _b, branch: _r, head: _h, repeat, children, ...rest } = item;
  return {
    ...rest,
    // A «values differ» item's rows are what it is; a ×N travels as its count, as before.
    repeat: repeat?.values ? { count: repeat.count, values: repeat.values } : repeat?.count,
    children: children?.map(bare),
  };
};

/** What a change of an entry is judged by. The round each page was seen in is the keeper's, not a change. */
export function stableKey(e: Entry): string {
  const { live: _l, gone: _g, ...rest } = portable(e) as Entry & { live?: boolean };
  const on = "on" in rest ? rest.on?.map(({ seenIn: _s, ...p }) => p) : undefined;
  return JSON.stringify(
    "item" in rest ? { ...rest, item: bare(rest.item), ...(on ? { on } : {}) } : rest,
  );
}

/**
 * The page an element of several pages is on screen on, now — the keeper stamps it
 * with the going round (`SeenUpdate.seenOn`); null — not live, or of one page (its item's round says it all).
 */
const pageOnScreen = (e: Entry): string | null =>
  isElement(e) && e.live && (e.on?.length ?? 0) > 1 ? (e.shown?.page ?? e.page) : null;

/** A page of an item the keeper last saw in an earlier round: its key among the stale ones. */
const stalePage = (uid: string, page: string) => `${uid}\u0000${page}`;

/** An entry's state for the keeper: its stable key, or gone. */
const GONE = "\u0000gone";
/** In flight: the entry is being dropped. */
const DROP = "\u0000drop";
const stateOf = (e: Entry): string => (e.gone ? GONE : stableKey(e));

export class ReviewSync {
  /** uid → the state the keeper has (from its answer or its review). */
  private known = new Map<string, string>();
  /** uid → the state (or DROP) on its way to the keeper: not sent again meanwhile. */
  private flying = new Map<string, string>();
  /** The uids this tab's list has had since the last reset: only these can be dropped. */
  private listed = new Set<string>();
  /**
   * The uids the keeper last saw in an earlier round than the review's going one. On
   * screen (live) here, such an entry goes once as it is: so the keeper knows this round has seen it.
   */
  private stale = new Set<string>();
  /**
   * Entries the list joined into another (one change in the code), not yet taken by
   * the keeper — sent with every update until it answers; `moving` — those on their way now.
   */
  private moves = new Map<string, string>();
  private moving = new Set<string>();

  /** The list was cleared (another app, the login mode): that is no removal — forget, drop nothing. */
  reset() {
    this.known.clear();
    this.flying.clear();
    this.listed.clear();
    this.stale.clear();
  }

  /**
   * The keeper's review arrived: its entries, the uids with a record (kept, never dropped) and
   * the uids it no longer has although it had them (removed in another tab). `mine` — this tab's
   * list: an entry it holds in another version keeps the state this tab last sent. `round` — the
   * review's going round: an entry last seen in an earlier one is sent again once it is on screen.
   */
  fromReview(
    items: ReviewItem[],
    mine: readonly Entry[] = [],
    round = 0,
  ): { entries: Entry[]; keep: Set<string>; removed: Set<string> } {
    const all = items.flatMap((i) => (isEntry(i.subject) ? [i.subject] : []));
    const now = new Set(all.map((e) => e.uid));
    const removed = new Set([...this.known.keys()].filter((u) => !now.has(u)));
    for (const u of removed) {
      this.known.delete(u);
      this.listed.delete(u);
    }
    const own = new Map(mine.map((e) => [e.uid, stateOf(e)]));
    // This tab's list had it and has let it go; the keeper just has not heard yet. Its answer to the update
    // that told it of the entry is no news of an entry found elsewhere: it brings nothing back, the drop goes next.
    // What somebody wrote about (a thread) is the review's whatever this tab saw — and so is what a change somebody wrote
    // about was seen by: the words stand on the change.
    const said = new Set(items.filter((i) => i.thread.length).map((i) => i.id));
    const written = new Set(
      items.filter((i) => said.has(i.id) || i.edits?.some((e) => said.has(e))).map((i) => i.id),
    );
    const entries = all.filter(
      (e) => !this.listed.has(e.uid) || own.has(e.uid) || written.has(e.uid),
    );
    this.stale.clear();
    for (const i of items) {
      if (!isEntry(i.subject)) continue;
      if (i.seenIn < round && i.gone === undefined) this.stale.add(i.id);
      // Each page of an element of several pages is seen on its own.
      const on = "on" in i.subject && i.gone === undefined ? (i.subject.on ?? []) : [];
      for (const p of on.length > 1 ? on : [])
        if ((p.seenIn ?? i.seenIn) < round) this.stale.add(stalePage(i.id, p.page));
      const theirs = i.gone !== undefined ? GONE : stableKey(i.subject);
      const ours = own.get(i.subject.uid);
      if (ours === undefined || ours === theirs) this.known.set(i.subject.uid, theirs);
    }
    return { entries, keep: written, removed };
  }

  /**
   * What the keeper does not have and is not on its way; null when nothing. Held in flight. `moved` — entries the list
   * joined into another since it was last asked: the keeper joins their items, nothing is dropped.
   */
  take(entries: Entry[], moved: Record<string, string> = {}): SeenUpdate | null {
    for (const [from, into] of Object.entries(moved)) {
      this.moves.set(from, into);
      this.known.delete(from);
      this.listed.delete(from);
    }
    const joins = [...this.moves].filter(([from]) => !this.moving.has(from));
    for (const [from] of joins) this.moving.add(from);
    const upsert: Entry[] = [];
    const gone: string[] = [];
    const seenOn: Record<string, string> = {};
    for (const e of entries) {
      this.listed.add(e.uid);
      // Waiting for its data item: no item yet — the keeper keeps what it had.
      if (isChecking(e)) continue;
      const state = stateOf(e);
      const here = pageOnScreen(e);
      // The keeper has it as it is — unless it last saw it (or the page on screen of its pages) in an
      // earlier round and it is on screen now.
      const news =
        this.known.get(e.uid) !== state ||
        (this.stale.has(e.uid) && isLive(e)) ||
        (here !== null && this.stale.has(stalePage(e.uid, here)));
      // Back on screen while its drop is on the way: told once the drop is answered, in that order.
      if (!news || this.flying.get(e.uid) === state || this.flying.get(e.uid) === DROP) continue;
      this.flying.set(e.uid, state);
      if (e.gone) gone.push(e.uid);
      else {
        upsert.push(e);
        if (here !== null) seenOn[e.uid] = here;
      }
    }
    const have = new Set(entries.map((e) => e.uid));
    // An update of it still on its way goes first, or the keeper could take the drop before it and keep the
    // entry; the next run asks again once it is answered.
    const drop = [...this.listed].filter(
      (u) => !have.has(u) && this.known.has(u) && !this.flying.has(u),
    );
    for (const u of drop) this.flying.set(u, DROP);
    // Never reached the keeper (a lost update): nothing to let go, and what comes of it later is someone else's finding.
    for (const u of this.listed)
      if (!have.has(u) && !this.known.has(u) && !this.flying.has(u)) this.listed.delete(u);
    if (!upsert.length && !gone.length && !drop.length && !joins.length) return null;
    return {
      ...(upsert.length ? { upsert } : {}),
      ...(Object.keys(seenOn).length ? { seenOn } : {}),
      ...(gone.length ? { gone } : {}),
      ...(drop.length ? { drop } : {}),
      ...(joins.length ? { moved: Object.fromEntries(joins) } : {}),
    };
  }

  /** The keeper took an update `take` gave: it has what was sent. */
  sent(update: SeenUpdate) {
    for (const from of Object.keys(update.moved ?? {})) {
      this.moves.delete(from);
      this.moving.delete(from);
    }
    for (const [uid, page] of Object.entries(update.seenOn ?? {}))
      this.stale.delete(stalePage(uid, page));
    for (const [uid, state] of sentStates(update)) {
      if (this.flying.get(uid) === state) this.flying.delete(uid);
      if (state !== DROP) {
        this.known.set(uid, state);
        this.stale.delete(uid);
      } else {
        this.known.delete(uid);
        this.listed.delete(uid);
      }
    }
  }

  /** An update `take` gave did not reach the keeper: the next `take` gives it again. */
  failed(update: SeenUpdate) {
    for (const from of Object.keys(update.moved ?? {})) this.moving.delete(from);
    for (const [uid, state] of sentStates(update)) {
      if (this.flying.get(uid) === state) this.flying.delete(uid);
    }
  }
}

/** uid → the state an update carries; other subjects are not this sync's. */
function sentStates(u: SeenUpdate): [string, string][] {
  return [
    ...(u.upsert ?? []).flatMap((s): [string, string][] =>
      isEntry(s) ? [[s.uid, stableKey(s)]] : [],
    ),
    ...(u.gone ?? []).map((uid): [string, string] => [uid, GONE]),
    ...(u.drop ?? []).map((uid): [string, string] => [uid, DROP]),
  ];
}
