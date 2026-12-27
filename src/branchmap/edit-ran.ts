// Whether the code of an edit ran on the pages open in both versions: by its own lines and the components the pages drew,
// never by its file — a page and a dialog changed in one file are two edits, and the page open says nothing of the dialog
// nobody opened; nor does it of a dialog written in the page's own markup, until an element of it is drawn. What is not known
// is not claimed. The keeper's side only (it parses).
import type { CodeLines } from "../review/types.js";
import type { Side } from "../types.js";
import { type Runs, versionsOf } from "./components.js";
import { linesSame } from "./edit-code.js";
import { readEdit, type ScreenWords, screenWordsOf } from "./edit-touches.js";
import type { EditedFile } from "./edits.js";
import type { MapEdit } from "./edits-seen.js";
import type { DiffFile, MapFile } from "./types.js";

/**
 * `same` — its components drew the pages compared and nothing differs on them; `alone` — it was drawn on a screen only the branch
 * reaches: it is new there, with nothing in base to compare; `at` — the lines of the branch whose elements show it; `nowhere` — it is known not to have run: no page
 * opened shows its files, or none of its components was drawn, each one a page would have named; null — neither is known.
 */
export type EditRan = { how: "same" | "nowhere" } | { how: "alone"; at: CodeLines[] } | null;

/** Of one file of an edit: `silent` — a module of functions, which draws nothing itself: the components beside it speak for it. */
type FileRan = "ran" | "alone" | "not" | "silent" | "untold";

/** Code that is no JSX file: functions or data. */
const MODULE_FILE = /\.(?:[cm]?[jt]s|json)$/;

const SAME = new WeakMap<EditedFile, ReturnType<typeof linesSame>>();
function sameOf(f: EditedFile): ReturnType<typeof linesSame> {
  const had = SAME.get(f) ?? linesSame(f);
  SAME.set(f, had);
  return had;
}

export function ranOf(
  e: Pick<MapEdit, "parts" | "name">,
  mapped: readonly MapFile[],
  texts: readonly EditedFile[],
  words: ScreenWords,
): EditRan {
  const own = [...new Set(e.parts.map((p) => p.file))];
  const at: CodeLines[] = [];
  const files = own.map((path): FileRan => {
    const f = mapped.find((m) => m.path === path);
    const text = texts.find((t) => t.path === path);
    return f
      ? fileRan(
          f,
          text,
          e.parts.filter((p) => p.file === path),
          words,
          at,
        )
      : "untold";
  });
  if (files.every((r) => r === "not")) return { how: "nowhere" };
  // Seen where the branch alone can be: a part of it is enough, as one difference is of an edit shown by it.
  if (files.includes("alone")) return { how: "alone", at };
  // What a click does: nobody pressed.
  if (e.name.kind === "action") return null;
  return files.includes("ran") && files.every((r) => r === "ran" || r === "silent")
    ? { how: "same" }
    : null;
}

/**
 * The edits (by their place in `edits`) an unseen page showed where base has nothing: `drew` — the changed files' components
 * and elements its branch drew there, as a map keeps them.
 */
export function aloneAmong(
  edits: ReadonlyArray<Pick<MapEdit, "parts" | "name">>,
  drew: ReadonlyMap<string, Pick<MapFile, "drew" | "elements">>,
  mapped: readonly MapFile[],
  texts: readonly EditedFile[],
): number[] {
  const shown = onOnePage(drew, mapped);
  return edits.flatMap((e, i) =>
    ranOf(e, shown, texts, screenWordsOf([]))?.how === "alone" ? [i] : [],
  );
}

/**
 * On one page that told what it drew (`drew` — of each changed file; a file it says nothing sure of is not there), none of the
 * edit's code ran, neither what stands in the branch nor what stood in base: a page that ran it would have named its component.
 * Of a module of functions, a style, code no page names (`Components.namedAsRun`) — never said.
 */
