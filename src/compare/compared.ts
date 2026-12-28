// What of an element the diff reads, in one place. Three readers used to keep this knowledge each
// on its own (the task-16 review: `state`, `tail` and `partial` were each added three times):
// - the agent's fingerprint (`printNode`, `printPage`): a capture whose fingerprint equals the
//   published one keeps its seq and never reaches the portal — a field the diff compares and the
//   fingerprint misses is a change the list never shows;
// - the comparison of two matched elements (`compareNodes`, `stateChanges`);
// - the alignment signatures (`strictSig`, `looseSig`) and the texts the diff masks ids in
//   (`textsOf`, `mapTexts`).
// A new field of `SnapNode` does not compile until `PRINT` says what the fingerprint does with it.
// The fingerprint has a second reader besides the agent's capture: `lookOf`, the same print without the page's
// address — the screen keeps it for the home page (`HomeLooks`, `Screen.home`), so what the fingerprint leaves out
// is left out of the home's look too, and a field it gains changes the look.
// The geometry of ordinary elements is not compared here: an element's place and size mean something only with its
// neighbours and its parent (`geometry.ts`, in the diff); what is here is the fingerprint's coarse piece of them.
// A leaf: the agent bundles it, so it imports only rules, `text/fragment` and types.
import { fragmentsAround } from "../text/fragment.js";
import {
  allSaid,
  marksIn,
  onlyTicked,
  saidApart,
  TIME_MARK,
  type TimeSaid,
} from "../text/moments.js";
import {
  LOOK_COLOURS,
  LOOK_FONT,
  LOOK_LAYOUT,
  LOOK_MOVING,
  OWN_CODE_MIN_PX,
  SIZE_SLACK_PX,
  SIZE_SLACK_SHARE,
  SIZE_TAGS,
  sizeSteps,
} from "../text/rules.js";
import type { SnapNode, Snapshot } from "./protocol.js";
import type { FieldChange } from "./types.js";

const pairs = (o: Record<string, string> | undefined, eq: string) => {
  let s = "";
  for (const k in o) s += `${k}${eq}${o[k]}\u0000`;
  return s;
};

/**
 * Every field of a node, and its piece of the fingerprint — null when the fingerprint leaves it
 * out, with why. Derived fields follow what they come from; the ones the fingerprint misses alone
 * are said so.
 */
const PRINT: { [K in keyof Required<SnapNode>]: ((n: SnapNode) => string) | null } = {
  // Its place in document order: `parent` of every node already holds the structure.
  i: null,
  parent: (n) => String(n.parent),
  tag: (n) => n.tag,
  testid: (n) => n.testid ?? "",
  id: (n) => n.id ?? "",
  name: (n) => n.name ?? "",
  // From the tag and the `role` attribute, which no other field holds: the tag alone does not
  // follow a role the page sets.
  role: (n) => n.role ?? "",
  // From `aria-label`, placeholder, alt and title (`attrs`) and from other nodes' texts (a label
  // element, `aria-labelledby`).
  label: null,
  // As `label`; no comparison reads it, only the search for an element by its name.
  called: null,
  text: (n) => n.text,
  tail: (n) => n.tail ?? "",
  // The beginning of what `tail` hashes: a change in it changes `tail`.
  tailText: null,
  // A time that only ticked is no change, another one is — it takes the time between two captures to tell:
  // `sameTimes`, which the agent asks beside the fingerprint.
  times: null,
  attrs: (n) => pairs(n.attrs, "="),
  classes: (n) => n.classes.join("."),
  visible: (n) => String(n.visible),
  // Its size, coarsely. Not its document coordinates: a sticky element's ride the scroll (its `place` says where it is).
  rect: (n) => `${sizeSteps(n.rect.w)}|${sizeSteps(n.rect.h)}`,
  // Coarsely too; the diff reads it with its neighbours (geometry.ts), the fingerprint only has to notice.
  place: (n) => (n.place ? `${sizeSteps(n.place.x)}|${sizeSteps(n.place.y)}` : ""),
  // How the snapshot was taken, not what the page is: `sameSpots`, which the agent asks beside the fingerprint.
  moving: null,
  // From the tag, role, testid, name and text.
  meaningful: null,
  // From the ancestors' landmarks, aria-labels and headings.
  area: null,
  // From the tag and the classes.
  sig: null,
  state: (n) => pairs(n.state, ":="),
  shadow: (n) => String(n.shadow ?? false),
  partial: (n) => String(n.partial ?? false),
  // A chart that moves by itself would be an answer to every click: `sameDrawings`, which the agent asks beside the fingerprint.
  drawing: null,
  // From `aria-modal`, which no other field holds.
  modal: (n) => String(n.modal ?? false),
  announces: (n) => String(n.announces ?? false),
  // Where the page keeps a hidden element's opener, not what the element is.
  opener: null,
};

