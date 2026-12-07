// What the person can choose on a page — and whether the two versions start with another choice made. A front-end app keeps its input in memory: the selected chip,
// the checked box, the pressed tab. When the branch opens a page with another one selected, every value computed from it
// differs too — consequences of one change, not changes of their own. An input here is a matched element whose only
// changes are its choice: a state the agent reads (checked, selected, value, aria-pressed / -selected / -checked /
// -current) or a class that only says «chosen» (`on`, `active`, `selected` …). Pure, for the session and the tests.
import type { DiffItem, FieldChange, PageDiff } from "./types.js";

/** One input the versions start with differently. */
export interface InputDiff {
  /** The diff item it is (or holds it: a reworked element's inner change). */
  item: string;
  /** «Button “6”». */
  label: string;
  /** What it is in base and in the branch, in words: «not chosen» → «chosen», «unchecked» → «checked». */
  base: string;
  branch: string;
}

/** Classes that only say an element is the chosen one. */
const CHOSEN = new Set([
  "on",
  "active",
  "selected",
  "current",
  "checked",
  "pressed",
  "is-active",
  "is-selected",
  "is-on",
  "is-checked",
  "is-current",
]);

/** States that are a choice; `disabled` and `open` are not. */
const CHOICE_STATES = new Set([
  "value",
  "checked",
  "selected",
  "aria-pressed",
  "aria-selected",
  "aria-checked",
  "aria-current",
]);

const classes = (s: string | undefined) => (s ?? "").split(" ").filter(Boolean);

/** A change that is only a choice; null — anything else. */
function choiceOf(c: FieldChange): { base: string; branch: string } | null {
  if (c.field === "state" && c.name && CHOICE_STATES.has(c.name)) {
    const word = (v: string | undefined) =>
      v === undefined || v === "false" ? `not ${c.name}` : v === "true" ? (c.name ?? "") : v;
    return { base: word(c.before), branch: word(c.after) };
  }
  if (c.field === "class") {
    const gone = classes(c.before);
    const come = classes(c.after);
    if (![...gone, ...come].every((x) => CHOSEN.has(x))) return null;
    return {
      base: gone.length ? "chosen" : "not chosen",
      branch: come.length ? "chosen" : "not chosen",
    };
  }
  return null;
}

/** The item, if every change of it is a choice: what it is in each version. */
function inputOf(item: DiffItem, top: string): InputDiff | null {
  if (item.kind !== "changed" || item.base === undefined || item.branch === undefined) return null;
  if (!item.changes.length) return null;
  const said = item.changes.map(choiceOf);
  if (said.some((x) => x === null)) return null;
  const ok = said as Array<{ base: string; branch: string }>;
  return {
    item: top,
    label: item.label,
    base: ok.map((x) => x.base).join(", "),
    branch: ok.map((x) => x.branch).join(", "),
  };
}

/** The inputs the two versions of the page on screen start with differently, in the order of the list. */
export function startInputs(diff: PageDiff): InputDiff[] {
  const out: InputDiff[] = [];
  for (const item of diff.items) {
    const own = inputOf(item, item.id);
    if (own) out.push(own);
    for (const child of item.children ?? []) {
      const inner = inputOf(child, item.id);
      if (inner) out.push(inner);
    }
  }
  return out;
}
