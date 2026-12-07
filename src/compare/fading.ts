// An item the diff of its own state no longer has. Either the later snapshots refute it, and it was
// never a difference: one version was only behind the other (content drawn late, a toast that came and went in both). Or
// the difference was real and ended by itself: the element has gone from both and neither version ever showed what the
// other did (a toast with another text). The first goes, the second stays. No time is measured: what a version has shown
// is enough, however long it took. A toast only one version shows stays too, step or no step; what goes is
// what a hover or a focus drew there (`Snapshot.hovered`), with the pointer, and what the version was only passing on its
// way to what it shows now.
import { otherSide, SIDES, type Side } from "../types.js";
import type { AnchorIndex } from "./anchor.js";
import type { ElementEntry, Entry } from "./list.js";
import { asleep, isElement } from "./one-change.js";
import { onlySide } from "./protocol.js";
import type { Screen } from "./screen.js";

/** What the list knows of an element entry from the snapshots that showed it. */
interface Trace {
  /** The documents and pages that showed it (`Screen.opened`): another one says nothing of it. */
  opened: string;
  /**
   * The entry as both versions last showed it, else as one did: the versions leave one by one, and the moment one has
   * left says «removed» about a text that changed.
   */
  form: ElementEntry;
  /** What its element said in each version (`Screen.says`). */
  says: Partial<Record<Side, string>>;
  /** Only one version has it, and every snapshot of that version that showed it was a hover's. */
  hovered: boolean;
  /**
   * Only one version has it, and the snapshot it went with showed something new: the version moved on. Read once, when
   * it went: what the version shows later says nothing of that.
   */
  movedOn?: boolean;
}

export class Fading {
  private traces = new Map<string, Trace>();

  constructor(private readonly screen: Screen) {}

  clear() {
    this.traces.clear();
  }

  /** An entry of the state on screen the diff no longer has: as it stays when it ended by itself; null — it goes. */
  stays(e: ElementEntry, both: Record<Side, AnchorIndex>): ElementEntry | null {
    const t = this.traces.get(e.uid);
    if (t?.opened !== this.screen.opened) return null;
    const only = onlySide(t.form.kind);
    if (only && t.hovered) return null;
    // What only a hover shows is not compared now (`Screen.quiet`): the diff not having it says nothing of it.
    if (this.screen.quieted) return asleep(t.form);
    if (this.refuted(t, both)) return null;
    if (only) {
      // On a page nobody acted on: its «Loading…» on the way to what the other version shows, not a toast that came and went.
      t.movedOn ??= this.screen.movedOn(only);
      if (e.state === null && t.movedOn) return null;
    }
    return asleep(t.form);
  }

  /**
   * Its element is here after all, or the other version showed it too. An element still on its side with no item for it
   * is alike in both now.
   */
  private refuted(t: Trace, both: Record<Side, AnchorIndex>): boolean {
    return SIDES.some((side) => {
      const anchor = t.form.anchor[side];
      if (anchor && both[side].resolve(anchor)) return true;
      const says = t.says[side];
      return says !== undefined && this.screen.hasShown(otherSide(side), says);
    });
  }

  /** The list after a look: what is on screen now is what the next look judges. */
  note(entries: readonly Entry[]) {
    const next = new Map<string, Trace>();
    for (const e of entries) {
      if (!isElement(e)) continue;
      const had = this.traces.get(e.uid);
      if (e.live) next.set(e.uid, this.trace(e, had));
      else if (had) next.set(e.uid, had);
    }
    this.traces = next;
  }

  private trace(e: ElementEntry, had: Trace | undefined): Trace {
    const opened = this.screen.opened;
    const only = onlySide(e.kind);
    if (only && had?.opened === opened && onlySide(had.form.kind) === null) return had;
    const says: Partial<Record<Side, string>> = {};
    for (const side of only ? [only] : SIDES) {
      // A block only one version has is known by the element that names it.
      const i = only ? (e.item.head ?? e.item[side]) : e.item[side];
      const said = i === undefined ? null : this.screen.says(side, i);
      if (said !== null) says[side] = said;
    }
    const was = had?.opened === opened ? had.hovered : true;
    return { opened, form: e, says, hovered: !!only && was && this.screen.hovered(only) };
  }
}
