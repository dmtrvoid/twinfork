// How an edit is called in the list: from its own words, else from what it showed on screen, else from its kind and the
// nearest words of the screen (branchmap/edit-name.ts). Never a name of the code. A leaf.
import { clip } from "./labels.js";

/** The kinds of `EditKind` (branchmap/edit-name.ts): a leaf imports none of it. */
type Kind =
  | "action"
  | "look"
  | "text"
  | "number"
  | "data"
  | "database"
  | "library"
  | "rewritten"
  | "code";

export interface EditTitle {
  /** What stood there, struck through before the title. */
  was?: string;
  text: string;
}

const LONG = 60;
const said = (text: string) => `“${clip(text, LONG)}”`;

export function editTitle(
  words: { was: readonly string[]; now: readonly string[] },
  name: { kind: Kind; near?: string; on?: string },
  /** What a person saw of it, when the screen says it better than the code around. */
  seen?: EditTitle,
): EditTitle {
  const [was, now] = [words.was[0], words.now[0]];
  if (was !== undefined && now !== undefined)
    return { was: clip(was, LONG), text: clip(now, LONG) };
  // The code wrote one of the two: the screen showed both.
  if (seen?.was !== undefined) return { was: clip(seen.was, LONG), text: clip(seen.text, LONG) };
  if (now !== undefined) return cameOrWent(now, "added");
  if (was !== undefined) return cameOrWent(was, "removed");
  return seen ?? { text: byKind(name) };
}

/** Words a person reads that came with the edit or went with it. */
export const cameOrWent = (words: string, how: "added" | "removed"): EditTitle => ({
  text: `${said(words)} ${how}`,
});

/** The title in one line, as the command line and `feedback.md` say it. */
export const titleLine = (t: EditTitle): string => (t.was ? `${t.was} → ${t.text}` : t.text);

/** The line under the title: what kind of change, what it showed, where it is. */
export function editLine(e: {
  kind: Kind;
  /** What it changed on screen: «$3,924.24 → $3,444.24». */
  change?: string;
  /** Templates of the pages it is on. */
  places: readonly string[];
  everywhere?: boolean;
  /** The addresses the server answers by its lines. */
  answers?: readonly string[];
}): string {
  return [KIND_WORD[e.kind], e.change, whereLine(e)].filter(Boolean).join(" · ");
}

/** The line of one of several edits with the same name and line. */
export const alikeLine = (line: string, n: number, of: number): string =>
  `${line} · ${n} of ${of} by this name`;

const KIND_WORD: Record<Kind, string> = {
  action: "Action",
  look: "Look",
  text: "Text",
  number: "Number",
  data: "Server answer",
  database: "Database",
  library: "Library",
  rewritten: "Code",
  code: "Code",
};

function whereLine(e: {
  places: readonly string[];
  everywhere?: boolean;
  answers?: readonly string[];
}): string {
  if (e.everywhere) return "on every page";
  const at = e.places.length ? e.places : (e.answers ?? []);
  if (!at.length) return "";
  const of = e.places.length ? "on " : "in ";
  return at.length > 2
    ? `${of}${at.length} ${e.places.length ? "pages" : "answers"}`
    : of + at.join(", ");
}

function byKind({ kind, near, on }: { kind: Kind; near?: string; on?: string }): string {
  const it = near === undefined ? null : said(near);
  switch (kind) {
    case "action":
      return it ? `What ${it} does` : "What a click does";
    case "look":
      return `Look of ${it ?? on ?? "something on the page"}`;
    case "text":
      return it ? `How ${it} is shown` : "How a text is shown";
    case "number":
      return it ? `How a number by ${it} is counted` : "How a number is counted";
    case "data":
      return it ? `What the server sends to ${it}` : "What the server sends";
    case "database":
      return "What the database keeps";
    case "library":
      return "A library the app is built on";
    case "rewritten":
      return it
        ? `Code behind ${it} rewritten, meant to work the same`
        : "Code rewritten, meant to work the same";
    case "code":
      return it ? `Something by ${it}` : "Something with no words of the screen near it";
  }
}
