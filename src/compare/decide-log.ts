// The «Decide» journal: every time the set of open items — what the «Decide»
// tab lists (`matchesMark("unseen")`: never looked at, «changed since accepted», fixed by the agent) — changes with no
// word of the person's, a line says how. Read only: it never touches the list or the screen. A leaf: only type imports,
// so the portal and the probe (scripts/self-check.ts) run the same rules.
//
// Input: the screen's snapshots (`SelfCheckSnap`, portal/app/compare/self-check-snap.ts), only stable ones. A snapshot is
// compared with the previous stable one; a page is «seen» once a stable snapshot was taken on it in the epoch (the
// branch's commit and the review's round) and app. The classes:
//   new-page   items came in on the first visit of a page: expected, written to see how many;
//   same-page  items came in on the page of the previous snapshot — after steps that wrote nothing (`check`);
//   back       items came in, or left with no decision, back on a page seen before — nothing written since that visit;
//   returned   a decided item (accepted, a remark) is open again with no word of the person's on it: «changed since
//              accepted», fixed by the agent, no verdict any more, or it left and an item of the same face came under
//              another key;
//   epoch      a new commit or round: the versions changed, the list may change with them.
// A person's word on an item (a new message of theirs in its thread — accept, undo, comment) takes that item out of
// every class. same-page and back need «nothing written» (`WroteFact`, the keeper's `POST wrote`): new data makes
// a list grow lawfully, and a false line is worse than a missed one — a part not known is no «nothing».

import type { WroteFact } from "../backend/types.js";
import type { SelfCheckEntry, SelfCheckRecord, SelfCheckSnap, Violation } from "./self-check.js";

export type DecideClass = "new-page" | "same-page" | "back" | "returned" | "epoch";

/** Why a decided item is open again. */
export type ReturnReason = "changed since accepted" | "fixed" | "undecided" | "key changed";

export interface DecideLineItem {
  uid: string;
  kind: string;
  label: string;
  page: string;
  /** Its verdict now (absent — none). */
  verdict?: string;
  /** returned: its verdict before; with «key changed» — the key it had. */
  was?: string;
  wasUid?: string;
  reason?: ReturnReason;
  /** The group of changes it is decided with (its key): «Decide» counts the group once. */
  unit?: string;
}

export interface DecideLine {
  /** ISO time of the snapshot that showed it. */
  t: string;
  class: DecideClass;
  /** What led here: the steps since the snapshot compared with, as the screen says them. */
  step: string;
  /** The page of the snapshot compared with, and the page now. */
  from: string;
  to: string;
  /** The pages passed between the two, too quickly to be snapshots of their own. */
  via?: string[];
  app: string | null;
  epoch: string;
  /** epoch: the epoch before. */
  wasEpoch?: string;
  /** Came into «Decide» (returned: came back). */
  items: DecideLineItem[];
  /** Left «Decide» with no decision meanwhile (a line is written for what came; on back, for what left too). */
  left?: DecideLineItem[];
  /** The «Decide» count (the chip) before and after; null — the snapshot did not say it. */
  decide: { before: number | null; after: number | null };
  /** What the versions wrote over the span checked: nothing, for same-page and back. */
  wrote?: WroteFact;
  /** The portal's tab that wrote it (two tabs of one pair write two journals' lines). */
  tab?: string;
}

/**
 * A line as the snapshots show it, and the span whose writes decide it: `need: "nothing"` — written only if the versions
 * wrote nothing then (same-page, back); `"note"` — written whatever they wrote, with it (returned).
 */
export interface DecideCandidate {
  line: DecideLine;
  check?: { t0: number; t1: number; need: "nothing" | "note" };
}

/** Every part of it known and empty: no writing request, no row grown, in either version. */
export const wroteNothing = (w: WroteFact | null | undefined): boolean =>
  !!w &&
  (["base", "branch"] as const).every(
    (s) => w.requests[s]?.length === 0 && w.rows[s] !== null && Object.keys(w.rows[s]).length === 0,
  );

