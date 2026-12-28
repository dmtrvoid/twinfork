// The screen: what both versions show right now — their current snapshots, the diff between
// them and everything derived from it. Node indexes mean something only for one snapshot of
// one version; this module is the only place that carries an element from one version to the
// other, and only through the diff of exactly the snapshots on hand. Callers ask questions
// («the same control there?», «where is this step's target here?») and never see seqs or maps.
import { HOME_LOOKS_MAX } from "../text/rules.js";
import { otherSide as other, SIDES, type Side } from "../types.js";
import {
  type Anchor,
  AnchorIndex,
  pairsHere,
  sameControl,
  type ToldPair,
  toldTwin,
} from "./anchor.js";
import { Announced } from "./announced.js";
import { lookOf } from "./compared.js";
import { diffSnapshots, emptyDiff, HOME_PATH, summarize } from "./diff.js";
import { boxOf } from "./edit-part.js";
import type { Command } from "./engine.js";
import type { Reach } from "./hover-repeats.js";
import { nodeLabel } from "./labels.js";
import { type LensShift, lensShiftOf } from "./lens-shift.js";
import { loneSide, type ScreenSaid } from "./lone.js";
import type { OwnCode } from "./own-code.js";
import {
  type AgentMessage,
  onlyKind,
  type Rect,
  type ScrollAnchor,
  type SnapNode,
  type Snapshot,
} from "./protocol.js";
import type { PageNoise } from "./second-look.js";
import { ShownHere, saysOf } from "./shown.js";
import { type TrailStep, targetOf } from "./steps.js";
import type { DiffItem, PageDiff } from "./types.js";

/** A snapshot of the page as it is: not a version still drawing, waiting for data or signing in. */
export const settled = (s: Snapshot) =>
  !s.loading && !s.unanswered && !s.ahead && s.login !== "trying";

const hasBox = (r: Rect) => r.w > 0 && r.h > 0;

const addresses = (base: Snapshot, branch: Snapshot) => `${base.path}\n${branch.path}`;

/** Two windows of one size, to the CSS pixel the browser rounds a scaled frame to. */
const sameSize = (a: { w: number; h: number }, b: { w: number; h: number }) =>
  Math.abs(a.w - b.w) <= 1 && Math.abs(a.h - b.h) <= 1;

/** The diff with only these of its items, its groups and counts following them. */
export function withItems(diff: PageDiff, items: DiffItem[]): PageDiff {
  const ids = new Set(items.map((i) => i.id));
  const groups = diff.groups
    .map((g) => ({ ...g, items: g.items.filter((id) => ids.has(id)) }))
    .filter((g) => g.items.length);
  return { ...diff, items, counts: summarize(items), groups };
}

/**
 * How far the node `k` had its content scrolled when the snapshot was taken: what a child's place in the content
 * (`SnapNode.place`) has over where it stood in the box. No child to tell by — not scrolled.
 */
function scrolledBy(nodes: readonly SnapNode[], k: number): { x: number; y: number } {
  const box = nodes[k]?.rect;
  const child = nodes.find((n) => n.parent === k && n.place);
  if (!box || !child?.place) return { x: 0, y: 0 };
  const { place, rect } = child;
  // A place is said in whole px, a box is not: less than a px is the rounding.
  const past = (d: number) => (Math.abs(d) < 1 ? 0 : d);
  return { x: past(place.x - (rect.x - box.x)), y: past(place.y - (rect.y - box.y)) };
}

