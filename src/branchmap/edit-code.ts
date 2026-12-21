// The pieces of a changed JS or TS file (edit-piece.ts): what each changed line belongs to in its version, which line of base
// became which of the branch, and the names that tie them. The keeper's side only: it parses with oxc-parser.

import { type Atom, atomsOf, isApart, type Version, versionOf } from "./edit-atoms.js";
import { type Binding, childrenOf } from "./edit-names.js";
import {
  ALIKE,
  alike,
  content,
  isPage,
  jsxName,
  KEYWORDS,
  label,
  pairAtoms,
  sameUnits,
  textOf,
} from "./edit-pairs.js";
import {
  type Around,
  commentedOut,
  type EditedFile,
  Joined,
  newPiece,
  type Piece,
  type Side,
} from "./edit-piece.js";
import { isTop, oneLiner, runText } from "./edit-same.js";
import {
  ancestors,
  bindingOfFunction,
  functionAround,
  functionOf,
  idOf,
  tie,
} from "./edit-ties.js";
import { erasedWhole, TYPE_KEYS } from "./runs-as.js";
import { FUNCTION, inside, isNode, type Node } from "./scopes.js";

// ---------- The same run under other names ----------

interface Runs {
  /** Atoms that run as they did, by what differs: nothing (formatting, types) or names and a function taken out. */
  plain: Set<Atom>;
  rewritten: Set<Atom>;
  /** Names of each version that the other calls otherwise. */
  renamed: Record<Side, Set<string>>;
}

/** Of them — without the parameters of functions inside: nobody else reads those. */
const ownNames = (a: Atom): Binding[] =>
  declaredIn(a).filter((b) => {
    if (b.kind !== "param") return true;
    const fn = functionAround(a.v, b.at);
    return fn === a.node || (!!fn && a.v.parents.get(fn) === a.node);
  });

/** The atom's changed lines read that name. */
const reads = (a: Atom, name: string): boolean =>
  a.v.names.bindings.some(
    (b) => b.name === name && b.refs.some((r) => a.lines.includes(a.v.lineOf(r.start))),
  );

