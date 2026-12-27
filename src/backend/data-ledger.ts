// Whose writes the pair's databases hold: Twinfork's plays of a change's way, or anybody else's. A play uses its record up — the
// expense it pays is paid — so the next one starts from data the first has changed, and does not reach the change. Before a play
// the databases may be put back by themselves only if nothing but plays wrote to them: what the person entered is never thrown
// away on a guess.
//
// The time since the databases got their data is cut into stretches, each closed by the word whose it was (the compare screen
// knows when a play or an auto login runs), and the growth of the counters over a stretch is that writer's. So nobody's write has
// to be recognised: whatever grew outside a play is «own», from a click, a socket, psql or a job of the app alike. What a request
// writes whatever a step did is taken off as it is read, by what was learned until then (tables.ts, `WriteNoise`).
//
// Not known is said as such: counters that could not be read or began anew, or databases older than any record of them. The record
// outlives the keeper (ledger-file.ts): what grew since its last word is somebody's. Pure: the observer reads the counters and says
// what they were.
import { z } from "zod";
import { requestName } from "../http-shape/pairing.js";
import { SIDES, type Side } from "../types.js";
import { growth, opRows, type PartedTables } from "./tables.js";
import type { DataFacts, DataWriter, DbCounters } from "./types.js";

/** Kinds of requests counted, in a stretch and in all: a bound. Past it what they write is taken for somebody's write, never the other way. */
const MAX_REQUESTS = 1000;

/** What one writer's stretches added up to in one version. */
interface Written {
  rows: Record<string, number>;
  /** Written by statements that name no table (`DbCounters.other`). */
  other: number;
  /** The requests served meanwhile, by `requestName`. */
  served: Map<string, number>;
}

const nothing = (): Written => ({ rows: {}, other: 0, served: new Map() });

const count = (served: Map<string, number>, request: string, times: number) => {
  if (served.has(request) || served.size < MAX_REQUESTS)
    served.set(request, (served.get(request) ?? 0) + times);
};

type Counted = Record<Side, DbCounters | null>;

const counted = z.record(z.string(), z.number());
const writtenSchema = z.object({
  rows: counted,
  other: z.number(),
  served: z.array(z.tuple([z.string(), z.number()])),
});
const sides = <T extends z.ZodType>(of: T) => z.object({ base: of, branch: of });

/** The record as it is kept between keepers. */
export const ledgerSchema = z.object({
  version: z.literal(1),
  life: z.number(),
  known: z.boolean(),
  /** A version was opened on a screen. */
  met: z.boolean(),
  by: z.object({ own: sides(writtenSchema), show: sides(writtenSchema) }),
  /** The counters at its last word; null — not read. */
  from: sides(
    z.object({
      calls: z.number(),
      rows: counted,
      ops: z.record(z.string(), counted).optional(),
      other: z.number().optional(),
      since: z.number().optional(),
    }),
  ).nullable(),
});
export type LedgerRecord = z.infer<typeof ledgerSchema>;

export class DataLedger {
  /** Each writer's, in each version; what is nobody's is not kept. */
  private by = this.none();
  /** The counters where the open stretch began; null — not read yet. */
  private from: Record<Side, DbCounters> | null = null;
  /** The requests of the open stretch. */
  private open: Record<Side, Map<string, number>> = { base: new Map(), branch: new Map() };
  /**
   * A version was opened on a screen, ever: from then on somebody may write at any time, and not every write is heard — an answer
   * that streams, a socket, a job begun by a click long ago.
   */
  private met = false;

  /** Taken over from another keeper, and the counters not read yet: what grew since its last word nobody has answered for. */
  private gap = false;

  /**
   * `life` — of the databases (`dbLife`); `known` — this record is there from its start. `was` — the record of the keeper before,
   * good for the same life only; `keep` hears each new word of it.
   */
  constructor(
    private life: number | undefined,
    private known: boolean,
    was: LedgerRecord | null = null,
    private readonly keep: (record: LedgerRecord) => void = () => {},
  ) {
    if (known || !was || was.life !== life) return;
    const { by } = was;
    const taken = (w: LedgerRecord["by"]["own"]["base"]) => ({ ...w, served: new Map(w.served) });
    const both = (w: LedgerRecord["by"]["own"]) => ({
      base: taken(w.base),
      branch: taken(w.branch),
    });
    this.known = was.known;
    this.met = was.met;
    this.by = { own: both(by.own), show: both(by.show) };
    this.from = was.from as Record<Side, DbCounters> | null;
    this.gap = true;
  }

