// The same edit in the next round: the agent's new commits move lines, finish an edit or rewrite it, and what the person said of
// it must stay with it — and with nothing else. Told by what it is (the same lines) and by its place in base, which does not
// move while the rounds are of one base. Not sure — another edit: a verdict on the wrong one is worse than a question twice.
// A pure leaf.

import { createHash } from "node:crypto";
import type { EditMark } from "../review/types.js";
import { type BranchEdit, type EditedFile, unitsOf } from "./edits.js";

const LINES = 200;
/** Of lines brought to one new place, this share in common is one edit. */
const ALIKE = 0.5;

const digest = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 12);

export function markOf(edit: BranchEdit, files: readonly EditedFile[]): EditMark {
  const at = new Set<string>();
  const [went, came] = [[] as string[], [] as string[]];
  for (const p of edit.parts) {
    const f = files.find((x) => x.path === p.file);
    const [was, now] = [f?.base?.split("\n") ?? [], f?.branch?.split("\n") ?? []];
    const home = f?.from ?? p.file;
    for (const u of unitsOf(p)) {
      const n = Number(u.slice(1));
      const line = ((u[0] === "+" ? now : was)[n - 1] ?? "").trim();
      if (line) (u[0] === "+" ? came : went).push(`${home} ${line}`);
      if (u[0] === "-") at.add(`${home}:${n}`);
    }
    if (p.oldEnd < p.oldStart && f?.base != null) at.add(`${home}:${p.oldStart - 1}+`);
  }
  // A moved block, a file another edit also touches: the order of the parts is not what the edit is.
  const content = digest(
    [...went.sort().map((l) => `-${l}`), ...came.sort().map((l) => `+${l}`)].join("\n"),
  );
  return { content, at: [...at], came: [...new Set(came.map(digest))].slice(0, LINES) };
}

/**
 * The edits of this round by the names of the rounds before: `uid` of the one each is, else a new one. `sameBase` — the one
 * kept is of this round's base commit; else its place in base says nothing (an edit that left the branch keeps its old one).
 */
export function namedAgain(
  before: ReadonlyArray<{ uid: string; mark: EditMark; sameBase: boolean }>,
  now: readonly EditMark[],
): string[] {
  const out: Array<string | null> = now.map(() => null);
  const taken = new Set<string>();
  const give = (i: number, uid: string) => {
    out[i] = uid;
    taken.add(uid);
  };
  // The very same lines: wherever they stand now. Two such edits keep their order.
  now.forEach((m, i) => {
    const same = before.find((b) => !taken.has(b.uid) && b.mark.content === m.content);
    if (same) give(i, same.uid);
  });
  const pairs = now
    .flatMap((m, i) =>
      out[i] !== null
        ? []
        : before
            .filter((b) => !taken.has(b.uid))
            .map((b) => ({ i, uid: b.uid, score: likeness(b.mark, m, b.sameBase) })),
    )
    .filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score);
  for (const [k, p] of pairs.entries()) {
    if (out[p.i] !== null || taken.has(p.uid)) continue;
    // Two are as near: which of them it is, is not known.
    const rival = pairs.some(
      (q, j) =>
        j !== k &&
        q.score === p.score &&
        (q.i === p.i) !== (q.uid === p.uid) &&
        out[q.i] === null &&
        !taken.has(q.uid),
    );
    if (!rival) give(p.i, p.uid);
  }
  return fresh(out, now, taken);
}

/** How much of one edit the other is: its places in base, and for lines put in — the lines themselves. */
function likeness(a: EditMark, b: EditMark, sameBase: boolean): number {
  const share = (x: readonly string[], y: readonly string[]) => {
    const other = new Set(y);
    return x.filter((v) => other.has(v)).length / Math.max(1, Math.min(x.length, y.length));
  };
  const came = share(a.came, b.came);
  // A line of base it took away is its own; a gap many edits may put lines into is only a hint.
  const [went, put] = [
    (m: EditMark) => m.at.filter((p) => !p.endsWith("+")),
    (m: EditMark) => m.at.filter((p) => p.endsWith("+")),
  ];
  if (sameBase) {
    const lines = share(went(a), went(b));
    if (lines > 0) return 1 + lines + came;
    if (share(put(a), put(b)) > 0 && came > 0) return 1 + came;
    // Elsewhere in base: two places with the same new words are two edits. A new file has no place to tell by.
    if (a.at.length || b.at.length) return 0;
  }
  return came >= ALIKE ? came : 0;
}

function fresh(
  out: ReadonlyArray<string | null>,
  now: readonly EditMark[],
  taken: ReadonlySet<string>,
): string[] {
  const used = new Set(taken);
  return out.map((uid, i) => {
    if (uid !== null) return uid;
    const own = `edit␟${now[i]?.content}`;
    let name = own;
    for (let n = 2; used.has(name); n++) name = `${own}␟${n}`;
    used.add(name);
    return name;
  });
}