function sameRuns(
  was: Version,
  now: Version,
  pairs: ReadonlyArray<[Atom, Atom]>,
  atoms: readonly Atom[],
): Runs {
  const brought = (v: Version, other: Version): Map<string, Node> => {
    const known = new Set(other.names.bindings.map((b) => b.key));
    const out = new Map<string, Node>();
    for (const b of v.names.bindings) {
      if (!isTop(b) || b.kind === "import" || known.has(b.key)) continue;
      const fn = functionOf(v, b);
      if (fn && oneLiner(fn)) out.set(b.name, fn);
    }
    return out;
  };
  type How = Pick<Parameters<typeof runText>[1], "written" | "renamed" | "brought">;
  const read = (a: Atom, how: How, apart?: (x: Node) => boolean) =>
    runText(a.node as Node, { names: a.v.names, ...how, ...(apart ? { apart } : {}) });
  /**
   * What an atom's own lines run; of a unit changed in part — without the units inside that stand on none of them: those
   * are judged by the atoms that hold their lines. One that stands on a line of this atom is read with it, or a change in
   * it is seen by nobody (`{ max: 5 }` beside another argument).
   */
  const readOwn = (a: Atom, [o, n]: readonly [Atom, Atom], how: How) =>
    o.whole && n.whole
      ? read(a, how)
      : read(a, how, (x) => {
          const u = a.v.unitOf.get(x);
          return !!u && x.type !== "JSXAttribute" && isApart(a, u);
        });
  const equalTexts = (a: string | null, b: string | null) => a !== null && a === b;
  const runs: Runs = {
    plain: new Set(),
    rewritten: new Set(),
    renamed: { "+": new Set(), "-": new Set() },
  };
  const both = pairs.filter(([o, n]) => o.node && n.node && !o.kind && !n.kind);
  const written: How = { written: true };
  for (const [o, n] of both) {
    if (runs.plain.has(o) && runs.plain.has(n)) continue;
    if (equalTexts(read(o, written), read(n, written)))
      // The same with all that is in them: so does every atom inside, whichever lines it got.
      for (const a of atoms)
        if (!a.kind && a.node && inside(a.node, (a.v.side === "-" ? o : n).node as Node))
          runs.plain.add(a);
  }
  const rest = both.filter((p) => {
    if (runs.plain.has(p[0]) && runs.plain.has(p[1])) return false;
    if (!equalTexts(readOwn(p[0], p, written), readOwn(p[1], p, written))) return true;
    runs.plain.add(p[0]).add(p[1]);
    return false;
  });
  // Names declared at the same place of a pair, one gone and one new.
  const [wasKeys, nowKeys] = [was, now].map((v) => new Set(v.names.bindings.map((b) => b.key))) as [
    Set<string>,
    Set<string>,
  ];
  let names = new Map<string, { was: string; by: [Atom, Atom] }>();
  for (const p of rest) {
    const [olds, news] = [ownNames(p[0]), ownNames(p[1])];
    if (olds.length !== news.length) continue;
    olds.forEach((o, i) => {
      const n = news[i] as Binding;
      if (o.name !== n.name && o.kind === n.kind && !nowKeys.has(o.key) && !wasKeys.has(n.key))
        names.set(n.name, { was: o.name, by: p });
    });
  }
  const [broughtNow, broughtWas] = [brought(now, was), brought(was, now)];
  const equal = (p: readonly [Atom, Atom]) => {
    const renamed = new Map([...names].map(([n, x]) => [n, x.was]));
    return equalTexts(
      readOwn(p[0], p, { brought: broughtWas }),
      readOwn(p[1], p, { renamed, brought: broughtNow }),
    );
  };
  for (;;) {
    const kept = new Map(
      [...names].filter(
        ([, x]) => (x.by[1].node as Node).type === "ImportDeclaration" || equal(x.by),
      ),
    );
    if (kept.size === names.size) break;
    names = kept;
  }
  // `[open, setOpen]` → `[noted, setNoted]` is equal too, and `{open && …}` → `{noted && …}`: two things of one shape. It is
  // a renaming when something else that reads the name runs as it did — with more in it than the name.
  const proved = new Set<readonly [Atom, Atom]>();
  for (const p of rest) {
    if (!equal(p)) continue;
    const said = new Set([...names].flatMap(([n, x]) => [n, x.was]));
    const more = content(textOf(p[1])).some((w) => !said.has(w));
    for (const [n, x] of names) if (p !== x.by && more && reads(p[1], n)) proved.add(x.by);
  }
  names = new Map([...names].filter(([, x]) => proved.has(x.by)));
  const declaresKnown = ([o, n]: readonly [Atom, Atom]) => {
    const olds = ownNames(o);
    return ownNames(n).every((b, i) => {
      const a = olds[i];
      return !a || a.kind === "param" || a.name === b.name || names.get(b.name)?.was === a.name;
    });
  };
  for (const p of rest) if (equal(p) && declaresKnown(p)) runs.rewritten.add(p[0]).add(p[1]);
  for (const [n, x] of names) {
    runs.renamed["+"].add(n);
    runs.renamed["-"].add(x.was);
  }
  return runs;
}

// ---------- Pieces ----------

/** The changed lines of a file's two versions, told apart and paired; null — a version of it does not parse. */
function readCode(f: EditedFile, as: string) {
  const now = versionOf(f, "+", as);
  const was = versionOf(f, "-", as);
  if (!now || !was) return null;
  const out = commentedOut(f, (n, o) => {
    const [off, before] = [now.silent.has(n), was.silent.has(o)];
    return off !== before && (off ? !isType(was, o) : !isType(now, n));
  });
  const nowAt = atomsOf(now, was, out);
  const wasAt = atomsOf(was, now, out);
  const news = [...new Set(nowAt.values())];
  const olds = [...new Set(wasAt.values())];
  const known = new Set([...news, ...olds]);
  const sets = new Joined<Atom>(known);
  sameUnits(f, olds, news, sets);
  const guessed = pairAtoms(olds, news, sets, f.hunks.length);

  const pairs = sets.groups().flatMap((atoms): Array<[Atom, Atom]> => {
    const [o, o2] = atoms.filter((a) => a.v.side === "-");
    const [n, n2] = atoms.filter((a) => a.v.side === "+");
    return o && n && !o2 && !n2 ? [[o, n]] : [];
  });
  for (const [o, n] of pairs)
    for (const a of putIn(o, n)) {
      news.push(a);
      for (const line of a.lines) nowAt.set(line, a);
    }
  const runs = sameRuns(was, now, pairs, [...olds, ...news]);
  const unchangedRun = (a: Atom) => runs.plain.has(a) || runs.rewritten.has(a);
  return { now, was, nowAt, wasAt, news, olds, known, sets, guessed, pairs, runs, unchangedRun };
}

