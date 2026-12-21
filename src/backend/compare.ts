// One action observed in base and in the branch → the significant backend differences only.
// Thresholds are fixed on purpose (no settings): the list must stay quiet on ordinary noise. They
// are in src/text/rules.ts with why each is what it is; the words of the findings are in
// src/text/backend-words.ts.

import { type HeaderChange, headerChanges } from "../http-shape/headers.js";
import { withoutNoise } from "../http-shape/noise.js";
import {
  isDataAnswer,
  isDataRequest,
  isGivenUp,
  isLoneRequest,
  isNotJson,
  isSentWrite,
  isServerCode,
  type Group as PairGroup,
  pairRequests,
  requestKey,
} from "../http-shape/pairing.js";
import { shapeChange, shapeLabel, shapesDiffer } from "../http-shape/shape.js";
import { API_WORDS, DB_WORDS, NOT_JSON, queriesWord } from "../text/backend-words.js";
import {
  MIN_SAMPLES,
  MIN_SLOWER_MS,
  QUERIES_EXTRA,
  QUERIES_FACTOR,
  ROWS_EXTRA,
  ROWS_FACTOR,
  SAME_MOMENT_SLACK_MS,
  SLOWER_FACTOR,
} from "../text/rules.js";
import type { Side } from "../types.js";
import type { Noise } from "./noise.js";
import type {
  ActionObservation,
  ActionRequest,
  ActionShapes,
  BackendFinding,
  Trace,
} from "./types.js";

/** The requests of the two sides grouped by method and template (src/http-shape/pairing.ts). */
type Group = PairGroup<Trace>;

/** The noise base's second asks found of these requests of base (NoiseBook.of); null — none known. */
export type NoiseOf = (base: readonly Trace[]) => Noise | null;

/** Response times kept per side and method + template: the medians are of the latest ones. */
const MAX_SAMPLES = 50;

/** When a request began and how long it took. */
type Sample = Pick<Trace, "t0" | "ms">;

/** Whether a pause of the machine would fall on both: see SAME_MOMENT_SLACK_MS. */
const sameMoment = (a: Sample, b: Sample) =>
  a.t0 <= b.t0 + b.ms + SAME_MOMENT_SLACK_MS && b.t0 <= a.t0 + a.ms + SAME_MOMENT_SLACK_MS;

/** The samples of the same moment, each in one pair at most: the closest starts first. */
function samplesOfOneMoment(base: readonly Sample[], branch: readonly Sample[]) {
  const near = branch
    .flatMap((n) => base.filter((b) => sameMoment(b, n)).map((b) => ({ b, n })))
    .sort((x, y) => Math.abs(x.b.t0 - x.n.t0) - Math.abs(y.b.t0 - y.n.t0));
  const taken = new Set<Sample>();
  return near.filter(({ b, n }) => {
    if (taken.has(b) || taken.has(n)) return false;
    taken.add(b).add(n);
    return true;
  });
}

/** Response times per side and method+template, kept across actions. */
export class TimingHistory {
  private readonly samples = new Map<string, Sample[]>();

  private key(side: Side, method: string, template: string) {
    return `${side} ${method} ${template}`;
  }

  add(side: Side, method: string, template: string, sample: Sample): void {
    const key = this.key(side, method, template);
    const list = this.samples.get(key) ?? [];
    // Two actions' windows can hold one request: it is one sample.
    if (list.some((s) => s.t0 === sample.t0 && s.ms === sample.ms)) return;
    list.push(sample);
    if (list.length > MAX_SAMPLES) list.shift();
    this.samples.set(key, list);
  }

  /**
   * The samples the two versions have of the same moment: one measured alone may have met a pause of the machine the
   * other did not, and says nothing of the code. Their medians, how many pairs, and whether more than half the pairs
   * are slower each: a pause falls on a moment, a slowdown on all of them, and the medians alone can read one slow pair
   * and one fast pair of base as a trend (19 → 74 ms, recorded).
   */
  compared(method: string, template: string) {
    const of = (side: Side) => this.samples.get(this.key(side, method, template)) ?? [];
    const pairs = samplesOfOneMoment(of("base"), of("branch"));
    return {
      base: median(pairs.map((p) => p.b.ms)),
      branch: median(pairs.map((p) => p.n.ms)),
      n: pairs.length,
      mostSlower: pairs.filter((p) => isSlower(p.b.ms, p.n.ms)).length * 2 > pairs.length,
    };
  }

