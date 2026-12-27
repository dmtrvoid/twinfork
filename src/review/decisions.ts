// The review counted in decisions. One unit on every screen,
// in the CLI, in a refusal and in a commit message: what the head of the panel says. A group of changes is one decision
// (src/compare/groups.ts keeps the rule of grouping), a step that stands under its element is decided
// with it (src/compare/step-cause.ts), every other item — one. The keeper does not see the screen, so the units are read
// from the review's own subjects (a subject IS the list's entry, `Subject = Entry | …`), not from a DOM.
// Pure. `readiness` (thread.ts) calls it with the review's items; no reader keeps a fold of its own.
import { type Group, groupsOf } from "../compare/groups.js";
import type { Entry } from "../compare/list.js";
import { stepCauses } from "../compare/step-cause.js";
import type { DecisionCount, ReviewItem } from "./types.js";

/** How a record the count holds stands, item by item: the flags the units are made of. */
export interface HeldItem {
  /** Accepted (`verdictOf`): an open objection does not take it back — it holds the merge in `open`. */
  accepted: boolean;
  /** Holds the merge: not accepted, or an open objection. */
  open: boolean;
  /** Accepted in an earlier round and not seen in this one. */
  recheck: boolean;
  /** Under «Earlier states», nobody said a word on it. */
  quiet: boolean;
  /** The person's comment on it waits for the agent: there is nothing for them to do. */
  said?: boolean;
}

/**
 * The review's items as the list's entries, for the rule of grouping: the stored subject with the item's id, and a record that
 * left the diff marked `gone` (it is no member of a group then). Files and tasks are no entries.
 */
export function entriesOf(items: readonly ReviewItem[]): Entry[] {
  return items.flatMap((i): Entry[] => {
    const s = i.subject;
    if (s.kind === "file" || s.kind === "task" || s.kind === "edit") return [];
    return [{ ...s, uid: i.id, ...(i.gone !== undefined ? { gone: true as const } : {}) }];
  });
}

/** What the list's rules say of `entries`: the groups of changes and the element each step stands under. */
interface Reading {
  groups: ReturnType<typeof groupsOf>;
  causes: ReturnType<typeof stepCauses>;
}

/**
 * The reading is a pure function of the entries, and the rule of grouping is not cheap on a big group (a group of 300 members
 * costs about half a second, 600 — several): the keeper reads it on every write to the review, and a verdict changes no
 * entry. So the last few readings are kept, by the entries' own text (a few hundred KB at most).
 */
const READINGS = new Map<string, Reading>();
const KEPT = 4;

function readingOf(entries: readonly Entry[]): Reading {
  const key = JSON.stringify(entries);
  const known = READINGS.get(key);
  if (known) return known;
  const reading = { groups: groupsOf(entries), causes: stepCauses(entries) };
  READINGS.set(key, reading);
  for (const old of READINGS.keys()) {
    if (READINGS.size <= KEPT) break;
    READINGS.delete(old);
  }
  return reading;
}

/** Every step done in one version that stands under an element of `entries`: step id → that element's id (`stepCauses`, read once). */
export const stepCausesOf = (entries: readonly Entry[]): ReadonlyMap<string, string> =>
  readingOf(entries).causes;

/** The decision an item is part of (`decisionOf`): its key, and for a group's decision the group and its held members. */
export interface DecisionUnit {
  /** One per decision: the group's own key (`group␟…`), the block's, an element's id for the steps under it, else the item's id. */
  key: string;
  group?: { of: Group; held: number };
  /** Of «Nothing differs», accepted as one: how many of its rows are held. */
  block?: number;
}

/** The one decision of «Nothing differs». */
const BLOCK = "block␟same";

/**
 * The one rule of «which decision is this item part of», for the count and for every list that says decisions (the merge
 * dialog). A member of a group with two or more held members — the group's; a step under an element the count holds —
 * its element's; any other item — its own. `grouped` — false where the items are the branch's edits (`madeOfEdits`). `block` —
 * the ids of «Nothing differs» (`Readiness.same`): all of them one decision.
 */
export function decisionOf(
  entries: readonly Entry[],
  held: { has(id: string): boolean },
  grouped = true,
  block: ReadonlySet<string> = new Set(),
): (id: string) => DecisionUnit {
  const { groups, causes } = readingOf(entries);
  const unitOf = new Map<string, DecisionUnit>();
  for (const g of grouped ? groups : []) {
    const members = g.members.filter((uid) => held.has(uid));
    if (members.length < 2) continue;
    const unit = { key: `group␟${g.key}`, group: { of: g, held: members.length } };
    for (const uid of members) unitOf.set(uid, unit);
  }
  const rows = [...block].filter((id) => held.has(id));
  for (const id of rows) unitOf.set(id, { key: BLOCK, block: rows.length });
  const own = (id: string): DecisionUnit => unitOf.get(id) ?? { key: id };
  return (id) => {
    const cause = causes.get(id);
    return own(cause && held.has(cause) ? cause : id);
  };
}

/**
 * The decisions of `held` (id → how the item stands: only what the count holds, `countsItem`) over the list `entries`.
 * A group with fewer than two held members is no decision of its own. A step stands with its element's decision: it is
 * accepted, open, to recheck with it. A step whose element the count does not hold is a decision of its own — it must not
 * hold the merge behind a «all accepted». What is left is told apart in a review made of edits alone (`grouped` false): cards to
 * show, and the block; what is only read is not in `held`, its number is the caller's (`toRead`).
 */
export function countDecisions(
  entries: readonly Entry[],
  held: ReadonlyMap<string, HeldItem>,
  grouped = true,
  block?: ReadonlySet<string>,
): DecisionCount {
  const unit = decisionOf(entries, held, grouped, block);
  /** `left` — something of it is the person's to accept now. */
  const units = new Map<string, Omit<HeldItem, "said"> & { left: boolean }>();
  for (const [id, h] of held) {
    const { key } = unit(id);
    const u = units.get(key) ?? {
      accepted: true,
      open: false,
      recheck: false,
      quiet: false,
      left: false,
    };
    units.set(key, {
      accepted: u.accepted && h.accepted,
      open: u.open || h.open,
      recheck: u.recheck || h.recheck,
      quiet: u.quiet || h.quiet,
      left: u.left || (!h.accepted && !h.said),
    });
  }
  const out: DecisionCount = {
    total: units.size,
    accepted: 0,
    open: 0,
    recheck: 0,
    earlier: 0,
    toShow: 0,
    toAccept: 0,
    toRead: 0,
  };
  for (const [key, u] of units) {
    if (u.left && key === BLOCK) out.toAccept = 1;
    else if (u.left && !grouped) out.toShow++;
    if (u.accepted) out.accepted++;
    if (u.open) out.open++;
    if (u.accepted && u.recheck) out.recheck++;
    if (u.quiet) out.earlier++;
  }
  return out;
}
