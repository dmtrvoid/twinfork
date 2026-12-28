// The anchor: how an element is found in any version and any snapshot, by the same features
// the element matching uses — data-testid, stable id, name, role + text, and a path in the
// tree (a keyed ancestor and the n-th match inside it). Mirrored actions, scenarios, routes
// and the ghost cursor all address elements this way; screen coordinates never cross versions.
// Node indexes stay an address inside one snapshot of one version only.
import { isGeneratedSegment } from "../text/ids.js";
import { clip } from "../text/labels.js";
import { ROLE_TEXT_MAX } from "../text/rules.js";
import type { SnapNode } from "./protocol.js";

/**
 * Every field is optional so an agent can write `{ "testid": "task-submit" }` by hand;
 * at least one of testid / id / name / role + text / tag must be present.
 */
export interface Anchor {
  testid?: string;
  /** Stable ids only: the snapshot already drops generated ones. */
  id?: string;
  name?: string;
  /** Lower-case tag; narrows id, name and nth. */
  tag?: string;
  role?: string;
  /** Accessible name or own text, normalized like the snapshot (the role + text tier). */
  text?: string;
  /**
   * The `data-*` attributes that name it on the page (`AnchorIndex.targetOf`): a control the page gives no words, id or name —
   * a game's icon buttons, `data-a="create"` — is one by them. Found by them first; none or several have them — by the path.
   */
  data?: Record<string, string>;
  /** Path in the tree: the nearest ancestor with a key unique on the page … */
  within?: Anchor;
  /** … and the n-th (0-based, page order) element matching the fields above inside it. */
  nth?: number;
}

/** A point inside the element, as a share of its size (0..1). */
export interface Point {
  x: number;
  y: number;
}

/** "key" — one element has these features; "path" — found by within + nth or a first match. */
export type AnchorFit = "key" | "path";

/** How many elements up `wornBy` goes: a style further above is the page's, not this element's. */
const WORN_DEPTH = 8;

/**
 * The roles HTML gives elements a snapshot writes no role for (`implicitRole`, src/agent/capture.ts): the comparison has no use
 * for them, but an agent names a paragraph so — by the accessibility tree its own browser shows it.
 */
const HTML_ROLES: Readonly<Record<string, string>> = {
  article: "article",
  blockquote: "blockquote",
  caption: "caption",
  code: "code",
  dd: "definition",
  del: "deletion",
  details: "group",
  div: "generic",
  dt: "term",
  em: "emphasis",
  fieldset: "group",
  figure: "figure",
  hr: "separator",
  ins: "insertion",
  meter: "meter",
  option: "option",
  output: "status",
  p: "paragraph",
  progress: "progressbar",
  span: "generic",
  strong: "strong",
  sub: "subscript",
  sup: "superscript",
  time: "time",
};

/** `x` has the role: its own, or — a snapshot has none for it — the one HTML gives such an element. */
const hasRole = (x: SnapNode, role: string): boolean =>
  (x.role ?? (Object.hasOwn(HTML_ROLES, x.tag) ? HTML_ROLES[x.tag] : undefined)) === role;

/** The words of the role + text tier: what a person reads on the element. */
export const wordsOf = (x: SnapNode): string | null => {
  if (!x.meaningful) return null;
  const w = x.label || x.text;
  return w && w.length <= ROLE_TEXT_MAX ? w : null;
};

/**
 * Identity tiers, strongest first. The diff matches by them (each key used only when it is
 * unique on both sides) and anchors are written with them — one set of features for both.
 */
export const TIERS: Array<(x: SnapNode) => string | null> = [
  (x) => (x.testid ? `t:${x.testid}` : null),
  // An id names one kind of element: same id on another tag is a coincidence (counters).
  (x) => (x.id ? `i:${x.tag}:${x.id}` : null),
  (x) => (x.name ? `n:${x.tag}:${x.name}` : null),
  (x) => {
    const w = wordsOf(x);
    return w ? `r:${x.role ?? x.tag}:${w}` : null;
  },
];

