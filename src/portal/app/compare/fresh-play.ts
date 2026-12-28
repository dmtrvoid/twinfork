// A way is played from the data the review began with. A play uses its record up — the expense it pays is paid — and the next one
// would look for what is there no more. So before a play the databases are put back, when nothing
// but plays wrote to them; what the person entered is never thrown away unasked: the way is played on the data as it is, and its
// card says so and offers to put it back (panel/ReasonCard.tsx).
//
// Whose the writes are is the keeper's count (src/backend/data-ledger.ts); this says whose the time was, a stretch at a time, as
// it ends: a play's, nobody's (an auto login), or the person's — theirs also when they acted on a page during another's.
//
// What the apps keep in the browser is not the person's to keep: before each play both versions are opened as on a first visit,
// the test user signs in by itself, and the person sees what the agent saw, each time alike. It stays only where the agent could
// not sign in: the person did with their own hand, and nothing would sign them in again. The databases stay then too, unless
// the person says otherwise: the sign-in may be a row there, or live in a server that starts again with them.
//
// A change only a guest sees (`PlayItem.signedOut`) is played logged out, on the databases as they were before the review's user was
// made, and what is shown next is signed in again, on its own data: what was entered there as a guest goes with that data, and the
// screen says so beforehand (LoginMenu.tsx).
import { type DataFacts, type DataWriter, UNKNOWN_DATA } from "../../../backend/types.js";
import { canPlay } from "../../../compare/answering.js";
import type { PlayItem } from "../../../compare/replay.js";
import { Serial } from "../../../serial.js";
import { guestPoint, SIDES, seededPoint } from "../../../types.js";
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
  /** What the versions keep in the browser may go: a sign-in there, if any, comes back by itself. */
  empties(): boolean;
  /** The person signed in with their own hand: databases put back would sign them out, and nobody would sign them in again. */
  signedByHand(): boolean;
  /** From now on the frames load as on a first visit, on the page `at`, whoever loads them; null — no longer. */
  emptying(at: string | null): void;
  /** The versions are open logged out for a change only a guest sees. */
  guest(): boolean;
  /** The versions can be opened logged out and signed in again: a test user signs in by itself. */
  canBeGuest(): boolean;
  /** Logged out, or signed in again, from the next load of the frames on. */
  openAs(guest: boolean): Promise<unknown>;
  /** Both frames load anew. */
  loadAnew(): void;
  stop(): void;
  /** `opened` — both frames were just loaded on the page the first way starts from, as on a first visit. */
  play(items: PlayItem[], mode: "all" | "step", opened: boolean): void;
}

interface Back {
  up: boolean;
  refused: string | undefined;
  /** The versions stand on the page the play starts from, loaded as on a first visit. */
  opened: boolean;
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
    const guest = !!items[0]?.signedOut && (host.guest() || (host.canBeGuest() && host.empties()));
    const seeded = seededPoint(host.get().pair);
    const point = (guest && guestPoint(host.get().pair)) || seeded;
    const atGuests = this.onGuestData();
    // On the other data than it is to be played on. What was entered as a guest goes with that data; the person's own stays (above).
    const other = !!point && (point === seeded ? atGuests : host.get().pair?.onPoint !== point.id);
    const theirs = facts?.own !== false && !(atGuests && !guest);
    let opened = false;
    const data =
      point && (putBack || (!host.signedByHand() && !theirs && (facts?.shown || other)))
        ? point.id
        : null;
    if (data !== null || guest !== host.guest() || host.empties()) {
      if (data !== null) host.set({ preparing: { names, back: true } });
      const back = await this.anew(data, items[0]?.start ?? "/", guest);
      const { up, refused } = back;
      if (!mine()) return false;
      if (!up) {
        this.done();
        return false;
      }
      opened = back.opened;
      if (data !== null) old = refused === undefined ? null : { sure: old?.sure ?? true, refused };
      // What the pages wrote as they opened on the new data is nobody's; what the person did there meanwhile is theirs — and the
      // page is no longer as it opened.
      opened &&= !this.hands;
      await this.end("show", true);
      if (!mine()) return false;
      opened &&= !this.hands;
    }
    const oldData = Object.fromEntries(
      Object.entries(host.get().oldData).filter(([n]) => !names.includes(n)),
    );
    if (old) for (const n of names) oldData[n] = old;
    host.set({ oldData });
    this.at = null;
    host.play(items, mode, opened);
    this.done();
    return true;
  }

  private onGuestData(): boolean {
    const { pair } = this.host.get();
    return !!pair?.onPoint && guestPoint(pair)?.id === pair.onPoint;
  }

  /** Nothing only a guest sees is shown any more: signed in again on the page `at`, on the data the review began with. */
  async signIn(at: string): Promise<void> {
    if (!this.host.guest() || this.putting) return;
    this.drop();
    const seeded = seededPoint(this.host.get().pair);
    await this.anew(seeded && this.onGuestData() ? seeded.id : null, at, false);
  }

  /**
   * Both versions begin again, on the databases of `point` (null — on the ones they have), and answer — or do not come back: the
   * screen says why itself. On the page the play starts from: the one on screen may count its visits, and the play would begin
   * from what that left. `guest` — logged out from then on, or signed in.
   */
  private anew(point: string | null, start: string, guest: boolean): Promise<Back> {
    const { host } = this;
    this.whose = "nobody";
    this.putting = (async (): Promise<Back> => {
      const other = guest !== host.guest();
      let refused: string | undefined;
      if (other)
        await host.openAs(guest).catch((e: Error) => {
          refused = e.message;
        });
      const empties = other || host.empties();
      host.emptying(empties ? start : null);
      if (point !== null && refused === undefined)
        await host.resetTo(point).catch((e: Error) => {
          refused = e.message;
        });
      // On databases put back the versions start again, and their pages with them.
      if (empties && (point === null || refused !== undefined)) host.loadAnew();
      return { up: await this.answers(), refused, opened: empties };
    })().finally(() => {
      host.emptying(null);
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