/**
 * The changed lines of each version that run as they did: written otherwise, under other names, or a one-line function taken
 * out of them — those that call it run as before with it, so its own line does too. Not what reads an imported name that became
 * another: whether it is the same function stands in another file.
 */
export function linesSame(f: EditedFile): Record<Side, ReadonlySet<number>> {
  const read = f.base === null || f.branch === null ? null : readCode(f, f.path);
  const out = { "+": new Set<number>(), "-": new Set<number>() };
  if (!read) return out;
  const { now, was, news, olds, runs, unchangedRun } = read;
  for (const [v, atoms] of [
    [now, news],
    [was, olds],
  ] as const) {
    const renamed = runs.renamed[v.side];
    const foreign = v.names.bindings.filter((b) => b.kind === "import" && renamed.has(b.name));
    const readsForeign = (a: Atom) =>
      foreign.some((b) => b.refs.some((x) => a.lines.includes(v.lineOf(x.start))));
    const same = new Set(atoms.filter((a) => unchangedRun(a) && !readsForeign(a)));
    const sameAt = (n: Node) => [...same].some((a) => a.lines.includes(v.lineOf(n.start)));
    for (const a of atoms) {
      if (same.has(a) || a.kind || !a.node || !a.whole) continue;
      const b = v.names.bindings.find((x) => isTop(x) && within(a.node as Node, x.at));
      const fn = b && functionOf(v, b);
      if (b?.refs.length && fn && oneLiner(fn) && b.refs.every(sameAt)) same.add(a);
    }
    for (const a of same) for (const n of a.lines) out[v.side].add(n);
  }
  return out;
}

/** The pieces of a changed JS or TS file; null — a version of it does not parse. */
export function codePieces(f: EditedFile, around: Around, as = f.path): Piece[] | null {
  const read = readCode(f, as);
  if (!read) return null;
  const { now, was, nowAt, wasAt, news, olds, known, sets, guessed, pairs, runs, unchangedRun } =
    read;
  const twoThings = new Set(
    pairs
      .filter(([o, n]) => !unchangedRun(n) && (guessed.has(o) || declareOthers(o, n)))
      .map(([o]) => o),
  );
  const groups = [...sets.groups(), ...news.filter((a) => !known.has(a)).map((a) => [a])].flatMap(
    (atoms) => {
      const [o] = atoms.filter((a) => twoThings.has(a));
      return o ? [[o], atoms.filter((a) => a !== o)] : [atoms];
    },
  );
  const pieceOf = new Map<Atom, Piece>();
  for (const atoms of groups) {
    const p = newPiece(f.path);
    for (const a of atoms) {
      pieceOf.set(a, p);
      for (const n of a.lines) (a.v.side === "+" ? p.now : p.was).add(n);
    }
  }
  const piece = (a: Atom): Piece => pieceOf.get(a) as Piece;
  tie(now, was, nowAt, wasAt, piece, around, runs.renamed["+"], unchangedRun);
  tie(was, now, wasAt, nowAt, piece, around, runs.renamed["-"], unchangedRun);
  for (const atoms of groups) settle(f, atoms, piece(atoms[0] as Atom), runs);
  importOrder(olds, news, piece);
  moves(olds, news, piece);
  alikeInARow(news, piece);
  alikeInARow(olds, piece);
  columns([...olds, ...news], piece);
  return [...new Set(pieceOf.values())];
}

/** The names declared on the changed lines of an atom. */
const declaredIn = (a: Atom): Binding[] =>
  a.v.names.bindings.filter((b) => {
    const n = a.node;
    return (
      !!n && b.at.start >= n.start && b.at.end <= n.end && a.lines.includes(a.v.lineOf(b.at.start))
    );
  });

/**
 * `(c) => answer()` → `(c) => { log(c); return answer(); }`: one line of base became a body, and the statements put in it
 * that base's line says nothing of are pieces of their own. They are cut off `n`.
 */