const PRINTED = Object.values(PRINT).filter((f) => f !== null);

/** The node's pieces of the fingerprint, one by one into `put` (a running hash: pages are big). */
export function printNode(n: SnapNode, put: (piece: string) => void): void {
  for (const f of PRINTED) put(f(n));
}

/**
 * The page's own piece of the fingerprint: its address, login, cut and what it does not compare.
 * Not the title (the not-found test also reads the h1, a node) nor the status (one per document).
 */
export function printPage(
  s: Pick<Snapshot, "path" | "login" | "truncated" | "uncompared" | "broken">,
): string {
  return `${s.path}|${printLook(s)}`;
}

/** The page's piece of the fingerprint without its address. */
const printLook = (s: Pick<Snapshot, "login" | "truncated" | "uncompared" | "broken">) =>
  `${s.login}|${JSON.stringify(s.truncated ?? null)}|${JSON.stringify(s.uncompared ?? null)}${s.broken ? `|${JSON.stringify(s.broken)}` : ""}`;

const FNV = 0x811c9dc5;
/** FNV-1a over a string, continuing from `h`. */
function fold(h: number, s: string): number {
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return Math.imul(h ^ 0x7c, 0x01000193) >>> 0;
}

type Printed = Pick<Snapshot, "path" | "login" | "truncated" | "uncompared" | "broken" | "nodes">;

/** A running hash of `head` and the nodes, not a joined string: pages have thousands of nodes. */
function hashOf(head: string, s: Printed): string {
  let h = fold(FNV, head);
  for (const n of s.nodes) printNode(n, (piece) => (h = fold(h, piece)));
  return h.toString(36);
}

/** The fingerprint of a snapshot: equal → nothing changed for the diff. */
export const fingerprint = (s: Printed): string => hashOf(printPage(s), s);

/**
 * How a page looks, whatever address it is drawn at: the fingerprint without the address. The same page
 * drawn at two addresses has the same look (base drawing its home at an address it has no page for —
 * `HomeLooks`, the home page's rule).
 */
export const lookOf = (s: Printed): string => hashOf(printLook(s), s);

// ---------- the diff ----------

/**
 * Strict alignment signature: what an element is and says. It leaves out what changes in place —
 * attributes, state, the text past 200 characters, visibility, size — so an element whose value or
 * link changed still pairs by it, and the change is then compared.
 */
export const strictSig = (x: SnapNode): string =>
  `${x.tag}|${x.role ?? ""}|${x.testid ?? ""}|${x.name ?? ""}|${x.text}|${x.classes.join(".")}`;

/** Loose alignment signature: the kind of element only. */
export const looseSig = (x: SnapNode): string => `${x.tag}|${x.role ?? ""}|${x.attrs.type ?? ""}`;

/**
 * The words `key` of two matched elements and what they said at their marks; null — the same, but for moments that
 * almost coincide. A time past the cut of a long value (`text #hash`) is said alone.
 */
function wordsChange(
  a: SnapNode,
  b: SnapNode,
  key: string,
  before: string | undefined,
  after: string | undefined,
): Pick<FieldChange, "before" | "after"> | null {
  const [was, is] = [a.times?.[key], b.times?.[key]];
  if (before === undefined || after === undefined)
    return before === after ? null : { before, after };
  const said = saidApart(before, after, was?.head, is?.head);
  if (said || key === "text") return said;
  const [x, y] = [allTail(was), allTail(is)];
  return saidApart(x.marks, y.marks, x.said, y.said);
}

