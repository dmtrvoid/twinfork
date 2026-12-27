// Backend watching of all pairs, kept by the pair keeper next to the proxy registry: one
// PairObserver per pair (traces from its proxies, counters of its databases) and the schema
// diff of the two databases. The proxies only feed it through `hooksFor`; the portal asks the pair's
// observer directly for an action's findings, and this for the schema — no proxy is involved in either.
import type { Config } from "../config/schema.js";
import { type CounterReader, createCounterReader } from "../db/counters.js";
import { diffSchema, readSchema } from "../db/schema.js";
import { runtime } from "../pairs/steps.js";
import { dbLife, type Pair, type Side } from "../types.js";
import { DataLedger } from "./data-ledger.js";
import { readLedger, writeLedger } from "./ledger-file.js";
import { PairObserver } from "./observer.js";
import { PartedTables } from "./tables.js";
import type { AskAgain, SchemaChange, Trace } from "./types.js";

/** What the pair keeper says of its pairs that the backend watching follows (src/pairs/manager.ts emits it). */
export interface PairEvents {
  on(event: "change", listener: (pair: Pair) => void): unknown;
  on(event: "removed", listener: (hash: string) => void): unknown;
}

/** What a version's proxy reports about the traffic through it. */
export interface TrafficHooks {
  /** `page` — the browser asks for a page (SideProxyOptions.onRequest). */
  onRequest(side: Side, t0: number, page: boolean): void;
  /** That page request got its answer at `at` (SideProxyOptions.onPage). */
  onPage(side: Side, t0: number, at: number): void;
  /** The request that started at `t0` is a stream (see Trace.stream). */
  onStream(side: Side, t0: number): void;
  /**
   * `again` — asks that request once more (SideProxyOptions.onTrace): noise by experience; `inBase` — a GET of the
   * branch's asked of base's server.
   */
  onTrace(trace: Trace, again?: AskAgain, inBase?: AskAgain): void;
  /** A request of a page Twinfork opened out of sight (SideProxyOptions.onLook, `onHidden`); the result — it ended. */
  onLook(side: Side, method: string, path: string): () => void;
  /** A request of a record opened out of sight (ProxyRegistry.searchView); the result — it ended. */
  onSearch(side: Side, method: string, path: string): () => void;
  /** The observer's baseline reads are in (or the limit passed): the proxy opens after it. */
  ready(): Promise<void>;
}

export class PairBackend {
  private observers = new Map<string, { obs: PairObserver; readers: CounterReader[] }>();
  /**
   * Per pair, the tables its databases differ on by the person's steps, and whose writes they hold (data-ledger.ts) — kept
   * past its observers (a restart keeps the databases), forgotten once the databases get their data anew (`dbFilled`)
   * and with the pair (`follow`).
   */
  private kept = new Map<string, { parted: PartedTables; ledger: DataLedger }>();

  /** `since` — when the keeper began: of databases older than it only the record of the keeper before says who wrote (ledger-file.ts). */
  constructor(private readonly since = Date.now()) {}

  /**
   * Follows the keeper's pairs: a pair that changed may have got its data anew (a seed, a reset to a point) — the
   * tables its old data differed on are forgotten, as the review drops the items of the old clicks on the same event
   * (src/portal/round.ts); a removed pair is forgotten whole.
   */
  follow(pairs: PairEvents): void {
    pairs.on("change", (pair) => this.dbFilled(pair));
    pairs.on("removed", (hash) => this.kept.delete(hash));
  }

  /** The pair's databases are of the life `dbLife` says now: another life than before forgets what parted them. */
  dbFilled(pair: Pair): void {
    const kept = this.kept.get(pair.hash);
    kept?.parted.living(dbLife(pair));
    kept?.ledger.living(dbLife(pair));
  }

  /** The traffic hooks of the pair; its observer (and database readers) start on first use. */
  hooksFor(pair: Pair, config: Config): TrafficHooks {
    const obs = this.observerFor(pair, config);
    return {
      onRequest: (side, t0, page) => obs.onRequestStart(side, t0, page),
      onPage: (side, t0, at) => obs.onPage(side, t0, at),
      onStream: (side, t0) => obs.onStream(side, t0),
      onTrace: (trace, again, inBase) => obs.onTrace(trace, again, inBase),
      onLook: (side, method, path) => obs.onLook(side, method, path),
      onSearch: (side, method, path) => obs.onSearch(side, method, path),
      ready: () => obs.ready(),
    };
  }

  private observerFor(pair: Pair, config: Config): PairObserver {
    let kept = this.kept.get(pair.hash);
    if (!kept) {
      const life = dbLife(pair);
      kept = {
        parted: new PartedTables(life),
        ledger: new DataLedger(
          life,
          life !== undefined && life >= this.since,
          readLedger(pair.dir),
          (record) => writeLedger(pair.dir, record),
        ),
      };
      this.kept.set(pair.hash, kept);
    }
    const have = this.observers.get(pair.hash);
    if (have) return have.obs;
    const readers: Partial<Record<Side, CounterReader>> = {};
    const reader = (side: Side) => {
      const url = runtime(pair, side, config).dbUrl;
      if (!url) return null;
      const r = createCounterReader(url);
      readers[side] = r;
      return () => r.read();
    };
    const readCounters = { base: reader("base"), branch: reader("branch") };
    const base = readers.base;
    const obs = new PairObserver({
      readCounters,
      readTables: base ? () => base.reads() : null,
      ...kept,
    });
    this.observers.set(pair.hash, { obs, readers: Object.values(readers) });
    return obs;
  }

  /**
   * The pair's observer — an action's findings, each version's data requests in its window; none
   * until the pair's proxies first carried traffic (`hooksFor`).
   */
  observer(hash: string): PairObserver | undefined {
    return this.observers.get(hash)?.obs;
  }

  /** Schema of base against branch, one change per item; empty without a database. */
  async schema(pair: Pair, config: Config): Promise<SchemaChange[]> {
    const b = runtime(pair, "base", config).dbUrl;
    const r = runtime(pair, "branch", config).dbUrl;
    if (!b || !r) return [];
    const [base, branch] = await Promise.all([readSchema(b), readSchema(r)]);
    return diffSchema(base, branch);
  }

  /**
   * The pair stopped or went away: stop observing, close its database connections. `removed` — it is gone:
   * what parted its databases goes too, though a late open of its proxies made it anew after the word
   * «removed» (`follow`).
   */
  async closePair(hash: string, removed = false) {
    if (removed) this.kept.delete(hash);
    const o = this.observers.get(hash);
    if (!o) return;
    this.observers.delete(hash);
    o.obs.dispose();
    await Promise.all(o.readers.map((r) => r.close().catch(() => {})));
  }
}