  private said(): void {
    const { life, known, met, by, from } = this;
    if (life === undefined) return;
    const told = (w: Written) => ({ ...w, served: [...w.served] });
    const both = (w: Record<Side, Written>) => ({ base: told(w.base), branch: told(w.branch) });
    this.keep({
      version: 1,
      life,
      known,
      met,
      by: { own: both(by.own), show: both(by.show) },
      from,
    });
  }

  private none(): Record<"own" | "show", Record<Side, Written>> {
    return {
      own: { base: nothing(), branch: nothing() },
      show: { base: nothing(), branch: nothing() },
    };
  }

  /** The databases got their data anew: nobody has written to it. */
  living(life: number | undefined): void {
    if (life === this.life) return;
    this.life = life;
    this.known = true;
    this.by = this.none();
    this.gap = false;
    this.begin(null);
    this.said();
  }

  private begin(from: Record<Side, DbCounters> | null): void {
    this.from = from;
    this.open = { base: new Map(), branch: new Map() };
  }

  /** The versions are up and nobody has reached them yet: what they wrote as they started is nobody's. */
  stands(now: Counted): void {
    if (this.gap) {
      this.gap = false;
      this.close("own", now);
      return;
    }
    if (now.base && now.branch) this.begin({ base: now.base, branch: now.branch });
    else this.lose();
    this.said();
  }

  /** A write may have been missed: whose the data is stays unknown until it is put anew. */
  private lose(): void {
    this.known = false;
  }

  /** A version was asked for something by a page on a screen, not by one Twinfork opened aside. */
  opened(): void {
    if (this.met) return;
    this.met = true;
    // At once: should the keeper be killed, the next one is not to take the person's for a page nobody sees.
    this.said();
  }

  /** `side` answered a request of the open stretch. */
  served(side: Side, request: { method: string; path: string }): void {
    // Nothing to say of them: the databases are not known from their start, or no stretch is open.
    if (!this.known || !this.from) return;
    count(this.open[side], requestName(request), 1);
  }

  /** The open stretch ends with the counters at `now`, and was `whose`; the next one begins. */
  close(whose: DataWriter, now: Counted): void {
    const { from, open } = this;
    const { base, branch } = now;
    if (!from || !base || !branch) {
      this.lose();
      this.said();
      return;
    }
    const to = { base, branch };
    // Out of sight nobody sees whether the person writes meanwhile: it is nobody's only while no version was ever on a screen.
    const said = whose === "unseen" && this.met ? "own" : whose;
    const writer = said === "own" || said === "show" ? said : null;
    for (const side of SIDES) {
      const [was, is] = [from[side], to[side]];
      const [a, b] = [opRows(was), opRows(is)];
      // The counters went back (they were cleared, the server was cut off, or a statement's was dropped): what grew meanwhile is not known.
      if (was.since !== is.since || Object.keys(a).some((k) => (b[k] ?? 0) < (a[k] ?? 0)))
        this.lose();
      if (!writer) continue;
      const w = this.by[writer][side];
      for (const [k, n] of Object.entries(growth(a, b))) w.rows[k] = (w.rows[k] ?? 0) + n;
      w.other += Math.max(0, (is.other ?? 0) - (was.other ?? 0));
      for (const [r, n] of open[side]) count(w.served, r, n);
    }
    this.begin(to);
    this.said();
  }

  /**
   * The versions go down with a stretch open, `now` the counters as last read: whose it was nobody has said, so it is somebody's.
   * Databases that got their data anew meanwhile hold nothing of it.
   */
  leaves(now: Counted): void {
    if (this.from) this.close("own", now);
  }

  facts(noise: Pick<PartedTables, "written">): DataFacts {
    if (!this.known) return { shown: null, own: null };
    const wrote = (whose: "own" | "show") =>
      SIDES.some((side) => {
        const { rows, other, served } = this.by[whose][side];
        return other > 0 || Object.keys(noise.written(rows, served)).length > 0;
      });
    return { shown: wrote("show"), own: wrote("own") };
  }
}
