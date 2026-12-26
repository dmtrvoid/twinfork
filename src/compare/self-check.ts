// Self-checks of the list's consistency: claims that hold under any right logic of
// the list, so a breach is a signal of a logic error Twinfork itself cannot see — items that multiply, come back or
// lose their decision when the person only walks between pages. A leaf: only type imports, so a node script (the
// probe, scripts/self-check.ts) runs it without a build.
//
// The input is a run of snapshots of the screen (`SelfCheckSnap`, taken by the portal's read-only hook after each
// step of a walk). Only stable snapshots count (nothing held, paused, still read or out of step); two snapshots are
// compared only inside one epoch — the same commit of the branch and round of the review: a new commit changes the
// versions, and the list may change with it.
//
//   I1 A→B→A   back on a page seen before, no item of the list is gone, and the page shows the items it showed then.
//   I3 growth  back on a page seen before, the list has no item it did not have a step ago.
//   I4 kept    a decided item (accepted, sent to the agent) keeps its decision — an accept may turn «changed since
//              accepted», nothing else — and stays the same item: not dropped, not reborn under another key.
// The «Decide» journal's own (src/compare/decide-log.ts):
//   I6 returned   a decided item is not open again with no word of the person's — «changed since accepted» included,
//                 which I4 allows: to the person it is «came back without Undo» (`checkReturned`).
//   I7 same page  a step that wrote nothing in the versions (a tab, a disclosure, an anchor) does not grow «Decide» on its
//                 page — the journal's same-page line, the probe's click walk (scripts/self-check.ts --by click).
//   I8 first visit  the first visit of a page of the demo shows the items the oracle says it has (`checkFirstVisits`).

import type { WroteFact } from "../backend/types.js";
import type { MapEdit } from "../branchmap/types.js";
import type { ElementCode } from "./one-change.js";

/** One entry of the list as the check sees it: its key and what a person reads. */
export interface SelfCheckEntry {
  uid: string;
  kind: string;
  label: string;
  /** The line under the label: «Add expense → Create expense», a backend item's «before → after». Absent — an older build. */
  detail?: string;
  /** The page group of the list. */
  page: string;
  state: string | null;
  /** On screen now in both versions (element entries). */
  live?: boolean;
  gone?: boolean;
  /** The person's verdict from the review (`verdictOf`): accepted, changed, remark, fixed…; absent — none. */
  verdict?: string;
  /** Listed by «Decide» now (`matchesMark("unseen")` of its mark); absent — an older build: by `verdict`. */
  open?: boolean;
  /** The id of the person's newest message on it (a verdict, a remark, an undo); absent — none. */
  said?: string;
  /**
   * Where in the code the item stands, for the checks that measure the list against the branch's diff
   * (scripts/list-check.ts); null — known to have none, `why` says so. Absent — an older build.
   */
  code?: SelfCheckCode | { none: string };
  /** An element that is the echo of a data root (its uid): listed under the root and accepted with it. */
  under?: string;
  /** No edit of the branch explains it and it changes by itself (`placeOf`): shown on the page's noise line, no item. */
  itself?: true;
}

/**
 * The place in the code an item of the list stands for: an element's component (`ElementCode`) — the file as the dev
 * server serves it, its repo path when the branch changed it, the line its body starts at and the version it was read in —
 * or a data root's lines (`CodeRef`, branch side, repo path).
 */
export interface SelfCheckCode {
  /** element — the component above the element; data — the root's lines. */
  of: "element" | "data";
  /** The version whose code it is: an element only in base (removed) is drawn by base's code. */
  side: "base" | "branch";
  /** As served (element) or as the repo has it (data). */
  served: string;
  /** The repo path: the changed file it is (element), the root's file (data); null — the branch did not change it. */
  file: string | null;
  line: number;
  endLine?: number;
  /** The component or function. */
  name?: string;
  /** Of an element: by what of the component's markup it is on the page (`ElementCode.by`). */
  by?: ElementCode["by"];
}

/** The portal's read-only hook (portal/app/compare/self-check-snap.ts): the screen now, `step` — what led here. */
export const SELF_CHECK_GLOBAL = "__twinforkSelfCheck";
export type SelfCheckGlobal = { [SELF_CHECK_GLOBAL]?: (step?: string) => SelfCheckSnap };
/** The portal's read of what the versions wrote over a span (the keeper's `POST wrote`), for the probe's «Decide» lines. */
export const SELF_CHECK_WROTE = "__twinforkSelfCheckWrote";
export type SelfCheckWroteGlobal = {
  [SELF_CHECK_WROTE]?: (t0: number, t1: number) => Promise<WroteFact>;
};