/** testid, id, name: the tiers that say «this is that element» on their own. */
export const IDENTITY = TIERS.slice(0, 3);

/** The fields of one tier as an anchor. */
function tierAnchor(x: SnapNode, tier: number): Anchor {
  switch (tier) {
    case 0:
      return { testid: x.testid };
    case 1:
      return { tag: x.tag, id: x.id };
    case 2:
      return { tag: x.tag, name: x.name };
    default:
      return { ...(x.role ? { role: x.role } : { tag: x.tag }), text: wordsOf(x) ?? "" };
  }
}

/** `data-*` attributes that say what state or place the element is in, not which element it is. */
const DATA_STATE =
  /^data-(state|status|open|closed|active|selected|checked|disabled|highlighted|hover|focus|pressed|loading|expanded|collapsed|side|align|orientation|index|idx|position|order|theme|slot|starting-style|ending-style)\b|^data-(radix|headlessui|reactid|reactroot|v|sentry|astro|svelte|gtm|ga|aos)-/;
const DATA_MAX = 60;

/** The attributes of `x` that may name it, in one order; a value nobody named (a number, a generated id) names a row of data. */
const dataNames = (x: SnapNode): Array<[string, string]> =>
  Object.entries(x.attrs).filter(
    ([k, v]) =>
      k.startsWith("data-") &&
      !DATA_STATE.test(k) &&
      v !== "" &&
      v.length <= DATA_MAX &&
      !isGeneratedSegment(v),
  );

const hasData = (x: SnapNode, data: Record<string, string>): boolean =>
  Object.entries(data).every(([k, v]) => x.attrs[k] === v);

/** Counts of every tier key on the page; built once per snapshot and reused. */
export class AnchorIndex {
  private counts = new Map<string, number>();
  private kids: number[][];
  constructor(readonly nodes: SnapNode[]) {
    this.kids = nodes.map(() => []);
    for (const x of nodes) {
      if (x.parent >= 0) this.kids[x.parent]?.push(x.i);
      for (const f of TIERS) {
        const k = f(x);
        if (k) this.counts.set(k, (this.counts.get(k) ?? 0) + 1);
      }
    }
  }

  /** How many elements on the page have this tier key. */
  count(key: string): number {
    return this.counts.get(key) ?? 0;
  }

  /** Node `a` is node `d` or one of its ancestors. */
  holds(a: number, d: number): boolean {
    for (let x = d; x >= 0; x = this.nodes[x]?.parent ?? -1) if (x === a) return true;
    return false;
  }

  /**
   * The row of node `i` among the elements `alike` picks out (a list item, a card): its highest
   * ancestor that holds no other of them. Null when it is the only one on the page.
   */
  rowOf(i: number, alike: (x: SnapNode) => boolean): number | null {
    const others = this.nodes.filter((x) => x.i !== i && alike(x)).map((x) => x.i);
    if (!others.length) return null;
    let row = i;
    for (let p = this.nodes[i]?.parent ?? -1; p >= 0; p = this.nodes[p]?.parent ?? -1) {
      if (others.some((o) => this.holds(p, o))) break;
      row = p;
    }
    return row;
  }

  /** Tier keys of node `i` and of everything under it that no other element on the page has. */
  uniqueUnder(i: number): Set<string> {
    const out = new Set<string>();
    const walk = (k: number) => {
      const x = this.nodes[k];
      if (!x) return;
      for (const f of TIERS) {
        const key = f(x);
        if (key && this.counts.get(key) === 1) out.add(key);
      }
      for (const c of this.kids[k] ?? []) walk(c);
    };
    walk(i);
    return out;
  }

  /** The strongest tier whose key no other element on the page has, or -1. */
  private uniqueTier(x: SnapNode): number {
    return TIERS.findIndex((f) => {
      const k = f(x);
      return k !== null && this.counts.get(k) === 1;
    });
  }

