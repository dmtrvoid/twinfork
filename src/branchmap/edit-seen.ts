// Which edit of the branch (edits.ts) a difference of the list comes from, and by what it is known. An edit is shown when a
// difference is tied to it alone; one tied to several says of none of them that it was seen. A pure leaf: who asks brings
// what the code says (`CodeFacts`).
import type { ElementCode } from "../compare/one-change.js";
import { escapeRe, wholeWordRe, writtenRe } from "../text/regex.js";
import { keepsSchema } from "./edit-schema.js";
import type { BranchEdit } from "./edits.js";
import { answering } from "./templates.js";

type Side = "base" | "branch";

/** A difference as the rule reads it: an item of the list, whatever its kind. */
export interface Difference {
  uid: string;
  kind: string;
  label: string;
  detail?: string;
  /** What the element itself says: its text in each version, what changed «was» and «is», its selector. */
  texts?: readonly string[];
  /** Of a block one version alone has: what each element of it says (`DiffItem.says`); its name and `texts` tell of one of them. */
  inside?: readonly string[];
  /** Of an element no component is known of: what finds it on the page, `#size`, `p.meta`, `select[name=status]`. */
  selector?: string;
  /**
   * Only its look differs — what a style alone can do: its `place` (size and place), its `paint` (colours), or `any` (its class,
   * font, visibility, or several of these).
   */
  look?: "place" | "paint" | "any";
  /** What a style may name it by — `p`, `.meta`, `#size` —, then each of its parents, nearest first. */
  wears?: readonly (readonly string[])[];
  /** Of a data root: the request whose answer it is of. */
  request?: string;
  /**
   * Of a data root whose cause is not known: the requests its page asked. Where the value broke was not followed, so the code
   * beside it is a guess, and an answer of one of these that differs explains it as well.
   */
  unsure?: readonly string[];
  /** Of a reworked element: its lines, each with what code writes of the elements it is about (src/compare/rework-words.ts). */
  lines?: ReadonlyArray<{
    key: string;
    names: readonly string[];
    gone?: readonly string[];
    /** The lines it is said by if the element is two: the one that left and the one that came; [] — it says nothing then. */
    pair?: readonly string[];
    words: readonly string[];
    look?: { wears: readonly string[]; now: readonly string[] };
  }>;
  /** The page it stands on, and the web app that showed it. */
  page: string;
  app?: string;
  /** Of a new page: the files its address leads to — `own`, those its route names; `rest`, those that may be on it beside them. */
  led?: { own: readonly string[]; rest: readonly string[] };
  /** The component an element is drawn by, or the lines of a data item's root; absent — none is known. */
  code?: {
    of: "element" | "data";
    /** The repo path; null — the branch did not change that file. */
    file: string | null;
    side: Side;
    line: number;
    endLine?: number;
    name?: string;
    /** Of an element: by what of the component's markup it is on the page, in each version that has it; null — not told there. */
    by?: ElementCode["by"];
    /** Of an element: the component is not its own, it stands inside the block (`ElementCode.inside`). */
    inside?: true;
  };
  /** Of an element: the classes one version alone gives it. */
  classes?: readonly string[];
  /** Of an element: a version that has it has not told yet where it stands there. */
  waits?: true;
  /** The data item its numbers grow from. */
  under?: string;
}

interface Range {
  from: number;
  to: number;
}

export interface CodeFacts {
  /** The functions of a file in a version, by name. */
  functions(file: string, side: Side): ReadonlyArray<Range & { name: string }>;
  /**
   * The server's handlers: the method and the address's template, with the lines that answer; `unsure` — the answer is made by
   * some of these lines, and which is not known.
   */
  handlers: ReadonlyArray<
    Range & { method: string; path: string; file: string; side: Side; unsure?: true }
  >;
  /** The classes a stylesheet's lines say the look of. */
  classes(parts: BranchEdit["parts"]): readonly string[];
  /** The selectors the lines of a style stand under, in a stylesheet or in a page. */
  selectors(parts: BranchEdit["parts"]): readonly string[];
  /** The edit draws what stands beside the element in its component, and is proved to make nothing of it. */
  beside(parts: BranchEdit["parts"], code: NonNullable<Difference["code"]>): boolean;
  /** A changed line's text. */
  line(file: string, side: Side, n: number): string;
  /** The file is of that page, as far as the imports tell. */
  onPage(file: string, page: string): boolean;
  /** The file is of other pages alone, as far as the imports tell. */
  elsewhere(file: string, page: string): boolean;
  /** The page told what it drew, and none of the edit's code ran there. Absent — no page is asked. */
  notRun?: NotRun;
}

