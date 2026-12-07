// A value that changes on the page by itself — an animation that types its words, a carousel, a timer — is no item:
// two versions snapped at different moments of it differ with no edit,
// and every moment was an item of its own («Made for founders → Made for dev», «Made for devel → Made for deve»). The
// evidence is each version's own snapshots: a place (an element and what differs there, `placeKey` of second-look.ts) that
// changed between two snapshots of one version with no step in between changes by itself. Content drawn late after a step
// changes once — so a place counts only once it changed by itself twice, and in both versions: then what differs there
// between the versions is noise, said as such under the list (`PageNoise.kind: "itself"`), not an item to accept. The cost:
// an edit of such a value itself is no item either — the block under the list shows it.
// A leaf of the session: no DOM, no timers.
import type { Side } from "../types.js";
import { diffSnapshots } from "./diff.js";
import type { Snapshot } from "./protocol.js";
import { settled } from "./screen.js";
import { noiseRow, type PageNoise, placeKey, placesOf } from "./second-look.js";
import type { DiffItem } from "./types.js";

/** A place changes by itself once it did so this many times in a version. */
const TIMES = 2;
/** Pages remembered. */
const PAGES_KEPT = 50;
/** Places remembered on a page (positional ids of a long feed): past it, the page starts over. */
const PLACES_KEPT = 500;
/** Values kept of a place: the block shows two. */
const VALUES_KEPT = 4;

/** What a version showed by itself at a place: how many times it changed with no step, and some of the values it took. */
interface Seen {
  times: number;
  values: string[];
}

type Places = Record<Side, Map<string, Seen>>;

export class SelfChange {
  /** Each version's last snapshot, and whether a step came after it. */
  private last: Record<Side, Snapshot | null> = { base: null, branch: null };
  private stepped: Record<Side, boolean> = { base: false, branch: false };
  /** By page: the places each version changed by itself. */
  private pages = new Map<string, Places>();
  /**
   * By page: what the block said of each item. The versions' moments meet now and then — the item is gone from the diff
   * for a snapshot and back the next: the block keeps its row and does not blink.
   */
  private said = new Map<string, Map<string, PageNoise>>();
  /** Pages the versions have differed on: until then a version's own change explains nothing and is not read. */
  private differed = new Set<string>();

  /** The person or a run did a step: what changes up to each version's next snapshot is the step's. */
  step() {
    this.stepped = { base: true, branch: true };
  }

  /** A new document in `side`: its first snapshot is compared with nothing. */
  hello(side: Side) {
    this.last[side] = null;
  }

  /**
   * A snapshot of `side`. `differ` — the versions differ on screen now: until they have on this page, the version's own
   * change explains nothing and is not read (a ticking page both versions draw alike pays no second diff). True — a place
   * of its page is known to change by itself now.
   */
  saw(side: Side, snap: Snapshot, differ: boolean): boolean {
    const prev = this.last[side];
    const stepped = this.stepped[side];
    this.last[side] = snap;
    this.stepped[side] = false;
    if (differ) this.differed.add(snap.path);
    if (!this.differed.has(snap.path) || !prev || stepped || prev.seq === snap.seq) return false;
    if (prev.path !== snap.path) return false;
    if (!settled(prev) || !settled(snap)) return false;
    const diff = diffSnapshots(prev, snap);
    if (diff.state !== "normal" || !diff.items.length) return false;
    const places = this.page(snap.path)[side];
    if (places.size > PLACES_KEPT) places.clear();
    let learned = false;
    for (const it of diff.items)
      for (const at of placesOf(it) ?? []) {
        if (at.before === undefined && at.after === undefined) continue;
        const key = placeKey(it.id, at.place);
        const seen = places.get(key) ?? { times: 0, values: [] };
        for (const v of [at.before, at.after])
          if (v !== undefined && seen.values.length < VALUES_KEPT && !seen.values.includes(v))
            seen.values.push(v);
        seen.times += 1;
        places.set(key, seen);
        if (seen.times === TIMES) learned = true;
      }
    return learned;
  }

  /** Every place the item says differ changes by itself in both versions. */
  covers(path: string, it: DiffItem): boolean {
    const p = this.pages.get(path);
    return !!p && coversIn(p, it);
  }

  /** The items of the page that change by themselves, as the block under the list says them — and what it said before. */
  noisy(path: string, items: readonly DiffItem[]): PageNoise[] {
    const p = this.pages.get(path);
    if (!p) return [];
    const now = items.flatMap((it): PageNoise[] => {
      if (!coversIn(p, it)) return [];
      const shown = placesOf(it)?.find(({ change }) => change);
      const key = placeKey(it.id, shown?.place ?? "");
      const other = (side: Side, value: string) =>
        p[side].get(key)?.values.find((v) => v !== value) ?? "";
      const row = noiseRow(it, shown, { again: "" });
      return [
        {
          ...row,
          again: other("base", row.first),
          branchAgain: other("branch", row.branch),
          kind: "itself",
        },
      ];
    });
    const said = this.said.get(path) ?? new Map<string, PageNoise>();
    for (const n of now) said.set(n.id, n);
    this.said.set(path, said);
    // A row not on screen this moment frames nothing: its nodes were another snapshot's.
    const here = new Set(now.map((n) => n.id));
    return [...said.values()].map((n) => (here.has(n.id) ? n : { ...n, nodes: {} }));
  }

  private page(path: string): Places {
    let p = this.pages.get(path);
    if (!p) {
      p = { base: new Map(), branch: new Map() };
      this.pages.set(path, p);
      for (const old of this.pages.keys()) {
        if (this.pages.size <= PAGES_KEPT) break;
        this.pages.delete(old);
        this.said.delete(old);
        this.differed.delete(old);
      }
    }
    return p;
  }
}

function coversIn(p: Places, it: DiffItem): boolean {
  const places = placesOf(it);
  if (!places?.length) return false;
  return places.every(({ place }) => {
    const key = placeKey(it.id, place);
    return (p.base.get(key)?.times ?? 0) >= TIMES && (p.branch.get(key)?.times ?? 0) >= TIMES;
  });
}