  /** Anchor of node `i`: its own unique key, else a keyed ancestor and the n-th match in it. */
  anchorOf(i: number): Anchor {
    const x = this.nodes[i];
    if (!x) throw new Error(`no node ${i}`);
    const t = this.uniqueTier(x);
    if (t >= 0) return tierAnchor(x, t);
    // The most specific own description, then the place among alike elements.
    const own = TIERS.findIndex((f) => f(x) !== null);
    const self: Anchor = own >= 0 ? tierAnchor(x, own) : { tag: x.tag };
    let scope = -1;
    for (let p = x.parent; p >= 0; p = this.nodes[p]?.parent ?? -1) {
      const px = this.nodes[p];
      if (px && this.uniqueTier(px) >= 0) {
        scope = p;
        break;
      }
    }
    const within = scope >= 0 ? this.anchorOf(scope) : undefined;
    const nth = this.matches(self, scope).indexOf(i);
    return { ...self, ...(within ? { within } : {}), nth: Math.max(0, nth) };
  }

  /**
   * What a style may name node `i` by, then each of its parents, nearest first: the tag, `.class`, `#id`. Generated classes are
   * in no snapshot.
   */
  wornBy(i: number): string[][] {
    const out: string[][] = [];
    for (let x = this.nodes[i]; x && out.length < WORN_DEPTH; x = this.nodes[x.parent])
      out.push([x.tag, ...x.classes.map((c) => `.${c}`), ...(x.id ? [`#${x.id}`] : [])]);
    return out;
  }

  /** The one element that has these `data-*` attributes, of this tag and role; null — none, or several. */
  named(data: Record<string, string>, like: Pick<SnapNode, "tag" | "role">): number | null {
    const found = this.nodes.filter(
      (x) => x.tag === like.tag && x.role === like.role && hasData(x, data),
    );
    return found.length === 1 ? (found[0] as SnapNode).i : null;
  }

  /** The `data-*` attributes only node `i` has among its like, each way to say it: one of them, else all together. */
  namesOf(i: number): Array<Record<string, string>> {
    const x = this.nodes[i];
    if (!x) return [];
    const pairs = dataNames(x);
    const ways = pairs.map(([k, v]) => ({ [k]: v }));
    if (pairs.length > 1) ways.push(Object.fromEntries(pairs));
    return ways.filter((data) => this.named(data, x) === i);
  }

  /**
   * The anchor of a step's target: `anchorOf`, and for an element found only by its place — the `data-*` attributes that
   * name it as well. Not for ids: `anchorKey` does not read them, an item's id stays what it was.
   */
  targetOf(i: number): Anchor {
    const a = this.anchorOf(i);
    const data = a.nth === undefined ? undefined : this.namesOf(i)[0];
    return data ? { ...a, data } : a;
  }

  /**
   * Nodes matching an anchor's own fields under `scope` (-1 — the whole page), page order. `byName` — its words are the name of
   * an element that is no control, or the words of its code (`SnapNode.called`), not what is drawn on it.
   */
  private matches(a: Anchor, scope: number, byName = false): number[] {
    const out: number[] = [];
    const test = (x: SnapNode) =>
      (a.testid === undefined || x.testid === a.testid) &&
      (a.id === undefined || x.id === a.id) &&
      (a.name === undefined || x.name === a.name) &&
      (a.tag === undefined || x.tag === a.tag) &&
      (a.role === undefined || hasRole(x, a.role)) &&
      (a.text === undefined ||
        (byName ? x.called === a.text : x.text === a.text || x.label === a.text));
    if (scope < 0) {
      for (const x of this.nodes) if (test(x)) out.push(x.i);
      return out;
    }
    const walk = (i: number) => {
      for (const k of this.kids[i] ?? []) {
        const x = this.nodes[k];
        if (x && test(x)) out.push(k);
        walk(k);
      }
    };
    walk(scope);
    return out;
  }