export type NotRun = (edit: Pick<BranchEdit, "parts">, page: string, app?: string) => boolean;

/** From the surest: the code that draws it, its request, the database, the only edit there is, its words, its page. */
export type TiedBy =
  | "root"
  | "code"
  | "request"
  | "schema"
  | "test"
  | "only"
  | "text"
  | "page"
  | "style";

export interface Tie {
  by: TiedBy;
  /** Indexes of the edits it shows: one, or — of a reworked element — one for each part of it that names its edit. */
  edits: number[];
  /** Any of these, and which is not known: none of them is shown by it. */
  maybe?: number[];
  /** Its edit is said because the branch has no other: nothing in the code of it speaks of the difference, which may be a noise. */
  byDefault?: true;
  /**
   * Of a reworked element, what each edit made of it: by its index, the lines (keys) that are its own and those that are its or
   * another's. A line no edit is told by is in none: it follows from several (a width, a place).
   */
  lines?: Map<number, EditLines>;
}

/** An edit's lines of a reworked element, by their keys. */
export interface EditLines {
  own: string[];
  maybe: string[];
  /** The lines of an element that is two — this edit took out or put in one, another edit the other: they are said by the pair. */
  apart?: string[];
}

const BACKEND = new Set(["api-shape", "api-status", "api-headers", "slower", "queries", "writes"]);
const PAGE = new Set(["new-page", "rewritten"]);
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const STYLE_FILE = /\.(?:css|pcss|scss|less)$/;

/** Words of the list's own lines: in every item, so they tell no edit from another. */
const COMMON = new Set(
  "get post put patch delete api status text button heading changed added removed field block values differ rows the and table column tab tabs link list item more each row visible on base branch only new response".split(
    " ",
  ),
);

const words = (text: string): string[] =>
  (text.match(/[\p{L}\p{N}_-]{3,}/gu) ?? []).filter((w) => !COMMON.has(w.toLowerCase()));

const quoted = (text: string): string[] =>
  [...text.matchAll(/[“«]([^”»]+)[”»]/g)]
    .flatMap((m) => (m[1] ?? "").split(" · "))
    .filter((q) => q.length >= 3);

/** Every difference with the edits it comes from; one that no edit explains is not in the map. */
export function tiesOf(
  differences: readonly Difference[],
  edits: readonly BranchEdit[],
  facts: CodeFacts,
): Map<string, Tie> {
  const byUid = new Map(differences.map((d) => [d.uid, d]));
  const texts = edits.map((e) => textOf(e, facts));
  const items = edits.flatMap((e, i) => (e.tier === "basket" ? [] : [i]));
  const rules = items.flatMap((i) => rulesOf(i, edits[i]?.parts ?? [], texts[i] ?? "", facts));
  const tied = (d: Difference) => tieOf(d, edits, texts, items, rules, facts);
  const out = new Map<string, Tie>();
  const rootOf = (d: Difference) => (d.under === undefined ? undefined : byUid.get(d.under));
  for (const d of differences) {
    const tie = rootOf(d) ? null : tied(d);
    if (tie) out.set(d.uid, tie);
  }
  for (const [uid, tie] of guessed(differences, out)) out.set(uid, tie);
  for (const d of differences) {
    const root = rootOf(d);
    if (!root) continue;
    // An echo is its root's: what the root cannot say, its own component does not know either.
    const tie = out.get(root.uid) ?? tied(root);
    if (tie) out.set(d.uid, { ...tie, by: "root" });
  }
  for (const [uid, worn] of wornBy(differences, edits, out, facts)) {
    const tie = out.get(uid);
    if (tie) out.set(uid, { ...tie, maybe: [...new Set([...(tie.maybe ?? []), ...worn])] });
  }
  return out;
}

/**
 * The data roots whose cause is not known while an answer their page asked for differs by another edit: the code beside the
 * value and the server's change are both possible, and neither is shown by it.
 */
