// The pieces of a changed page written as markup (markup.ts): by its hunks, as any text (edit-plain.ts), with the words of the
// screen on its lines and what only moved inside it. The keeper's side only.
import { type Around, type EditedFile, newPiece, type Piece } from "./edit-piece.js";
import { plainPieces } from "./edit-plain.js";
import { Markup } from "./markup.js";

const SIDES = ["+", "-"] as const;

export function markupPieces(f: EditedFile, around: Around): Piece[] {
  return told(f, plainPieces(f, around));
}

/** A component that came or went is one thing, whatever it is made of. */
export function wholeMarkup(f: EditedFile, lines: Pick<Piece, "now" | "was">): Piece {
  return told(f, [{ ...newPiece(f.path), ...lines }])[0] as Piece;
}

function told(f: EditedFile, pieces: Piece[]): Piece[] {
  for (const side of SIDES) {
    const text = (side === "+" ? f.branch : f.base) ?? "";
    const page = new Markup(text);
    const lines = text.split("\n");
    for (const p of pieces) {
      const own = side === "+" ? p.now : p.was;
      for (const said of page.written(own)) p.says[side].add(said);
      // What went here and stands there is one move.
      for (const n of own) {
        const flat = (lines[n - 1] ?? "").replace(/\s+/g, "");
        if (flat.length < 12) continue;
        if (side === "+") p.takes.add(`mv:${flat}`);
        else p.gives.add(`mv:${flat}`);
      }
    }
  }
  return pieces;
}