function putIn(o: Atom, n: Atom): Atom[] {
  if (!o.node || !n.node || !n.whole || o.lines.length !== 1 || n.lines.length < 3) return [];
  const root = n.node;
  const words = content(textOf(o));
  const inside = n.v.units.filter((u) => {
    if (!u.alone || u.node === root || u.node.start < root.start || u.node.end > root.end)
      return false;
    const body = n.v.parents.get(u.node);
    const fn = body?.type === "BlockStatement" ? n.v.parents.get(body) : undefined;
    return (
      fn?.type === "ArrowFunctionExpression" &&
      functionAround(n.v, fn) === functionAround(n.v, root)
    );
  });
  if (inside.length < 2) return [];
  return inside.flatMap((u): Atom[] => {
    const lines = n.lines.filter((l) => l >= u.from && l <= u.to);
    const a: Atom = { v: n.v, node: u.node, whole: true, lines, hunks: n.hunks };
    if (alike(words, content(textOf(a))) >= ALIKE) return [];
    n.lines = n.lines.filter((l) => !lines.includes(l));
    return [a];
  });
}

/** `const [open] = …` and `const [noted] = …` that do not run the same: one thing went and another came. */
function declareOthers(o: Atom, n: Atom): boolean {
  if (o.node?.type === "ImportDeclaration") return false;
  const [was, now] = [declaredIn(o), declaredIn(n)].map((bs) =>
    bs.filter((b) => b.kind !== "param"),
  );
  if (!was?.length || !now?.length) return false;
  return !was.some((x) => now.some((y) => y.name === x.name));
}

/** Elements of one shape put in (or taken out) one after another: «Edit» and «Copy». */
function alikeInARow(atoms: readonly Atom[], piece: (a: Atom) => Piece): void {
  const shape = (n: Node) =>
    [
      label(n),
      ...((n.openingElement as Node).attributes as Node[])
        .map((x) => (x.type === "JSXAttribute" ? jsxName(x.name) : "…"))
        .sort(),
    ].join(" ");
  const alone = atoms.filter(
    (a) =>
      a.whole &&
      a.node?.type === "JSXElement" &&
      (piece(a).now.size === 0 || piece(a).was.size === 0),
  );
  const lines = (a: Atom) => textOf(a).replace(/\s+/g, " ").trim();
  for (const a of atoms) {
    if (!a.whole || isPage(a) || (piece(a).now.size > 0 && piece(a).was.size > 0)) continue;
    const last = Math.max(...a.lines);
    const b = atoms.find((x) => x.whole && x.lines[0] === last + 1 && lines(x) === lines(a));
    if (!b) continue;
    const name = `again:${a.v.side}${a.v.path}:${last}`;
    piece(a).with.add(name);
    piece(b).with.add(name);
  }
  for (const a of alone) {
    const row = a.v.parents.get(a.node as Node)?.children;
    if (!Array.isArray(row)) continue;
    const elements = (row as Node[]).filter((c) => c.type !== "JSXText" || String(c.value).trim());
    const next = elements[elements.indexOf(a.node as Node) + 1];
    const b = alone.find((x) => x.node === next);
    if (!b || shape(a.node as Node) !== shape(b.node as Node)) continue;
    const name = `row:${a.v.side}${a.v.path}:${(a.node as Node).start}`;
    piece(a).with.add(name);
    piece(b).with.add(name);
  }
}

