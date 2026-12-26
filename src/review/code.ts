// The lines of a branch's edit as the panel of
// code shows them — read from git (`base..branch` of the pair, the files asked), never from a page. Side by side and
// unified are two drawings of the same hunks: each line knows its number in base and in the branch.
import { namedBy, pinnedDiff } from "../git/diff-text.js";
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
      if (line.startsWith("--- ")) oldPath = namedBy(line) ?? "";
      else if (line.startsWith("+++ ")) cur.path = namedBy(line) ?? oldPath;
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

/**
 * Where each renamed file came from. Asked for the new path alone, git sees no rename: the whole file reads as added, and what
 * the branch changed in it is lost among its lines.
 */
async function renamedFrom(
  root: string,
  base: string,
  branch: string,
): Promise<Map<string, [string]>> {
  const args = ["diff", "--name-status", "-z", "--diff-filter=R", "-M", base, branch];
  const out = (await git(root, args)).split("\0");
  const from = new Map<string, [string]>();
  for (let i = 0; i + 2 < out.length; i += 3) from.set(out[i + 2] ?? "", [out[i + 1] ?? ""]);
  return from;
}

/** The edit of `paths` between two commits, in the order asked; a file with no change is left out. */
export async function codeOf(
  root: string,
  base: string,
  branch: string,
  paths: readonly string[],
): Promise<CodeFile[]> {
  if (!paths.length) return [];
  const from = await renamedFrom(root, base, branch);
  const patch = await git(root, [
    ...pinnedDiff(`-U${CONTEXT}`, "-M", base, branch),
    "--",
    ...new Set(paths.flatMap((p) => [p, ...(from.get(p) ?? [])])),
  ]);
  const files = parseCode(patch);
  return paths.flatMap((p) => files.filter((f) => f.path === p));
}
