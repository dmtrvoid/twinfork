// One change in the code is one decision, not
// a hundred rows. A group is a VIEW over the list's entries, not a stored item: its members keep their own uid, thread
// and accept, so one of them can still be commented on or taken back when the group's rule was wrong.
//   - `change` — the same change of one repeated element, wherever it shows up (the page as it opens, after a click,
//     under «Earlier states»): the same kind of item, the same template of element (`templateOf`: a testid with its
//     instance part as `*` — `slot-Mon-book`, `slot-Tue-book` → `slot-*-book`; a selector of classes as it is), the same
//     fields changed, one component, one area. A new button in every row, a new width of every cell — accepted once.
//     A changed TEXT is a story of its own: each text item stays a row.
// The group of steps is retired (`steps`): a step done in one version stands under its element
// (src/compare/step-cause.ts), what was found after a step of another outcome is the step's tree (src/compare/consequences.ts).
// An entry is in at most one group. A group is two or more rows; a lone entry stays a plain row. Pure.
import type { SayInput } from "../review/types.js";
import { isFoldLabel, kindsOf } from "./labels.js";
import { type ElementEntry, type Entry, isElement } from "./list.js";
import { inStepTree } from "./step-cause.js";

export type GroupKind = "change";

export interface Group {
  /** Stable across visits: `change␟<kind>␟<area>␟<component>␟<template>␟<fields>`. */
  key: string;
  kind: GroupKind;
  /** The members' uids, in list order. */
  members: string[];
}

/**
 * The element key a group reads: the one of the page the item names — an item of several pages shown last on another
 * page keeps its group (`ElementEntry.namedKey`).
 */
const groupKeyOf = (e: ElementEntry): string => e.namedKey ?? e.item.key;

export function groupsOf(entries: readonly Entry[]): Group[] {
  // An element under a data root is a part of that one item (the data chain), never a row to group.
  // A consequence of a step (`inStepTree`) is in its step's tree, never a member of a group of changes.
  const shown = entries.filter(
    (e) => !e.gone && !inStepTree(e, entries) && !(isElement(e) && (e.checking || e.under)),
  );
  // First by the kind of change (`shapeOf`), then, inside each, by the element's template: a testid's instance part is
  // read against the other testids of the same kind of change only.
  const buckets = new Map<string, { uid: string; key: string }[]>();
  const groups = new Map<string, Group>();
  const add = (key: string, kind: GroupKind, uid: string) => {
    const g = groups.get(key) ?? { key, kind, members: [] };
    g.members.push(uid);
    groups.set(key, g);
  };
  const shaped: Array<{ e: ElementEntry; shape: Shape }> = [];
  for (const e of shown) {
    const shape = isElement(e) ? shapeOf(e) : null;
    if (shape && isElement(e)) shaped.push({ e, shape });
  }
  // An element whose code is not known (`code` undefined: its state was left before React's facts of it came —
  // the agent reads only the newest snapshot after a slow reading) is no other component. It takes the one code its kind
  // of change has where that code is known; none or several — its own, as before.
  const codes = new Map<string, Set<string>>();
  for (const { e, shape } of shaped)
    if (e.code !== undefined)
      codes.set(shape.bare, (codes.get(shape.bare) ?? new Set()).add(shape.full));
  for (const { e, shape } of shaped) {
    const known = e.code === undefined ? [...(codes.get(shape.bare) ?? [])] : [];
    const key = known.length === 1 ? (known[0] ?? shape.full) : shape.full;
    const list = buckets.get(key) ?? [];
    list.push({ uid: e.uid, key: groupKeyOf(e) });
    buckets.set(key, list);
  }
  for (const [shape, list] of buckets) {
    const tpl = templates(list.map((m) => m.key));
    for (const m of list) add(`change␟${shape}␟${tpl.get(m.key) ?? m.key}`, "change", m.uid);
  }
  const order = new Map(shown.map((e, k) => [e.uid, k]));
  return [...groups.values()]
    .filter((g) => g.members.length >= 2)
    .map((g) => ({
      ...g,
      members: g.members.sort((x, y) => (order.get(x) ?? 0) - (order.get(y) ?? 0)),
    }));
}