  /** The element an anchor names on this page, or null when there is none. */
  resolve(a: Anchor): { i: number; fit: AnchorFit } | null {
    if (a.data) {
      const data = a.data;
      const found = this.nodes.filter(
        (x) =>
          (a.tag === undefined || x.tag === a.tag) &&
          (a.role === undefined || hasRole(x, a.role)) &&
          hasData(x, data),
      );
      if (found.length === 1) return { i: (found[0] as SnapNode).i, fit: "key" };
    }
    let scope = -1;
    if (a.within) {
      const w = this.resolve(a.within);
      if (!w) return null;
      scope = w.i;
    }
    const { within: _w, nth, data: _d, ...own } = a;
    if (!Object.values(own).some((v) => v !== undefined)) {
      return scope >= 0 ? { i: scope, fit: "path" } : null;
    }
    const said = this.matches(own, scope);
    // Words first: a dialog named by its heading must not take the anchor of the heading.
    const found = said.length || own.text === undefined ? said : this.matches(own, scope, true);
    if (nth !== undefined) {
      const i = found[nth];
      return i === undefined ? null : { i, fit: found.length === 1 ? "key" : "path" };
    }
    if (found.length === 1) return { i: found[0] as number, fit: "key" };
    // Several alike: a single visible one is the one a person means (mobile/desktop twins).
    const visible = found.filter((i) => this.nodes[i]?.visible);
    if (visible.length === 1) return { i: visible[0] as number, fit: "key" };
    const first = visible[0] ?? found[0];
    return first === undefined ? null : { i: first, fit: "path" };
  }
}

/** The writer of a telling says these two are one element (`ElementPair`, reasons/types.ts). */
export interface ToldPair {
  base: Anchor;
  branch: Anchor;
}

/**
 * The element `a` names for sure: the only one of its words, or the one counted out among them (`nth`). One of several with nothing to
 * say which is no word on which.
 */
function theOne(page: AnchorIndex, a: Anchor): number | null {
  if (a.within && theOne(page, a.within) === null) return null;
  const at = page.resolve(a);
  return at && (at.fit === "key" || a.nth !== undefined) ? at.i : null;
}

/** The pairs of a telling that stand on these two pages, base's node → the branch's. An element in two pairs is in none. */
export function pairsHere(
  told: readonly ToldPair[],
  base: AnchorIndex,
  branch: AnchorIndex,
): Map<number, number> {
  const found = told.flatMap((p) => {
    const [a, b] = [theOne(base, p.base), theOne(branch, p.branch)];
    return a === null || b === null ? [] : [[a, b] as const];
  });
  const other = (k: 0 | 1, [a, b]: readonly [number, number]) =>
    found.some((x) => x[k] === (k ? b : a) && x[k ? 0 : 1] !== (k ? a : b));
  return new Map(found.filter((p) => !other(0, p) && !other(1, p)));
}

/**
 * Node `i` of `here` in `there` by the told pairs (`pairs`, from here to there): paired itself, or inside a paired element and the
 * only one of its kind and words in each. Null — the telling does not say.
 */
export function toldTwin(
  here: AnchorIndex,
  there: AnchorIndex,
  pairs: ReadonlyMap<number, number>,
  i: number,
): number | null {
  const own = pairs.get(i);
  if (own !== undefined) return own;
  const x = here.nodes[i];
  if (!x || !pairs.size) return null;
  let block = x.parent;
  while (block >= 0 && !pairs.has(block)) block = here.nodes[block]?.parent ?? -1;
  const twin = pairs.get(block);
  if (twin === undefined) return null;
  const alike = (y: SnapNode) =>
    y.tag === x.tag && y.role === x.role && TIERS.every((f) => f(y) === f(x));
  const under = (page: AnchorIndex, of: number) =>
    page.nodes.filter((y) => y.i !== of && alike(y) && page.holds(of, y.i));
  const [mine, theirs] = [under(here, block), under(there, twin)];
  return mine.length === 1 && theirs.length === 1 ? (theirs[0] as SnapNode).i : null;
}

/** One version's page as «the same control» reads it: its anchors and its diff pairs into the other. */
export interface PairedPage {
  index: AnchorIndex;
  /** Node here → the node of the other version the diff matched it with. */
  pairs: ReadonlyMap<number, number>;
}

