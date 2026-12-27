// Has this edit something a person could see on a screen of the app — told from its code alone, with nothing started. It is
// what stands before the one question a chat may be asked about Twinfork (`src/chat-work.ts`), so in doubt the answer is no:
// a question over a change of the server is worse than none over a label. What the page draws (JSX, a template, a stylesheet,
// words with a capital or a space beside JSX) is compared between the versions of the changed lines: moved and reformatted is
// the same. A file that does not parse says nothing.
import { unshownKind } from "./diff.js";
import type { EditedFile, Side } from "./edit-piece.js";
import { changedLines } from "./edit-piece.js";
import { STYLE_FILE } from "./edit-style.js";
import { MARKUP_FILE } from "./markup.js";
import { type File, read } from "./parsed-edit.js";
import { JS_FILE, lineFinder, type Node } from "./scopes.js";

/** A stylesheet written as code (vanilla-extract). */
const STYLE_CODE = /\.css\.[cm]?[jt]s$/;
/** The words of the interface kept as data. */
const WORDS_FILE = /(?:^|\/)(?:locales?|i18n|lang|languages|translations|messages)\/.*\.json$/i;

const isStyle = (path: string) => STYLE_FILE.test(path) || STYLE_CODE.test(path);

/** May a file at this path draw anything: asked before its text is read. Tests, stories and documents do not. */
export const mayDraw = (path: string): boolean =>
  (isStyle(path) || MARKUP_FILE.test(path) || JS_FILE.test(path) || WORDS_FILE.test(path)) &&
  unshownKind(path, []) === null;

export function showsOnScreen(f: EditedFile): boolean {
  if (!mayDraw(f.path)) return false;
  const was = drawn(f, "-");
  const now = drawn(f, "+");
  return was !== null && now !== null && was !== now;
}

/** What the changed lines of one version draw, order aside; null — its code does not parse. */
function drawn(f: EditedFile, side: Side): string | null {
  const text = side === "+" ? f.branch : f.base;
  if (text === null) return "";
  const changed = new Set(changedLines(f, side).keys());
  const code = JS_FILE.test(f.path) && !isStyle(f.path);
  const said = code ? drawnByCode(f.path, text, changed) : drawnByText(text, changed);
  return said?.sort().join("\n") ?? null;
}

/** A line of a stylesheet or a template that says something: not blank, not a comment. */
const COMMENT = /^(?:\/\/|\/\*|\*|<!--|-->|<%#|\{\{!)/;

function drawnByText(text: string, changed: ReadonlySet<number>): string[] {
  // The code of a component's file (`.vue`, `.svelte`) is not its markup: blanked, its lines kept.
  const page = text.replace(/<script\b[\s\S]*?<\/script\s*>/gi, (s) => s.replace(/[^\n]/g, ""));
  return page
    .split("\n")
    .filter((_, i) => changed.has(i + 1))
    .map((line) => line.trim())
    .filter((line) => line && !COMMENT.test(line));
}

function drawnByCode(path: string, text: string, changed: ReadonlySet<number>): string[] | null {
  const file = read(path, text);
  if (!file) return null;
  const hasPage = file.nodes.some((n) => n.type === "JSXElement" || n.type === "JSXFragment");
  const lineOf = lineFinder(text);
  return file.leaves
    .filter((n) => {
      const last = lineOf(Math.max(n.start, n.end - 1));
      for (let l = lineOf(n.start); l <= last; l++) if (changed.has(l)) return true;
      return false;
    })
    .filter((n) => isDrawn(file, n) || (hasPage && isLabel(file, n)))
    .map((n) => text.slice(n.start, n.end).replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/** Attributes nobody sees: what a click does, marks for tests, React's own. */
const UNSEEN = /^(?:on[A-Z].*|data-.*|key|ref|id)$/;
/** Styles and markup written as a template of code. */
const DRAWING_TAG = /^(?:styled|css|keyframes|createGlobalStyle|html|svg)\b/;

/** In an element of the page, or in a template that draws one. */
function isDrawn(file: File, leaf: Node): boolean {
  for (let n: Node | undefined = leaf; n; n = file.parents.get(n)) {
    if (n.type === "JSXAttribute") {
      const name = n.name as Node;
      if (UNSEEN.test(file.text.slice(name.start, name.end))) return false;
    }
    if (n.type === "JSXElement" || n.type === "JSXFragment") return true;
    if (n.type === "TaggedTemplateExpression")
      return DRAWING_TAG.test(file.text.slice(n.start, n.end));
  }
  return false;
}

/** A string that reads as words, and is said to a person: not a module's name, an error's or the console's. */
function isLabel(file: File, leaf: Node): boolean {
  if (leaf.type !== "Literal" || typeof leaf.value !== "string") return false;
  if (!/\s|^\p{Lu}|[^\p{ASCII}]/u.test(leaf.value)) return false;
  for (let n = file.parents.get(leaf); n; n = file.parents.get(n)) {
    if (/^(?:Import|ExportAll|Throw)/.test(n.type)) return false;
    if (n.type === "JSXAttribute") return false;
    if (n.type === "CallExpression" && /^console\b/.test(file.text.slice(n.start, n.end)))
      return false;
  }
  return true;
}