export class Screen {
  private snaps: Record<Side, Snapshot | null> = { base: null, branch: null };
  private index: Record<Side, AnchorIndex | null> = { base: null, branch: null };
  /** Matched node of the other version, by side of the node. */
  private toOther: Record<Side, Map<number, number>> = { base: new Map(), branch: new Map() };
  diff: PageDiff = emptyDiff();
  private compares = 0;
  /** The comparison whose cursor maps the agents already have (`revision`). */
  private sentMaps: number | null = null;
  /**
   * Each version's home page as seen in this app: the reference a page that base draws as its home
   * is told by (`HomeLooks`). The snapshots that come anyway — no capture of its own.
   */
  private home: Record<Side, Set<string>> = { base: new Set(), branch: new Set() };
  /** What each version has shown on this page of its document (`Fading`). */
  private shown: Record<Side, ShownHere> = { base: new ShownHere(), branch: new ShownHere() };
  /** What each version's document has said to a screen reader (`SnapNode.announces`). */
  private announced = new Announced();
  /** The addresses the versions stand on and will not leave for one (`compareApart`). */
  private apart: string | null = null;
  /** …and are left on, uncompared (`leaveApart`). */
  private left: string | null = null;
  /** The agent's word for the screen the versions stand on; `changed` — base's home drawn there is that page (`HomeLooks`). */
  private said: ScreenSaid | undefined;
  /** The version's newest snapshot that is no hover's (`Snapshot.hovered`). */
  private kept: Record<Side, Snapshot | null> = { base: null, branch: null };
  /** Both versions were brought to the state a hover shows, and had their moment (`HoverRepeats`). */
  private repeated = true;
  private silent = false;
  /** The version's newest snapshot showed something its page had not shown before. */
  private brought: Record<Side, boolean> = { base: false, branch: false };
  /** The diff before what base says differently on another open leaves it. */
  private wholeDiff: PageDiff = emptyDiff();
  /** What left it, as base's other open said (`SecondLook`). */
  private noise: PageNoise[] = [];
  private noiseOf: ((base: Snapshot, items: readonly DiffItem[]) => PageNoise[]) | null = null;

  /** Who says what of a diff base says differently on another open. */
  hearNoise(of: (base: Snapshot, items: readonly DiffItem[]) => PageNoise[]) {
    this.noiseOf = of;
  }

  /**
   * What is known of the page's noise changed, the snapshots did not. True — the diff did. Compared with the same
   * words the fingerprint of the items is what tells: nothing else moves between two calls.
   */
  renoise(): boolean {
    const said = () => this.noise.map((n) => `${n.id}␟${n.again}`).join("␞");
    const was = said();
    this.withoutNoise();
    return said() !== was;
  }

  private withoutNoise() {
    const { base, branch } = this.snaps;
    const whole = this.wholeDiff;
    const compared = !!base && !!branch && base.path === branch.path && whole.state === "normal";
    this.noise = compared && this.noiseOf ? this.noiseOf(base, whole.items) : [];
    const gone = new Set(this.noise.map((n) => n.id));
    this.diff = gone.size
      ? withItems(
          whole,
          whole.items.filter((i) => !gone.has(i.id)),
        )
      : whole;
  }

  /**
   * Which comparison `diff` is of. The same snapshots can give another diff (`compareHovers`, `compareApart`), so what is
   * worked out of the diff is told by this, not by their seqs.
   */
  get revision(): number {
    return this.compares;
  }

  /** The diff before what base says differently on another open leaves it. */
  get whole(): PageDiff {
    return this.wholeDiff;
  }

  /** What left it. */
  get noisy(): PageNoise[] {
    return this.noise;
  }

  /** The diff leaves out what only a hover shows (`quiet`). */
  get quieted(): boolean {
    return this.silent;
  }

  /** A version's new snapshot, or null for a new document that has not settled yet. */
  set(side: Side, snapshot: Snapshot | null) {
    this.snaps[side] = snapshot;
    this.brought[side] = this.shown[side].see(snapshot);
    this.announced.hear(side, snapshot);
    if (!snapshot?.hovered) this.kept[side] = snapshot;
    if (snapshot?.path === HOME_PATH && settled(snapshot)) {
      const looks = this.home[side];
      looks.add(lookOf(snapshot));
      // The home's states of a long session: the oldest go first — but the first look stays: it is the home
      // as it opens, and the one an app's fallback route draws at an address it has no page for.
      const first = looks.values().next().value;
      for (const old of looks) {
        if (looks.size <= HOME_LOOKS_MAX) break;
        if (old !== first) looks.delete(old);
      }
    }
    this.index[side] = null;
    this.compare();
  }

  /**
   * The elements the branch's own code draws in each version's snapshot (`own-code.ts`), as the session last found them:
   * their small own shifts are items. A set of another snapshot is not read (`diffSnapshots`).
   */
  private own: OwnCode | undefined;
  private ownKey = "";

  /** The changed file whose component draws the branch's node `i`; undefined — none does, or it is not known of this snapshot. */
  drawnBy(i: number): string | undefined {
    const own = this.own?.branch;
    return own && own.seq === this.snaps.branch?.seq ? own.nodes.get(i) : undefined;
  }

  /**
   * The branch's own code's elements, said again under `key` (what they are made of); built only when the key is new.
   * true — they changed, and so did the diff.
   */
  setOwnCode(key: string, build: () => OwnCode | undefined): boolean {
    if (key === this.ownKey) return false;
    this.own = build();
    this.ownKey = key;
    this.compare();
    return true;
  }