/**
 * Node `i` of `here` as an anchor in `there` — only when the pair is surely the same control:
 * same tag and role, a shared key or the same words, and — where alike ones repeat (a «Delete»
 * in every row) — the same row: rows paired by the diff that one unique key names in both
 * versions (their own, or a text inside like the row's title). Structure alone can pair a new
 * «⋯» with an old status button, or the «Delete» of one row with another's; a click there would
 * change data over there. "ambiguous" — alike ones the versions cannot tell apart; null — not
 * the same control. `onePage` — the diff compared one page of both versions, not a page only one has or one drawn anew:
 * without it nothing is «renamed» (`renamed`).
 */
export function sameControl(
  here: PairedPage,
  there: PairedPage,
  i: number,
  onePage: boolean,
): Anchor | "ambiguous" | null {
  const said = sameByPair(here, there, i, onePage);
  if (said !== "ambiguous" && said !== null) return said;
  // Nothing a person reads tells it apart: what the page's code calls it, when it is the only one called so in each.
  const a = here.index.nodes[i];
  for (const data of a ? here.index.namesOf(i) : []) {
    const b = there.index.named(data, a as SnapNode);
    if (b !== null) return there.index.targetOf(b);
  }
  return said;
}

/** `sameControl` of the pair the diff made. */
function sameByPair(
  here: PairedPage,
  there: PairedPage,
  i: number,
  onePage: boolean,
): Anchor | "ambiguous" | null {
  const p = here.pairs.get(i);
  const a = here.index.nodes[i];
  const b = p === undefined ? undefined : there.index.nodes[p];
  if (p === undefined || !a || !b || a.tag !== b.tag || a.role !== b.role) return null;
  const key = TIERS.map((f) => f(a)).find((k, t) => k !== null && k === TIERS[t]?.(b));
  if (key === undefined && wordsOf(a) !== wordsOf(b))
    return onePage ? renamed(here, there, i, p) : null;
  // Alike: what the shared key names; without one, the same tag and role with nothing to name.
  const alike = (x: SnapNode) =>
    key !== undefined
      ? TIERS.some((f) => f(x) === key)
      : x.tag === a.tag && x.role === a.role && TIERS.every((f) => f(x) === null);
  for (const [mine, theirs, n, m] of [
    [here, there, i, p],
    [there, here, p, i],
  ] as const) {
    const row = mine.index.rowOf(n, alike);
    if (row === null) continue;
    const pair = mine.pairs.get(row);
    if (pair === undefined || !theirs.index.holds(pair, m)) return samePlace(here, there, i, alike);
    const named = mine.index.uniqueUnder(row);
    if (![...theirs.index.uniqueUnder(pair)].some((k) => named.has(k)))
      return samePlace(here, there, i, alike);
  }
  return there.index.targetOf(p);
}

/**
 * A control the diff paired whose words changed and nothing else names: «Edit» → «Edit
 * user», «Cancel» → «Keep it» — the list itself calls them one changed element, and a path to a deeper change goes through it.
 * Pressed only when each side's words are its own on its page (no alike control a pair by place could confuse — a «Delete»
 * in every row stays unpressed) and no testid, id or name says they are two elements. Only on one page of both versions:
 * where the branch's page is new, base's is its «not found», and the list names no changed element — «Back to project» paired
 * by place with the «Back to projects» of a 404 sent base to another address and parted the versions.
 */
function renamed(here: PairedPage, there: PairedPage, i: number, p: number): Anchor | null {
  const a = here.index.nodes[i];
  const b = there.index.nodes[p];
  if (!a || !b || wordsOf(a) === null || wordsOf(b) === null) return null;
  // A form's submit keeps its own, stricter rule (`sameSubmit`: one submit, the same form; the agent looks again).
  if (submits(here, a) || submits(there, b)) return null;
  if (IDENTITY.some((f) => f(a) !== null && f(b) !== null && f(a) !== f(b))) return null;
  const own = (page: PairedPage, x: SnapNode) =>
    page.index.nodes.filter(
      (y) => y.tag === x.tag && y.role === x.role && wordsOf(y) === wordsOf(x),
    ).length === 1;
  return own(here, a) && own(there, b) ? there.index.anchorOf(p) : null;
}