/** The person's verdicts that take an item out of «Decide». */
const DECIDED = new Set(["accepted", "remark"]);
/** In «Decide» now: the portal says it (`open`); a snapshot of an older build — by its verdict. */
export const isOpen = (e: SelfCheckEntry): boolean =>
  e.open ?? !(e.verdict !== undefined && DECIDED.has(e.verdict));

/**
 * «Decide» of a snapshot: the records its chip counts and its open decisions (a group of changes is one). A snapshot
 * without `decideSet` (an older build, a hand-made one) — its list entries, each open one a decision of its own.
 */
function setOf(s: SelfCheckSnap): {
  records: Map<string, SelfCheckRecord>;
  units: Map<string, string[]>;
} {
  if (s.decideSet)
    return {
      records: new Map(s.decideSet.records.map((r) => [r.uid, r])),
      units: new Map(s.decideSet.units.map((u) => [u.id, u.uids])),
    };
  const records = new Map<string, SelfCheckRecord>();
  for (const e of s.entries) {
    const standing = isOpen(e) ? "open" : e.verdict === "remark" ? "remark" : "accepted";
    records.set(e.uid, {
      uid: e.uid,
      kind: e.kind,
      label: e.label,
      page: e.page,
      standing,
      ...(e.verdict ? { verdict: e.verdict } : {}),
      ...(e.said ? { said: e.said } : {}),
    });
  }
  const units = new Map(
    [...records.values()].filter((r) => r.standing === "open").map((r) => [r.uid, [r.uid]]),
  );
  return { records, units };
}

const face = (r: SelfCheckRecord) => `${r.kind}␟${r.label}␟${r.page}`;

const itemOf = (r: SelfCheckRecord, unit?: string): DecideLineItem => ({
  uid: r.uid,
  kind: r.kind,
  label: r.label,
  page: r.page,
  ...(r.verdict ? { verdict: r.verdict } : {}),
  ...(unit && unit !== r.uid ? { unit } : {}),
});

/** The person said something on the record between the two snapshots: whatever it did to «Decide» is theirs. */
const spoke = (was: SelfCheckRecord | undefined, now: SelfCheckRecord | undefined) =>
  (was?.said ?? "") !== (now?.said ?? "");

/**
 * The decided records of `prev` open again in `now` with no word of the person's — by uid, or under another key (a
 * decided record gone, an open one of the same kind, label and page come). Same epoch assumed.
 */
export function returnedBetween(prev: SelfCheckSnap, now: SelfCheckSnap): DecideLineItem[] {
  const was = setOf(prev).records;
  const is = setOf(now).records;
  const out: DecideLineItem[] = [];
  for (const [uid, r] of was) {
    if (r.standing === "open") continue;
    const n = is.get(uid);
    if (n) {
      if (n.standing !== "open" || spoke(r, n)) continue;
      const reason = RETURN_REASON[n.verdict ?? ""] ?? "undecided";
      out.push({ ...itemOf(n), ...(r.verdict ? { was: r.verdict } : {}), reason });
      continue;
    }
    // Gone: an open record of its face under a key `prev` did not have.
    const twin = [...is.values()].find(
      (x) => x.standing === "open" && !was.has(x.uid) && face(x) === face(r),
    );
    if (twin)
      out.push({
        ...itemOf(twin),
        ...(r.verdict ? { was: r.verdict } : {}),
        wasUid: uid,
        reason: "key changed",
      });
  }
  return out;
}

/**
 * I6 over a walk's snapshots: each stable snapshot against the stable one before it in the same epoch and app — the
 * decided records open again with no word of the person's, a breach each step.
 */