function guessed(
  differences: readonly Difference[],
  ties: ReadonlyMap<string, Tie>,
): Map<string, Tie> {
  const out = new Map<string, Tie>();
  for (const d of differences) {
    const [tie, asked] = [ties.get(d.uid), d.unsure];
    if (!tie || !asked?.length) continue;
    const answered = differences
      .filter((r) => r.request !== undefined && asked.includes(r.request))
      .flatMap((r) => ties.get(r.uid)?.edits ?? []);
    const own = [...tie.edits, ...(tie.maybe ?? [])];
    if (answered.every((i) => own.includes(i))) continue;
    const any = [...new Set([...own, ...answered])].sort((a, b) => a - b);
    out.set(d.uid, { by: tie.by, edits: [], maybe: any });
  }
  return out;
}

/** A difference the look of a class may be a part of: not a word that became another, not an answer. */
const LOOKS = new Set(["reworked", "resized", "shifted", "moved", "added"]);

/**
 * The edits of a stylesheet nothing is tied to, by the differences they may be a part of: an element of a component whose code
 * wears the class. The component's own lines say why the element differs, and its look goes with them unsaid.
 */
function wornBy(
  differences: readonly Difference[],
  edits: readonly BranchEdit[],
  ties: ReadonlyMap<string, Tie>,
  facts: CodeFacts,
): Map<string, number[]> {
  const told = new Set([...ties.values()].flatMap((t) => [...t.edits, ...(t.maybe ?? [])]));
  const styles = edits.flatMap((e, i) =>
    e.tier !== "basket" && !told.has(i) && e.parts.every((p) => STYLE_FILE.test(p.file))
      ? [{ i, classes: facts.classes(e.parts) }]
      : [],
  );
  const out = new Map<string, number[]>();
  if (!styles.some((s) => s.classes.length)) return out;
  for (const d of differences) {
    const c = d.code;
    if (c?.of !== "element" || !c.file || !LOOKS.has(d.kind)) continue;
    const { file } = c;
    const body = (["base", "branch"] as const)
      .flatMap((side) =>
        facts
          .functions(file, side)
          .filter((f) => f.name === c.name)
          .flatMap((f) => numbers(f.from, f.to).map((n) => facts.line(file, side, n))),
      )
      .join("\n");
    const worn = styles.filter((s) => s.classes.some((name) => writtenRe(name).test(body)));
    if (worn.length)
      out.set(
        d.uid,
        worn.map((s) => s.i),
      );
  }
  return out;
}

/** The words and numbers of a text that tell by themselves; not one cut short («Starter…»). */
const valuesIn = (text: string): string[] =>
  (text.match(/[\p{L}\p{N}]+(?:[.,_-][\p{L}\p{N}]+)*…?/gu) ?? []).filter(
    (w) => !w.endsWith("…") && (w.length >= 3 || /\d\d/.test(w)),
  );

/** The lines the edit has in one version. */
const textOn = (e: BranchEdit, side: Side, facts: CodeFacts): string =>
  e.parts
    .flatMap((p) =>
      (side === "branch" ? numbers(p.start, p.end) : numbers(p.oldStart, p.oldEnd)).map((n) =>
        facts.line(p.file, side, n),
      ),
    )
    .join("\n");

const textOf = (e: BranchEdit, facts: CodeFacts): string =>
  `${textOn(e, "branch", facts)}\n${textOn(e, "base", facts)}`;

const numbers = (from: number, to: number): number[] =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

