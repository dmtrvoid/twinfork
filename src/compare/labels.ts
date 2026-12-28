// Human names for elements and changes, in the portal's language — the part that knows snapshots
// (the words and the cut of any text are in src/text/labels.ts).
import { fragmentsAround } from "../text/fragment.js";
import { isGeneratedSegment } from "../text/ids.js";
import { clip } from "../text/labels.js";
import { coloursLine, coloursSide, fontLine, layoutWords } from "../text/look-words.js";
import { LOOK_COLOURS, LOOK_FONT, LOOK_LAYOUT } from "../text/rules.js";
import type { GeometryKind, SnapNode } from "./protocol.js";
import type { DiffItem, FieldChange } from "./types.js";

export function noun(n: SnapNode): string {
  const type = n.attrs.type;
  switch (n.role ?? "") {
    case "button":
      return "Button";
    case "link":
      return "Link";
    case "checkbox":
      return "Checkbox";
    case "radio":
      return "Radio button";
    case "combobox":
    case "listbox":
      return n.tag === "input" ? "Field" : "Select";
    case "textbox":
    case "searchbox":
    case "spinbutton":
      return "Field";
    case "img":
      return "Image";
    case "heading":
      return `Heading ${n.tag}`;
    case "listitem":
      return "List item";
    case "navigation":
      return "Navigation";
    case "form":
      return "Form";
    case "table":
      return "Table";
    case "row":
      return "Table row";
    case "cell":
    case "columnheader":
      return "Cell";
    case "dialog":
      return "Dialog";
    case "tab":
      return "Tab";
  }
  if (n.tag === "input") return type === "date" ? "Date field" : "Field";
  if (n.tag === "svg") return "Icon";
  if (n.tag === "img") return "Image";
  if (n.tag === "label") return "Label";
  if (n.text) return "Text";
  return `Element ${n.tag}`;
}

/** Tailwind's utilities alone: a class that is one of them says how an element looks, not what it is. */
const UTILITY_WORD =
  /^(?:flex|grid|block|inline|inline-block|inline-flex|inline-grid|hidden|contents|table|relative|absolute|fixed|sticky|static|truncate|underline|uppercase|lowercase|capitalize|italic|rounded|shadow|border|outline|ring|grow|shrink|container|isolate|antialiased|sr-only|visible|invisible|transition|transform|group|peer|prose|collapse)$/;
/** … and their families: `font-bold`, `p-4`, `text-sm`, `-mt-2`, `bg-accent`, `gap-x-2`. */
const UTILITY_FAMILY =
  /^-?(?:p|px|py|pt|pr|pb|pl|ps|pe|m|mx|my|mt|mr|mb|ml|ms|me|w|h|min-w|min-h|max-w|max-h|size|gap|space|text|font|leading|tracking|bg|border|rounded|shadow|ring|outline|opacity|z|top|left|right|bottom|inset|start|end|items|justify|content|self|place|order|col|row|overflow|whitespace|break|cursor|select|pointer-events|transition|duration|ease|delay|animate|translate|rotate|scale|skew|origin|fill|stroke|object|aspect|shrink|grow|basis|flex|grid|decoration|list|align|mix-blend|backdrop|blur|brightness|filter|columns|float|clear|box|appearance|resize|scroll|snap|touch|will-change|line-clamp|divide|from|via|to|accent|caret|indent|underline-offset|line-through|no-underline|not-italic|normal-case)-/;

/**
 * The first of an element's classes that reads as its name (`menu-item`, `w-panel__header`), not as a utility of a CSS
 * framework (`font-bold`, `[&_svg]:pointer-events-none`, `md:flex`, `p-0.5`); "" — none of them does.
 */