export function checkReturned(snaps: readonly SelfCheckSnap[]): Violation[] {
  const out: Violation[] = [];
  let prev = -1;
  snaps.forEach((s, k) => {
    if (s.unstable.length) return;
    const p = snaps[prev];
    if (p && scopeOf(p) === scopeOf(s)) {
      const items = returnedBetween(p, s);
      if (items.length)
        out.push({
          invariant: "I6",
          kind: "returned",
          epoch: s.epoch,
          app: s.app,
          pages: [s.path, ...(p.path !== s.path ? [p.path] : [])],
          at: { before: prev, after: k },
          items: items.map((i) => ({
            uid: i.uid,
            kind: i.kind,
            label: i.label,
            page: i.page,
            ...(i.verdict ? { verdict: i.verdict } : {}),
            ...(i.reason ? { reason: i.reason } : {}),
          })),
          steps: snaps.slice(prev + 1, k + 1).map((x) => x.step),
        });
    }
    prev = k;
  });
  return out;
}

/** I7 out of the journal's lines: a same-page line (written only once the versions wrote nothing) is a breach. */
export function samePageViolations(lines: readonly DecideLine[]): Violation[] {
  return lines
    .filter((l) => l.class === "same-page")
    .map((l) => ({
      invariant: "I7" as const,
      kind: "same-page" as const,
      epoch: l.epoch,
      app: l.app,
      pages: [l.to],
      at: { before: -1, after: -1 },
      items: l.items.map(({ uid, kind, label, page }) => ({ uid, kind, label, page })),
      steps: [l.step],
    }));
}

/** Why a record is open again, by its verdict now; any other — its decision is gone. */
const RETURN_REASON: Record<string, ReturnReason> = {
  changed: "changed since accepted",
  fixed: "fixed",
};

/** The scope of a snapshot: lists compare only inside one epoch and app. */
const scopeOf = (s: SelfCheckSnap) => `${s.epoch}␟${s.app ?? ""}`;

export class DecideWatch {
  private prev: SelfCheckSnap | null = null;
  /** scope␟path → the time of the last stable snapshot there. */
  private visits = new Map<string, number>();

  /**
   * The lines of a snapshot: its candidates, each settled by what the versions wrote over its span (`wrote`; one that
   * throws or cannot say — not known). The one way the portal's journal and the probe take a snapshot.
   */
  async feed(
    s: SelfCheckSnap,
    wrote: (span: { t0: number; t1: number }) => Promise<WroteFact | null>,
  ): Promise<DecideLine[]> {
    const out: DecideLine[] = [];
    // The candidates are taken now, before any wait: the next snapshot is compared with this one.
    for (const c of this.next(s)) {
      const { check } = c;
      const w = check
        ? await Promise.resolve()
            .then(() => wrote({ t0: check.t0, t1: check.t1 }))
            .catch(() => null)
        : null;
      const line = settle(c, w);
      if (line) out.push(line);
    }
    return out;
  }

