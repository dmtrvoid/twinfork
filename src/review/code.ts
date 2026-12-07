// The lines of a branch's edit as the panel of
// code shows them — read from git (`base..branch` of the pair, the files asked), never from a page. Side by side and
// unified are two drawings of the same hunks: each line knows its number in base and in the branch.
import { git } from "../git/index.js";

export interface CodeLine {
  /** « » — the same in both, «-» — base only, «+» — the branch only. */
  kind: " " | "-" | "+";
  text: string;
  /** Its number in base / in the branch; null — it is not there. */
  base: number | null;
  branch: number | null;
}

export interface CodeFile {
  path: string;
  added: number;
  removed: number;
  /** One per change with the lines around it (`CONTEXT`). */
  hunks: CodeLine[][];
}

/** Lines kept around a change: enough to read where it is. */
export const CONTEXT = 4;

/** A `git diff -U<n>` patch as files of hunks. */
export function parseCode(patch: string): CodeFile[] {
  const out: CodeFile[] = [];
  let cur: CodeFile | null = null;
  let hunk: CodeLine[] | null = null;
  let oldPath = "";
  let b = 0;
  let n = 0;
  for (const line of patch.split("\n")) {
    if (line.startsWith("diff --git ")) {
      cur = { path: "", added: 0, removed: 0, hunks: [] };
      hunk = null;
      out.push(cur);
      continue;
    }
    if (!cur) continue;
    if (!hunk) {
      if (line.startsWith("--- ")) oldPath = line.slice(4).replace(/^a\//, "");
      else if (line.startsWith("+++ ")) {
        const p = line.slice(4);
        cur.path = p === "/dev/null" ? oldPath : p.replace(/^b\//, "");
      }
    }
    if (line.startsWith("@@")) {
      const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
      b = Number(m?.[1] ?? 1);
      n = Number(m?.[2] ?? 1);
      hunk = [];
      cur.hunks.push(hunk);
      continue;
    }
    if (!hunk) continue;
    const kind = line[0];
    const text = line.slice(1);
    if (kind === " ") hunk.push({ kind, text, base: b++, branch: n++ });
    else if (kind === "-") {
      hunk.push({ kind, text, base: b++, branch: null });
      cur.removed++;
    } else if (kind === "+") {
      hunk.push({ kind, text, base: null, branch: n++ });
      cur.added++;
    }
  }
  return out.filter((f) => f.path);
}

/** The edit of `paths` between two commits, in the order asked; a file with no change is left out. */
export async function codeOf(
  root: string,
  base: string,
  branch: string,
  paths: readonly string[],
): Promise<CodeFile[]> {
  if (!paths.length) return [];
  const patch = await git(root, [
    "diff",
    `-U${CONTEXT}`,
    "--no-color",
    "--no-ext-diff",
    "-M",
    base,
    branch,
    "--",
    ...paths,
  ]);
  const files = parseCode(patch);
  return paths.flatMap((p) => files.filter((f) => f.path === p));
}