/** The marks past the cut as a text of their own: «⟨t⟩, ⟨t⟩». */
const allTail = (t: TimeSaid | undefined) => {
  const said = t?.tail ?? [];
  return { said, marks: said.map(() => TIME_MARK).join(", ") };
};

/**
 * Two captures of one page, equal by the fingerprint and `elapsed` ms apart, say the same times too — each as it
 * was, or ticked by about as much. Equal fingerprints: the same elements in the same order.
 */
export const sameTimes = (
  was: readonly SnapNode[],
  is: readonly SnapNode[],
  elapsed: number,
): boolean =>
  is.every((n, i) => {
    const w = was[i]?.times;
    if (!n.times || !w) return !n.times === !w;
    return Object.keys({ ...w, ...n.times }).every((key) =>
      onlyTicked(allSaid(w[key]), allSaid(n.times?.[key]), elapsed),
    );
  });

/** Two captures of one page, equal by the fingerprint, whose svgs with words draw the same: a chart drawn anew is news. */
export const sameDrawings = (was: readonly SnapNode[], is: readonly SnapNode[]): boolean =>
  is.every((n, i) => n.drawing === was[i]?.drawing);

/**
 * Two captures of one page, equal by the fingerprint, have every element at the same spot and of the same size to the px the
 * diff tells apart (`OWN_CODE_MIN_PX`: finer than the fingerprint's steps), and none was in motion in one of them alone.
 */
export const sameSpots = (was: readonly SnapNode[], is: readonly SnapNode[]): boolean => {
  const near = (p = 0, q = 0) => Math.abs(p - q) < OWN_CODE_MIN_PX;
  return is.every((n, i) => {
    const w = was[i];
    return (
      !!w &&
      w.moving === n.moving &&
      near(w.rect.w, n.rect.w) &&
      near(w.rect.h, n.rect.h) &&
      near(w.place?.x, n.place?.x) &&
      near(w.place?.y, n.place?.y)
    );
  });
};

/** Two records of named values, name by name: `a`'s names, then those only `b` has. */
function namedChanges(
  field: "attr" | "state",
  a: SnapNode,
  b: SnapNode,
  x: Record<string, string | undefined>,
  y: Record<string, string | undefined>,
): FieldChange[] {
  const out: FieldChange[] = [];
  const names = [...Object.keys(x), ...Object.keys(y).filter((n) => !Object.hasOwn(x, n))];
  for (const name of names) {
    const c = wordsChange(a, b, `${field}:${name}`, x[name], y[name]);
    if (c) out.push({ field, name, ...c });
  }
  return out;
}

/** A number literal as a person types it: «05», «7.5», «-1», «.5». */
const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;

/**
 * What the element is in (value, checked, aria-expanded …), name by name. A number
 * field's value is a number — «05» on screen in one version and «5» in the other is no change (React keeps a typed «05»
 * where a set value shows «5»); the snapshot keeps the text as it is, the data chain reads it.
 */
const stateChanges = (a: SnapNode, b: SnapNode): FieldChange[] =>
  namedChanges("state", a, b, a.state ?? {}, b.state ?? {}).filter(
    (c) =>
      !(
        c.name === "value" &&
        a.role === "spinbutton" &&
        b.role === "spinbutton" &&
        NUMBER.test((c.before ?? "").trim()) &&
        NUMBER.test((c.after ?? "").trim()) &&
        Number(c.before) === Number(c.after)
      ),
  );

/**
 * A testid changed: a hook of
 * the tests, not a change a person sees — no field of `compareNodes`. An element whose only change it is is no item:
 * the line «Hidden · test attributes only · N» under the list holds it (`PageDiff.testOnly`). It still keys the alignment.
 */
