// A way is played from the data the review began with. A play uses its record up — the expense it pays is paid — and the next one
// would look for what is there no more. So before a play the databases are put back, when nothing
// but plays wrote to them; what the person entered is never thrown away unasked: the way is played on the data as it is, and its
// card says so and offers to put it back (panel/ReasonCard.tsx).
//
// Whose the writes are is the keeper's count (src/backend/data-ledger.ts); this says whose the time was, a stretch at a time, as
// it ends: a play's, nobody's (an auto login), or the person's — theirs also when they acted on a page during another's.
import { type DataFacts, type DataWriter, UNKNOWN_DATA } from "../../../backend/types.js";
import { canPlay } from "../../../compare/answering.js";
import type { PlayItem } from "../../../compare/replay.js";
import { Serial } from "../../../serial.js";
import { SIDES, seededPoint } from "../../../types.js";
import type { CompareState } from "./model";

/** A way was played on other data than the review began with (`sure` — else it may have been); `refused` — it was to be put back. */
export interface OldData {
  sure: boolean;
  refused?: string;
}

/** A way about to be played: whose data it is is being asked, or both databases are on their way back. */
export interface Preparing {
  names: readonly string[];
  back: boolean;
}

export interface FreshPlayHost {
  get(): CompareState;
  set(patch: Partial<CompareState>): void;
  /** Heard after every change of the state; the result — no more. */
  subscribe(fn: () => void): () => void;
  /** Whose the time is now, by the session. */
  writer(): DataWriter;
  /** Grows as the session ends a run or begins another (`CompareSession.stops`). */
  stops(): number;
  dataWas(whose: DataWriter, settle: boolean): Promise<DataFacts | null>;
  resetTo(point: string): Promise<unknown>;
  stop(): void;
  play(items: PlayItem[], mode: "all" | "step"): void;
}

interface Back {
  up: boolean;
  refused: string | undefined;
}

export class FreshPlay {
  private whose: DataWriter = "own";
  /** The person acted on a page in the open stretch. */
  private hands = false;
  /** The keeper did not hear how a stretch ended: it goes on into the next one, and is the person's. */
  private unheard = false;
  private readonly line = new Serial();
  /** The latest play asked for: one that waited is let go. */
  private turn = 0;
  /** A play is being prepared: whose the time is, it says, not the session. */
  private held = false;
  /** `stops` as the play now being prepared was asked for; null — none is. */
  private at: number | null = null;
  private putting: Promise<Back> | null = null;

  constructor(private readonly host: FreshPlayHost) {}

  acted(): void {
    this.hands = true;
  }

  /** After the session moved: a stretch ends as its writer does, a play being prepared as something else begins. */
  tick(): void {
    // The person stopped it, or went elsewhere — an item, an address, a recording: it is not to begin on top of that.
    if (this.at !== null && this.host.stops() !== this.at) {
      this.drop();
      return;
    }
    const now = this.host.writer();
    if (!this.held && now !== this.whose) void this.end(now, false);
  }

  private end(next: DataWriter, settle: boolean): Promise<DataFacts | null> {
    const whose = this.hands ? "own" : this.whose;
    this.whose = next;
    this.hands = false;
    return this.line.run("", async () => {
      try {
        const facts = await this.host.dataWas(this.unheard ? "own" : whose, settle);
        this.unheard = false;
        return facts;
      } catch {
        this.unheard = true;
        return UNKNOWN_DATA;
      }
    });
  }

  /** Nothing is to be played any more; databases on their way back get there. */
  drop(): void {
    this.turn++;
    this.done();
  }

  private done(): void {
    this.at = null;
    this.held = false;
    if (this.host.get().preparing) this.host.set({ preparing: null });
    this.tick();
  }

  /** `putBack` — the person's word: whoever wrote. Resolves with whether it was played: another may have taken its place. */
  async play(items: PlayItem[], mode: "all" | "step", putBack = false): Promise<boolean> {
    const { host } = this;
    const turn = ++this.turn;
    const mine = () => turn === this.turn;
    const names = items.map((i) => i.name);
    this.at = null;
    // Before the walk going on is stopped: its verdict is not to be seen meanwhile.
    host.set({ preparing: { names, back: !!this.putting } });
    if (host.get().scenarios.active) host.stop();
    this.at = host.stops();
    await this.putting;
    if (!mine()) return false;
    this.held = true;
    const facts = await this.end("show", true);
    if (!mine()) return false;
    let old: OldData | null =
      facts && (facts.own !== false || facts.shown) ? { sure: facts.own !== null } : null;
    const point = seededPoint(host.get().pair);
    if (point && (putBack || (facts?.shown && facts.own === false))) {
      host.set({ preparing: { names, back: true } });
      const { up, refused } = await this.back(point.id);
      if (!mine()) return false;
      if (!up) {
        this.done();
        return false;
      }
      old = refused === undefined ? null : { sure: old?.sure ?? true, refused };
      // What the pages wrote as they opened on the new data is nobody's; what the person did there meanwhile is theirs.
      await this.end("show", true);
      if (!mine()) return false;
    }
    const oldData = Object.fromEntries(
      Object.entries(host.get().oldData).filter(([n]) => !names.includes(n)),
    );
    if (old) for (const n of names) oldData[n] = old;
    host.set({ oldData });
    this.at = null;
    host.play(items, mode);
    this.done();
    return true;
  }

  /** Both databases go back, and both versions answer on them — or do not come back: the screen says why itself. */
  private back(point: string): Promise<Back> {
    this.whose = "nobody";
    this.putting = (async (): Promise<Back> => {
      let refused: string | undefined;
      await this.host.resetTo(point).catch((e: Error) => {
        refused = e.message;
      });
      return { up: await this.answers(), refused };
    })().finally(() => {
      this.putting = null;
    });
    return this.putting;
  }

  private answers(): Promise<boolean> {
    const { host } = this;
    return new Promise((resolve) => {
      let off = () => {};
      const look = (): boolean => {
        const s = host.get();
        const up = s.status === "ready" && canPlay(s.answering);
        const gone =
          s.removed ||
          s.status === "error" ||
          SIDES.some((side) => (s.unavailable[side]?.why ?? "starting") !== "starting");
        if (!up && !gone) return false;
        off();
        resolve(up);
        return true;
      };
      if (!look()) off = host.subscribe(look);
    });
  }
}
