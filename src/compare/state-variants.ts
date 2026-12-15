// A class change that only another state of the element shows: the branch adds or takes away
// `enabled:bg-accent`, `hover:underline`, `md:flex`, `dark:text-white` — classes a CSS framework applies only when the
// element is enabled, under the pointer, in a window that wide, in the dark theme. Where that state is not on screen both
// versions look the same, and the item «look changed (classes)» is accepted unseen. The lens shows the element as in a state,
// in both versions (the page is not repainted): the agent puts on it the declarations of those classes'
// own rules (src/agent/state-preview.ts). Its switch — «Now», the item's own state, «All states» (`lensStatesOf`). Here:
// which items those are, which classes each version applies, the states in words. A leaf: no DOM.
import type { StateRequest } from "./protocol.js";
import type { FieldChange } from "./types.js";

/** What picking the item shows: the states, by their variant names, and in words («as when enabled»). */
export interface StateShow {
  variants: string[];
  words: string;
}

/**
 * The variants of a class, outermost first: `enabled:bg-accent` → ["enabled"], `md:hover:underline` → ["md", "hover"],
 * `data-[state=open]:rotate-180` → ["data-[state=open]"]; a plain class — []. A colon inside brackets or parentheses is
 * the class's own (`[&_svg]:size-4` is a variant `[&_svg]`, `bg-[url(a:b)]` none).
 */
export function variantsOf(cls: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let k = 0; k < cls.length; k++) {
    const c = cls[k];
    if (c === "[" || c === "(") depth++;
    else if (c === "]" || c === ")") depth = Math.max(0, depth - 1);
    else if (c === ":" && depth === 0) {
      out.push(cls.slice(from, k));
      from = k + 1;
    }
  }
  return out.filter(Boolean);
}

/** A variant that is a state of the element or of the page; an arbitrary selector (`[&_svg]`, `*`) is a place, not a state. */
const isState = (v: string): boolean => !v.startsWith("[") && v !== "*" && v !== "**";

/** States in words, as the chip and the pointer's tag say them. */
const WORDS: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
  [/^hover$/, () => "under the pointer"],
  [/^(?:focus|focus-visible)$/, () => "with focus"],
  [/^focus-within$/, () => "with focus inside"],
  [/^active$/, () => "pressed"],
  [/^visited$/, () => "visited"],
  [/^enabled$/, () => "when enabled"],
  [/^disabled$/, () => "when disabled"],
  [/^(?:checked|aria-checked)$/, () => "when checked"],
  [/^indeterminate$/, () => "when partly checked"],
  [/^(?:invalid|user-invalid|aria-invalid)$/, () => "when the value is wrong"],
  [/^(?:valid|user-valid)$/, () => "when the value is right"],
  [/^(?:placeholder-shown|empty)$/, () => "when empty"],
  [/^(?:required|aria-required)$/, () => "when required"],
  [/^read-only$/, () => "when read-only"],
  [/^(?:open|aria-expanded|data-\[(?:state=)?open\]|data-open)$/, () => "when open"],
  [
    /^(?:aria-selected|aria-current|data-\[(?:state=)?active\]|data-active)$/,
    () => "when selected",
  ],
  [/^aria-pressed$/, () => "when pressed in"],
  [/^first$/, () => "as the first one"],
  [/^last$/, () => "as the last one"],
  [/^(?:odd|even)$/, (m) => `in ${m[0]} rows`],
  [/^(?:sm|md|lg|xl|2xl)$/, (m) => `in a window ${BREAKPOINTS[m[0]] ?? ""} wide or wider`],
  [
    /^max-(sm|md|lg|xl|2xl)$/,
    (m) => `in a window narrower than ${BREAKPOINTS[m[1] as string] ?? ""}`,
  ],
  [/^dark$/, () => "in the dark theme"],
  [/^print$/, () => "when printed"],
  [/^motion-reduce$/, () => "with reduced motion"],
  [
    /^(group|peer)-(.+)$/,
    (m) => `${stateWords(m[2] as string)} of its ${m[1] === "group" ? "group" : "neighbour"}`,
  ],
];
/** Tailwind's default breakpoints. */
const BREAKPOINTS: Record<string, string> = {
  sm: "640 px",
  md: "768 px",
  lg: "1024 px",
  xl: "1280 px",
  "2xl": "1536 px",
};

function stateWords(v: string): string {
  for (const [re, say] of WORDS) {
    const m = v.match(re);
    if (m) return say(m);
  }
  return `with ${v}`;
}

/** «as when enabled», «as under the pointer and in a window 768 px wide or wider». */
export function stateWordsOf(variants: readonly string[]): string {
  return `as ${variants.map(stateWords).join(" and ")}`;
}

/**
 * The item's states: every change it says is of classes, and every class it adds or takes away applies only in a state
 * (`hover:…`). Its variants — the states those classes share; null — a plain class changed too, or something besides the
 * classes: the change shows as it is.
 */
export function stateOf(changes: readonly FieldChange[]): StateShow | null {
  if (!changes.length || changes.some((c) => c.field !== "class")) return null;
  const classes = changes.flatMap((c) =>
    `${c.before ?? ""} ${c.after ?? ""}`.split(/\s+/).filter(Boolean),
  );
  if (!classes.length) return null;
  const variants = new Set<string>();
  for (const cls of classes) {
    const states = variantsOf(cls).filter(isState);
    if (!states.length) return null;
    for (const v of states) variants.add(v);
  }
  const list = [...variants];
  return { variants: list, words: stateWordsOf(list) };
}

