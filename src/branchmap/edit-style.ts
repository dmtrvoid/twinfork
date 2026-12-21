// The pieces of a changed stylesheet (edit-piece.ts): a piece is a rule — its selector and what it sets — or one variable.
// Read by its brackets, so SCSS and Less are read too. A leaf for edits.ts.
import {
  type Around,
  changedLines,
  commentedOut,
  type EditedFile,
  newPiece,
  type Piece,
  type Side,
} from "./edit-piece.js";

export const STYLE_FILE = /\.(?:css|pcss|scss|less)$/;

interface Set1 {
  name: string;
  value: string;
  line: number;
}

interface Rule {
  selector: string;
  from: number;
  to: number;
  sets: Set1[];
}

/** The rules of a stylesheet with their lines (1-based), outer before inner; comments are blanked out. */
function rulesOf(text: string, slashes: boolean): { rules: Rule[]; clean: string[] } {
  const blanked = (s: string) => s.replace(/[^\n]/g, " ");
  let clean = text.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, blanked);
  if (slashes) clean = clean.replace(/(^|[\s;{}])\/\/[^\n]*/g, (m) => blanked(m));
  const rules: Rule[] = [];
  const open: Rule[] = [];
  let line = 1;
  let from = 0;
  let fromLine = 1;
  /** A statement ended at `i`: `name: value;` of the rule open now, or an `@import`. */
  const statement = (end: number) => {
    const said = clean.slice(from, end);
    const m = /^\s*([\w$@-][\w-]*)\s*:\s*([\s\S]+)$/.exec(said);
    if (m?.[1]) {
      const at = { name: m[1], value: (m[2] ?? "").trim(), line: startLine(said) };
      const own = open.at(-1);
      if (own) own.sets.push(at);
      else rules.push({ selector: at.name, from: at.line, to: line, sets: [at] });
    } else if (said.trim() && !open.length)
      rules.push({ selector: said.trim(), from: startLine(said), to: line, sets: [] });
  };
  const startLine = (said: string) =>
    fromLine + (said.slice(0, said.length - said.trimStart().length).match(/\n/g)?.length ?? 0);
  let quote = "";
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i] as string;
    if (c === "\n") line++;
    if (quote) {
      if (c === quote || c === "\n") quote = "";
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === "{" && clean[i - 1] !== "#") {
      const said = clean.slice(from, i);
      const rule = {
        selector: said.trim().replace(/\s+/g, " "),
        from: startLine(said),
        to: line,
        sets: [],
      };
      rules.push(rule);
      open.push(rule);
      [from, fromLine] = [i + 1, line];
    } else if (c === ";" || c === "}") {
      statement(i);
      if (c === "}") {
        const done = open.pop();
        if (done) done.to = line;
      }
      [from, fromLine] = [i + 1, line];
    }
  }
  return { rules, clean: clean.split("\n") };
}

