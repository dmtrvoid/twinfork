// Backend observation of the compare session: which span of time each action took in each
// version (a mirrored action from both agents' clocks; a page opened by address until both
// versions settled on it), what the controller should send to the pair keeper, and how the
// keeper's findings and the schema diff become list entries. No DOM, no network: the session
// feeds it events, the controller carries out its effects.
import type {
  ActionShapes,
  BackendFinding,
  ObservedAction,
  SchemaChange,
  SchemaObject,
} from "../backend/types.js";
import type { VersionDocument } from "../document.js";
import { API_WORDS, DB_WORDS, SCHEMA_WORDS } from "../text/backend-words.js";
import { templateOf } from "../text/ids.js";
import { ACTION_MAX_MS, NAV_QUIET_MS, NAV_WINDOW_MS } from "../text/rules.js";
import { SIDES, type Side } from "../types.js";
import { type BackendEntry, isActionItem, type SchemaEntry, withoutQuery } from "./list.js";
import type { LoginState } from "./protocol.js";
import type { Route } from "./steps.js";

/**
 * What the controller sends to the pair keeper: one observed action, its time spans in both versions
 * and their marks — the keeper's `POST /actions` takes it whole (ObservedAction).
 */
export type Effect = { type: "observe" } & ObservedAction;

type Span = { t0: number; t1?: number };

/** Led windows kept (see `Led`): a bound, not an expectation — each is gone within ACTION_MAX_MS. */
const MAX_LED = 50;

/**
 * How long a version's auto login is the agent's business — from «trying» to the first
 * snapshot after it that is not «trying» (the app page after the redirect, or the form after a
 * failure); «failed» ends it at once. Kept as long as a window could still reach back to it.
 */
type SignIn = { side: Side; from: number; to: number | null };

/**
 * A version's last document: the address it opened and when its load began (its page was asked
 * for, else served). `claimed` — a page load's window already has it: it begins no other.
 */
type Doc = { path: string; at: number; claimed: boolean };

/** A page load being observed; each version's span begins at its own document where it can. */
interface Load {
  act: number;
  path: string;
  until: number;
  t0: Record<Side, number>;
  /** The version's document of this load is known (it began the span, or came within it). */
  has: Record<Side, boolean>;
}

interface Watched {
  leader: Side;
  /** The leader names the action by its own number; the other version by the session's. */
  leaderAct: number;
  spans: Partial<Record<Side, Span>>;
}

/**
 * An action of the leading version in its own window.
 * Done there only (`only`: not repeated in the other version, or mirroring off), it is observed alone: what it wrote to
 * that version's database is the pair keeper's to remember. The window ends (`t1`) when the version does
 * something else — its next action, a step repeated in it from the other one; not at its network's quiet: an autosave,
 * a long request, a job from a queue write later, and a page that goes never says «settled». Nothing of the kind for
 * ACTION_MAX_MS — it ends then. A new document in either version does not end it — the step's request may write
 * after the reload — but has it measured up to that moment (`seen`): its answers are read next, and the keeper is to
 * know by then what the step wrote so far; the keeper counts the window once however often it is measured.
 */
interface Led {
  side: Side;
  t0: number;
  t1?: number;
  /** The latest new document heard while the window was open. */
  seen?: number;
  /**
   * Done in `side` only: the session's number of its observation, and the step as the list says it; `noElement` —
   * the other version has no such element (what it wrote is the version's alone).
   */
  only?: { act: number; step: string; noElement?: { subject: string } };
}

export class Observation {
  /**
   * @param performedInBoth a mirrored action the other version performed too — when it
   *   began in each version (the data chain compares two versions' answers only within one such window).
   */
  constructor(private readonly performedInBoth: (at: Record<Side, number>) => void = () => {}) {}

