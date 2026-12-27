// The edits of a branch as its commits have them (edits.ts reads texts; here is who brings them): the diff of the pair's two
// commits and both texts of every changed file, from git, not from a worktree that may have moved on.
import { pinnedDiff } from "../git/diff-text.js";
import { git } from "../git/index.js";
import { SIDES } from "../types.js";
import { type BranchEdit, type EditedFile, editsOf, hunksOf } from "./edits.js";
import { kindOf, rawChanges, textsAt } from "./runs-as.js";

/** Folders of tools, not of the project: nothing in them is compared. */
const SERVICE_DIRS = [".twinfork/", ".claude/", ".idea/"];

/**
 * The branch's edits against base, and the files they were read from; null — git could not say. `roots` — the folders of the
 * project's services and packages, `loaded` — the texts the app loads, as `readDiff` gives them. `unread` — the files whose text git did not hand over: they are
 * items till it does, worth asking again.
 */
export async function editsAt(
  root: string,
  base: string,
  branch: string,
  roots: readonly string[],
  loaded?: ReadonlySet<string>,
): Promise<{ edits: BranchEdit[]; files: EditedFile[]; unread: string[] } | null> {
  let changes: ReturnType<typeof changed>;
  try {
    const raw = await git(root, pinnedDiff("--raw", "-z", "--no-abbrev", "-M", base, branch));
    const patch = await git(root, pinnedDiff("-U0", "-M", base, branch));
    changes = changed(raw, patch);
  } catch {
    return null;
  }
  const kept = changes.filter((f) => !SERVICE_DIRS.some((d) => f.path.startsWith(d)));
  const named = kept.map((f) => ({
    ...f,
    base: f.was === "none" ? null : `${base}:${f.from ?? f.path}`,
    branch: f.now === "none" ? null : `${branch}:${f.path}`,
  }));
  const asked = named.flatMap((f) => [f.base, f.branch]).filter((name) => name !== null);
  const read = await textsAt(root, asked, false);
  const texts = new Map(asked.map((name, i) => [name, read[i] ?? null]));
  const files = named.map(({ path, from, hunks, was, now, ...names }): EditedFile => {
    const of = (name: string | null) => (name === null ? null : (texts.get(name) ?? null));
    const own = { base: of(names.base), branch: of(names.branch) };
    const unread = SIDES.some((side) => names[side] !== null && own[side] === null);
    const untold = [was, now].includes("submodule") ? "submodule" : unread ? "unread" : null;
    return {
      path,
      ...(from === undefined ? {} : { from }),
      ...(untold ? { base: null, branch: null, untold } : own),
      hunks,
    };
  });
  return {
    edits: editsOf(files, roots, loaded),
    files,
    unread: files.filter((f) => f.untold === "unread").map((f) => f.path),
  };
}

/**
 * A changed path, what stands there in each version (`kindOf`) and the hunks of its patch: git lists both in one order.
 * Both are asked with `pinnedDiff`: a submodule told in words, or a file whose converted texts are alike, is no block.
 */
function changed(raw: string, patch: string) {
  const diffs = patch.split(/^diff --git .*\n/m).slice(1);
  return rawChanges(raw).map(({ was, now, status, path, from }) => ({
    path,
    ...(status === "R" && from ? { from } : {}),
    was: kindOf(was),
    now: kindOf(now),
    // What became another kind of thing — a file a link — is two diffs of one path: taken out, put in.
    hunks: diffs.splice(0, status === "T" ? 2 : 1).flatMap(hunksOf),
  }));
}