/** The screen after one step of a walk. */
export interface SelfCheckSnap {
  /** ms since the epoch. */
  t: number;
  /** The step that led here, as the walk says it («address /projects»). */
  step: string;
  /** Path (+ search) of the top version. */
  path: string;
  /** The pages passed since the snapshot before, too quickly to be snapshots of their own (the «Decide» journal). */
  via?: string[];
  app: string | null;
  /** The branch's commit and the review's round: the versions are the same while it is. */
  epoch: string;
  /** Why the screen is not settled yet (held, paused, reading requests…); empty — stable. */
  unstable: string[];
  entries: SelfCheckEntry[];
  /** The «Decide» count, the chip's (`listCounts(…).unseen`: a group is one); absent — an older build. */
  decide?: number;
  /** «Decide» as its chip counts it (`decideUnits`): the records counted and the decisions; absent — an older build. */
  decideSet?: DecideSet;
  /** The review is made of the branch's edits: the items of the list are `decideSet.records`. Absent — not, or an older build. */
  byEdit?: true;
  /** Every file the branch changed, as the panel judges it now; absent — no branch map yet, or an older build. */
  files?: SelfCheckFile[];
  /** The branch's edits as the keeper cut them from its diff (branchmap/edits.ts); absent — none read, or an older build. */
  edits?: MapEdit[];
  /** Items (uids) no edit explains (`BranchMap.loose`). */
  loose?: string[];
}

/** A changed file on the branch map: whether it waits for the person, and why (`fileWaitOf`, review/counting.ts). */
export interface SelfCheckFile {
  path: string;
  /** seen, behind-action, unseen, backend, unlinked. */
  group: string;
  /** Why it waits; null — it waits for nothing: the person is told of it by its items or not at all. */
  wait: string | null;
  /** The runs of changed lines the panel says no item shows, new side, both ends in. */
  unshown?: Array<[number, number]>;
}

/** A record the chips count (review item, or an entry before the review): what it is and how it stands. */
export interface SelfCheckRecord {
  uid: string;
  kind: string;
  label: string;
  page: string;
  standing: "open" | "remark" | "accepted";
  verdict?: string;
  /** The id of the person's newest message on it. */
  said?: string;
  /** An edit of the branch: a difference of it, its own, is on screen now. */
  here?: true;
  /** An edit of the branch: the line under its name. */
  detail?: string;
}

export interface DecideSet {
  records: SelfCheckRecord[];
  /** The open decisions: a group of changes (its key) or one record (its uid), with the records in it. */
  units: Array<{ id: string; uids: string[] }>;
}

export type Invariant = "I1" | "I3" | "I4" | "I6" | "I7" | "I8";

export type ViolationKind =
  /** I1: an item of the list is not in it any more. */
  | "vanished"
  /** I1: the page shows an item now it did not show on the visit before. */
  | "appeared-on-page"
  /** I1: the page does not show an item it showed on the visit before. */
  | "vanished-from-page"
  /** I3: the list has an item it did not have a step ago. */
  | "grew"
  /** I4: a decided item has no decision any more (an accept not «changed» either). */
  | "undecided"
  /** I4: a decided item is not in the list any more. */
  | "decision-lost"
  /** I4: a decided item left and an item of the same kind, label, page and state came under another key. */
  | "reborn"
  /** I6: a decided item is open again with no word of the person's (its reason on the item). */
  | "returned"
  /** I7: «Decide» grew on the page after a step that wrote nothing. */
  | "same-page"
  /** I8: on its first visit the page shows an item the oracle does not have there… */
  | "first-visit-extra"
  /** I8: …or does not show one the oracle has. */
  | "first-visit-missing";

export interface ViolationItem {
  uid: string;
  kind: string;
  label: string;
  page: string;
  verdict?: string;
  /** I6: why it is open again. */
  reason?: string;
}

export interface Violation {
  invariant: Invariant;
  kind: ViolationKind;
  epoch: string;
  app: string | null;
  /** The page the breach is seen on, then the pages walked since the snapshot it is compared with. */
  pages: string[];
  /** Indexes of the two snapshots compared (`before` → `after`). */
  at: { before: number; after: number };
  items: ViolationItem[];
  /** For «reborn»: the items that came in their place. */
  instead?: ViolationItem[];
  /** The steps from the snapshot compared with to this one: enough to walk it again. */
  steps: string[];
}