  /** Mirrored actions whose spans are still open, by the session's act. */
  private watched = new Map<number, Watched>();
  /** The leader's act → the session's act, for the leader's «settled». */
  private byLeader = new Map<string, number>();
  private nav: Load | null = null;
  /** Each version's last document (see `document`). */
  private docs: Partial<Record<Side, Doc>> = {};
  /** Where each version's last page load window began: an older document begins no later one. */
  private lastStart: Record<Side, number> = { base: -Infinity, branch: -Infinity };
  private lastSnapAt = 0;
  /** The way to repeat each observed action: its backend entries carry it as their route. */
  private routes = new Map<number, Route>();
  private effects: Effect[] = [];
  private signIns: SignIn[] = [];
  /** The leading version's own windows of its latest actions (see `Led`), oldest first. */
  private led: Led[] = [];
  /** What the keeper said of the shapes of each page's requests (`shapesOn`), by the page without its query. */
  private readonly shapes = new Map<string, { compared: Set<string>; uncompared: Set<string> }>();

  // ---------- events ----------

  /**
   * The leading version did an action begun at `t0` (the windows of its earlier ones
   * end there); whether it was done there only is said later (`alone`), or never.
   */
  lead(side: Side, t0: number) {
    this.ledEnd(side, t0);
    this.led.push({ side, t0 });
    if (this.led.length > MAX_LED) this.led.shift();
  }

  /**
   * The action of `side` begun at `t0` was done there only: once its window is closed, the pair keeper is asked what it
   * wrote there (`Effect` with `only`). `act` — the session's number of that observation; `step` — «click “Pay”»;
   * `noElement` — mirroring was on and the other version has no such element; its `subject` is
   * what the step acted on.
   */
  alone(side: Side, t0: number, step: string, act: number, noElement?: { subject: string }) {
    const l = this.lastLed((x) => x.side === side && x.t0 === t0 && !x.only);
    if (!l) return;
    l.only = { act, step, ...(noElement ? { noElement } : {}) };
    if (l.t1 !== undefined) this.observeAlone(l, l.t1);
    else if (l.seen !== undefined) this.measureAlone(l, l.seen);
  }

  /** The windows of `side` still open end at `t1`: it does something else. */
  private ledEnd(side: Side, t1: number) {
    const open = this.led.filter((l) => l.side === side && l.t1 === undefined);
    for (const l of open) {
      l.t1 = Math.max(l.t0, t1);
      if (l.only) this.observeAlone(l, l.t1);
    }
  }

  /** The latest led window that `ok` takes (a new document numbers its actions anew). */
  private lastLed(ok: (l: Led) => boolean): Led | undefined {
    for (let i = this.led.length - 1; i >= 0; i--) {
      const l = this.led[i];
      if (l && ok(l)) return l;
    }
    return undefined;
  }

  /** A closed window of an action done in one version only goes to the keeper (see `measureAlone`). */
  private observeAlone(l: Led, t1: number) {
    this.led = this.led.filter((x) => x !== l);
    this.measureAlone(l, t1);
  }

  /** The window of an action done in one version only, up to `t1`, goes to the keeper — unless an auto login fell into it. */
  private measureAlone(l: Led, t1: number) {
    const only = l.only;
    const w = { t0: l.t0, t1: Math.max(l.t0, t1) };
    if (!only || this.signingIn(w.t0, w.t1)) return;
    this.effects.push({
      type: "observe",
      act: only.act,
      windows: { base: w, branch: w },
      oneSided: true,
      only: { side: l.side, step: only.step },
      ...(only.noElement ? { noElement: only.noElement } : {}),
    });
  }

  /** A mirrored action started in the leader at `t0`; `route` repeats it. */
  action(act: number, leader: Side, leaderAct: number, t0: number, route: Route) {
    this.watched.set(act, { leader, leaderAct, spans: { [leader]: { t0 } } });
    this.byLeader.set(`${leader}:${leaderAct}`, act);
    this.routes.set(act, route);
  }

  /** The other version performed it, starting at `t0`. */
  performed(act: number, side: Side, t0: number) {
    // A step done in that version: its own window ends here.
    this.ledEnd(side, t0);
    const w = this.watched.get(act);
    if (!w) return;
    w.spans[side] = { t0 };
    const { base, branch } = w.spans;
    if (base && branch) this.performedInBoth({ base: base.t0, branch: branch.t0 });
  }