const classesOf = (selector: string): string[] =>
  [...selector.matchAll(/[.#]([A-Za-z_-][\w-]*)/g)].map((m) => m[1] ?? "");

/** What a rule styles: the classes of the last part of each of its selectors, without a BEM modifier. */
const subjectsOf = (selector: string): string[] =>
  selector
    .split(",")
    .flatMap((s) =>
      classesOf(
        s
          .trim()
          .split(/[\s>+~]+/)
          .at(-1) ?? "",
      ),
    )
    .map((c) => c.replace(/(?<=\w)--[\w-]+$/, ""));

/** `border-left-color` is a part of what `border` sets. */
const SHORT =
  /^(margin|padding|border|background|inset|overflow|outline|transition|animation)(?:-|$)/;
const familyOf = (name: string): string => SHORT.exec(name)?.[1] ?? name;

export function stylePieces(f: EditedFile, around: Around): Piece[] {
  const pieces = new Map<string, Piece>();
  const versionOf = (text: string | null) => ({
    ...rulesOf(text ?? "", !/\.p?css$/.test(f.path)),
    raw: (text ?? "").split("\n"),
  });
  const versions = { "+": versionOf(f.branch), "-": versionOf(f.base) };
  const runs = (side: Side, line: number) => !!versions[side].clean[line - 1]?.trim();
  const out = commentedOut(f, (now, was) => runs("+", now) !== runs("-", was));
  for (const side of ["+", "-"] as const) {
    const { rules, clean, raw } = versions[side];
    const changed = changedLines(f, side);
    const at = new Map<number, Piece>();
    const twice = new Map<string, number>();
    const keys = new Map<Rule, string>();
    for (const r of rules) {
      const n = twice.get(r.selector) ?? 0;
      twice.set(r.selector, n + 1);
      keys.set(r, `${r.selector}#${n}`);
    }
    const put = (key: string, line: number): Piece => {
      const p = pieces.get(key) ?? newPiece(f.path);
      pieces.set(key, p);
      (side === "+" ? p.now : p.was).add(line);
      at.set(line, p);
      return p;
    };
    for (const line of changed.keys()) {
      if (!clean[line - 1]?.trim()) continue;
      const own = rules.filter((r) => r.from <= line && r.to >= line);
      const whole = own.find((r) => isWhole(r, changed, clean));
      const rule = whole ?? own.at(-1);
      if (!rule) {
        put(`hunk ${changed.get(line)}`, line);
        continue;
      }
      const set = whole ? undefined : rule.sets.find((s) => s.line === line);
      // A variable is read by its name wherever it is: changed, it is a change of its own.
      const variable = set && /^(?:--|\$|@)/.test(set.name) ? set : undefined;
      // A whole rule is a new one or a gone one, not the one of this name in the other version.
      const key = variable
        ? `var ${variable.name}`
        : whole
          ? `${side} ${rule.from}`
          : `${keys.get(rule)}`;
      const p = put(key, line);
      if (variable) p.with.add(`var:${variable.name}`);
      names(
        p,
        side,
        rule,
        whole ? rule.sets : set ? [set] : [],
        !!whole || line < firstSet(rule),
        around,
      );
      if (whole)
        for (const r of rules)
          if (r !== rule && r.from >= rule.from && r.to <= rule.to)
            names(p, side, r, r.sets, true, around);
    }
    comments(f.path, side, raw, clean, changed, at, pieces, out);
  }
  return [...pieces.values()];
}

const firstSet = (r: Rule): number => r.sets[0]?.line ?? r.to;

const isWhole = (
  r: Rule,
  changed: ReadonlyMap<number, number>,
  clean: readonly string[],
): boolean => {
  for (let n = r.from; n <= r.to; n++)
    if (!changed.has(n) && !/^[\s}]*$/.test(clean[n - 1] ?? "")) return false;
  return changed.has(r.from);
};

function names(
  p: Piece,
  side: Side,
  r: Rule,
  sets: readonly Set1[],
  selector: boolean,
  around: Around,
): void {
  if (selector) {
    const frames = /^@(?:-\w+-)?keyframes\s+([\w-]+)/.exec(r.selector)?.[1];
    if (frames) p.gives.add(`${side}frames:${frames}`);
    for (const c of classesOf(r.selector)) {
      if (!around.fresh(side, c)) continue;
      // A style of a class the diff brings is for the element that wears it: it goes with that element's edit, and two
      // elements that wear one class are not one edit for that.
      p.with.add(`${side}class:${c}`);
      p.follows ??= [];
      p.follows.push(`${side}c:${c}`);
      // `card--${state}` in the code names it by how it starts.
      for (const m of c.matchAll(/[-_](?=[^-_])/g))
        p.follows.push(`${side}c:${c.slice(0, m.index + 1)}*`);
    }
  }
  for (const s of sets) {
    if (/^(?:--|\$|@)/.test(s.name) && around.fresh(side, s.name))
      p.gives.add(`${side}v:${s.name}`);
    for (const m of s.value.matchAll(/--[\w-]+|\$[\w-]+|@[\w-]+/g)) p.takes.add(`${side}v:${m[0]}`);
    if (/^animation/.test(s.name))
      for (const w of s.value.match(/[\w-]+/g) ?? []) p.takes.add(`${side}frames:${w}`);
    // Two rules changed in what they set on one element: one takes over what the other sets.
    for (const c of subjectsOf(r.selector)) p.with.add(`sets:${c}:${familyOf(s.name)}`);
  }
}

/** Lines of comments: with the rule right under them when it changed, else on their own. */
function comments(
  path: string,
  side: Side,
  raw: readonly string[],
  clean: readonly string[],
  changed: ReadonlyMap<number, number>,
  at: Map<number, Piece>,
  pieces: Map<string, Piece>,
  out: ReadonlyMap<number, string>,
): void {
  for (const line of [...changed.keys()].sort((a, b) => b - a)) {
    if (at.has(line) || !raw[line - 1]?.trim() || clean[line - 1]?.trim()) continue;
    const took = out.get(changed.get(line) as number);
    const key = took ?? `comment ${changed.get(line)}`;
    const p =
      at.get(line + 1) ??
      at.get(line - 1) ??
      pieces.get(key) ??
      newPiece(path, took ? "item" : "basket");
    if (p.tier === "basket") p.with.add(`comments:${path}`);
    if (took || p.tier === "basket") pieces.set(key, p);
    (side === "+" ? p.now : p.was).add(line);
    at.set(line, p);
  }
}
