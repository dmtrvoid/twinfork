// A unified diff cut into pieces a reason can name: a new file is one piece (its meaning is whole), a changed
// file gives one piece per run of changed lines, a file with no changed lines (a binary, a rename or a mode alone,
// an empty file) one piece of none. Pure: how git is asked for the diff, the diff text in, the pieces out.
import { pinnedDiff, unquoted } from "../git/diff-text.js";
import type { Fragment } from "./types.js";

/** The arguments of the `git diff` the pieces are cut from, paths to follow. */
export const piecesDiff = (from: string, to: string): string[] =>
  // A binary is told by the object it became (`mark`): the whole name, which does not grow with the repository.
  pinnedDiff("--full-index", "--find-renames", "-U3", from, to);

/** The branch's name of the file a block of the diff is of, by the lines before its first hunk. */
function fileOf(header: readonly string[]): string {
  const moved = header.find((l) => /^(rename|copy) to /.test(l));
  if (moved) return unquoted(moved.replace(/^(rename|copy) to /, ""));
  // Not renamed: `a/<name> b/<name>`, two halves of one length — whatever spaces or « b/» the name holds.
  const [first = ""] = header;
  return unquoted(first.slice((first.length + 1) / 2)).replace(/^b\//, "");
}

export function fragmentsOf(diff: string): Fragment[] {
  const out: Omit<Fragment, "id">[] = [];
  for (const block of diff.split(/^diff --git /m).slice(1)) {
    const lines = block.split("\n");
    const first = lines.findIndex((l) => l.startsWith("@@"));
    const header = first < 0 ? lines : lines.slice(0, first);
    const file = fileOf(header);
    const added = header.some((l) => l.startsWith("new file mode"));
    if (first < 0) {
      // Where no line is to stand at: «1, nothing» — a gone file «0», as the lines of a gone text file end.
      const gone = header.some((l) => l.startsWith("deleted file mode"));
      const at = gone ? 0 : 1;
      out.push({
        file,
        added,
        start: at,
        end: at - 1,
        oldStart: added ? 0 : 1,
        oldEnd: 0,
        lines: [],
        mark: header.slice(1).join("\n").trim(),
      });
      continue;
    }
    if (added) {
      const body = lines.slice(first + 1).filter((l) => l.startsWith("+"));
      out.push({ file, added, start: 1, end: body.length, oldStart: 0, oldEnd: 0, lines: body });
      continue;
    }
    let o = 0;
    let n = 0;
    let run: Omit<Fragment, "id"> | null = null;
    const close = () => {
      if (run?.lines.length) out.push(run);
      run = null;
    };
    for (const l of lines.slice(first)) {
      const at = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(l);
      if (at) {
        close();
        o = Number(at[1]);
        n = Number(at[2]);
        continue;
      }
      const plus = l.startsWith("+");
      if (plus || l.startsWith("-")) {
        run ??= { file, added, start: n, end: n - 1, oldStart: o, oldEnd: o - 1, lines: [] };
        run.lines.push(l);
        if (plus) run.end = n++;
        else run.oldEnd = o++;
      } else if (l.startsWith(" ")) {
        close();
        o++;
        n++;
      }
    }
    close();
  }
  return out.map((f, i) => ({ id: `F${String(i + 1).padStart(2, "0")}`, ...f }));
}

/** The pieces no reason names: the check that every change of the branch is told. */
export function untold(fragments: readonly Fragment[], named: Iterable<string>): Fragment[] {
  const seen = new Set(named);
  return fragments.filter((f) => !seen.has(f.id));
}