  /** The other version could not perform it: nothing to compare. */
  dropped(act: number) {
    const w = this.watched.get(act);
    if (w) this.byLeader.delete(`${w.leader}:${w.leaderAct}`);
    this.watched.delete(act);
    this.routes.delete(act);
  }

  /** A version's network went quiet after an action (`act` in that version's numbering). */
  settled(side: Side, act: number, t1: number) {
    const mine = this.byLeader.get(`${side}:${act}`);
    const key = mine ?? act;
    const w = this.watched.get(key);
    // The leader always speaks its own numbering: a session act from it is someone else's.
    if (!w || (mine === undefined && w.leader === side)) return;
    const span = w.spans[side];
    if (!span) return;
    span.t1 = t1;
    const { base: b, branch: r } = w.spans;
    if (b?.t1 === undefined || r?.t1 === undefined) return;
    this.watched.delete(key);
    this.byLeader.delete(`${w.leader}:${w.leaderAct}`);
    this.observe(key, { base: { t0: b.t0, t1: b.t1 }, branch: { t0: r.t0, t1: r.t1 } }, true);
  }

  /**
   * What a version's agent says about its auto login (a «login» message, or the state a
   * snapshot carries — `snapshot` true). Its requests and writes are not the person's action.
   */
  login(side: Side, state: LoginState, now: number, snapshot = false) {
    const open = this.signIns.find((x) => x.side === side && x.to === null);
    if (state === "trying") {
      if (!open) this.signIns.push({ side, from: now, to: null });
    } else if (open && (snapshot || state === "failed")) {
      open.to = now;
    }
    // Spans no window can reach any more are forgotten.
    this.signIns = this.signIns.filter((x) => x.to === null || now - x.to < ACTION_MAX_MS);
  }

  /** Was either version signing in at any moment of `t0`…`t1`, or is it still? */
  private signingIn(t0: number, t1: number): boolean {
    return this.signIns.some((x) => x.from <= t1 && (x.to === null || x.to >= t0));
  }

  /** A closed window goes to the keeper — unless a version's auto login fell into it. */
  private observe(act: number, windows: Effect["windows"], oneSided: boolean, timedOut = false) {
    const t0 = Math.min(windows.base.t0, windows.branch.t0);
    const t1 = Math.max(windows.base.t1, windows.branch.t1);
    if (this.signingIn(t0, t1)) {
      this.routes.delete(act);
      return;
    }
    this.effects.push({
      type: "observe",
      act,
      windows,
      oneSided,
      ...(timedOut ? { timedOut: true as const } : {}),
    });
  }

  /**
   * The versions were sent to `path` by address: the page load is observed like an action. `at` —
   * when the leading version's page began (its document's epoch, or the agent's time of an
   * in-app navigation): the previous page's window ends there and this one starts there, however
   * late the portal heard of it. Without it (a page no proxy stamped) the previous window ends now
   * and this one starts 100 ms before.
   */
  navigated(act: number, path: string, now: number, route: Route, at?: number) {
    const start = at ?? now - 100;
    // The other version may have got its document of this page first (the frames load at once):
    // its span begins there, and its previous page's ends there.
    const t0 = {
      base: this.ownStart("base", path, start),
      branch: this.ownStart("branch", path, start),
    };
    // Without the page's start (no proxy stamped it) the previous page ends now.
    const end = (side: Side) => (t0[side] !== start ? t0[side] : (at ?? now));
    this.closeNav(now, null, true, { base: end("base"), branch: end("branch") });
    const load: Load = {
      act,
      path,
      until: now + NAV_WINDOW_MS,
      t0,
      has: { base: false, branch: false },
    };
    for (const side of SIDES) this.take(load, side);
    this.lastStart = t0;
    this.nav = load;
    this.routes.set(act, route);
  }

  /** The load takes the version's last document if it is that page's, its first there, and not older. */
  private take(load: Load, side: Side) {
    const doc = this.docs[side];
    if (!doc || doc.claimed || load.has[side] || doc.path !== load.path) return;
    if (doc.at < load.t0[side]) return;
    doc.claimed = true;
    load.has[side] = true;
  }