/** The group of `entries` by its key (`Group.key`); undefined — none. */
export const groupByKey = (entries: readonly Entry[], key: string | null): Group | undefined =>
  key === null ? undefined : groupsOf(entries).find((g) => g.key === key);

/** What happened to an element, wherever it is: kind, area, component, fields changed (`full`); `bare` — without the component. */
interface Shape {
  full: string;
  bare: string;
}

/** The shape of an element's change; null — a changed text, a row of its own. */
function shapeOf(e: ElementEntry): Shape | null {
  const fields = [
    ...new Set(e.item.changes.map((c) => (c.name ? `${c.field}:${c.name}` : c.field))),
  ];
  if (fields.includes("text")) return null;
  const code = e.code ? `${e.code.file}#${e.code.name}` : "";
  const sorted = fields.sort().join(",");
  return {
    full: `${e.kind}␟${e.item.area}␟${code}␟${sorted}`,
    bare: `${e.kind}␟${e.item.area}␟${sorted}`,
  };
}

const TESTID = /^\[data-testid=(.+)\]$/;
const words = (id: string) => id.split(/[-_]/);

/** A testid template: the words before the instance part, `*`, the words after (`slot` · `*` · `book`). */
interface Pattern {
  pre: string[];
  suf: string[];
}

const fits = (p: Pattern, w: string[]) =>
  w.length > p.pre.length + p.suf.length &&
  p.pre.every((x, k) => w[k] === x) &&
  p.suf.every((x, k) => w[w.length - p.suf.length + k] === x);

