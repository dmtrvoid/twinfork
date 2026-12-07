// Which of a page load's requests
// only the branch made are new — base never made one of that method and path template in the session — and what base
// says to the same GET. The two versions reach a page by different means (the router, a reload), so a request one of
// them made at a page load is no item by itself; one base never made in the whole session is. The session is the pair
// observer's life: from the pair's first traffic until the pair stops (a new round brings it up anew).
// - Base's requests are remembered one per method and path template (`requestName`); a branch's request is base's when
//   pairing puts them together — the same template, or the same one with an id each version generated.
// - The check: only a GET without a body, the branch's own address, asked of base's server once per request in the
//   session (an answer is kept, a failure asked again) — the branch's proxy says how (`inBase`); nothing that writes.
import {
  type Group,
  isNoise,
  pairRequests,
  requestKey,
  requestName,
} from "../http-shape/pairing.js";
import { REPEAT_TIMEOUT_MS } from "../text/rules.js";
import { onlyInBranch } from "./compare.js";
import type { ActionObservation, AskAgain, Reanswer, Trace } from "./types.js";

/** Base's requests remembered: a bound, not an expectation. */
const MAX_MADE = 1000;

export class BaseRequestsSeen {
  private readonly made = new Map<string, Trace>();
  private readonly inBase = new WeakMap<Trace, AskAgain>();
  private readonly checks = new Map<string, Promise<number | null>>();

  /** `check` — base asked `ask` beside its page, as its second asks are (src/backend/repeats.ts, `check`). */
  constructor(private readonly check: (trace: Trace, ask: AskAgain) => Promise<Reanswer | null>) {}

  /** A request of the page reached its proxy; `inBase` — for a GET of the branch's, asks base's server the same. */
  heard(trace: Trace, inBase?: AskAgain): void {
    if (trace.side === "branch") {
      if (inBase) this.inBase.set(trace, inBase);
      return;
    }
    if (isNoise(trace)) return;
    const key = requestName(trace);
    if (!this.made.has(key) && this.made.size < MAX_MADE) this.made.set(key, trace);
  }

  /**
   * A page load's requests only the branch made that base never made in the session, by `requestKey` → base's status to
   * the same GET asked of it; null — not a GET without a body, not asked, or no answer.
   */
  async alone(
    base: ActionObservation,
    branch: ActionObservation,
  ): Promise<Map<string, number | null>> {
    const fresh = onlyInBranch(base, branch).filter((g) => !this.madeByBase(g));
    const checked = await Promise.all(fresh.map((g) => this.statusOf(g)));
    return new Map(fresh.map((g, i) => [requestKey(g), checked[i] ?? null]));
  }

  /** Base made the request of `g` in the session — that template, or the same one with its own ids. */
  private madeByBase(g: Group<Trace>): boolean {
    if (this.made.has(requestKey(g))) return true;
    return pairRequests([...this.made.values()], g.branch).some(
      (x) => x.base.length > 0 && x.branch.length > 0,
    );
  }

  /** Base's status to `g`'s GET, asked once per request in the session. */
  private statusOf(g: Group<Trace>): Promise<number | null> {
    const key = requestKey(g);
    const had = this.checks.get(key);
    if (had) return had;
    const trace = g.branch.find((t) => t.method === "GET" && !t.body && this.inBase.has(t));
    const ask = trace && this.inBase.get(trace);
    if (!trace || !ask) return Promise.resolve(null);
    let timer: NodeJS.Timeout | undefined;
    const p = Promise.race([
      this.check(trace, ask),
      new Promise<null>((r) => {
        timer = setTimeout(() => r(null), REPEAT_TIMEOUT_MS);
      }),
    ]).then((answer) => {
      clearTimeout(timer);
      if (!answer) this.checks.delete(key);
      return answer?.status ?? null;
    });
    this.checks.set(key, p);
    return p;
  }
}