/** A control that submits its form: `<input type=submit|image>`, a `<button>` of a form whose type is submit (or none). */
function submits(page: PairedPage, x: SnapNode): boolean {
  const type = (x.attrs.type ?? "").toLowerCase();
  if (x.tag === "input") return type === "submit" || type === "image";
  if (x.tag !== "button" || (type !== "" && type !== "submit")) return false;
  for (let k = x.parent; k >= 0; k = page.index.nodes[k]?.parent ?? -1)
    if (page.index.nodes[k]?.tag === "form") return true;
  return false;
}

/** What a row says: the tag, text and label of everything in it, in document order. */
function rowSaid(page: PairedPage, n: number, alike: (x: SnapNode) => boolean): string {
  const row = page.index.rowOf(n, alike) ?? n;
  return page.index.nodes
    .filter((x) => page.index.holds(row, x.i))
    .map((x) => `${x.tag}|${x.text}|${x.label ?? ""}`)
    .join("\n");
}

/**
 * Alike ones nothing names (identical rows, icons of one `alt`): when both versions have as many of them and their rows
 * say the same one after another, the one in the same place among them is the same control.
 * Another count or another order — still "ambiguous".
 */
function samePlace(
  here: PairedPage,
  there: PairedPage,
  i: number,
  alike: (x: SnapNode) => boolean,
): Anchor | "ambiguous" {
  const mine = here.index.nodes.filter(alike);
  const theirs = there.index.nodes.filter(alike);
  const k = mine.findIndex((x) => x.i === i);
  const target = theirs[k];
  if (k < 0 || !target || mine.length !== theirs.length) return "ambiguous";
  for (let j = 0; j < mine.length; j++) {
    const a = mine[j];
    const b = theirs[j];
    if (!a || !b || rowSaid(here, a.i, alike) !== rowSaid(there, b.i, alike)) return "ambiguous";
  }
  return there.index.targetOf(target.i);
}

export function anchorOf(nodes: SnapNode[], i: number): Anchor {
  return new AnchorIndex(nodes).anchorOf(i);
}

export function resolveAnchor(nodes: SnapNode[], a: Anchor): { i: number; fit: AnchorFit } | null {
  return new AnchorIndex(nodes).resolve(a);
}

/**
 * «side␟anchor key» (U+241F): the key an Effect's marks follow, from the element in one version.
 * The one place that builds it; whoever compares a key with it (`effect.keys.includes`) goes through it too.
 */
export const effectKey = (side: string, key: string): string => `${side}␟${key}`;

/** Canonical string of an anchor, for ids: "t:task-submit", "r:button:Save", "t:list>g:li[2]". */
export function anchorKey(a: Anchor): string {
  const own =
    a.testid !== undefined
      ? `t:${a.testid}`
      : a.id !== undefined
        ? `i:${a.tag ?? ""}:${a.id}`
        : a.name !== undefined
          ? `n:${a.tag ?? ""}:${a.name}`
          : a.text !== undefined
            ? `r:${a.role ?? a.tag ?? ""}:${a.text}`
            : `g:${a.role ?? a.tag ?? ""}`;
  const at = a.nth !== undefined ? `[${a.nth}]` : "";
  return `${a.within ? `${anchorKey(a.within)}>` : ""}${own}${at}`;
}

/** Short human name of an anchor for messages: «“Save”», «[data-testid=x]». */
export function anchorName(a: Anchor): string {
  if (a.text) return `“${clip(a.text)}”`;
  if (a.testid) return `[data-testid=${a.testid}]`;
  if (a.name) return `${a.tag ?? ""}[name=${a.name}]`;
  if (a.id) return `#${a.id}`;
  const [named] = Object.entries(a.data ?? {});
  if (named) return `${a.tag ?? a.role ?? "element"} (${clip(named[1])})`;
  return a.tag ?? a.role ?? "element";
}