/** The pattern two testids share: their common first and last words, at least one word left between for each. */
function shared(a: string[], b: string[]): Pattern | null {
  const most = Math.min(a.length, b.length) - 1;
  let pre = 0;
  while (pre < most && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (pre + suf < most && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  if (pre + suf === 0) return null;
  return { pre: a.slice(0, pre), suf: a.slice(a.length - suf) };
}

/**
 * The template of each element key of one kind of change: a testid is read as the most specific pattern it shares with
 * another testid there (`slot-Mon-book`, `slot-Tue-book` → `slot-*-book`; `project-proj-website-redesign`,
 * `project-proj-mobile-app` → `project-proj-*`), the one more of them fit when two are as specific, then the one with
 * more words after the `*` (the role of an element comes last: `slot-*-skip`, not `slot-Mon-*`); a testid alone and a
 * selector of classes (`div.cell`) are their own template.
 */
function templates(keys: readonly string[]): Map<string, string> {
  const ids = [...new Set(keys.flatMap((k) => TESTID.exec(k)?.[1] ?? []))].map((id) => ({
    id,
    w: words(id),
  }));
  const out = new Map<string, string>();
  for (const a of ids) {
    let best: { p: Pattern; size: number; n: number } | null = null;
    for (const b of ids) {
      if (b === a) continue;
      const p = shared(a.w, b.w);
      if (!p) continue;
      const size = p.pre.length + p.suf.length;
      const n = ids.filter((c) => fits(p, c.w)).length;
      const better =
        !best ||
        size > best.size ||
        (size === best.size && (n > best.n || (n === best.n && p.suf.length > best.p.suf.length)));
      if (better) best = { p, size, n };
    }
    if (best)
      out.set(
        `[data-testid=${a.id}]`,
        `[data-testid=${[...best.p.pre, "*", ...best.p.suf].join("-")}]`,
      );
  }
  return out;
}

/** Groups largest first (decide-v3, 4): the group of most items is the decision that clears most — «Decide», the rail. */
export const largestFirst = (groups: readonly Group[]): Group[] =>
  [...groups].sort((x, y) => y.members.length - x.members.length);

/** The group each member is in, by uid. */
export function groupIndex(groups: readonly Group[]): Map<string, Group> {
  const by = new Map<string, Group>();
  for (const g of groups) for (const uid of g.members) by.set(uid, g);
  return by;
}

/** Where a group stands: the members' verdicts counted. `open` — whom «Accept all» would accept: not decided, no remark. */
export interface Tally {
  size: number;
  accepted: number;
  remarks: number;
  open: string[];
}

export function tally(group: Group, verdictOf: (uid: string) => string): Tally {
  const t: Tally = { size: group.members.length, accepted: 0, remarks: 0, open: [] };
  for (const uid of group.members) {
    const v = verdictOf(uid);
    if (v === "accepted") t.accepted++;
    else if (v === "remark") t.remarks++;
    else t.open.push(uid);
  }
  return t;
}

/** Where a member stands for the count: accepted, with a comment (or an open objection), or nobody has decided. */
export type Standing = "accepted" | "remark" | "open";

/** A group as the count sees it: one decision. */
export interface Decision {
  /** The members the count holds (not a line of state, not under a data root), by how they stand. */
  counts: Record<Standing, number>;
  /** The group as one: a comment on any member — remark; all accepted — accepted; else open. */
  standing: Standing;
}

/**
 * A group is ONE decision in the counts — the head's «N of M», the chips —
 * not a row per member. Members still keep their own accept, so «all accepted» is what the merge asks of them anyway. `standingOf`
 * says how a member stands, null — the count does not hold it. A group with fewer than two held members is no decision of its own.
 */
export function decisionsOf(
  groups: readonly Group[],
  standingOf: (uid: string) => Standing | null,
): Decision[] {
  const out: Decision[] = [];
  for (const g of groups) {
    const stands = g.members.flatMap((uid) => standingOf(uid) ?? []);
    if (stands.length < 2) continue;
    const counts = { accepted: 0, remark: 0, open: 0 };
    for (const s of stands) counts[s]++;
    const standing = counts.remark ? "remark" : counts.open ? "open" : "accepted";
    out.push({ counts, standing });
  }
  return out;
}

/** The template of a group of changes (`[data-testid=slot-*-book]`, `div.cell`). */
const templateIn = (group: Group): string | null => group.key.split("␟").at(-1) ?? null;

/** What stands for `*` in an element's testid against its group's template (`slot-Mon-book` → `Mon`); null — nothing. */
function instanceOf(key: string, template: string | null): string | null {
  const id = TESTID.exec(key)?.[1];
  const tpl = template ? TESTID.exec(template)?.[1] : undefined;
  if (!id || !tpl?.includes("*")) return null;
  const [pre = "", suf = ""] = tpl.split("*");
  return id.startsWith(pre) && id.endsWith(suf)
    ? id.slice(pre.length, id.length - suf.length)
    : null;
}

/**
 * The group's name — its first member's words; when the members' words differ by the instance, by the words of their
 * testid, their kind and the first and last instance (`Slot rows Mon…Sun`, not `Element div
 * “slot-*”`).
 */
export function groupTitle(group: Group, entries: readonly Entry[]): string {
  // One pass over the list, not one per member: a group can hold hundreds of them.
  const want = new Set(group.members);
  const byUid = new Map<string, Entry>();
  for (const e of entries) if (want.has(e.uid) && !byUid.has(e.uid)) byUid.set(e.uid, e);
  const members = group.members.flatMap((uid) => byUid.get(uid) ?? []);
  const first = members[0];
  if (!first || !isElement(first)) return "One change in the code";
  if (members.every((m) => m.label === first.label)) return first.label;
  const template = templateIn(group);
  const parts = members.map((m) => (isElement(m) ? instanceOf(groupKeyOf(m), template) : null));
  const tpl = template ? TESTID.exec(template)?.[1] : undefined;
  if (!tpl || parts.some((p) => !p)) return first.label;
  const named = tpl.split("*").flatMap(words).filter(Boolean).join(" ");
  // A container of no kind of its own (an element, a list item, a table row) is a row of the page.
  const kind = first.label.split(" “")[0] ?? "";
  // A fold label has no quotes: its words are not a kind, they already say «rows».
  const many =
    isFoldLabel(first.label) || /^(Element|List item|Table row)/.test(kind)
      ? "rows"
      : kindsOf(kind);
  const range = parts.length > 1 ? `${parts[0]}…${parts.at(-1)}` : parts[0];
  return `${named.replace(/^./, (c) => c.toUpperCase())} ${many} ${range}`;
}

/** The line under the name: what happened, where, in which file (`reworked · Actions · App.tsx`). */
export function groupWhat(group: Group, entries: readonly Entry[]): string[] {
  const first = entries.find((e) => e.uid === group.members[0]);
  if (!first || !isElement(first)) return [];
  const fields = [...new Set(first.item.changes.map((c) => c.name ?? c.field))];
  const file = first.code?.file.split("/").at(-1);
  return [
    fields.length ? `${first.kind}: ${fields.join(", ")}` : first.kind,
    first.item.area,
    ...(file ? [file] : []),
  ];
}

/**
 * A member as a chip of its card: the instance of the template (`Mon`), then where it was found when that is not the page
 * as it opens (`after click “Mon”`).
 */
export function memberChip(group: Group, e: Entry): string {
  const part = isElement(e) ? instanceOf(groupKeyOf(e), templateIn(group)) : null;
  const where = e.state?.replace(/^after: /, "after ") ?? null;
  if (part) return where ? `${part} · ${where}` : part;
  return where ?? e.label;
}

/** How a group is named for the agent: «Button “Book here” · added · Schedule» — its name, what happened, where. */
export function groupLabel(group: Group, entries: readonly Entry[]): string {
  const what = groupWhat(group, entries);
  return what.length
    ? [groupTitle(group, entries), what[0], what[1]].join(" · ")
    : groupTitle(group, entries);
}

/** A write to one item's thread: what `say` takes. */
export interface Call {
  uid: string;
  input: SayInput;
}

/** «Accept» for each of `uids`, in order — a batch: the keeper refuses a critical test item in it. */
export const acceptCalls = (uids: readonly string[]): Call[] =>
  uids.map((uid) => ({ uid, input: { type: "accept", batch: true } }));

/**
 * «Undo» for each of `uids`, in order: a group's accept
 * taken back — every member accepted, however it was (one by one, «Accept N», A) and in whichever round.
 */
export const unacceptCalls = (uids: readonly string[]): Call[] =>
  uids.map((uid) => ({ uid, input: { type: "unaccept" } }));

/**
 * «Something wrong…»: what the person ticked and said, as the writes it comes to. The members that may be
 * an exception (`candidates`: not commented on yet), the ticked ones (`ticked`) with their words, the open ones the rule
 * is right for (`rest`) — accepted. `calls`: each exception's remark, which carries the group's rule, then the accepts. It
 * is `ready` with a rule, an exception, and words for every exception.
 */
export interface ExceptionPlan {
  tally: Tally;
  candidates: string[];
  ticked: string[];
  rest: string[];
  ready: boolean;
  calls: Call[];
}

export function exceptionPlan(
  group: Group,
  label: string,
  verdictOf: (uid: string) => string,
  rule: string,
  said: Readonly<Record<string, string>>,
): ExceptionPlan {
  const verdicts = new Map(group.members.map((uid) => [uid, verdictOf(uid)]));
  const t = tally(group, (uid) => verdicts.get(uid) ?? "unseen");
  const candidates = group.members.filter((uid) => verdicts.get(uid) !== "remark");
  const ticked = candidates.filter((uid) => said[uid] !== undefined);
  const rest = t.open.filter((uid) => !ticked.includes(uid));
  const spoken = { key: group.key, label, size: t.size, rule: rule.trim() };
  const words = (uid: string) => (said[uid] ?? "").trim();
  return {
    tally: t,
    candidates,
    ticked,
    rest,
    ready: spoken.rule !== "" && ticked.length > 0 && ticked.every((uid) => words(uid) !== ""),
    calls: [
      ...ticked.map(
        (uid): Call => ({
          uid,
          input: { type: "remark", text: words(uid), group: spoken },
        }),
      ),
      ...acceptCalls(rest),
    ],
  };
}