  /** The candidates of a snapshot (an unstable one gives none and is not remembered). */
  next(s: SelfCheckSnap): DecideCandidate[] {
    if (s.unstable.length) return [];
    const prev = this.prev;
    const visitKey = (path: string) => `${scopeOf(s)}␟${path}`;
    const seenAt = this.visits.get(visitKey(s.path));
    // A page passed on the way unseen before: its first visit, too, may have changed «Decide».
    const via = (s.via ?? []).filter((p) => p !== s.path);
    const firstOnTheWay = via.some((p) => !this.visits.has(visitKey(p)));
    this.prev = s;
    for (const p of via) this.visits.set(visitKey(p), s.t);
    this.visits.set(visitKey(s.path), s.t);
    if (!prev || prev.app !== s.app) return [];
    const base = (cls: DecideClass, items: DecideLineItem[]): DecideLine => ({
      t: new Date(s.t).toISOString(),
      class: cls,
      step: s.step,
      from: prev.path,
      to: s.path,
      app: s.app,
      epoch: s.epoch,
      items,
      decide: { before: prev.decide ?? null, after: s.decide ?? null },
    });
    const was = setOf(prev);
    const is = setOf(s);
    /** A decision of `set` none of whose records the person spoke on between the two. */
    const silent = (uids: string[]) =>
      uids.every((uid) => !spoke(was.records.get(uid), is.records.get(uid)));
    const itemsOf = (set: typeof is, id: string) =>
      (set.units.get(id) ?? []).flatMap((uid) => {
        const r = set.records.get(uid);
        return r ? [itemOf(r, id)] : [];
      });
    const came = [...is.units].filter(([id, uids]) => !was.units.has(id) && silent(uids));
    const went = [...was.units].filter(([id, uids]) => !is.units.has(id) && silent(uids));
    if (prev.epoch !== s.epoch) {
      if (!came.length && !went.length) return [];
      const left = went.flatMap(([id]) => itemsOf(was, id));
      return [
        {
          line: {
            ...base(
              "epoch",
              came.flatMap(([id]) => itemsOf(is, id)),
            ),
            wasEpoch: prev.epoch,
            ...(left.length ? { left } : {}),
          },
        },
      ];
    }
    const out: DecideCandidate[] = [];
    const returned = returnedBetween(prev, s);
    if (returned.length)
      out.push({
        line: base("returned", returned),
        check: { t0: prev.t, t1: s.t, need: "note" },
      });
    // A decision whose every record came back is told by «returned».
    const back = new Set(returned.map((r) => r.uid));
    const fresh = came
      .filter(([, uids]) => !uids.every((uid) => back.has(uid)))
      .flatMap(([id]) => itemsOf(is, id));
    // What left «Decide» meanwhile goes with a line, so a regrouping reads whole (two decisions out, their group in).
    const left = went.flatMap(([id]) => itemsOf(was, id));
    const line = (cls: DecideClass): DecideLine => ({
      ...base(cls, fresh),
      ...(via.length ? { via } : {}),
      ...(left.length ? { left } : {}),
    });
    if (seenAt === undefined || firstOnTheWay) {
      if (fresh.length) out.push({ line: line("new-page") });
    } else if (prev.path === s.path && !via.length) {
      if (fresh.length)
        out.push({ line: line("same-page"), check: { t0: prev.t, t1: s.t, need: "nothing" } });
    } else if (fresh.length || left.length)
      out.push({ line: line("back"), check: { t0: seenAt, t1: s.t, need: "nothing" } });
    return out;
  }
}

/** The line a candidate gives once the writes of its span are known (null — not asked or not known); null — none. */
export function settle(c: DecideCandidate, wrote: WroteFact | null): DecideLine | null {
  if (!c.check) return c.line;
  if (c.check.need === "nothing" && !wroteNothing(wrote)) return null;
  return wrote ? { ...c.line, wrote } : c.line;
}

export interface DecideSummary {
  lines: number;
  by: Partial<Record<DecideClass, { lines: number; items: number }>>;
}

/** The journal's lines counted by class: lines, and the distinct items in them. */
export function summarizeDecide(lines: readonly DecideLine[]): DecideSummary {
  const by: DecideSummary["by"] = {};
  const uids = new Map<DecideClass, Set<string>>();
  for (const l of lines) {
    const b = by[l.class] ?? { lines: 0, items: 0 };
    b.lines++;
    const u = uids.get(l.class) ?? new Set<string>();
    for (const i of [...l.items, ...(l.left ?? [])]) u.add(i.uid);
    uids.set(l.class, u);
    b.items = u.size;
    by[l.class] = b;
  }
  return { lines: lines.length, by };
}

/** The summary as one line («decide: 3 lines — new-page 2 (5 items), back 1 (1 item)»). */
export function decideSummaryLine(s: DecideSummary): string {
  const parts = Object.entries(s.by).map(([k, b]) => `${k} ${b.lines} (${b.items} items)`);
  return `decide: ${s.lines} lines${parts.length ? ` — ${parts.join(", ")}` : ""}`;
}