  /** Laid out in windows of two sizes: the frames were resized, and one of the versions is not taken again yet. */
  get resizing(): boolean {
    const { base, branch } = this.snaps;
    return !!base?.viewport && !!branch?.viewport && !sameSize(base.viewport, branch.viewport);
  }

  private compare() {
    const { base, branch } = this.snaps;
    // What the window's size moves is no change of the branch. The diff stays as it was until both versions are taken at one
    // size (the agent takes the page again on a resize).
    if (this.resizing) return;
    this.compares++;
    if (base && branch && base.path === branch.path) this.apart = null;
    this.silent = false;
    // Versions on different pages are not compared (yet): no diff, no pairs.
    this.wholeDiff =
      base && branch && this.left === addresses(base, branch)
        ? { ...emptyDiff(base, branch), state: "normal" }
        : base && branch && (base.path === branch.path || this.apart === addresses(base, branch))
          ? this.unheard(
              this.undrawn(
                this.quiet(diffSnapshots(base, branch, this.homes, this.own), base, branch),
              ),
              { base: base.nodes, branch: branch.nodes },
            )
          : emptyDiff();
    this.withoutNoise();
    this.toOther = {
      base: new Map(this.diff.pairs),
      branch: new Map(this.diff.pairs.map(([b, r]) => [r, b])),
    };
  }

  /** The versions whose page is still being drawn (`Catchup.undrawn`): what they lack is not compared yet. */
  private drawing: ReadonlySet<Side> = new Set();

  /**
   * The versions whose page the session knows is not drawn yet. An element such a version lacks, or shows hidden, is not
   * «removed» — it is not drawn. The catchup holds the list only so long (`CATCHUP_MAX_MS`), a page slow to draw outlasts
   * it, and what the list took then was a «removed in branch» that went by itself when the version drew. The wait for these
   * is longer, and bounded as well (`Catchup.undrawn`): a page that never says it is drawn is compared in the end.
   * True — the diff changed by it.
   */
  drawingNow(sides: readonly Side[]): boolean {
    if (sides.length === this.drawing.size && sides.every((x) => this.drawing.has(x))) return false;
    this.drawing = new Set(sides);
    this.compare();
    return true;
  }

  /**
   * (see `drawingNow`) Items whose element a version lacks or shows hidden are left out of the diff while it is drawing.
   */
  private undrawn(diff: PageDiff): PageDiff {
    if (diff.state !== "normal" || !this.drawing.size) return diff;
    const shows = (i: DiffItem) =>
      i.kind === "added" ||
      i.kind === "removed" ||
      i.changes.some((c) => c.field === "visible") ||
      !!i.children?.some(shows);
    return diff.items.some(shows)
      ? withItems(
          diff,
          diff.items.filter((i) => !shows(i)),
        )
      : diff;
  }

  /** Without what both versions have said to a screen reader, each at its own moment (announced.ts). */
  private unheard(diff: PageDiff, nodes: Record<Side, readonly SnapNode[]>): PageDiff {
    const left = diff.items.filter((i) => !this.announced.saidByBoth(i, nodes));
    return left.length < diff.items.length ? withItems(diff, left) : diff;
  }

  /**
   * A version shows what a hover or a focus drew and the other was not brought there (`repeated`): what
   * only that state shows is no item. What differs without it is one still: the versions as they were before say which.
   */
  private quiet(diff: PageDiff, base: Snapshot, branch: Snapshot): PageDiff {
    this.silent =
      !this.repeated && (base.hovered || branch.hovered) === true && diff.state === "normal";
    if (!this.silent) return diff;
    const { base: was, branch: wasThere } = this.kept;
    const without = was && wasThere ? diffSnapshots(was, wasThere, this.homes, this.own).items : [];
    const known = new Set(without.map((i) => i.id));
    return withItems(
      diff,
      diff.items.filter((i) => known.has(i.id)),
    );
  }

  /** Whether what a hover shows is compared now. True — the diff changed by it. */
  compareHovers(repeated: boolean): boolean {
    if (repeated === this.repeated) return false;
    this.repeated = repeated;
    if (!this.snaps.base?.hovered && !this.snaps.branch?.hovered) return false;
    this.compare();
    return true;
  }