export function nameClass(classes: readonly string[]): string {
  return (
    classes.find(
      (c) =>
        !/[:[\]/().#=!@%]/.test(c) &&
        // A BEM element (`w-panel__header`) is a name whatever its block's prefix.
        (c.includes("__") || (!UTILITY_WORD.test(c) && !UTILITY_FAMILY.test(c))),
    ) ?? ""
  );
}

/** The plural of a kind `noun` names, in the middle of a sentence («buttons», «checkboxes»); others take an «s». */
const PLURAL: Record<string, string> = { checkbox: "checkboxes", "list item": "list items" };
export const kindsOf = (kind: string): string =>
  PLURAL[kind.toLowerCase()] ?? `${kind.toLowerCase()}s`;

/** «Button “Create task”», «Heading h1», «Field “Due date”»; `inner` — the words of the elements inside (see below). */
export function nodeLabel(n: SnapNode, inner = ""): string {
  const kind = noun(n);
  if (n.role === "heading") return kind;
  // A text keeps the words of the elements inside it (a number in a <strong>), set apart by a space;
  // a button or a link already says all its words itself.
  const text = kind === "Text" && n.text && inner ? `${n.text} ${inner}` : n.text;
  const name = n.label || text || n.name || n.testid || pictureFile(n);
  return name ? `${kind} “${clip(name)}”` : kind;
}

/** A picture nobody described (`alt=""`): its file's name; "" — another element, or a file nobody named. */
function pictureFile(n: SnapNode): string {
  if (n.tag !== "img") return "";
  const file =
    /([^/?#]+\.(?:png|jpe?g|gif|svg|webp|avif))(?:[?#]|$)/i.exec(n.attrs.src ?? "")?.[1] ?? "";
  return isGeneratedSegment(file.replace(/\.\w+$/, "")) ? "" : file;
}

/** The element's kind with a name it is given: its aria-label, a heading's words («Heading h2 “Budget”»). */
export function namedLabel(n: SnapNode, name: string): string {
  return `${noun(n)} “${clip(name)}”`;
}

/** Selector-like key a person can search for: [data-testid=x], #id, input[name=y], h1. */
export function nodeKey(n: SnapNode): string {
  if (n.testid) return `[data-testid=${n.testid}]`;
  if (n.id) return `#${n.id}`;
  if (n.name) return `${n.tag}[name=${n.name}]`;
  const cls = n.classes[0];
  return cls ? `${n.tag}.${cls}` : n.tag;
}

/** Words for the two-valued states; other states show their values. */
const STATE_WORDS: Record<string, [on: string, off: string]> = {
  checked: ["checked", "unchecked"],
  open: ["open", "closed"],
};

/** «state: unchecked → checked», «state value: ∅ → 5551234567». */
function stateDetail(c: FieldChange): string {
  const words = STATE_WORDS[c.name ?? ""];
  if (words) {
    const word = (v?: string) => (v === "true" ? words[0] : words[1]);
    return `state: ${word(c.before)} → ${word(c.after)}`;
  }
  const named = c.name ? ` ${c.name}` : ""; // a state that has no name says only its values
  return `state${named}: ${clip(c.before || "∅", 24)} → ${clip(c.after || "∅", 24)}`;
}

/** A side of an element, as `geometry.ts` names it. */
const SIDE_WORDS: Record<string, string> = { width: "wide", height: "tall" };

/** A place, as `geometry.ts` names its axes: the parent's edge it is measured from, the way it grows, the other way. */
const PLACE_WORDS = {
  x: ["left", "right", "left"],
  y: ["top", "down", "up"],
} as const;

/** The verb of an item of its element's own size or place. */
export const GEOMETRY_WORD: Record<GeometryKind, string> = { resized: "resized", shifted: "moved" };

/**
 * The name of such an item: «Heading “Timetable” resized» — a heading by its words, as nothing under
 * its name says them; `named` — the element's usual name.
 */
export function geometryLabel(kind: GeometryKind, n: SnapNode, named: string): string {
  const name = n.role === "heading" && n.text ? `Heading “${clip(n.text)}”` : named;
  return `${name} ${GEOMETRY_WORD[kind]}`;
}

/**
 * The line of an element that changed places among its neighbours (`diff.ts`): «moved down · below “Two”», and along a
 * line «moved · right of “Two”», as a place is said there (geometry.ts `sideChanged`): up or down would not be so. `side`
 * — of the neighbour that stayed, `name` — that neighbour's words (none: «the block», as there).
 */
export function orderDetail(side: string, later: boolean, name: string): string {
  const where = `${side} ${name ? `“${clip(name, 30)}”` : "the block"}`;
  return side === "right of" || side === "left of"
    ? `moved · ${where}`
    : `moved ${later ? "down" : "up"} · ${where}`;
}

/**
 * A change of the text past its first 200 characters that has no piece to show: the versions did not keep the text there
 * (`SnapNode.tailText`), so it is known only that it changed. The one reading of that for the words, the fold and the lens.
 */
export const isTailUnsaid = (c: FieldChange): boolean =>
  c.field === "text" && c.name === "tail" && c.before === undefined && c.after === undefined;

/** A field change as words: each side of it (the lens's rows) and the one line it makes (the list's detail). */
export interface FieldWords {
  before: string;
  after: string;
  /** «a → b» in one line, without the «and N more» of the change list. */
  line: string;
}

const oneLine = (s: { before: string; after: string }) => `${s.before} → ${s.after}`;

/**
 * The words of one field change — the only place that knows how every `ChangeField` is said (the list's
 * detail line and the lens's rows each had their own dictionary). A new field is a compile error here until it is said.
 */
export function fieldWords(c: FieldChange): FieldWords {
  const q = (v: string | undefined, n: number) => clip(v || "∅", n);
  // Both sides, cut: where the cut leaves them the same («href: /items?sort=id&dir=desc… → /items?sort=id&dir=desc…»),
  // the piece around the difference.
  const sides = (n: number) => {
    const before = q(c.before, n);
    const after = q(c.after, n);
    return before === after && c.before && c.after && c.before !== c.after
      ? fragmentsAround(c.before, c.after)
      : { before, after };
  };
  switch (c.field) {
    case "text":
      // A change past the first 200 characters: the piece around it (already short: the diff cut it, `tailChange`), or,
      // where the versions did not keep the text there, only that it changed.
      if (c.name === "tail") {
        if (isTailUnsaid(c))
          return { before: "text", after: "text", line: "text changed after character 200" };
        const { before = "", after = "" } = c;
        return { before, after, line: `${before} → ${after}` };
      }
      return { ...sides(40), line: oneLine(sides(30)) };
    case "attr": {
      // A boolean attribute (`disabled`) is empty as a value on both sides; it came or went.
      const name = c.name ?? "attr";
      if (!c.before && !c.after && (c.before === undefined) !== (c.after === undefined)) {
        const came = c.before === undefined;
        return {
          before: came ? `no ${name}` : name,
          after: came ? name : `no ${name}`,
          line: `${name}: ${came ? "added" : "removed"}`,
        };
      }
      // An element's own look (`ownLook`, an svg's colours): part by part, in words a person reads (look-words.ts).
      const look = name === LOOK_COLOURS ? coloursLine(c.before, c.after) : "";
      if (look)
        return {
          before: coloursSide(c.before, c.after, "before"),
          after: coloursSide(c.before, c.after, "after"),
          line: look,
        };
      if (name === LOOK_FONT && c.before && c.after)
        return {
          before: `font ${c.before}`,
          after: `font ${c.after}`,
          line: fontLine(c.before, c.after),
        };
      if (name === LOOK_LAYOUT) return layoutWords(c.before, c.after);
      const side = sides(30);
      return {
        before: `${name}: ${side.before}`,
        after: `${name}: ${side.after}`,
        line: `${name}: ${oneLine(sides(24))}`,
      };
    }
    case "class":
      return {
        before: `classes ${q(c.before, 30)}`,
        after: `classes ${q(c.after, 30)}`,
        line: "look changed (classes)",
      };
    case "visible":
      return {
        before: c.before === "true" ? "visible" : "hidden",
        after: c.after === "true" ? "visible" : "hidden",
        line: c.after === "true" ? "hidden → visible" : "visible → hidden",
      };
    case "size": {
      // Without a name: a picture's whole size (`compareNodes`); with one: a side of an ordinary element (`geometry.ts`).
      const side = SIDE_WORDS[c.name ?? ""];
      if (side)
        return {
          before: `${c.before} px ${side}`,
          after: `${c.after} px ${side}`,
          line: `${c.before} → ${c.after} px ${side}`,
        };
      return {
        before: `size ${c.before ?? "∅"}`,
        after: `size ${c.after ?? "∅"}`,
        line: `size ${c.before} → ${c.after}`,
      };
    }
    case "place": {
      const [from, plus, minus] = c.name === "y" ? PLACE_WORDS.y : PLACE_WORDS.x;
      const d = Number(c.after) - Number(c.before);
      return {
        before: `${c.before} px from the ${from}`,
        after: `${c.after} px from the ${from}`,
        line: `${Math.abs(d)} px ${d > 0 ? plus : minus}`,
      };
    }
    case "tag":
      return {
        before: `<${c.before ?? "∅"}>`,
        after: `<${c.after ?? "∅"}>`,
        line: `<${c.before}> → <${c.after}>`,
      };
    case "state": {
      const two = STATE_WORDS[c.name ?? ""];
      const word = (v?: string) =>
        two ? (v === "true" ? two[0] : two[1]) : `${c.name ? `${c.name}: ` : ""}${q(v, 30)}`;
      return { before: word(c.before), after: word(c.after), line: stateDetail(c) };
    }
  }
}

/** One line under the label describing what changed. */
export function changeDetail(changes: FieldChange[]): string {
  const c = changes[0];
  if (!c) return "";
  const more = changes.length > 1 ? ` and ${changes.length - 1} more` : "";
  return `${fieldWords(c).line}${more}`;
}

/** The tail of a «values differ» item's name. */
export const VALUES_DIFFER = "values differ";

/** «List item changed in 9 rows»: rows of one edit, after another left them. */
export const foldLabel = (field: string, n: number): string => `${field} changed in ${n} rows`;

/** Is the label a fold label («Field changed in 2 rows»): it names rows, not an element's kind. */
export const isFoldLabel = (label: string): boolean => / changed in \d+ rows\b/.test(label);

/** «Amount changed in 12 rows · values differ». */
export const valuesDifferLabel = (field: string, n: number): string =>
  `${foldLabel(field, n)} · ${VALUES_DIFFER}`;

/** «Table cells · column Amount», else «span.money in each row». */
export const valuesDifferDetail = (field: string, column: boolean, key: string): string =>
  column ? `Table cells · column ${field}` : `${key} in each row`;

/**
 * The rows a «values differ» item shows before «show all N»: up to `k`, each other before → after
 * first (the item says the values differ — the examples show how), then the rest in page order.
 */
export function examplesOf<T extends { before: string; after: string }>(rows: T[], k = 3): T[] {
  const seen = new Set<string>();
  const other: T[] = [];
  const again: T[] = [];
  for (const r of rows) {
    const pair = `${r.before}\u0000${r.after}`;
    (seen.has(pair) ? again : other).push(r);
    seen.add(pair);
  }
  return [...other, ...again].slice(0, k);
}

/** The before/after of a text change, for «~~Tasks~~ → Website redesign». */
export function textChange(item: DiffItem): { before: string; after: string } | null {
  const c = item.changes.find(
    (x) => x.field === "text" && x.before !== undefined && x.after !== undefined,
  );
  return c ? { before: c.before ?? "", after: c.after ?? "" } : null;
}