export function notRunOn(
  parts: MapEdit["parts"],
  drew: ReadonlyMap<string, Pick<MapFile, "drew" | "elements">>,
  mapped: readonly MapFile[],
  texts: readonly EditedFile[],
): boolean {
  // A component the page does not name counts as not run here: whether it would have been named, `namedAsRun` tells below.
  const page = onOnePage(drew, mapped).map((f) => {
    const text = texts.find((t) => t.path === f.path);
    const { base, branch } = text ? versionsOf(text) : { base: null, branch: null };
    return { ...f, absent: [...(base?.ids ?? []), ...(branch?.ids ?? [])] };
  });
  const nowhere = (of: MapEdit["parts"]) =>
    ranOf({ parts: of, name: { kind: "code" } }, page, texts, screenWordsOf([]))?.how === "nowhere";
  const stood = parts
    .filter((p) => p.oldStart <= p.oldEnd)
    .map((p) => ({ ...p, end: p.start - 1 }));
  if (!nowhere(parts)) return false;
  const named = () =>
    parts.every((p) => {
      const text = texts.find((t) => t.path === p.file);
      if (!text) return false;
      const { base, branch } = versionsOf(text);
      return (
        (p.start > p.end || !!branch?.namedAsRun(p.start, p.end)) &&
        (p.oldStart > p.oldEnd || !!base?.namedAsRun(p.oldStart, p.oldEnd))
      );
    });
  return named() && (!stood.length || nowhere(stood));
}

/** The files as that one page alone would have them: open, and drawn as it says. */
function onOnePage(
  drew: ReadonlyMap<string, Pick<MapFile, "drew" | "elements">>,
  mapped: readonly MapFile[],
): MapFile[] {
  const at: MapFile["at"] = { group: "behind-action", on: [], lines: null, hint: null };
  return mapped.flatMap((f): MapFile[] => {
    const now = drew.get(f.path);
    return now ? [{ ...f, at, drew: now.drew ?? {}, elements: now.elements ?? {} }] : [];
  });
}

function fileRan(
  f: MapFile,
  text: EditedFile | undefined,
  parts: MapEdit["parts"],
  words: ScreenWords,
  alone: CodeLines[],
): FileRan {
  const { at } = f;
  if (at.group === "unseen") return "not";
  if (at.group !== "behind-action" && at.group !== "seen") return "untold";
  // The server's: the routes its lines answer were asked in both, and their answers are the same.
  if (at.group === "seen" && at.by)
    return at.inPart?.length || at.place?.asks || at.unshown?.length ? "untold" : "ran";
  if (!text || f.status === "deleted") return "untold";
  const ran = linesRan(f, text, parts, alone);
  // Of a page read in part nothing is proved; a look or a word would have shown: that it did not says it is somewhere else.
  return ran === "ran" && (at.inPart?.length || !isCode(text, parts, words)) ? "untold" : ran;
}