  /**
   * The verdict «slower» of a request: the medians of the samples of one moment, when there are enough of them, most
   * pairs are slower each and the medians themselves are; null — not slower. The one place that says it.
   */
  slower(method: string, template: string): { base: number; branch: number; n: number } | null {
    const t = this.compared(method, template);
    return t.n >= MIN_SAMPLES && t.mostSlower && isSlower(t.base, t.branch)
      ? { base: t.base, branch: t.branch, n: t.n }
      : null;
  }
}

// --- thresholds --------------------------------------------------------------------------

const isSlower = (base: number, branch: number) =>
  branch > base * SLOWER_FACTOR && branch - base >= MIN_SLOWER_MS;

/** Larger ≥ factor × smaller AND ≥ smaller + extra: a multiple, not noise. */
const farApart = (a: number, b: number, factor: number, extra: number) =>
  Math.max(a, b) >= Math.min(a, b) * factor && Math.max(a, b) >= Math.min(a, b) + extra;

/** 0 for no samples. */
function median(xs: readonly number[]): number {
  if (!xs.length) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

/** A success that is not JSON and not a stream: the page that answers where a route was. */
const isPlainAnswer = (t: Trace) => t.status < 300 && !t.stream && isNotJson(t);

const firstError = (ts: Trace[]) => ts.find((t) => t.status >= 400);
const statusOf = (ts: Trace[]) => String((firstError(ts) ?? ts[0])?.status ?? "—");
/** The requests of a version the client did not give up on (the proxy's 499): what its server is asked about. */
const answeredOf = (ts: Trace[]) => ts.filter((t) => !isGivenUp(t));
/**
 * The class of an answer as the item of a request only the branch made reads it: 4 or 5 for an error, 0 for a
 * success or a redirect. A step's change of code is not read by class any more (`codesOf`), this question is another
 * (`newInBranch`).
 */
const errorClass = (status: number | undefined) =>
  status !== undefined && status >= 400 ? Math.floor(status / 100) : 0;

/**
 * The codes a version answered a request with, to be
 * compared exactly; a 304 and a 499 are no code of the server (`isServerCode`).
 */
const answeredCodes = (ts: readonly { status: number }[]): Set<number> =>
  new Set(ts.map((t) => t.status).filter(isServerCode));

/**
 * The code to say for a side, the other side's codes being `other`: among the answers whose code the other side did not
 * give, the first error or else the first; with none such, among all. «200 + 500 → 200» reads «500 → 200».
 */
function leadStatus(ts: Trace[], other: ReadonlySet<number>): string {
  const own = ts.filter((t) => !other.has(t.status) && isServerCode(t.status));
  return statusOf(own.length ? own : ts);
}

/** One item for what a request's cookies and CORS headers say differently. */
function headersFinding(method: string, path: string, changes: HeaderChange[]): BackendFinding {
  const W = API_WORDS.headers;
  const side = (c: HeaderChange, v: string | null) =>
    c.what === "cookie" ? W.cookieSide(c.name, v) : W.corsSide(c.name, v);
  const says = changes.map((c) => {
    if (c.base !== null && c.branch !== null)
      return c.what === "cookie"
        ? W.cookieChanged(c.name, c.base, c.branch)
        : W.corsChanged(c.name, c.base, c.branch);
    if (c.branch !== null)
      return c.what === "cookie" ? W.cookieSet(c.name, c.branch) : W.corsAdded(c.name, c.branch);
    return c.what === "cookie" ? W.cookieGone(c.name) : W.corsGone(c.name);
  });
  return {
    kind: "api-headers",
    method,
    path,
    before: changes.map((c) => side(c, c.base)).join("; "),
    after: changes.map((c) => side(c, c.branch)).join("; "),
    detail: W.line(`${method} ${path}`, says),
  };
}

/** Bodies are compared within the success class; error bodies are the app's own business. */
const hasComparedBody = (t: Trace) => t.status < 400 && t.shape !== null;

function groupFindings(g: Group, history: TimingHistory, noise: Noise | null): BackendFinding[] {
  const { method, template: path } = g;
  const at = `${method} ${path}`;
  if (!g.base.length || !g.branch.length) {
    const present = g.base.length ? g.base : g.branch;
    if (!present.some(isLoneRequest)) return [];
    const goneInBranch = g.base.length > 0;
    const status = statusOf(answeredOf(present));
    return [
      {
        kind: "api-status",
        method,
        path,
        before: goneInBranch ? status : API_WORDS.noRequest,
        after: goneInBranch ? API_WORDS.noRequest : status,
        detail: API_WORDS.onlyOne(at, goneInBranch),
      },
    ];
  }

  // Any change of the code is an item — 200 → 201, 302 → 301, 403 → 401, 404 → 422, 204 → 200
  // — by the codes each version answered with. Not when base itself answered the same request with other codes
  // (noise by experience): the branch is not blamed for it. A version with only a 304 or a gave-up request has no code
  // to compare.
  const [baseCodes, branchCodes] = [answeredCodes(g.base), answeredCodes(g.branch)];
  const out: BackendFinding[] = [];
  const codesDiffer =
    baseCodes.size > 0 &&
    branchCodes.size > 0 &&
    ([...baseCodes].some((c) => !branchCodes.has(c)) ||
      [...branchCodes].some((c) => !baseCodes.has(c)));
  if (codesDiffer && !noise?.status) {
    const before = leadStatus(g.base, branchCodes);
    const after = leadStatus(g.branch, baseCodes);
    out.push({
      kind: "api-status",
      method,
      path,
      before,
      after,
      detail: API_WORDS.status(at, before, after),
    });
    // An error's body is the app's own business (below): the item is the group's whole word.
    if (firstError(g.base) || firstError(g.branch)) return out;
  }

  // The places base answered differently itself are left out of both (noise by experience).
  const places = noise?.shape ?? new Set<string>();
  const shapes = (ts: Trace[]) => [
    ...new Set(ts.filter(hasComparedBody).map((t) => withoutNoise(t.shape as string, places))),
  ];
  const baseShapes = shapes(g.base);
  const branchShapes = shapes(g.branch);
  // The route is gone and a catch-all page answers 200: JSON on one side, none on the other.
  const plain = (ts: Trace[]) => ts.some(isPlainAnswer);
  const jsonness = (before: string, after: string, detail: string) =>
    out.push({ kind: "api-shape", method, path, before, after, detail });
  if (baseShapes.length && !branchShapes.length && plain(g.branch)) {
    jsonness(shapeLabel(baseShapes[0] ?? ""), NOT_JSON, API_WORDS.noLongerJson);
  } else if (!baseShapes.length && branchShapes.length && plain(g.base)) {
    jsonness(NOT_JSON, shapeLabel(branchShapes[0] ?? ""), API_WORDS.nowJson);
  } else if (baseShapes.length && branchShapes.length) {
    const lost = baseShapes.filter((s) => branchShapes.every((o) => shapesDiffer(s, o)));
    const gained = branchShapes.filter((s) => baseShapes.every((o) => shapesDiffer(o, s)));
    if (lost.length || gained.length) {
      const before = lost[0] ?? baseShapes[0] ?? "";
      const after = gained[0] ?? branchShapes[0] ?? "";
      const [a, b] = [shapeLabel(before), shapeLabel(after)];
      // The fields the answer no longer has — a client that still reads one gets nothing (branchmap/still-read.ts).
      const { text: change, lost: lostFields } = shapeChange(before, after);
      out.push({
        kind: "api-shape",
        method,
        path,
        before: a === b ? API_WORDS.oldShape : a,
        after: a === b ? API_WORDS.newShape : b,
        detail: API_WORDS.shape(change),
        ...(lostFields.length ? { lost: lostFields } : {}),
      });
    }
  }

  const headers = headerChanges(
    g.base.map((t) => t.headers),
    g.branch.map((t) => t.headers),
  );
  if (headers.length) out.push(headersFinding(method, path, headers));

  const timing = history.slower(method, path);
  if (timing) {
    const [x, y] = [Math.round(timing.base), Math.round(timing.branch)];
    out.push({
      kind: "slower",
      method,
      path,
      before: API_WORDS.ms(x),
      after: API_WORDS.ms(y),
      detail: API_WORDS.slower(at, x, y, timing.n),
    });
  }
  return out;
}

/**
 * What the branch did alone in an action — the observer says it, as it keeps the session and asks
 * base (src/backend/observer.ts).
 */
export interface BranchAlone {
  /**
   * A page load: the requests only the branch made whose method and path template base never made in the session
   * (of `onlyInBranch`), by `requestKey` → base's status to the same GET asked of it; null — not asked (not a GET without
   * a body), or no answer.
   */
  requests?: ReadonlyMap<string, number | null>;
}

/** An answer a scenario's step set is the same in both versions by design — not the servers' answer. */
function real(o: ActionObservation): ActionObservation {
  const of = (ts: Trace[]) => ts.filter((t) => !t.answered);
  return { ...o, traces: of(o.traces), ...(o.nearby ? { nearby: of(o.nearby) } : {}) };
}

/**
 * Whether `side` made the request of group `g` just outside its window: method, path template and query (a list
 * fetched with another filter is another request) — the two versions' windows never line up exactly.
 */
function nearbyOf(base: ActionObservation, branch: ActionObservation) {
  const near = pairRequests(base.nearby ?? base.traces, branch.nearby ?? branch.traces);
  const queryOf = (t: Trace) => t.query ?? "";
  return (side: Side, g: Group) => {
    const asked = new Set((side === "base" ? g.branch : g.base).map(queryOf));
    return near.some(
      (n) =>
        n.method === g.method &&
        n.template === g.template &&
        n[side].some((t) => asked.has(queryOf(t))),
    );
  };
}

/**
 * The data requests only the branch made in the action, base not even nearby — at a page load, the
 * ones the observer asks about: did base ever make them in the session, and what does base say to the same GET.
 */
export function onlyInBranch(baseSeen: ActionObservation, branchSeen: ActionObservation): Group[] {
  const base = real(baseSeen);
  const branch = real(branchSeen);
  const seen = nearbyOf(base, branch);
  return pairRequests(base.traces, branch.traces).filter(
    (g) => !g.base.length && g.branch.some(isLoneRequest) && !seen("base", g),
  );
}

/**
 * A request only the branch made that base never made in the session (`checked` — base's status to it, see
 * BranchAlone). README: «a status code that appeared or vanished» — base answering the same GET in the branch's class
 * has the endpoint too (a page of the branch asks what base's pages do not): no status appeared, no item.
 */
function newInBranch(g: Group, checked: number | null): BackendFinding[] {
  const answered = answeredOf(g.branch);
  if (checked !== null && errorClass(checked) === errorClass(firstError(answered)?.status))
    return [];
  const status = statusOf(answered);
  return [
    {
      kind: "api-status",
      method: g.method,
      path: g.template,
      before: checked === null ? API_WORDS.noRequest : String(checked),
      after: status,
      detail: API_WORDS.newInBranch(status),
      only: "branch",
      ...(checked !== null ? { checked } : {}),
    },
  ];
}

/** The data requests of groups, by method and template, sorted as N+1 and writes name them. */
const requestsOf = (groups: Group[]): ActionRequest[] =>
  groups
    .filter((g) => [...g.base, ...g.branch].some(isDataRequest))
    .map((g) => ({ method: g.method, path: g.template }))
    .sort((x, y) => `${x.path} ${x.method}`.localeCompare(`${y.path} ${y.method}`));

/**
 * Pure apart from `history`: this action's response times are added to it first, then the
 * thresholds are applied. Pairs requests by method + path template; database findings need
 * counters on both sides (`db` null → none).
 */
export function compareAction(
  baseSeen: ActionObservation,
  branchSeen: ActionObservation,
  history: TimingHistory,
  /**
   * Report requests made by one version only. Right for a mirrored action (both versions did
   * the same step); not for a page opened by address, where the versions get there by
   * different means (router, reload) and fetch differently for that reason alone — there only
   * what the branch did alone is reported (`alone.requests`).
   */
  oneSided = true,
  /** What base's second asks taught of its requests: their noise is left out (noise by experience). */
  noise: NoiseOf = () => null,
  /** What the branch did alone, as the observer found it. */
  alone: BranchAlone = {},
): BackendFinding[] {
  const base = real(baseSeen);
  const branch = real(branchSeen);
  const groups = pairRequests(base.traces, branch.traces);
  for (const g of groups) {
    for (const [side, traces, { crowded }] of [
      ["base", g.base, base],
      ["branch", g.branch, branch],
    ] as const) {
      // A stream's time is the connection's: no response time. Nor is one measured beside the search.
      for (const t of traces) {
        if (t.status < 400 && !t.stream && !crowded?.has(t))
          history.add(side, g.method, g.template, { t0: t.t0, ms: t.ms });
      }
    }
  }
  // A request one version made just outside its window is not missing there — the same request.
  const seen = nearbyOf(base, branch);
  const fresh = alone.requests ?? new Map<string, number | null>();
  const findings = groups.flatMap((g) => {
    if (g.base.length && g.branch.length) return groupFindings(g, history, noise(g.base));
    if (oneSided)
      return seen(g.base.length ? "branch" : "base", g)
        ? []
        : groupFindings(g, history, noise(g.base));
    const checked = fresh.get(requestKey(g));
    return !g.base.length && checked !== undefined ? newInBranch(g, checked) : [];
  });

  // The counters cannot tell which request did the database work: an item of it names all the
  // action's data requests, and the branch map leads it to the files answering them.
  const requests = requestsOf(groups);
  if (base.db && branch.db) {
    const [b, n] = [base.db.queries, branch.db.queries];
    // N+1 is more queries per API call, not more calls: a version that fetched the same data
    // twice (a reload, a remount after its server restarted) makes twice the queries for it.
    const [cb, cn] = [base.db.calls, branch.db.calls];
    const scaled = cb > 0 && cn > cb ? (n * cb) / cn : n;
    // From zero there is no multiple: an action base did not do at all is new, not N+1.
    if (b > 0 && scaled >= b * QUERIES_FACTOR && scaled >= b + QUERIES_EXTRA) {
      findings.push({
        kind: "queries",
        method: "",
        path: "",
        before: queriesWord(b),
        after: queriesWord(n),
        detail: DB_WORDS.queries(b, n),
        requests,
      });
    }
    findings.push(...writeFindings(base.db.writes, branch.db.writes, requests));
  }
  // One address written a different number of times is not a page's fetch that differs for the version's means (a router,
  // a reload): only in a mirrored action, where both did the same step. It needs no counters: a version with no database
  // of ours still sent the request twice.
  if (oneSided)
    findings.push(...writeRequestFindings(groups, pairRequests(nearBase(base), nearBase(branch))));
  return findings;
}

/**
 * Which data requests of the action had their answers' shapes compared — what lets the panel say
 * «the page's API responses keep their shape» of a page with no item. A request one version made alone in the window
 * is not one of them.
 */
export function shapesSeen(
  baseSeen: ActionObservation,
  branchSeen: ActionObservation,
): ActionShapes {
  const all = pairRequests(real(baseSeen).traces, real(branchSeen).traces);
  const data = all.filter((g) => [...g.base, ...g.branch].some(isDataAnswer));
  const same = (ts: readonly Trace[]) => ts.length > 0 && ts.every((t) => t.status === 304);
  const unchanged = all.filter((g) => same(g.base) && same(g.branch)).map(requestKey);
  const compared = (g: Group) => g.base.some(hasComparedBody) && g.branch.some(hasComparedBody);
  return {
    compared: data.filter(compared).map(requestKey),
    uncompared: data.filter((g) => !compared(g)).map(requestKey),
    ...(unchanged.length ? { unchanged } : {}),
  };
}

/** An answer the proxy took for JSON and could not read for its size (over 16 MB, or a shape over 1 MB). */
const isTooLarge = (t: Trace) => t.noValue === "too-large" && t.status < 400;

/**
 * The requests of the action both versions made whose shape is not
 * compared because a version's answer was too large to read — in one version or in both. Said beside the list («not
 * compared — too large»), not an item; a request one version made alone has its own item (`isLoneRequest`).
 */
export function tooLarge(baseSeen: ActionObservation, branchSeen: ActionObservation): string[] {
  const blind = (ts: Trace[]) => ts.some(isTooLarge) && !ts.some(hasComparedBody);
  return pairRequests(real(baseSeen).traces, real(branchSeen).traces)
    .filter((g) => g.base.length && g.branch.length && (blind(g.base) || blind(g.branch)))
    .map(requestKey);
}

/**
 * The action's database work went unmeasured — counters exist, and a version's window could
 * not be read by them while the other's was read or could not be either: said, not skipped. A version
 * with no counters at all leaves nothing to say.
 */
export function unmeasured(base: ActionObservation, branch: ActionObservation): boolean {
  return !!(
    (base.unmeasured && (branch.db || branch.unmeasured)) ||
    (branch.unmeasured && base.db)
  );
}

/**
 * The rows a step only the branch could do
 * (base has no such element — nothing to compare) wrote, one item per table — «Writes · answers +1 row · after “Answer”
 * in branch only». `before`/`after` as a new table's item says them (an accept stands on them, not on the count);
 * `requests` — the step's, as N+1 names them, from the branch's `traces` of the step's window.
 */
export function branchStepFindings(
  traces: Trace[],
  rows: Record<string, number>,
  subject: string,
): BackendFinding[] {
  // An answer a scenario's step set is no request of the step (see `real`).
  const requests = requestsOf(
    pairRequests(
      [],
      traces.filter((t) => !t.answered),
    ),
  );
  return Object.entries(rows)
    .filter(([, n]) => n > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(
      ([table, n]): BackendFinding => ({
        kind: "writes",
        method: "",
        path: "",
        before: DB_WORDS.noWrite,
        after: DB_WORDS.write(table),
        detail: DB_WORDS.afterStep(subject),
        label: DB_WORDS.aloneTitle(table, n),
        only: "branch",
        requests,
      }),
    );
}

/** The traces of a wider span around the window, the window's own where there is none (see `ActionObservation.nearby`). */
const nearBase = (o: ActionObservation): Trace[] => o.nearby ?? o.traces;

/**
 * The writing requests one version sent to an address that did go through
 * (`isSentWrite`). Rows of the table cannot say it: one POST against two is 1 → 2 rows, under the `ROWS_*` threshold,
 * and the second row also moves the id of what the branch answers.
 */
const sentWrites = (ts: readonly Trace[]): number => ts.filter(isSentWrite).length;

/**
 * An address both versions wrote to, a different number of times in the action (a double submit: one POST against two),
 * exactly — one item of the existing «Writes», saying the request and the counts (`DB_WORDS.requestsLine`). The windows
 * of the two versions never line up: the version with more must have more than the other did in its wider span too,
 * span against span, so a request that fell just outside the other's window is not an extra, and neighbouring clicks
 * that take the other's span up with them hide none. Which key was pressed is not told by it: a handler that sends
 * nothing leaves no trace. Unlike the counters it knows its request, and leads to that one's file.
 */
function writeRequestFindings(groups: Group[], near: Group[]): BackendFinding[] {
  const wider = new Map(near.map((g) => [requestKey(g), g]));
  return groups.flatMap((g): BackendFinding[] => {
    const [b, n] = [sentWrites(g.base), sentWrites(g.branch)];
    if (b === 0 || n === 0 || b === n) return [];
    const [other, mine, more] =
      n > b ? (["base", "branch", n] as const) : (["branch", "base", b] as const);
    const span = wider.get(requestKey(g));
    if (sentWrites(span?.[other] ?? []) >= Math.max(more, sentWrites(span?.[mine] ?? [])))
      return [];
    const at = requestKey(g);
    return [
      {
        kind: "writes",
        method: "",
        path: "",
        before: at,
        after: DB_WORDS.requestsMoreOrFewer(at, n > b),
        detail: DB_WORDS.requestsLine(at, b, n),
        requests: [{ method: g.method, path: g.template }],
      },
    ];
  });
}

/**
 * Rows written per table, both ways: a new table, a table base wrote to and the branch
 * no longer does, and row counts far apart. `before`/`after` name the table and the direction
 * only — the counts are measurements and live in `detail` (an accepted item stays accepted).
 * `requests` — the action's, as N+1 names them: a write is the action's work as well.
 */
function writeFindings(
  base: Record<string, number>,
  branch: Record<string, number>,
  requests: ActionRequest[],
): BackendFinding[] {
  const out: BackendFinding[] = [];
  const at = (where: Record<string, number>, table: string) => Math.max(0, where[table] ?? 0);
  for (const table of [...new Set([...Object.keys(base), ...Object.keys(branch)])].sort()) {
    const [b, n] = [at(base, table), at(branch, table)];
    const write = DB_WORDS.write(table);
    const db = { kind: "writes", method: "", path: "", requests } as const;
    if (n > 0 && b === 0) {
      out.push({
        ...db,
        before: DB_WORDS.noWrite,
        after: write,
        detail: DB_WORDS.newTable(table, n),
      });
    } else if (b > 0 && n === 0) {
      out.push({
        ...db,
        before: write,
        after: DB_WORDS.writeGone(table),
        detail: DB_WORDS.goneLine(table, b),
      });
    } else if (farApart(b, n, ROWS_FACTOR, ROWS_EXTRA)) {
      out.push({
        ...db,
        before: write,
        after: DB_WORDS.moreOrFewer(table, n > b),
        detail: DB_WORDS.rowsLine(table, b, n),
      });
    }
  }
  return out;
}
