// The pieces of a changed Vue, Svelte or HTML file (edit-piece.ts): its script is read as code, its styles as styles, what is left
// — the page's markup — by its hunks, tied to the script by the names it reads. The keeper's side only (oxc-parser).
import { codePieces } from "./edit-code.js";
import { markupPieces, wholeMarkup } from "./edit-markup.js";
import { type Around, changedLines, type EditedFile, type Piece, wordsOf } from "./edit-piece.js";
import { stylePieces } from "./edit-style.js";
import { only, type Section } from "./markup.js";

export const SECTIONS_FILE = /\.(?:vue|svelte|html?)$/;

export function sectionPieces(f: EditedFile, around: Around): Piece[] | null {
  if (f.base === null || f.branch === null) {
    const p = wholeMarkup(f, {
      now: new Set(changedLines(f, "+").keys()),
      was: new Set(changedLines(f, "-").keys()),
    });
    p.gives.add(`${f.base === null ? "+" : "-"}x:${f.path}:default`);
    return [p];
  }
  const of = (s: Section): EditedFile => ({
    ...f,
    base: f.base === null ? null : only(f.base, s),
    branch: f.branch === null ? null : only(f.branch, s),
  });
  const script = of("script");
  const code = codePieces(script, around, `${f.path}.ts`);
  if (!code) return null;
  const markup = markupPieces(of("markup"), around);
  for (const side of ["+", "-"] as const) {
    const text = (side === "+" ? script.branch : script.base) ?? "";
    const home = new Map(
      [...text.matchAll(/^\s*import\s+(\w+)\s+from\s+["']([^"']+)["']/gm)].flatMap((m) => {
        const file = around.moduleOf(f.path, m[2] ?? "");
        return file ? [[m[1] ?? "", file] as const] : [];
      }),
    );
    const lines = ((side === "+" ? f.branch : f.base) ?? "").split("\n");
    for (const p of markup)
      for (const n of side === "+" ? p.now : p.was)
        for (const w of wordsOf(lines[n - 1] ?? "")) {
          for (const kind of ["b", "x"])
            p.takes.add(`${side}${kind}:${f.path}:${kind === "b" ? "/" : ""}${w}`);
          p.takes.add(`${side}i:${f.path}:${w}`);
          const file = home.get(w);
          if (file) p.takes.add(`${side}x:${file}:default`);
        }
  }
  return [...code, ...stylePieces(of("style"), around), ...markup];
}