/** What a piece is by nature, and what it shares with others of the file. */
function settle(f: EditedFile, atoms: readonly Atom[], p: Piece, runs: Runs): void {
  const olds = atoms.filter((a) => a.v.side === "-");
  const news = atoms.filter((a) => a.v.side === "+");
  if (!atoms.length) return;
  if (atoms.every((a) => a.kind === "comment")) {
    p.tier = "basket";
    p.follows = atoms.flatMap((a) => besideOf(a).map((n) => `@${a.v.side}${f.path}:${n}`));
    return;
  }
  if (atoms.every((a) => a.kind === "mark")) {
    p.tier = "basket";
    p.with.add(`marks:${f.path}`);
    return;
  }
  if (atoms.every((a) => runs.plain.has(a))) {
    p.tier = "basket";
    p.with.add(`format:${f.path}`);
    return;
  }
  if (atoms.every((a) => a.node && isErased(a.node, a.v))) p.tier = "basket";
  if (atoms.every((a) => runs.rewritten.has(a))) p.with.add(`rewritten:${f.path}`);
  // It brings what others read and runs nothing itself.
  if (atoms.every((a) => a.node && /^(?:Import|ExportAll)/.test(a.node.type))) p.follows ??= [];
  else delete p.follows;
  for (const a of atoms) listed(a, p);
  if (olds.length && news.length) exchanged(f.path, olds, news, p);
  const [n, more] = news;
  if (n && !more && !olds.length && n.whole && n.node) {
    const b = n.v.names.bindings.find(
      (x) =>
        isTop(x) &&
        !x.exported?.startsWith("default") &&
        within(n.node as Node, x.at) &&
        functionOf(n.v, x),
    );
    if (b) p.idle = `+${idOf(f.path, b)}`;
  }
}

const within = (n: Node, at: Node): boolean => {
  const d = /^Export/.test(n.type) && isNode(n.declaration) ? n.declaration : n;
  if (d.type === "VariableDeclaration") return (d.declarations as Node[]).some((x) => x.id === at);
  return d.id === at;
};

/** Types are gone when the code runs. */
const isErased = (n: Node, v: Version): boolean => {
  if (erasedWhole(n)) return true;
  for (let [at, up] = [n, v.parents.get(n)]; up; [at, up] = [up, v.parents.get(up)]) {
    if (erasedWhole(up)) return true;
    if (childrenOf(up).some(([k, c]) => c === at && TYPE_KEYS.has(k))) return true;
  }
  return false;
};

/** The line is of a type alone. */
const isType = (v: Version, line: number): boolean =>
  v.units.some((u) => u.alone && u.from <= line && u.to >= line && isErased(u.node, v));

/** The lines a comment may speak of: of the unit right under it, else of the one it stands in. */
function besideOf(a: Atom): number[] {
  const next = Math.max(...a.lines) + 1;
  const under = a.v.units.find((u) => u.from === next);
  const u = under ?? a.v.units.filter((x) => x.from <= next && x.to >= next).at(-1);
  if (!u) return [];
  const out: number[] = [];
  for (let n = u.from; n <= u.to; n++) if (a.v.changed.has(n) && !a.lines.includes(n)) out.push(n);
  return out;
}

/** Values of one list changed one after another are one change of the list. */
function listed(a: Atom, p: Piece): void {
  const up = a.node && a.v.parents.get(a.node);
  if (up?.type !== "ArrayExpression") return;
  for (const h of a.hunks) p.with.add(`list:${a.v.path}:${h}`);
}

/** The words that went and the words that came: the same exchange elsewhere is the same edit. */
function exchanged(path: string, olds: readonly Atom[], news: readonly Atom[], p: Piece): void {
  const tokens = (xs: readonly Atom[]) =>
    xs
      .map(textOf)
      .join("\n")
      .match(/[\p{L}\p{N}_$-]+|\S/gu) ?? [];
  const left = (a: string[], b: string[]) => {
    const n = new Map<string, number>();
    for (const t of b) n.set(t, (n.get(t) ?? 0) + 1);
    return a.filter((t) => {
      const k = n.get(t) ?? 0;
      if (k) n.set(t, k - 1);
      return !k;
    });
  };
  const [was, now] = [tokens(olds), tokens(news)];
  const [out, came] = [left(was, now), left(now, was)];
  const telling = (ts: string[]) => ts.some((t) => /\p{L}{2}/u.test(t) && !KEYWORDS.has(t));
  // Both ways alike: «Items» → «Total» here and «Total» → «Items» there is one swap.
  // `defaultChecked` went from one line and came to another.
  const [only] = out.length && !came.length ? [out] : came.length && !out.length ? [came] : [];
  if (only && telling(only))
    (out.length ? p.gives : p.takes).add(
      `lost:${path}:${[...(news[0] as Atom).hunks][0]}:${only.join(" ")}`,
    );
  if (!out.length && !came.length) {
    const a = news[0] as Atom;
    const table = a.node && [a.node, ...ancestors(a.v, a.node)].find((n) => label(n) === "<table>");
    if (table) p.with.add(`order:${path}:${nameKey(a.v, table)}:${label(table)}`);
  }
  const number = (ts: string[]) => ts.some((t) => /^\d{3,}$/.test(t));
  if ((telling(out) && telling(came)) || (number(out) && number(came)))
    p.with.add(`swap:${[out.join(" "), came.join(" ")].sort().join("␟")}`);
  for (const [side, words, atoms] of [
    ["+", came, news],
    ["-", out, olds],
  ] as const) {
    const a = atoms[0] as Atom;
    const fn = a.node && functionAround(a.v, a.node);
    if (!fn) continue;
    for (const w of new Set(words))
      if (/^[\p{L}_$][\p{L}\p{N}_$]{2,}$/u.test(w) && !KEYWORDS.has(w) && isRead(a, w))
        p.with.add(`word:${path}:${side}:${nameKey(a.v, fn)}:${w}`);
  }
}

