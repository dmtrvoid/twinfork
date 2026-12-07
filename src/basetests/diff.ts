// A test's unified diff as the card draws it — the headers of `git diff` left out, each line said what it is.
// Pure: text in, lines out.
export interface DiffLine {
  kind: "add" | "del" | "ctx" | "hunk";
  text: string;
  /** The line's number in base's version (`del`, `ctx`) or the branch's (`add`); none on a hunk's head. */
  at?: number;
}

const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

export function diffLines(diff: string): DiffLine[] {
  const out: DiffLine[] = [];
  let from = 0;
  let to = 0;
  let inHunk = false;
  for (const raw of diff.split("\n")) {
    const m = HUNK.exec(raw);
    if (m) {
      from = Number(m[1]);
      to = Number(m[2]);
      inHunk = true;
      out.push({ kind: "hunk", text: raw });
      continue;
    }
    if (!inHunk) continue;
    if (raw.startsWith("\\")) continue; // «\ No newline at end of file»
    if (raw.startsWith("+")) out.push({ kind: "add", text: raw.slice(1), at: to++ });
    else if (raw.startsWith("-")) out.push({ kind: "del", text: raw.slice(1), at: from++ });
    else if (raw.startsWith(" ")) {
      out.push({ kind: "ctx", text: raw.slice(1), at: from });
      from++;
      to++;
    }
    // an empty line at the end of the text is not a line of the file
  }
  return out;
}

/** The changed lines only (the card's short form): additions and deletions, in the diff's order. */
export const changedLines = (diff: string): DiffLine[] =>
  diffLines(diff).filter((l) => l.kind === "add" || l.kind === "del");