  /** The version's newest snapshot shows what a hover or a focus drew. */
  hovered(side: Side): boolean {
    return this.snaps[side]?.hovered === true;
  }

  /** The version's newest snapshot showed something its page had not shown before. */
  movedOn(side: Side): boolean {
    return this.brought[side];
  }

  /** What the agent says of the screen the versions stand on; undefined — nothing. */
  hear(said: ScreenSaid | undefined) {
    if (said === this.said) return;
    this.said = said;
    this.compare();
  }

  /** What a page that draws the home in place of its own is told by; undefined — none does here. */
  private get homes() {
    return this.said === "changed" ? undefined : this.home;
  }

  /** The versions cannot stand on one address (`Apart`): as long as they stand on these, what each shows is compared. */
  compareApart() {
    const { base, branch } = this.snaps;
    this.apart = base && branch ? addresses(base, branch) : null;
    this.compare();
  }

  /** The versions are left on their two addresses, and nothing of the two pages is compared: that they differ is all there is to say. */
  leaveApart() {
    this.compareApart();
    this.left = this.apart;
    this.compare();
  }

  /** They stand on two addresses for good: what each shows is compared (`compareApart`), or left as it is (`leaveApart`). */
  get standApart(): boolean {
    const { base, branch } = this.snaps;
    return !!base && !!branch && this.apart === addresses(base, branch);
  }

  /** The version whose page the other one has not, wherever that one stands now. */
  get lone(): Side | null {
    const { base, branch } = this.snaps;
    return base && branch
      ? loneSide(diffSnapshots(base, branch, this.homes, this.own), false, this.said)
      : null;
  }

  /** Something walks them anew (`Apart.forget`): the addresses given up on are to be waited out again. */
  forgetApart() {
    this.apart = null;
    this.left = null;
  }

  get(side: Side): Snapshot | null {
    return this.snaps[side];
  }

  /** Another app (or the same one anew): nothing of the old one is carried, its home included. */
  clear() {
    this.forgetApart();
    for (const side of SIDES) {
      this.home[side].clear();
      this.set(side, null);
    }
  }

  /** The documents and pages on screen: changes when a version opens another. */
  get opened(): string {
    return `${this.shown.base.opened}.${this.shown.branch.opened}`;
  }

  /** What node `i` of `side`'s current snapshot says; null — no such node. */
  says(side: Side, i: number): string | null {
    const n = this.snaps[side]?.nodes[i];
    return n ? saysOf(n) : null;
  }

  /** `side` has shown an element that says this, on this page of its document. */
  hasShown(side: Side, says: string): boolean {
    return this.shown[side].has(says);
  }

  /** Both versions are on one page and the diff is of their current snapshots. */
  get compared(): boolean {
    const { seq } = this.diff;
    return seq.base === this.snaps.base?.seq && seq.branch === this.snaps.branch?.seq;
  }

  /** The anchor lookup of a version's current snapshot, built once per snapshot. */
  anchors(side: Side): AnchorIndex | null {
    const s = this.snaps[side];
    if (!s) return null;
    this.index[side] ??= new AnchorIndex(s.nodes);
    return this.index[side];
  }

  /** Both versions' anchor lookups, or null while a version has no snapshot. */
  anchorsOfBoth(): Record<Side, AnchorIndex> | null {
    const base = this.anchors("base");
    const branch = this.anchors("branch");
    return base && branch ? { base, branch } : null;
  }

  /** Node `i` of `side`'s snapshot `seq` (as the agent named it), if that snapshot is current. */
  private current(side: Side, seq: number): boolean {
    return this.compared && this.snaps[side]?.seq === seq;
  }

  /** The other version's node matched with node `i` of `side`'s snapshot `seq`. */
  pairOf(side: Side, seq: number, i: number): number | null {
    return this.current(side, seq) ? (this.toOther[side].get(i) ?? null) : null;
  }

  /** The other version's snapshot seq, for messages addressed to its nodes. */
  seqOf(side: Side): number | null {
    return this.snaps[side]?.seq ?? null;
  }

  /** Node `i` exists only in `side` (unmatched), by the diff of the current snapshots — and the branch's telling pairs it with none. */
  onlyHere(side: Side, seq: number, i: number): boolean {
    return this.current(side, seq) && !this.toOther[side].has(i) && this.twinOf(side, i) === null;
  }

  private told: readonly ToldPair[] = [];
  /** `told` on the two pages on hand, and which pages those are. */
  private twins: { of: readonly unknown[]; from: Record<Side, Map<number, number>> } | null = null;