function tieOf(
  d: Difference,
  edits: readonly BranchEdit[],
  texts: readonly string[],
  items: readonly number[],
  rules: readonly Rules[],
  facts: CodeFacts,
): Tie | null {
  // An agent's scenario that ended the same in both versions: what it was written to show is told only by the one edit there is.
  if (d.kind === "no-change") return items.length === 1 ? { by: "only", edits: [...items] } : null;
  /** The edits in those lines — not one of the basket: it changes nothing the app does, so nothing that differs is from it. */
  const holding = (file: string, side: Side, r: Range): number[] =>
    items.filter((i) =>
      edits[i]?.parts.some((p) => {
        const [a, b] = side === "branch" ? [p.start, p.end] : [p.oldStart, p.oldEnd];
        return p.file === file && a <= b && a <= r.to && b >= r.from;
      }),
    );
  /** Of several in one place — those its words speak of. */
  const among = (by: TiedBy, found: Iterable<number>): Tie | null => {
    const all = [...new Set(found)].sort((a, b) => a - b);
    if (!all.length) return null;
    if (d.kind === "reworked" && d.lines?.length) return byLines(by, d.lines, all);
    if (all.length === 1) return { by, edits: all };
    const best = (said: readonly string[]): number[] => {
      const score = (i: number) => said.filter((w) => texts[i]?.includes(w)).length;
      const most = Math.max(...all.map(score));
      return most > 0 ? all.filter((i) => score(i) === most) : [];
    };
    if (d.kind === "reworked") {
      // A reworked element holds every edit made inside it: each part of it speaks for itself.
      const told = (d.detail ?? "").split(" · ").flatMap((part) => {
        const found = best([...quoted(part), ...words(part)]);
        return found.length === 1 ? found : [];
      });
      const sure = [...new Set(told)].sort((a, b) => a - b);
      const rest = all.filter((i) => !sure.includes(i));
      return { by, edits: sure, ...(rest.length ? { maybe: rest } : {}) };
    }
    for (const said of saidBy(d)) {
      const found = best(said);
      if (found.length === 1) return { by, edits: found };
      if (found.length) return { by, edits: [], maybe: found };
    }
    return { by, edits: [], maybe: all };
  };
  /**
   * A reworked element holds every edit made inside it: each line of it is told by the code it is about — its names first, of
   * several edits that write them the one that writes its words. A style that names the class is asked of a look alone — it
   * brings no element and no word —, and a look is first of the one that writes the size or the colour it has now. An element whose
   * old names one edit took out and whose new ones another wrote is two, whatever the snapshots took it for: the one that left is
   * the first edit's, the one that came the second's.
   */
  const byLines = (
    by: TiedBy,
    said: NonNullable<Difference["lines"]>,
    held: readonly number[],
  ): Tie => {
    const styled = [...new Set([...held, ...inFiles(STYLE_FILE).filter((i) => items.includes(i))])];
    const most = (from: readonly number[], by: (text: string) => number): number[] => {
      const scores = from.map((i) => by(texts[i] ?? ""));
      const top = Math.max(0, ...scores);
      return top > 0 ? from.filter((_, k) => scores[k] === top) : [];
    };
    const out = new Map<number, EditLines>();
    for (const { key, names, gone, pair, words: shown, look } of said) {
      const pool = look ? styled : held;
      const naming = (these: readonly string[], from = pool) =>
        most(from, (text) => these.filter((n) => writtenRe(n).test(text)).length);
      const worded = (from: readonly number[]) =>
        most(from, (text) => shown.flatMap(words).filter((w) => wholeWordRe(w).test(text)).length);
      const linesOf = (i: number): EditLines => {
        const lines = out.get(i) ?? { own: [], maybe: [] };
        out.set(i, lines);
        return lines;
      };
      const tell = (found: readonly number[]) => {
        for (const i of found) {
          const lines = linesOf(i);
          const to = found.length === 1 ? lines.own : lines.maybe;
          if (!to.includes(key)) to.push(key);
        }
      };
      if (gone && pair) {
        const took = naming(gone, held);
        const put = naming(
          names.filter((n) => !gone.includes(n)),
          held,
        );
        if (took.length === 1 && put.length === 1 && took[0] !== put[0]) {
          for (const [k, i] of [...took, ...put].entries()) {
            const lines = linesOf(i);
            lines.apart = [...(lines.apart ?? []), key];
            const own = pair[k];
            if (own && !lines.own.includes(own)) lines.own.push(own);
          }
          continue;
        }
      }
      if (look && pool.length > 1) {
        const wears = pool.filter((i) => look.wears.some((n) => writtenRe(n).test(texts[i] ?? "")));
        const made = most(
          wears,
          (text) => look.now.filter((v) => wholeWordRe(v).test(text)).length,
        );
        if (made.length) {
          tell(made);
          continue;
        }
      }
      const named = naming(names);
      const spoken = named.length === 1 ? named : worded(named.length ? named : held);
      tell(pool.length === 1 ? pool : spoken.length ? spoken : named);
    }
    // Nothing of it is another's: it is whole that edit's.
    if (held.length === 1 && [...out.keys()].every((i) => held.includes(i)))
      return { by, edits: [...held] };
    const sure = [...out].flatMap(([i, l]) => (l.own.length ? [i] : [])).sort((a, b) => a - b);
    const rest = [...new Set([...held, ...out.keys()])]
      .filter((i) => !sure.includes(i))
      .sort((a, b) => a - b);
    return { by, edits: sure, ...(rest.length ? { maybe: rest } : {}), lines: out };
  };
  const inFiles = (is: RegExp | ((path: string) => boolean)) =>
    edits.flatMap((e, i) =>
      e.parts.some((p) => (typeof is === "function" ? is(p.file) : is.test(p.file))) ? [i] : [],
    );
  const ofPage = (i: number) => !!edits[i]?.parts.some((p) => facts.onPage(p.file, d.page));

  /** A new page is there by the file its address leads to: that file's edit is shown, and what else is on the page may be. */
  const byAddress = (): Tie | null => {
    const { own = [], rest = [] } = d.led ?? {};
    const tie = among(
      "page",
      inFiles((f) => own.includes(f)).filter((i) => items.includes(i)),
    );
    if (!tie) return null;
    const beside = inFiles((f) => rest.includes(f)).filter((i) => items.includes(i));
    const maybe = [...new Set([...(tie.maybe ?? []), ...beside])]
      .filter((i) => !tie.edits.includes(i))
      .sort((a, b) => a - b);
    return { by: "page", edits: tie.edits, ...(maybe.length ? { maybe } : {}) };
  };

  const byCode = (): Tie | null => {
    const c = d.code;
    if (!c?.file) return null;
    const { file } = c;
    if (c.of === "data") {
      // The root of a value may be laid to a changed file its component only imports: code the page did not run gave it nothing.
      const held = holding(file, c.side, { from: c.line, to: c.endLine ?? c.line });
      return among(
        "code",
        held.filter((i) => !facts.notRun?.(edits[i] as BranchEdit, d.page, d.app)),
      );
    }
    const bodies = (side: Side) => facts.functions(file, side).filter((f) => f.name === c.name);
    const own = bodies(c.side)
      .filter((f) => f.from <= c.line && c.line <= f.to)
      .sort((a, b) => a.to - a.from - (b.to - b.from))[0];
    const held = holding(file, c.side, own ?? { from: c.line, to: c.line });
    // What it lost stands in the other version of its component; a new element has none.
    const other = c.side === "base" ? "branch" : "base";
    if (d.kind !== "added") for (const b of bodies(other)) held.push(...holding(file, other, b));
    const tie = among("code", held);
    if (!tie) return tie;
    // A component both versions have, inside a block one alone has: the block shows it with nothing beside it to tell its edit by.
    if (c.inside && bodies(other).length)
      return {
        by: "code",
        edits: [],
        maybe: [...tie.edits, ...(tie.maybe ?? [])].sort((a, b) => a - b),
      };
    const wrote = byWritten(tie);
    if (wrote) return wrote;
    const near = tie.edits.filter((i) => d.waits || facts.beside(edits[i]?.parts ?? [], c));
    // The one edit of the branch: what else would it be.
    if (items.length === 1) return near.length ? { ...tie, byDefault: true } : tie;
    return unsureOf(tie, near);
  };
  /**
   * Words that became others in a component one edit draws, and another edit's lines are what says them — the old ones in base,
   * the new ones in the branch: that one's data made the difference, and the component's edit is a part of it at most.
   */
  const byWritten = (drew: Tie): Tie | null => {
    if (d.kind !== "changed") return null;
    const [was, now, ...more] = (d.detail ?? "").split(" → ").map(valuesIn);
    if (!was || !now || more.length) return null;
    const gone = was.filter((w) => !now.includes(w));
    const came = now.filter((w) => !was.includes(w));
    if (!gone.length || !came.length) return null;
    const says = (i: number, side: Side, value: string) =>
      wholeWordRe(value).test(textOn(edits[i] as BranchEdit, side, facts));
    const drawn = [...drew.edits, ...(drew.maybe ?? [])];
    if (
      drawn.some(
        (i) => came.some((w) => says(i, "branch", w)) || gone.some((w) => says(i, "base", w)),
      )
    )
      return null;
    const wrote = items.filter(
      (i) => gone.every((w) => says(i, "base", w)) && came.every((w) => says(i, "branch", w)),
    );
    return wrote.length === 1 ? { by: "text", edits: wrote, maybe: drawn } : null;
  };
  const byRequest = (): Tie | null => {
    const m = /\b(GET|POST|PUT|PATCH|DELETE)\s+(\/\S+)/.exec(d.label);
    if (!m && d.kind !== "queries") return null;
    const answers = (["base", "branch"] as const).flatMap((side) => {
      const own = facts.handlers.filter((h) => h.side === side);
      const answer = m ? answering(own, `${m[1]} ${m[2]}`) : own;
      return answer.map((h) => ({ held: holding(h.file, side, h), unsure: h.unsure }));
    });
    const sure = answers.filter((a) => !a.unsure).flatMap((a) => a.held);
    const tie = among("request", sure.length ? sure : answers.flatMap((a) => a.held));
    if (!tie || sure.length) return tie;
    // Its code was not followed to these lines: each of them may be it, and none is said to be.
    const maybe = [...new Set([...tie.edits, ...(tie.maybe ?? [])])].sort((a, b) => a - b);
    return { by: "request", edits: [], maybe };
  };
  const byText = (): Tie | null => {
    const sides = d.detail?.includes(" → ") ? d.detail.split(" → ").map((s) => s.trim()) : [];
    const quotes = [...quoted(d.label), ...sides].filter((s) => s.length >= 3);
    const told = items.filter((i) =>
      quotes.some((s) =>
        d.selector ? wholeWordRe(s).test(texts[i] ?? "") : texts[i]?.includes(s),
      ),
    );
    const found = told.length ? told : byOwnWords();
    // The same words in the code of other pages are theirs.
    const here = found.filter(
      (i) => !edits[i]?.parts.every((p) => facts.elsewhere(p.file, d.page)),
    );
    const sure = here.filter(ofPage);
    return here.length ? among("text", sure.length ? sure : here) : null;
  };
  /**
   * With no component to go by: what the edit wrote for the screen stands in what the element says, whole — «Status» in
   * «Status: Closed», not in `onStatus` —, or it wrote the name a form knows the element by.
   */
  const byOwnWords = (): number[] => {
    if (!d.selector) return [];
    const says = [...quoted(d.label), ...(d.texts ?? [])].join("\n");
    const name = /\[name=([^\]]+)\]/.exec(d.selector)?.[1];
    return items.filter((i) => {
      const words = [...(edits[i]?.words.now ?? []), ...(edits[i]?.words.was ?? [])];
      return (
        words.some((w) => w.length >= 3 && wholeWordRe(w).test(says)) ||
        (!!name && !!texts[i]?.includes(`name="${name}"`))
      );
    });
  };
  /**
   * A block that left is of the edit that took its words out of the code, one that came — of the edit that wrote them: the block is
   * called by one element, and the words may stand on another. Shown by it — the one edit whose words are all an element
   * says; words inside a longer line may be of data, and of several edits which made the block is not known.
   */
  const writesElement = (parts: BranchEdit["parts"], side: Side): boolean =>
    parts.some((p) =>
      (side === "branch" ? numbers(p.start, p.end) : numbers(p.oldStart, p.oldEnd)).some((n) =>
        /<[A-Za-z]/.test(facts.line(p.file, side, n)),
      ),
    );
  const byInside = (): Tie | null => {
    const { inside } = d;
    if (!d.selector || !inside) return null;
    const wordsOf = (i: number) =>
      (edits[i]?.words[d.kind === "removed" ? "was" : "now"] ?? []).filter((w) => w.length >= 3);
    const found = items.filter(
      (i) =>
        !edits[i]?.parts.every((p) => facts.elsewhere(p.file, d.page)) &&
        wordsOf(i).some((w) => inside.some((says) => wholeWordRe(w).test(says))),
    );
    const [one] = found;
    if (one === undefined) return null;
    // Elements written with no word of their own: what they say is of data, so the block may be theirs.
    const side = d.kind === "removed" ? "base" : "branch";
    const wordless = items.filter(
      (i) => !wordsOf(i).length && writesElement(edits[i]?.parts ?? [], side) && ofPage(i),
    );
    return found.length === 1 && !wordless.length && wordsOf(one).some((w) => inside.includes(w))
      ? { by: "text", edits: found }
      : { by: "text", edits: [], maybe: [...found, ...wordless].sort((a, b) => a - b) };
  };
  /** The style of a page's own element: one that names its id or a class of it. */
  const bySelector = (): Tie | null => {
    const marks = d.selector?.match(/[#.][\w-]+/g) ?? [];
    if (!marks.length || d.kind === "removed") return null;
    const found = items.filter((i) =>
      facts
        .selectors(edits[i]?.parts ?? [])
        .some((s) => marks.some((m) => new RegExp(`${escapeRe(m)}(?![\\w-])`).test(s))),
    );
    const tie = found.length ? among("style", found) : null;
    // More than a look differs: the style is a part of it at most.
    return tie && !d.look
      ? { ...tie, edits: [], maybe: [...tie.edits, ...(tie.maybe ?? [])] }
      : tie;
  };
  /**
   * The style of an element whose look alone differs, by what it and its parents wear: an edit of a rule that names the element;
   * else of one that names its parent, which places what is in it and hands its colour and font down. Further up it is one of
   * those at most, and a rule that says nothing of where it applies (a variable) may be a part of any.
   */
  const byWorn = (): Tie | null => {
    const { look, wears = [] } = d;
    if (!look || !wears.length) return null;
    const named = rules
      .filter((r) => r.makes === "any" || look === "any" || r.makes === look)
      .map((r) => ({
        i: r.i,
        level: Math.min(Number.POSITIVE_INFINITY, ...r.selectors.map((x) => levelOf(x, wears))),
        any: r.anywhere,
      }));
    const anywhere = named.filter((n) => n.any).map((n) => n.i);
    for (const level of [0, 1]) {
      const at = named.filter((n) => n.level === level).map((n) => n.i);
      const tie = at.length ? among("style", at) : null;
      if (!tie) continue;
      const maybe = [...new Set([...(tie.maybe ?? []), ...anywhere])].filter(
        (i) => !tie.edits.includes(i),
      );
      return { ...tie, ...(maybe.length ? { maybe } : {}) };
    }
    const above = named.filter((n) => Number.isFinite(n.level) || n.any).map((n) => n.i);
    return above.length ? { by: "style", edits: [], maybe: above } : null;
  };

  /** What of the code speaks of it: the address, the words, the look. */
  const told = () => byAddress() ?? byText() ?? byInside() ?? bySelector() ?? byWorn();
  /** Its lines write a class the element has in one version alone. */
  const byClass = (i: number) =>
    d.classes?.some((c) =>
      new RegExp(`(?<![^\\s"'\`])${escapeRe(c)}(?![^\\s"'\`])`).test(texts[i] ?? ""),
    );
  /** The element says what its lines write for the screen, in whatever case: a style may draw «Discard» as «DISCARD». */
  const bySound = (i: number) => {
    const says = [...quoted(d.label), ...(d.texts ?? [])].join("\n").toLowerCase();
    const words = [...(edits[i]?.words.now ?? []), ...(edits[i]?.words.was ?? [])];
    return words.some((w) => w.length >= 3 && wholeWordRe(w.toLowerCase()).test(says));
  };
  /**
   * One edit in the whole branch: what else would it be. Not of what a page draws and nothing in its code speaks of, where the page drew none
   * of its code: a time that ticked, a version still loading — of no edit, and no look at this one.
   */
  const byBeingOne = (one: number): Tie | null => {
    const by = { by: "only" as const, edits: [one] };
    if (told()?.edits.length || byClass(one) || bySound(one)) return by;
    const isDrawn = PAGE.has(d.kind) || d.selector !== undefined || d.code?.of === "element";
    const edit = edits[one] as BranchEdit;
    return isDrawn && facts.notRun?.(edit, d.page, d.app) ? null : { ...by, byDefault: true };
  };

  const byWhatItIs =
    (d.kind === "test" ? among("test", inFiles(TEST_FILE)) : null) ??
    (d.kind === "schema" ? among("schema", inFiles(keepsSchema)) : null) ??
    byCode() ??
    (BACKEND.has(d.kind) ? byRequest() : null);
  if (byWhatItIs) return byWhatItIs;
  const [one, ...others] = items;
  // Not a value whose way was followed and led to no line of the branch — a clock, a random number: it changes by itself.
  if (one !== undefined && !others.length && d.kind !== "data") return byBeingOne(one);
  return (
    told() ??
    (PAGE.has(d.kind) ? among("page", items.filter(ofPage)) : null) ??
    (d.code?.of === "element" ? among("style", inFiles(STYLE_FILE)) : null) ??
    // Nothing it says leads to one: it may be from any edit of the page it is on.
    (d.selector ? ofPageAtMost(items.filter(ofPage)) : null)
  );
}

/** The same tie, sure of these edits no more: they draw the element's neighbours, and may only have moved it. */
function unsureOf(tie: Tie, these: readonly number[]): Tie {
  if (!these.length) return tie;
  const lines =
    tie.lines &&
    new Map(
      [...tie.lines].map(([i, l]): [number, EditLines] => [
        i,
        these.includes(i) ? { ...l, own: [], maybe: [...l.own, ...l.maybe] } : l,
      ]),
    );
  return {
    ...tie,
    edits: tie.edits.filter((i) => !these.includes(i)),
    maybe: [...new Set([...(tie.maybe ?? []), ...these])].sort((a, b) => a - b),
    ...(lines ? { lines } : {}),
  };
}

/** An edit of a stylesheet, as `byWorn` reads it: where its rules apply, and what look they can make. */
interface Rules {
  i: number;
  /** The selectors that name a place, one by one. */
  selectors: string[];
  /** One of its rules does not say where it applies: a variable, the page's root, a nested rule read without the one around it. */
  anywhere: boolean;
  makes: "place" | "paint" | "any";
}

/** What says no place, and what stands for a state the page was not in: such a rule fits no element. */
const PLACELESS = /^(?:[:*@$]|--)|&|(?:^|[\s>+~])[[*:][^\s>+~]*$/;
const IN_STATE = /:(?:hover|focus|active|disabled|checked|target)/;
/** What a property sets: `PAINT` — colours alone; `PAINTS_TOO` — a colour among the rest. */
const PAINT =
  /^(?:color|background|border-color|outline|opacity|text-decoration|box-shadow|fill|stroke|cursor)/;
const PAINTS_TOO = /^(?:border|all|filter|color-scheme|--)/;

function rulesOf(i: number, parts: BranchEdit["parts"], text: string, facts: CodeFacts): Rules[] {
  if (!parts.some((p) => STYLE_FILE.test(p.file))) return [];
  const said = facts
    .selectors(parts)
    .flatMap((s) => s.split(","))
    .map((s) => s.replace(/:not\([^)]*\)/g, "").trim());
  const placeless = (s: string) => !s || PLACELESS.test(s);
  const sets = [...text.matchAll(/(?:^|[{;])\s*([\w-]+)\s*:/gm)].map((m) => m[1] ?? "");
  const paints = sets.filter((s) => PAINT.test(s)).length;
  // Lines that set nothing readable may make any look.
  const only =
    paints === sets.length
      ? "paint"
      : paints || sets.some((s) => PAINTS_TOO.test(s))
        ? "any"
        : "place";
  return [
    {
      i,
      selectors: said.filter((s) => !placeless(s) && !IN_STATE.test(s)),
      anywhere: said.some(placeless),
      makes: sets.length ? only : "any",
    },
  ];
}

/**
 * How far up the element a selector's rule stands: 0 — on the element itself, 1 — on its parent, …; Infinity — neither the element
 * nor a parent of it fits.
 */
function levelOf(selector: string, wears: readonly (readonly string[])[]): number {
  // `a + b`, `a ~ b`: what stands beside is not known, the rest is read.
  const steps = selector
    .replace(/\S+\s*[+~]\s*/g, "")
    .split(/[\s>]+/)
    .filter(Boolean)
    .map((step) => step.match(/^[a-z][\w-]*|[.#][\w-]+/gi) ?? []);
  const [own, ...around] = steps.reverse();
  if (!own?.length) return Number.POSITIVE_INFINITY;
  const from = (step: readonly string[], level: number): number =>
    wears.findIndex((w, at) => at >= level && step.every((part) => w.includes(part)));
  for (let level = from(own, 0); level >= 0; level = from(own, level + 1)) {
    // Each step before it stands on some parent further up, in order.
    let up = level;
    for (const step of around) if (up >= 0) up = from(step, up + 1);
    if (up >= 0) return level;
  }
  return Number.POSITIVE_INFINITY;
}

const ofPageAtMost = (found: number[]): Tie | null =>
  found.length ? { by: "page", edits: [], maybe: found } : null;

/** What a difference says of the edit: first the words of what changed in it, then those of its subject. */
function saidBy(d: Difference): string[][] {
  const own = (d.texts ?? []).map((t) => t.trim()).filter((t) => t.length >= 3);
  // What a page item is called and what is noted of it is Twinfork's («New page», «12% of elements matched»), not the page's.
  if (PAGE.has(d.kind)) return [[...own, ...own.flatMap(words)]];
  const changed = (d.detail ?? "").split(d.label).join(" ");
  const first = [
    ...new Set([
      ...quoted(`${d.label} ${changed}`),
      ...words(changed),
      ...own,
      ...own.flatMap(words),
    ]),
  ];
  // Every edit of a handler says its address.
  return BACKEND.has(d.kind) ? [first] : [first, words(d.label)];
}