function linesRan(
  f: MapFile,
  text: EditedFile,
  parts: MapEdit["parts"],
  alone: CodeLines[],
): FileRan {
  const { base, branch } = versionsOf(text);
  const module = MODULE_FILE.test(f.path);
  const pieces = parts.flatMap((p) => {
    // What stands in the branch is read there; what only went — in base.
    const side = p.start <= p.end ? "branch" : "base";
    const was = (text.base ?? "").split("\n").slice(p.oldStart - 1, p.oldEnd);
    const pieces =
      side === "branch"
        ? branch?.drawing(p.start, p.end, was)
        : base?.drawing(p.oldStart, p.oldEnd);
    return (pieces ?? [{ lines: [], runs: [] }]).map((p) => ({ side, ...p }) as const);
  });
  const told = module ? pieces.filter((p) => p.runs.length) : pieces;
  if (!told.length) return module ? "silent" : "untold";
  const { drew, elements = {} } = f;
  if (!drew) return "untold";
  const ids = new Set([...(base?.ids ?? []), ...(branch?.ids ?? [])]);
  const drawn = Object.keys(drew);
  const componentRan = (id: string): FileRan => {
    // The file's only component: whatever the page calls the one it drew, it is this one.
    const own = ids.size === 1 ? drawn : drawn.filter((d) => d === id);
    if (own.some((d) => drew[d] === "kept")) return "ran";
    if (own.some((d) => drew[d] === "alone")) return "alone";
    if (own.length || drawn.includes("")) return "untold";
    // One that may give no element of its own runs with no file told: only a page that names every component says it did not.
    const told = [base, branch].every((v) => !v?.ids.includes(id) || v.alwaysHasElement(id));
    return told || f.absent?.includes(id) ? "not" : "untold";
  };
  const ranBy = (side: Side, { id, by }: Runs): FileRan => {
    if (by === null) return componentRan(id);
    const here = Object.entries(elements).flatMap(([key, how]) => {
      const at = elementOf(key);
      return at.side === side ? [{ ...at, how }] : [];
    });
    const own = by === "untold" ? [] : here.filter((e) => by.start <= e.at && e.at < by.end);
    if (own.some((e) => e.how === "alone") && !own.some((e) => e.how === "kept")) return "alone";
    if (own.some((e) => e.how === "kept")) return by !== "untold" && by.shared ? "untold" : "ran";
    if (by !== "untold" && here.length && !own.length) return "not";
    // The page tells no element of the file: the component is all that is known.
    if (by !== "untold" && !here.length && by.free) return componentRan(id);
    // Of a component not drawn at all, no part of it ran.
    return id && componentRan(id) === "not" ? "not" : "untold";
  };
  const ranAs = (side: Side, runs: readonly Runs[]): FileRan => {
    const told = runs.map((r) => ({ r, ran: ranBy(side, r) }));
    const ways = new Set(told.map((t) => t.ran));
    if (ways.has("ran")) return "ran";
    if (ways.has("alone")) {
      for (const { r, ran } of told) {
        // Where to look is told of the branch: what only base draws there is gone from it.
        const lines =
          ran === "alone" && side === "branch" && r.by !== "untold"
            ? branch?.linesOf(r.by ?? (r.id || (ids.size === 1 ? ([...ids][0] as string) : "")))
            : null;
        if (lines) alone.push({ file: f.path, from: lines[0], to: lines[1] });
      }
      return "alone";
    }
    return ways.size === 1 ? ([...ways][0] as FileRan) : "untold";
  };
  // A handler, a value under a condition: no page says of it that it ran. One that does as it did, under other names, needs no
  // proof beside what the page does say of; one that does something else is not told, whatever is drawn beside it.
  const same = (p: (typeof told)[number]) =>
    p.lines.length > 0 && p.lines.every((n) => sameOf(text)[p.side === "base" ? "-" : "+"].has(n));
  const of = new Set(
    told.flatMap((p) => {
      const ran = ranAs(p.side, p.runs);
      return ran === "untold" && p.runs.every((r) => r.by === "untold") && same(p) ? [] : [ran];
    }),
  );
  if (of.has("alone")) return "alone";
  return of.size === 1 ? ([...of][0] as FileRan) : "untold";
}

/** An element drawn, as a file's map keeps it (`MapFile.elements`): the version, and where it begins in that version's text. */
export const elementKey = (side: Side, at: number | "" = ""): string => `${side}␟${at}`;
function elementOf(key: string): { side: Side; at: number } {
  const [side, at] = key.split("␟");
  return { side: side as Side, at: Number(at) };
}

/** The lines change code alone (`EditTouches`): no word for the screen, no look, no moment taken as one. */
function isCode(text: EditedFile, parts: MapEdit["parts"], words: ScreenWords): boolean {
  const linesOf = (side: "base" | "branch") => {
    const all = (text[side] ?? "").split("\n");
    return parts.flatMap((p) => {
      const [from, to] = side === "branch" ? [p.start, p.end] : [p.oldStart, p.oldEnd];
      return all
        .slice(from - 1, to)
        .flatMap((l, i) =>
          l.trim() ? [{ line: side === "branch" ? from + i : p.start, text: l.trim() }] : [],
        );
    });
  };
  const [addedLines, removedLines] = [linesOf("branch"), linesOf("base")];
  const own: DiffFile = {
    path: text.path,
    status: text.base === null ? "added" : "modified",
    added: addedLines.length,
    removed: removedLines.length,
    hunks: parts.map((p) => ({ start: p.start, lines: Math.max(0, p.end - p.start + 1) })),
    addedLines,
    removedLines,
    plus: addedLines.map((l) => l.text),
    minus: removedLines.map((l) => l.text),
  };
  const { touches } = readEdit(own, words, () => text.branch);
  return touches === "code" || touches === "nothing";
}