  /** Which element of base is which of the branch, by the word of who told the branch. */
  tellPairs(told: readonly ToldPair[]) {
    this.told = told;
    this.twins = null;
  }

  /** The other version's node the telling pairs node `i` of `side` with (`toldTwin`); null — it does not say. */
  twinOf(side: Side, i: number): number | null {
    if (!this.told.length) return null;
    const [base, branch] = [this.anchors("base"), this.anchors("branch")];
    if (!base || !branch) return null;
    if (this.twins?.of[0] !== base || this.twins.of[1] !== branch) {
      const there = pairsHere(this.told, base, branch);
      const back = new Map([...there].map(([a, b]) => [b, a]));
      this.twins = { of: [base, branch], from: { base: there, branch: back } };
    }
    const [here, there] = side === "base" ? [base, branch] : [branch, base];
    return toldTwin(here, there, this.twins.from[side], i);
  }

  /**
   * The node `look` names in `side`. The words are the branch's first: base's element is the one the telling pairs with it, whatever
   * else has those words there; one paired with another element is not it.
   */
  nodeNamed(side: Side, look: Anchor): number | null {
    const own = this.anchors(side)?.resolve(look)?.i ?? null;
    if (!this.told.length) return own;
    const o = other(side);
    const there = this.anchors(o)?.resolve(look)?.i ?? null;
    const twin = there === null ? null : this.twinOf(o, there);
    if (side === "branch") return own ?? twin;
    if (there === null) return own;
    if (twin !== null) return twin;
    return own !== null && this.twinOf("base", own) !== null ? null : own;
  }

  /** The other version's node the comparison pairs node `i` of `side` with; null — none. */
  pairedWith(side: Side, i: number): number | null {
    return this.toOther[side].get(i) ?? null;
  }

  /** Node `i` of `side`'s snapshot `seq` as an anchor in the other version: see `sameControl`. */
  sameControl(side: Side, seq: number, i: number): Anchor | "ambiguous" | null {
    const o = other(side);
    const here = this.anchors(side);
    const there = this.anchors(o);
    if (!this.current(side, seq) || !here || !there) return null;
    const twin = this.twinOf(side, i);
    if (twin !== null) return there.targetOf(twin);
    return sameControl(
      { index: here, pairs: this.toOther[side] },
      { index: there, pairs: this.toOther[o] },
      i,
      this.diff.state === "normal",
    );
  }

  /**
   * The target of a recorded step in `side`: its own anchor when it resolves there; else the
   * other version's target carried over as the same control (a button whose text changed
   * still pairs by its key); else the anchor as recorded — the agent waits for it to appear.
   */
  targetIn(side: Side, s: TrailStep): Anchor | null {
    const own = s.targets?.[side] ?? targetOf(s.step);
    if (!own) return null;
    const o = other(side);
    if (this.told.length && !s.targets?.[side]) {
      // Pressed in the other version, the words are that version's; written by an agent, they are the branch's first.
      const pressed = s.targets?.[o];
      const there = pressed ? this.anchors(o)?.resolve(pressed)?.i : undefined;
      const i = pressed
        ? there === undefined
          ? null
          : this.twinOf(o, there)
        : this.nodeNamed(side, own);
      if (i !== null && this.twinOf(side, i) !== null)
        return this.anchors(side)?.targetOf(i) ?? own;
    }
    if (this.anchors(side)?.resolve(own)) return own;
    const theirs = s.targets?.[o] ?? targetOf(s.step);
    const r = theirs ? this.anchors(o)?.resolve(theirs) : null;
    const seq = this.snaps[o]?.seq;
    const same = r && seq !== undefined ? this.sameControl(o, seq, r.i) : null;
    return same && same !== "ambiguous" ? same : own;
  }

  /** Node of `side` for a diff item; for a side without it — its nearest matched neighbour. */
  nodeOf(item: DiffItem, side: Side): { i: number; exact: boolean } | null {
    const own = item[side] ?? item.repeat?.[side][0];
    if (own !== undefined) return { i: own, exact: true };
    const from = other(side);
    const there = item[from];
    if (there === undefined) return null;
    for (let p = there - 1; p >= 0; p--) {
      const q = this.toOther[from].get(p);
      if (q !== undefined) return { i: q, exact: false };
    }
    return null;
  }