/** The word is a name in code there, not a word of a text. */
const isRead = (a: Atom, word: string): boolean => {
  const has = (n: Node): boolean =>
    (n.type === "Identifier" && n.name === word && a.lines.includes(a.v.lineOf(n.start))) ||
    childrenOf(n).some(([, c]) => has(c));
  return !!a.node && !isPage(a) && has(a.node);
};

/** A function by the names of those around it: the same in both versions. */
function nameKey(v: Version, fn: Node): string {
  const declarations = new Map(v.names.bindings.map((b) => [b.at, b]));
  for (const x of [fn, ...ancestors(v, fn)]) {
    if (!FUNCTION.has(x.type)) continue;
    const b = bindingOfFunction(v, x, declarations);
    if (b) return b.key;
  }
  return `${v.side}${fn.start}`;
}

/** Imports in another order run the same. */
function importOrder(
  olds: readonly Atom[],
  news: readonly Atom[],
  piece: (a: Atom) => Piece,
): void {
  const text = (a: Atom) => textOf(a).replace(/\s+/g, "");
  for (const o of olds) {
    // One with no names is there for what it does, and its turn matters: the later stylesheet wins.
    if (o.node?.type !== "ImportDeclaration" || piece(o).now.size) continue;
    if (!(o.node.specifiers as Node[]).length) continue;
    const n = news.find(
      (x) => x.node?.type === "ImportDeclaration" && !piece(x).was.size && text(x) === text(o),
    );
    if (n) piece(o).tier = piece(n).tier = "basket";
  }
}

/** What went here and stands there is one move. */
function moves(olds: readonly Atom[], news: readonly Atom[], piece: (a: Atom) => Piece): void {
  const flat = (v: Version, n: Node) => v.text.slice(n.start, n.end).replace(/\s+/g, "");
  const telling = (s: string) => s.length >= 12;
  for (const a of olds) {
    // What became something else in its place went nowhere.
    if (!a.whole || !a.node || piece(a).now.size) continue;
    const text = flat(a.v, a.node);
    if (telling(text)) piece(a).gives.add(`mv:${text}`);
  }
  for (const a of news) {
    if (!a.whole || !a.node) continue;
    const n = a.node;
    for (const u of a.v.units)
      if (u.node.start >= n.start && u.node.end <= n.end) {
        const text = flat(a.v, u.node);
        if (telling(text)) piece(a).takes.add(`mv:${text}`);
      }
  }
}

/** A cell of a table came or went: the cells of its column in the other rows did with it. */
function columns(atoms: readonly Atom[], piece: (a: Atom) => Piece): void {
  /** It came or went, and became nothing else. */
  const alone = (a: Atom) => !piece(a).now.size || !piece(a).was.size;
  for (const a of atoms) {
    if (!a.node) continue;
    const cell = [a.node, ...ancestors(a.v, a.node)].find((n) => /^<t[dh]>$/i.test(label(n)));
    const row = cell && a.v.parents.get(cell);
    if (!cell || !row || label(row) !== "<tr>") continue;
    const table = [...ancestors(a.v, row)].find((n) => label(n) === "<table>");
    const index = (row.children as Node[]).filter((c) => c.type === "JSXElement").indexOf(cell);
    const name = `${a.v.side}col:${a.v.path}:${table?.start ?? 0}:${index}`;
    if (a.whole && a.node === cell && alone(a)) piece(a).gives.add(name);
    piece(a).takes.add(name);
  }
}