const itemOf = (e: SelfCheckEntry): ViolationItem => ({
  uid: e.uid,
  kind: e.kind,
  label: e.label,
  page: e.page,
  ...(e.verdict ? { verdict: e.verdict } : {}),
});

/** The list is made of the branch's edits: its items are the records the count holds, the entries are their evidence. */
export const ofEdits = (s: SelfCheckSnap): boolean => s.byEdit === true;
const asEntry = (r: SelfCheckRecord): SelfCheckEntry => ({ ...r, state: null });

/** In the list as a row or under «Earlier states»: everything but an entry kept `gone` (its state no longer differs). */
const listed = (s: SelfCheckSnap) =>
  ofEdits(s)
    ? new Map((s.decideSet?.records ?? []).map((r) => [r.uid, asEntry(r)]))
    : new Map(s.entries.filter((e) => !e.gone).map((e) => [e.uid, e]));
/** On screen in both versions now. */
const shown = (s: SelfCheckSnap) =>
  ofEdits(s)
    ? new Map(
        (s.decideSet?.records ?? []).flatMap((r) => (r.here ? [[r.uid, asEntry(r)] as const] : [])),
      )
    : new Map(s.entries.filter((e) => e.live && !e.gone).map((e) => [e.uid, e]));
const missing = (from: Map<string, SelfCheckEntry>, inn: Map<string, SelfCheckEntry>) =>
  [...from.values()].filter((e) => !inn.has(e.uid));
/** A decision of the person's: accepted, or a remark to the agent (answered «done» it is `fixed`). */
const DECIDED = new Set(["accepted", "remark", "fixed"]);
const decided = (v: string | undefined) => v !== undefined && DECIDED.has(v);
/** What a decision may become on a walk: an accept whose item's content changed is `changed` (earlier states). */
const keeps = (was: string | undefined, now: string | undefined) =>
  decided(now) || (was === "accepted" && now === "changed");
const face = (e: SelfCheckEntry) => `${e.kind}␟${e.label}␟${e.page}␟${e.state ?? ""}`;

/** The breaches of I1, I3 and I4 over a walk's snapshots, in the order seen. */
export function checkSnaps(snaps: readonly SelfCheckSnap[]): Violation[] {
  const out: Violation[] = [];
  // Per epoch and app: the last stable snapshot (-1 — none yet), and the last stable snapshot of each page.
  let prev = -1;
  let scope = "";
  let lastOn = new Map<string, number>();
  snaps.forEach((s, k) => {
    if (s.unstable.length) return;
    const here = `${s.epoch}␟${s.app ?? ""}`;
    if (here !== scope) {
      scope = here;
      prev = -1;
      lastOn = new Map();
    }
    const seenAt = lastOn.get(s.path);
    /** Compared with snapshot `from`: the pages walked since and the steps to walk it again. */
    const since = (from: number) => ({
      epoch: s.epoch,
      app: s.app,
      at: { before: from, after: k },
      steps: snaps.slice(from + 1, k + 1).map((x) => x.step),
      pages: [s.path, ...new Set(snaps.slice(from + 1, k).map((x) => x.path))].filter(
        (p, i) => i === 0 || p !== s.path,
      ),
    });
    const push = (
      from: number,
      invariant: Invariant,
      kind: ViolationKind,
      items: SelfCheckEntry[],
      instead?: SelfCheckEntry[],
    ) => {
      if (items.length)
        out.push({
          ...since(from),
          invariant,
          kind,
          items: items.map(itemOf),
          ...(instead ? { instead: instead.map(itemOf) } : {}),
        });
    };
    if (prev >= 0) {
      const was = listed(snaps[prev] as SelfCheckSnap);
      const now = listed(s);
      const fresh = missing(now, was);
      // I4 on every step: a walk never takes a decision away.
      const lost = missing(was, now).filter((e) => decided(e.verdict));
      const undecided = [...was.values()].filter(
        (e) => decided(e.verdict) && now.has(e.uid) && !keeps(e.verdict, now.get(e.uid)?.verdict),
      );
      const lostFaces = new Set(lost.map(face));
      const freshFaces = new Set(fresh.map(face));
      const reborn = lost.filter((e) => freshFaces.has(face(e)));
      push(
        prev,
        "I4",
        "reborn",
        reborn,
        fresh.filter((f) => lostFaces.has(face(f))),
      );
      push(
        prev,
        "I4",
        "decision-lost",
        lost.filter((e) => !freshFaces.has(face(e))),
      );
      push(prev, "I4", "undecided", undecided);
      // I1 and I3 only back on a page seen before: a new page brings its items.
      if (seenAt !== undefined) {
        // A decided one is I4's.
        push(
          prev,
          "I1",
          "vanished",
          missing(was, now).filter((e) => !decided(e.verdict)),
        );
        push(prev, "I3", "grew", fresh);
        if (seenAt !== prev) {
          const then = shown(snaps[seenAt] as SelfCheckSnap);
          const nowShown = shown(s);
          push(seenAt, "I1", "appeared-on-page", missing(nowShown, then));
          push(seenAt, "I1", "vanished-from-page", missing(then, nowShown));
        }
      }
    }
    prev = k;
    lastOn.set(s.path, k);
  });
  return out;
}