  /**
   * Where an element `side` does not have would stand there: its box in the other version, from where the content of node
   * `i` starts (that node's own scroll taken out: the versions may be scrolled apart) — its nearest ancestor both versions
   * draw. Nearer that ancestor's right edge, it keeps its distance from that edge (the ancestor may be wider here). null — `side` has the element, or neither has a box to measure by.
   */
  placeOf(item: DiffItem, side: Side): { i: number; place: Rect } | null {
    if (item[side] !== undefined || item.repeat?.[side].length) return null;
    const from = other(side);
    const there = item[from] ?? item.repeat?.[from][0];
    return there === undefined ? null : this.placeOfNodes([there], side);
  }

  /** The same of several nodes the other version has: the place of the box round them. */
  placeOfNodes(there: readonly number[], side: Side): { i: number; place: Rect } | null {
    const from = other(side);
    const nodes = this.snaps[from]?.nodes;
    const first = nodes?.[there[0] ?? -1];
    const rect = nodes ? boxOf(nodes, there) : null;
    if (!nodes || !first || !rect) return null;
    const own = { parent: first.parent, rect };
    for (let k = own.parent; k >= 0; k = nodes[k]?.parent ?? -1) {
      const i = this.toOther[from].get(k);
      const was = nodes[k]?.rect;
      const now = i === undefined ? undefined : this.snaps[side]?.nodes[i]?.rect;
      if (i === undefined || !was || !now || !hasBox(was) || !hasBox(now)) continue;
      const scrolled = scrolledBy(nodes, k);
      const left = own.rect.x - was.x + scrolled.x;
      const right = was.w - left - own.rect.w;
      const x = right < left ? now.w - right - own.rect.w : left;
      const y = own.rect.y - was.y + scrolled.y;
      return { i, place: { x, y, w: own.rect.w, h: own.rect.h } };
    }
    return null;
  }

  /** Where the nodes `at` of `side` stand in its element `root`: from where the content of `root` starts, its own scroll taken out. */
  placeIn(side: Side, root: number, at: readonly number[]): { i: number; place: Rect } | null {
    const nodes = this.snaps[side]?.nodes;
    const box = nodes?.[root]?.rect;
    const rect = nodes ? boxOf(nodes, at) : null;
    if (!nodes || !box || !rect) return null;
    const s = scrolledBy(nodes, root);
    return { i: root, place: { ...rect, x: rect.x - box.x + s.x, y: rect.y - box.y + s.y } };
  }

  /** The same place from the corner of the node's own box. */
  placeOnBox(side: Side, at: { i: number; place: Rect }): Rect | null {
    const box = this.snaps[side]?.nodes[at.i]?.rect;
    const r = this.standsAt(side, at);
    return box && r ? { ...r, x: r.x - box.x, y: r.y - box.y } : null;
  }

  /** A place in node `i` of `side` as its snapshot has it on screen. */
  standsAt(side: Side, at: { i: number; place: Rect }): Rect | null {
    const nodes = this.snaps[side]?.nodes;
    const box = nodes?.[at.i]?.rect;
    if (!nodes || !box) return null;
    const s = scrolledBy(nodes, at.i);
    return { ...at.place, x: box.x + at.place.x - s.x, y: box.y + at.place.y - s.y };
  }

  /** The neighbours an added or removed element moved, for its lens (lens-shift.ts). */
  shiftOf(item: DiffItem): LensShift | null {
    if (item.kind !== "added" && item.kind !== "removed") return null;
    const from: Side = item.kind === "added" ? "branch" : "base";
    const to = other(from);
    const i = item[from];
    const at = this.placeOf(item, to);
    const base = this.snaps.base?.nodes;
    const branch = this.snaps.branch?.nodes;
    if (i === undefined || !at || !base || !branch) return null;
    const nodes = { base, branch };
    const box = nodes[to][at.i]?.rect;
    if (!box) return null;
    // The place as that snapshot has it on screen, next to its neighbours' boxes.
    const scrolled = scrolledBy(nodes[to], at.i);
    const x = box.x + at.place.x - scrolled.x;
    const y = box.y + at.place.y - scrolled.y;
    return lensShiftOf(from, i, nodes, this.toOther[from], { ...at.place, x, y });
  }