export function testidChange(a: SnapNode, b: SnapNode): FieldChange | null {
  return a.testid === b.testid
    ? null
    : { field: "attr", name: "data-testid", before: a.testid, after: b.testid };
}

/** What the browser painted and laid out (`colours`, `font`, `layout`), not what the markup says. */
const isLook = (c: FieldChange) =>
  c.name === LOOK_COLOURS || c.name === LOOK_FONT || c.name === LOOK_LAYOUT;

/** A look the capture caught in motion (`LOOK_MOVING`, a transition or an animation of it ran): compared with nothing. */
const moving = (c: FieldChange) =>
  isLook(c) && (c.before === LOOK_MOVING || c.after === LOOK_MOVING);

/** How the blocks stand is known of one version alone (`LOOK_LAYOUT`): a block came or left there, which is said by that block. */
const oneLayout = (c: FieldChange) =>
  c.name === LOOK_LAYOUT && (c.before === undefined || c.after === undefined);

/** The blocks inside an element stand another way in the other version (`LOOK_LAYOUT`). */
export function layoutChanged(a: SnapNode, b: SnapNode): boolean {
  const [was, is] = [a.attrs[LOOK_LAYOUT], b.attrs[LOOK_LAYOUT]];
  return was !== undefined && is !== undefined && was !== is;
}

/** The attributes of two matched elements, name by name. */
function attrChanges(a: SnapNode, b: SnapNode): FieldChange[] {
  const out = namedChanges("attr", a, b, a.attrs, b.attrs).filter(
    (c) => !moving(c) && !oneLayout(c),
  );
  // A name, an id, a role and aria-modal live outside `attrs` (alignment, the key and the dialog rule read them) but
  // are attributes the page sets: said as such. A role that comes with another tag is that tag's. A testid is not
  // (`testidChange`).
  if (a.name !== b.name) out.push({ field: "attr", name: "name", before: a.name, after: b.name });
  if (a.id !== b.id) out.push({ field: "attr", name: "id", before: a.id, after: b.id });
  if (a.tag === b.tag && a.role !== b.role)
    out.push({ field: "attr", name: "role", before: a.role, after: b.role });
  if (Boolean(a.modal) !== Boolean(b.modal)) {
    const v = (m: boolean | undefined) => (m ? "true" : undefined);
    out.push({ field: "attr", name: "aria-modal", before: v(a.modal), after: v(b.modal) });
  }
  return out;
}

/**
 * The page's own colours and font — of `<html>` and `<body>`. Their other attributes are service marks (a theme's name, a
 * library's lock on the scroll) and are no change a person sees; a page that went from white to dark blue is.
 */
export const rootLookChanges = (a: SnapNode, b: SnapNode): FieldChange[] =>
  attrChanges(a, b).filter(isLook);

/**
 * `<html>` as a person sees it: without the text colour and the font its `<body>` sets anew — nothing on the page is written in
 * them (`color-scheme: dark` alone turns the root's text white under a body of its own colour).
 */
export function seenUnderBody(html: SnapNode, body: SnapNode | undefined): SnapNode {
  const { [LOOK_COLOURS]: colours, [LOOK_FONT]: font, ...attrs } = html.attrs;
  const ownText = body?.attrs[LOOK_COLOURS]?.startsWith("text ");
  const seen = ownText ? colours?.replace(/^text [^,]+(?:, |$)/, "") : colours;
  if (seen) attrs[LOOK_COLOURS] = seen;
  if (font && !body?.attrs[LOOK_FONT]) attrs[LOOK_FONT] = font;
  return { ...html, attrs };
}

/** A wrapper only gives structure, its look and visibility follow what is in it: what the page says of it is read. */
export function attrAndStateChanges(a: SnapNode, b: SnapNode): FieldChange[] {
  return [...attrChanges(a, b), ...stateChanges(a, b)];
}

/**
 * Two texts the same in their first 200 characters and different after: the piece around the first difference when both
 * versions kept the text there (`tailText`), else only that it changed past them.
 */
