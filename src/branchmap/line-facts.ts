// What the keeper reads of a credited file's changed lines for the rule of unshown.ts — which of them run
// something, the body of the component an item names, and the address parameter the lines read. The keeper's side only (it
// parses with oxc-parser); the rule itself is a pure leaf.
import { beyondOf } from "./beyond.js";
import { type EditPlace, editPlaces } from "./edit-place.js";
import { functionLinesOf } from "./scopes.js";
import type { DiffFile } from "./types.js";
import type { LineFacts } from "./unshown.js";

/** How a server or a page reads a parameter of its address: `req.query.page`, `searchParams.get("page")`, `c.req.query("page")`. */
const READS: RegExp[] = [
  /\b(?:req|request|ctx|context|event)(?:\.request)?\.query\.([A-Za-z_$][\w$]*)/,
  /\b(?:req|request|ctx|context|event)(?:\.request)?\.query\[\s*["'`]([^"'`]+)["'`]\s*\]/,
  /\b(?:searchParams|query|params|search)\.get\(\s*["'`]([^"'`]+)["'`]/,
  /\.req\.query\(\s*["'`]([^"'`]+)["'`]/,
  /\$?route\.query\.([A-Za-z_$][\w$]*)/,
];

/** The address parameter `text` reads; null — none. */
export function readParam(text: string): string | null {
  for (const re of READS) {
    const m = re.exec(text);
    if (m?.[1]) return m[1];
  }
  return null;
}

/** The arguments of each call of `name(…)` in `text`, split at the commas of its own level. */
function callArgs(text: string, name: string): string[][] {
  const out: string[][] = [];
  const re = new RegExp(`(?<![\\w$.])${name.replace(/\$/g, "\\$")}\\s*\\(`, "g");
  for (const m of text.matchAll(re)) {
    const args: string[] = [];
    let depth = 0;
    let from = (m.index ?? 0) + m[0].length;
    for (let i = from; i < text.length && i < from + 2000; i++) {
      const c = text[i];
      if (c === "(" || c === "[" || c === "{") depth++;
      else if ((c === ")" || c === "]" || c === "}") && depth > 0) depth--;
      else if (c === "," && depth === 0) {
        args.push(text.slice(from, i));
        from = i + 1;
      } else if (c === ")" && depth === 0) {
        args.push(text.slice(from, i));
        break;
      }
    }
    out.push(args);
  }
  return out;
}

const words = (text: string) => new Set(text.match(/[A-Za-z_$][\w$]*/g) ?? []);

/**
 * The facts of `f` in the branch's `text` (null — not read). `callers` — the texts of the files that import it (the map's
 * `reachedBy`, the nearest): a parameter of the function the lines are in, read from the address by its caller, is that one.
 */
export function lineFactsOf(f: DiffFile, text: string | null, callers: () => string[]): LineFacts {
  const fns = text === null ? null : functionLinesOf(f.path, text);
  let runs: number[] | null = null;
  let places: EditPlace[] = [];
  if (fns && text !== null) {
    try {
      places = editPlaces(text, f);
      runs = [...new Set(places.flatMap((p) => p.lines))];
    } catch {
      runs = null;
    }
  }
  const holding = (line: number) =>
    (fns ?? [])
      .filter((g) => g.from <= line && line <= g.to)
      .sort((a, b) => a.to - a.from - (b.to - b.from));
  const lines = text?.split("\n") ?? [];
  return {
    runs,
    beyondOf(at) {
      const run = new Set(at);
      const texts = [...(f.addedLines ?? []), ...(f.removedLines ?? [])]
        .filter((l) => run.has(l.line))
        .map((l) => l.text);
      const around = places.filter((p) => p.lines.some((l) => run.has(l)));
      for (const p of around)
        for (const c of [p.under?.text, p.test?.text, p.exit]) if (c) texts.push(c);
      return beyondOf(
        texts,
        around.some((p) => p.where.kind === "timer"),
      );
    },
    bodyOf(line, name) {
      const named = holding(line).filter((g) => g.name === name);
      const g = named.at(-1) ?? (fns ?? []).find((h) => h.name === name && h.from === line);
      return g ? [g.from, g.to] : null;
    },
    paramOf(at) {
      const added = (f.addedLines ?? []).filter((l) => at.includes(l.line)).map((l) => l.text);
      for (const t of added) {
        const p = readParam(t);
        if (p) return p;
      }
      const used = words(added.join("\n"));
      const fn = holding(at[0] ?? 0)[0];
      if (!fn) return null;
      // A name the function took from the address above the lines: `const page = Number(req.query.page)`.
      for (let n = fn.from; n < (at[0] ?? fn.from); n++) {
        const m = /\b(?:const|let|var)\s+(\{[^}]*\}|[A-Za-z_$][\w$]*)\s*=\s*(.+)$/.exec(
          lines[n - 1] ?? "",
        );
        const p = m?.[2] ? readParam(m[2]) : null;
        if (p && m?.[1] && [...words(m[1])].some((w) => used.has(w))) return p;
      }
      // A parameter of the function its callers give from the address: `paginate(count, parseInt(req.query.page, 10))`.
      const given = fn.params.flatMap((p, i) => (p !== null && used.has(p) ? [i] : []));
      if (!given.length) return null;
      for (const caller of callers()) {
        for (const args of callArgs(caller, fn.name)) {
          for (const i of given) {
            const arg = args[i];
            const p = arg === undefined ? null : readParam(arg);
            if (p) return p;
          }
        }
      }
      return null;
    },
  };
}