  /**
   * `side` scrolled: the other version scrolls so the same element sits at the same height
   * (by the ratio when the element does not cross over).
   */
  scrollTo(side: Side, seq: number, anchor: ScrollAnchor): Command | null {
    const to = other(side);
    const there = this.seqOf(to);
    if (there === null) return null;
    const i = anchor.i === null ? null : this.pairOf(side, seq, anchor.i);
    return { side: to, msg: { type: "scrollTo", seq: there, anchor: { ...anchor, i } } };
  }

  /** The other version's node of the nearest ancestor of node `i` of `side` that has a pair. */
  private nearestPair(side: Side, i: number): number | null {
    const nodes = this.snaps[side]?.nodes;
    for (let k = nodes?.[i]?.parent ?? -1; k >= 0; k = nodes?.[k]?.parent ?? -1) {
      const p = this.toOther[side].get(k);
      if (p !== undefined) return p;
    }
    return null;
  }

  /**
   * The real cursor in `side`, as the ghost in the other version: on the paired element at
   * the same share of its box, or hidden with a label when the element exists only here. `still` — mirroring is off,
   * the other page hears nothing of it.
   */
  ghostFor(
    side: Side,
    m: Extract<AgentMessage, { type: "cursor" }>,
    still = false,
  ): { command: Command; reach: Reach } {
    const to = other(side);
    const there = this.snaps[to];
    const resting = m.resting ? { resting: m.resting } : {};
    const alone = (msg: Command["msg"]) => ({
      command: { side: to, msg },
      reach: "alone" as const,
    });
    if (!there || m.i === null || !this.current(side, m.seq))
      return alone({ type: "ghost-off", ...resting });
    const reach: Reach = still ? "alone" : "repeated";
    const ghost = {
      type: "ghost" as const,
      seq: there.seq,
      at: m.at,
      lead: side,
      down: m.down,
      ...(still ? { still } : {}),
      ...resting,
    };
    if (m.level === "absent") {
      const node = this.snaps[side]?.nodes[m.i];
      const kind = onlyKind(side);
      const label = node ? nodeLabel(node) : null;
      const hover = this.nearestPair(side, m.i);
      return {
        command: {
          side: to,
          msg: {
            ...ghost,
            i: null,
            level: "absent",
            label,
            kind,
            ...(hover === null ? {} : { hover }),
          },
        },
        // No pair anywhere above it: nothing there to hear the pointer.
        reach: hover === null ? "alone" : reach,
      };
    }
    const p = this.pairOf(side, m.seq, m.i);
    if (p === null) return alone({ type: "ghost-off", release: true, ...resting });
    return {
      command: { side: to, msg: { ...ghost, i: p, level: m.level, label: null, kind: null } },
      reach,
    };
  }

  /**
   * Focus and the caret of `side`'s element, in the paired one of the other version; `command` null — it has none there.
   * What `reach` says: the other page was told of it (`still` — mirroring is off, it hears nothing).
   */
  caretFor(
    side: Side,
    m: Extract<AgentMessage, { type: "caret" }>,
    still = false,
  ): { command: Command | null; reach: Reach } {
    const to = other(side);
    const p = m.i === null ? null : this.pairOf(side, m.seq, m.i);
    const seq = this.seqOf(to);
    if (p === null || seq === null) return { command: null, reach: "alone" };
    return {
      command: {
        side: to,
        msg: { type: "caret", seq, i: p, start: m.start, end: m.end, ...(still ? { still } : {}) },
      },
      reach: still ? "alone" : "repeated",
    };
  }

  /**
   * Each version's cursor map — nodes with a pair, roots of blocks only it has — once per
   * comparison; `again` sends them even if already sent (split view just turned on).
   */
  cursorMaps(again = false): Command[] {
    if (!this.compared) return [];
    if (!again && this.sentMaps === this.compares) return [];
    this.sentMaps = this.compares;
    return SIDES.flatMap((side): Command[] => {
      const seq = this.seqOf(side);
      if (seq === null) return [];
      const kind = onlyKind(side);
      const only = this.diff.items
        .filter((it) => it.kind === kind)
        .flatMap((it) => it.repeat?.[side] ?? (it[side] === undefined ? [] : [it[side] as number]));
      const paired = [...this.toOther[side].keys()];
      return [{ side, msg: { type: "cursor-map", seq, paired, only } }];
    });
  }

  /** A dialog open in either version: it names the state the versions are in. */
  dialog(): SnapNode | null {
    for (const side of SIDES) {
      const d = this.snaps[side]?.nodes.find((n) => n.role === "dialog" && n.visible);
      if (d) return d;
    }
    return null;
  }
}
