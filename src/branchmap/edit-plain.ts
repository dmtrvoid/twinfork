// The pieces of a changed file no reader of its own language takes apart (edit-piece.ts):
// by its hunks — tied by the names they declare. JSON is in edit-json.ts. A leaf for edits.ts.
import {
  type Around,
  changedLines,
  type EditedFile,
  newPiece,
  type Piece,
  wordsOf,
} from "./edit-piece.js";
import { readEdit } from "./edit-touches.js";

const DECLARES =
  /\b(?:def|class|function|fn|func|const|let|var|val|type|interface|struct|enum|trait)\s+([\p{L}_$][\p{L}\p{N}_$]*)/gu;

export function plainPieces(f: EditedFile, around: Around): Piece[] {
  const pieces = f.hunks.map(() => newPiece(f.path));
  // A picture, a font: whoever names the file takes it.
  for (const p of pieces)
    if (f.base === null || f.branch === null)
      p.gives.add(`${f.base === null ? "+" : "-"}file:${f.path.split("/").pop()}`);
  for (const side of ["+", "-"] as const) {
    const lines = ((side === "+" ? f.branch : f.base) ?? "").split("\n");
    for (const [line, hunk] of changedLines(f, side)) {
      const said = lines[line - 1] ?? "";
      const p = pieces[hunk] as Piece;
      if (!said.trim()) continue;
      (side === "+" ? p.now : p.was).add(line);
      for (const m of said.matchAll(DECLARES))
        if (around.fresh(side, m[1] ?? "")) p.gives.add(`${side}g:${m[1]}`);
      for (const m of said.matchAll(/\.([A-Za-z_][\w-]*)(?=[^;()]*\{)/g))
        if (around.fresh(side, m[1] ?? "")) p.gives.add(`${side}c:${m[1]}`);
      for (const w of wordsOf(said)) p.takes.add(`${side}g:${w}`).add(`${side}c:${w}`);
    }
  }
  for (const p of pieces) if (runsNothing(f, p)) p.tier = "basket";
  return pieces.filter((p) => p.now.size + p.was.size > 0);
}

/** Only comments or formatting, as far as the lines alone tell in that language. */
function runsNothing(f: EditedFile, p: Piece): boolean {
  const said = (text: string | null, lines: ReadonlySet<number>) => {
    const all = text?.split("\n") ?? [];
    return [...lines]
      .sort((a, b) => a - b)
      .map((line) => ({ line, text: (all[line - 1] ?? "").trim() }));
  };
  const [added, removed] = [said(f.branch, p.now), said(f.base, p.was)];
  const none = new Set<string>();
  const file = {
    path: f.path,
    status: "modified" as const,
    added: added.length,
    removed: removed.length,
    hunks: [{ start: added[0]?.line ?? 1, lines: added.length }],
    plus: added.map((l) => l.text),
    minus: removed.map((l) => l.text),
    addedLines: added,
  };
  return readEdit(file, { plus: none, minus: none }, () => f.branch).touches === "nothing";
}