  /**
   * Where `side`'s span of a load of `path` begins — at its own
   * document of that page, if it began before the leader's `start`: no window has it yet, it is
   * newer than the side's last window, and no further back than a load is observed (NAV_WINDOW_MS).
   */
  private ownStart(side: Side, path: string, start: number): number {
    const doc = this.docs[side];
    if (!doc || doc.claimed || doc.path !== path || doc.at >= start) return start;
    if (doc.at <= this.lastStart[side] || start - doc.at > NAV_WINDOW_MS) return start;
    return doc.at;
  }

  /**
   * A version's new document, its load begun at `loadFrom` (its page asked for, else served —
   * src/document.ts). The load being observed takes it if it is that page's and the first of the
   * version's there; otherwise it may begin the version's span of the next load (`navigated`). A
   * document no proxy stamped, or whose address is not a URL, begins no span of its own. `now` — when
   * it is heard: the windows of steps still open are measured up to there (see `Led`) — its answers are read next, and the pair keeper is to know by then what those steps wrote.
   */
  document(
    side: Side,
    { path, loadFrom }: Pick<VersionDocument, "path" | "loadFrom">,
    now: number,
  ) {
    for (const l of this.led.filter((x) => x.t1 === undefined)) {
      l.seen = now;
      this.measureAlone(l, now);
    }
    if (path === null || loadFrom === null) return;
    this.docs[side] = { path, at: loadFrom, claimed: false };
    if (this.nav) this.take(this.nav, side);
  }

  /** A version's snapshot; `login` — the state it carries (see `login`). */
  snapshot(now: number, side?: Side, login?: LoginState) {
    this.lastSnapAt = now;
    if (side && login) this.login(side, login, now, true);
  }

  /** The clock: a page load's span ends when both versions settled on it, or time is up. */
  tick(now: number, at: Record<Side, string | null>) {
    this.closeNav(now, at, false);
    for (const [act, w] of this.watched) {
      const t0 = w.spans[w.leader]?.t0 ?? now;
      if (now - t0 >= ACTION_MAX_MS) this.dropped(act);
    }
    // A led window nothing ended for ACTION_MAX_MS ends now; one nobody said was done alone is forgotten.
    for (const l of this.led.filter((x) => now - x.t0 >= ACTION_MAX_MS)) {
      if (l.only && l.t1 === undefined) this.observeAlone(l, now);
      else this.led = this.led.filter((x) => x !== l);
    }
  }

  /** `end` — where a window closed by the next navigation ends in each version (see `navigated`); else `now`. */
  private closeNav(
    now: number,
    at: Record<Side, string | null> | null,
    force: boolean,
    end?: Record<Side, number>,
  ) {
    const w = this.nav;
    if (!w) return;
    const settled =
      !!at && SIDES.every((s) => at[s] === w.path) && now - this.lastSnapAt >= NAV_QUIET_MS;
    if (!force && !settled && now < w.until) return;
    this.nav = null;
    const span = (side: Side) => ({ t0: w.t0[side], t1: Math.max(w.t0[side], end?.[side] ?? now) });
    // The versions reach a page by different means (router, reload): only requests both made
    // are compared for it.
    this.observe(w.act, { base: span("base"), branch: span("branch") }, false, !force && !settled);
  }

  /** What the controller has to send to the pair keeper. */
  drain(): Effect[] {
    const e = this.effects;
    this.effects = [];
    return e;
  }

  clear() {
    this.watched.clear();
    this.byLeader.clear();
    this.routes.clear();
    this.nav = null;
    this.docs = {};
    this.lastStart = { base: -Infinity, branch: -Infinity };
    this.effects = [];
    this.signIns = [];
    this.led = [];
    this.shapes.clear();
  }

  // ---------- entries ----------

  /** The page an action was on: where its way to repeat it ends. */
  private whereOf(act: number, fallbackPath: string): string {
    const steps = this.routes.get(act)?.steps;
    return steps?.[steps.length - 1]?.urlAfter ?? fallbackPath;
  }

