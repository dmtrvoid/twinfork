// The lines of the diff a change of the telling is told by, as the comparison takes them: whose number a difference on the site
// carries, and where a change is when the words its agent named it by are on no page (src/compare/change-numbers.ts). Pure.
import type { CodeOf, CodePiece, ToldChangeMark } from "../compare/change-numbers.js";
import type { Named, ReasonsFile } from "./types.js";

type Told = Pick<ReasonsFile, "fragments" | "reasons">;

/** The pieces `named`, where each is in both versions. */
export function piecesNamed(
  named: readonly Named[],
  { fragments }: Pick<ReasonsFile, "fragments">,
): ToldChangeMark["pieces"] {
  const byId = new Map(fragments.map((f) => [f.id, f]));
  return named.flatMap(({ id, role, lines }) => {
    const f = byId.get(id);
    if (!f) return [];
    const { file, start, end, oldStart, oldEnd } = f;
    return [{ file, start, end, oldStart, oldEnd, role, ...(lines ? { lines } : {}) }];
  });
}

/** Reason `i`, or its part `j`, by its main lines against everyone else's. */
export function codeOf(told: Told, i: number, j?: number): CodeOf {
  const main = (x: { fragments: readonly Named[] } | undefined): CodePiece[] =>
    piecesNamed(x?.fragments.filter((f) => f.role === "main") ?? [], told).map(
      ({ role: _, ...piece }) => piece,
    );
  const reason = told.reasons[i];
  const parts = j === undefined ? [] : (reason?.parts ?? []);
  return {
    own: main(j === undefined ? reason : parts[j]),
    others: [...told.reasons.filter((_, k) => k !== i), ...parts.filter((_, k) => k !== j)].flatMap(
      main,
    ),
  };
}