/** What the demo's oracle says a page shows: [kind, label] of each item (`demo/branches/oracle.json` `pages[path].items`). */
export type PageExpect = Record<string, ReadonlyArray<readonly [string, string]>>;

/**
 * I8: the first stable snapshot of each page of `expect` in its epoch and app against the oracle — the element items on
 * screen (`live`, not data items) by kind and label, both ways. A page the oracle says nothing of is not checked.
 */
export function checkFirstVisits(snaps: readonly SelfCheckSnap[], expect: PageExpect): Violation[] {
  const out: Violation[] = [];
  const seen = new Set<string>();
  snaps.forEach((s, k) => {
    const want = expect[s.path];
    const key = `${s.epoch}␟${s.app ?? ""}␟${s.path}`;
    if (s.unstable.length || !want || seen.has(key)) return;
    seen.add(key);
    const faceOf = (kind: string, label: string) => `${kind}␟${label}`;
    const wanted = new Set(want.map(([kind, label]) => faceOf(kind, label)));
    // The oracle's items of a page are its element items: a data item is the data oracle's (e2e/lib/data.ts).
    // A value that changes by itself is no item of the page, whatever it says this time.
    const live = s.entries.filter((e) => e.live && !e.gone && e.kind !== "data" && !e.itself);
    const shown = new Set(live.map((e) => faceOf(e.kind, e.label)));
    const at = {
      epoch: s.epoch,
      app: s.app,
      pages: [s.path],
      at: { before: k, after: k },
      steps: [s.step],
    };
    const extra = live.filter((e) => !wanted.has(faceOf(e.kind, e.label))).map(itemOf);
    const missing = want
      .filter(([kind, label]) => !shown.has(faceOf(kind, label)))
      .map(([kind, label]) => ({ uid: "", kind, label, page: s.path }));
    if (extra.length) out.push({ ...at, invariant: "I8", kind: "first-visit-extra", items: extra });
    if (missing.length)
      out.push({ ...at, invariant: "I8", kind: "first-visit-missing", items: missing });
  });
  return out;
}

export interface SelfCheckSummary {
  snaps: number;
  stable: number;
  /** Stable snapshots on a page seen before in its epoch: where I1 and I3 had something to check. */
  revisits: number;
  violations: number;
  /** Breaches by invariant and kind, and the distinct items in them. */
  by: Record<string, { violations: number; items: number }>;
}

export function summarize(
  snaps: readonly SelfCheckSnap[],
  violations: readonly Violation[],
): SelfCheckSummary {
  const stable = snaps.filter((s) => !s.unstable.length);
  const seen = new Set<string>();
  let revisits = 0;
  for (const s of stable) {
    const key = `${s.epoch}␟${s.app ?? ""}␟${s.path}`;
    if (seen.has(key)) revisits++;
    seen.add(key);
  }
  const count = new Map<string, { violations: number; uids: Set<string> }>();
  for (const v of violations) {
    const k = `${v.invariant} ${v.kind}`;
    const b = count.get(k) ?? { violations: 0, uids: new Set<string>() };
    b.violations++;
    for (const i of v.items) b.uids.add(i.uid);
    count.set(k, b);
  }
  const by: SelfCheckSummary["by"] = Object.fromEntries(
    [...count].map(([k, b]) => [k, { violations: b.violations, items: b.uids.size }]),
  );
  return {
    snaps: snaps.length,
    stable: stable.length,
    revisits,
    violations: violations.length,
    by,
  };
}

/** The summary as one line of a walk's report. */
export function summaryLine(s: SelfCheckSummary): string {
  const parts = Object.entries(s.by).map(([k, b]) => `${k} ${b.violations}× (${b.items} items)`);
  const head = `self-check: ${s.violations} violations · ${s.stable}/${s.snaps} stable snapshots · ${s.revisits} revisits`;
  return parts.length ? `${head} — ${parts.join(", ")}` : head;
}