  /**
   * The keeper's word on which requests of an action had their answers' shapes compared, added
   * to its page's; before `entries`, which forgets the action's route. Gives the pages with something compared and
   * every request seen there compared by some window (a request can fall in one version's window, then the other's).
   */
  shapesOn(act: number, shapes: ActionShapes | undefined, fallbackPath: string): string[] {
    if (shapes) {
      const page = withoutQuery(this.whereOf(act, fallbackPath));
      const seen = this.shapes.get(page) ?? { compared: new Set(), uncompared: new Set() };
      for (const r of shapes.compared) seen.compared.add(r);
      for (const r of shapes.uncompared) seen.uncompared.add(r);
      this.shapes.set(page, seen);
    }
    return [...this.shapes]
      .filter(([, s]) => s.compared.size > 0 && [...s.uncompared].every((r) => s.compared.has(r)))
      .map(([page]) => page);
  }

  /** The keeper's findings for an action, as list entries with the way to repeat it. */
  entries(act: number, findings: BackendFinding[], fallbackPath: string): BackendEntry[] {
    const route = this.routes.get(act) ?? null;
    const where = this.whereOf(act, fallbackPath);
    this.routes.delete(act);
    // The backend's template knows ids by their shape and a slug right after a collection; a slug
    // elsewhere (`/api/people/ann-lee`) is an id when the page's address names it — the classifier's
    // name of a path (text/ids.ts), so one request is one entry whichever page's window found it.
    const tpl = (p: string) => templateOf(p, where);
    return findings.map((f): BackendEntry => {
      const path = tpl(f.path);
      const action = isActionItem(f);
      const at = `${f.method} ${path}`;
      // What the branch did alone is named as it is.
      const label =
        f.label ??
        (!action
          ? f.only
            ? API_WORDS.newRequest(at)
            : at
          : f.kind === "queries"
            ? DB_WORDS.queriesTitle(where)
            : DB_WORDS.writesTitle(where));
      return {
        uid: `api␟${f.kind}␟${action ? tpl(where) : at}␟${f.kind === "writes" ? f.after : ""}`,
        kind: f.kind,
        label,
        detail: f.detail,
        // The page the action was on (review format 2: a path, never the group's name).
        page: where,
        state: null,
        route,
        method: f.method,
        path,
        before: f.before,
        after: f.after,
        ...(f.requests && {
          requests: f.requests.map((r) => ({ method: r.method, path: tpl(r.path) })),
        }),
        ...(f.only ? { only: f.only } : {}),
        ...(f.checked !== undefined ? { checked: f.checked } : {}),
        ...(f.lost ? { lost: f.lost } : {}),
      };
    });
  }
}

/** Every kind of schema object has its word (src/text/backend-words.ts). */
const SCHEMA_WHAT: Record<SchemaObject, string> = SCHEMA_WORDS.what;

/** The schema diff of the pair's databases: one entry per change. */
export function schemaEntries(changes: SchemaChange[]): SchemaEntry[] {
  return changes.map((c) => {
    const done = (c.what === "rls" ? SCHEMA_WORDS.switched : SCHEMA_WORDS.done)[c.change];
    return {
      uid: `schema␟${c.what}␟${c.object}`,
      kind: "schema",
      // A rename reads «Column Task.dueDate → Task.deadline · renamed · timestamp(3)».
      label: SCHEMA_WORDS.label(SCHEMA_WHAT[c.what], c.object, c.from),
      detail:
        c.change === "changed"
          ? SCHEMA_WORDS.changed(c.before ?? "", c.after ?? "")
          : SCHEMA_WORDS.line(done, c.after ?? c.before),
      // No page shows the schema (review format 2: no group's name in `page`).
      page: "",
      state: null,
      route: null,
      object: c.object,
      change: c.change,
      ...(c.from !== undefined ? { from: c.from } : {}),
      ...(c.before !== undefined ? { before: c.before } : {}),
      ...(c.after !== undefined ? { after: c.after } : {}),
    };
  });
}