/** Of an element's classes, those that apply in one of `variants`: what a version shows in that state. */
export function classesFor(classes: readonly string[], variants: readonly string[]): string[] {
  const want = new Set(variants);
  return classes.filter((c) => variantsOf(c).some((v) => want.has(v)));
}

/**
 * States that exclude one another on one element: shown as enabled, the element is not disabled — what its `disabled:`
 * classes put on is undone (else a disabled button shown «when enabled» stays half-transparent, 2026-12-15).
 */
const EXCLUSIVE: ReadonlyArray<readonly (readonly string[])[]> = [
  [["enabled"], ["disabled"]],
  [["checked"], ["indeterminate"]],
  [
    ["valid", "user-valid"],
    ["invalid", "user-invalid", "aria-invalid"],
  ],
];
/** Each variant → the variants of the other families of its set (`EXCLUSIVE`). */
const OPPOSITE: ReadonlyMap<string, readonly string[]> = new Map(
  EXCLUSIVE.flatMap((set) =>
    set.flatMap((family) => {
      const others = set.filter((f) => f !== family).flat();
      return family.map((v) => [v, others] as const);
    }),
  ),
);

/** The states `variants` exclude (`OPPOSITE`): the element's classes for them are undone while `variants` are shown. */
const oppositeOf = (variants: readonly string[]): string[] => [
  ...new Set(variants.flatMap((v) => OPPOSITE.get(v) ?? [])),
];

/** States of the pointer: the agent brings a pointer to the element before it puts the look on. */
const POINTER = /(?:^|-)(?:hover|active)$/;

/**
 * What a version's agent is asked to show (`StateRequest`) for an element with `classes`, in the state `key`
 * (`LensStateOption.key`): its classes for that state, the classes of the states it excludes to undo, and whether a pointer
 * comes first. (The lens's head says the state in words; the agent draws none.)
 */
export function stateRequestOf(classes: readonly string[], key: string): StateRequest {
  const variants = key.split("+");
  const undo = classesFor(classes, oppositeOf(variants));
  return {
    classes: classesFor(classes, variants),
    ...(undo.length ? { undo } : {}),
    ...(variants.some((v) => POINTER.test(v)) ? { pointer: true as const } : {}),
  };
}

/** A state the lens's switch offers: its variants joined by «+» (`key`), in words, its group in «All states». */
export interface LensStateOption {
  key: string;
  words: string;
  group: string;
  /** The element has rules for it in either version: it can be shown. */
  has: boolean;
  /** The two versions apply different classes in it. */
  differs: boolean;
  /** The item's own state: the lens opens on it. */
  own: boolean;
}

/** Every kind of state «All states» lists, by group; a kind is the variants that say it (`focus` and `focus-visible`). */
const KINDS: ReadonlyArray<readonly [string, readonly (readonly string[])[]]> = [
  [
    "Element",
    [
      ["hover"],
      ["focus", "focus-visible"],
      ["focus-within"],
      ["active"],
      ["visited"],
      ["enabled"],
      ["disabled"],
    ],
  ],
  [
    "Value",
    [
      ["checked", "aria-checked"],
      ["indeterminate"],
      ["invalid", "user-invalid", "aria-invalid"],
      ["valid", "user-valid"],
      ["placeholder-shown", "empty"],
      ["required", "aria-required"],
      ["read-only"],
    ],
  ],
  [
    "Open / selected",
    [
      ["open", "aria-expanded", "data-[state=open]", "data-open"],
      ["aria-selected", "aria-current", "data-[state=active]", "data-active"],
      ["aria-pressed"],
    ],
  ],
  ["Place in a list", [["first"], ["last"], ["odd"], ["even"]]],
  ["Page", [["dark"], ["sm"], ["md"], ["lg"], ["xl"], ["2xl"], ["print"], ["motion-reduce"]]],
];

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const sameSet = (a: readonly string[], b: readonly string[]): boolean => {
  const has = new Set(a);
  return has.size === new Set(b).size && b.every((x) => has.has(x));
};

/**
 * The lens's states for an element whose classes are `base` and `branch` (null — the version has not the element): the
 * item's own state first (`own`, `stateOf`), then every kind of «All states», then the element's other state variants
 * («Other»). The key of a state is its variants joined by «+».
 */
export function lensStatesOf(
  base: readonly string[] | null,
  branch: readonly string[] | null,
  own: StateShow | null,
): LensStateOption[] {
  const option = (variants: readonly string[], group: string, words?: string): LensStateOption => {
    const [b, n] = [classesFor(base ?? [], variants), classesFor(branch ?? [], variants)];
    return {
      key: variants.join("+"),
      words: words ?? capital(stateWords(variants[0] ?? "")),
      group,
      has: b.length + n.length > 0,
      differs: !sameSet(b, n),
      own: false,
    };
  };
  const out: LensStateOption[] = [];
  const ownKey = own?.variants.join("+") ?? null;
  if (own)
    out.push({ ...option(own.variants, "", capital(own.words.replace(/^as /, ""))), own: true });
  const known = new Set<string>();
  for (const [group, kinds] of KINDS)
    for (const variants of kinds) {
      for (const v of variants) known.add(v);
      if (variants.join("+") !== ownKey) out.push(option(variants, group));
    }
  const others = new Set<string>();
  for (const cls of [...(base ?? []), ...(branch ?? [])])
    for (const v of variantsOf(cls).filter(isState)) if (!known.has(v)) others.add(v);
  for (const v of others) if (v !== ownKey) out.push(option([v], "Other"));
  return out;
}