function tailChange(a: SnapNode, b: SnapNode): FieldChange {
  const digest = b.tail === undefined ? {} : { digest: b.tail };
  if (a.tailText === undefined || b.tailText === undefined || a.tailText === b.tailText)
    return { field: "text", name: "tail", ...digest };
  // The shown part ends with an ellipsis the texts do not have; both versions' are the same, the difference is past it.
  const head = a.text.endsWith("…") ? a.text.slice(0, -1) : a.text;
  const { before, after } = fragmentsAround(head + a.tailText, head + b.tailText);
  return { field: "text", name: "tail", before, after, ...digest };
}

/** The same words past the cut, another time among them: the piece around it, where the words were kept. */
function tailTimes(a: SnapNode, b: SnapNode): FieldChange[] {
  const [was, is] = [a.times?.text?.tail, b.times?.text?.tail];
  if (!was || !is) return [];
  const rest = a.tailText ?? "";
  const kept = marksIn(rest);
  const said = saidApart(rest, b.tailText ?? "", was, is);
  if (said && a.tailText !== undefined && b.tailText !== undefined) {
    const head = a.text.endsWith("…") ? a.text.slice(0, -1) : a.text;
    return [
      { field: "text", name: "tail", ...fragmentsAround(head + said.before, head + said.after) },
    ];
  }
  const past = was
    .slice(kept)
    .map(() => TIME_MARK)
    .join(", ");
  const far = saidApart(past, past, was.slice(kept), is.slice(kept));
  return far ? [{ field: "text", name: "tail", ...far }] : [];
}

/** Field by field changes of two matched elements, in the order the list says them. */
export function compareNodes(a: SnapNode, b: SnapNode): FieldChange[] {
  const out: FieldChange[] = [];
  if (a.tag !== b.tag) out.push({ field: "tag", before: a.tag, after: b.tag });
  const text = wordsChange(a, b, "text", a.text, b.text);
  if (text) out.push({ field: "text", ...text });
  // The same first 200 characters, another rest: the text changed where nobody reads it in the list.
  else if (a.tail !== b.tail) out.push(tailChange(a, b));
  else out.push(...tailTimes(a, b));
  out.push(...attrAndStateChanges(a, b));
  const ca = new Set(a.classes);
  const cb = new Set(b.classes);
  const gone = a.classes.filter((c) => !cb.has(c));
  const come = b.classes.filter((c) => !ca.has(c));
  if (gone.length || come.length) {
    out.push({ field: "class", before: gone.join(" "), after: come.join(" ") });
  }
  const moving = a.moving || b.moving;
  if (a.visible !== b.visible && !moving) {
    out.push({ field: "visible", before: String(a.visible), after: String(b.visible) });
  }
  if (!out.length && SIZE_TAGS.has(b.tag) && a.visible && b.visible && !moving) {
    const off = (p: number, q: number) =>
      Math.abs(p - q) > Math.max(SIZE_SLACK_PX, SIZE_SLACK_SHARE * Math.max(p, q));
    if (off(a.rect.w, b.rect.w) || off(a.rect.h, b.rect.h)) {
      const f = (r: SnapNode["rect"]) => `${Math.round(r.w)}×${Math.round(r.h)}`;
      out.push({ field: "size", before: f(a.rect), after: f(b.rect) });
    }
  }
  return out;
}

/** Every text of an element the diff reads — to match it and to compare it. */
export function textsOf(x: SnapNode): Array<string | undefined> {
  return [
    x.text,
    x.label,
    x.testid,
    x.id,
    x.name,
    ...Object.values(x.attrs),
    ...Object.values(x.state ?? {}),
  ];
}

/** The element with each text of `textsOf` put through `f`. */
export function mapTexts(x: SnapNode, f: (s: string) => string): SnapNode {
  const opt = (v: string | undefined) => (v ? f(v) : v);
  const each = (o: Record<string, string>) =>
    Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]));
  return {
    ...x,
    text: f(x.text),
    label: opt(x.label),
    testid: opt(x.testid),
    id: opt(x.id),
    name: opt(x.name),
    attrs: each(x.attrs),
    ...(x.state ? { state: each(x.state) } : {}),
  };
}
