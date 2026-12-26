// A reason's key: what it is made of, not its words or place in the list. Two tellings of the same pieces (the agent
// rewrote the names, the model ran again) are one reason to the person — an accepted one stays accepted; a reason whose
// code changed is a new one to decide. FNV-1a over the files and their changed lines, in a stable order. An empty line is no
// code: one more of them at the end of an accepted stretch would open it again. Two changes never share a key: of those
// whose code reads the same, or that are of no line at all, each is told by its name too (`toldApart`).
import type { Fragment, Named, Reason, ReasonPart } from "./types.js";

export function fnv(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/** What a key looks like: what a request that names a reason is checked by. */
export const REASON_KEY = /^[0-9a-z]{1,16}$/;

/** The changed lines of `f` that `x` answers for: its own stretch of the piece, and what was removed there. */
function linesOf(f: Fragment, x: Named): string[] {
  const own = x.lines;
  if (!own) return f.lines;
  let n = f.start;
  return f.lines.filter((l) => {
    if (!l.startsWith("+")) return true;
    const at = n++;
    return own.some(([from, to]) => at >= from && at <= to);
  });
}

type MadeOf = (reason: Pick<Reason, "fragments">, fragments: readonly Fragment[]) => string;

/** What a key is taken of: the code, and what tells it from another change of the same code. */
const told = (made: string, apart: string | undefined): string =>
  apart === undefined ? made : `${made}\n\u0001\n${apart}`;

export function reasonKey(
  reason: Pick<Reason, "fragments" | "apart">,
  fragments: readonly Fragment[],
): string {
  return fnv(told(madeOf(reason, fragments), reason.apart));
}

const isEmptyLine = (l: string): boolean => /^[+-]\s*$/.test(l);

/** The blocks a key is taken of (a file's lines, a piece's): in a stable order, none running into the next. */
const joined = (blocks: string[]): string => blocks.sort().join("\n\u0000\n");

/** By file, not by piece: an empty line that is changed or stays also joins two runs of lines into one piece, or parts them. */
const madeOf: MadeOf = (reason, fragments) => {
  const byId = new Map(fragments.map((f) => [f.id, f]));
  const named = reason.fragments
    .flatMap((x) => {
      const f = byId.get(x.id);
      return f ? [{ file: f.file, start: f.start, lines: linesOf(f, x) }] : [];
    })
    .sort((a, b) => a.start - b.start);
  const textOf = (keep: (l: string) => boolean) => {
    const files = new Map<string, string[]>();
    for (const { file, lines } of named) {
      const kept = lines.filter(keep);
      if (kept.length) files.set(file, [...(files.get(file) ?? []), ...kept]);
    }
    return joined([...files].map(([file, lines]) => `${file}\n${lines.join("\n")}`));
  };
  // Of pieces with no lines alone (a binary, a rename): what git says of them. Beside lines they are not read.
  const marks = () =>
    joined(
      reason.fragments.flatMap((x) => {
        const f = byId.get(x.id);
        return f && !f.lines.length ? [`${f.file}\n${f.mark ?? ""}`] : [];
      }),
    );
  // Of empty lines alone: they are all there is to tell it by.
  return textOf((l) => !isEmptyLine(l)) || textOf(() => true) || marks();
};

/** What a key was made of before 2026-12-24: by piece, the empty lines too (`keysBefore`). */
const madeBefore: MadeOf = (reason, fragments) => {
  const byId = new Map(fragments.map((f) => [f.id, f]));
  return joined(
    reason.fragments.flatMap((x) => {
      const f = byId.get(x.id);
      return f?.lines.length ? [`${f.file}\n${linesOf(f, x).join("\n")}`] : [];
    }),
  );
};

/**
 * The keys the same reason and its parts had before 2026-12-24: the words a person said by them are brought to the keys of now
 * (`followed`, review/changes.ts), so that nothing accepted is asked for again. One that another change may have had too is
 * nobody's — the key of now is given in its place. Goes once no open review can hold one.
 */
export const keysBefore = (
  reason: Reason,
  fragments: readonly Fragment[],
): { whole: string; parts: string[] } => {
  const now = keysOfParts(reason, fragments);
  const before = partsBy(madeBefore, reason, fragments);
  return {
    whole: reason.alike ? reasonKey(reason, fragments) : fnv(madeBefore(reason, fragments)),
    parts: (reason.parts ?? []).map((p, i) => (p.alike ? now[i] : before[i]) ?? ""),
  };
};

// --- changes whose code reads the same ---------------------------------------------------------------------------------

/**
 * The reasons as their keys are taken. A change, or a part, whose code reads as that of another change — or is of no line at
 * all — is told by its name too, and of two of one name by their order; the others keep the keys of their code alone. Set
 * once a telling is read: every reader of a key then takes the same one.
 */
export function toldApart(reasons: readonly Reason[], fragments: readonly Fragment[]): Reason[] {
  const things = reasons.flatMap((r, n) =>
    [
      { n, of: r as Reason | ReasonPart, name: r.name },
      ...(r.parts ?? []).map((p) => ({ n, of: p, name: `${r.name}\n${p.name}` })),
    ].map((t) => ({ ...t, now: madeOf(t.of, fragments), was: madeBefore(t.of, fragments) })),
  );
  const marks = new Map(
    things.map((t, i) => {
      const others = things.filter((o) => o.n !== t.n);
      const shared = !t.now || others.some((o) => o.now === t.now);
      const twins = things
        .slice(0, i)
        .filter((o) => o.n !== t.n && o.now === t.now && o.name === t.name).length;
      // A word kept by the older key could be another's.
      const alike = !t.was || others.some((o) => o.was === t.was || o.now === t.was);
      return [
        t.of,
        {
          ...(shared ? { apart: twins ? `${t.name}\n${twins}` : t.name } : {}),
          ...(alike ? { alike: true as const } : {}),
        },
      ];
    }),
  );
  return reasons.map((r) => ({
    ...r,
    ...marks.get(r),
    ...(r.parts ? { parts: r.parts.map((p) => ({ ...p, ...marks.get(p) })) } : {}),
  }));
}

// --- a reason with parts: accepted whole, or part by part --------------------------------------------------------------

/**
 * The key of each part. Two parts told by the very same lines are told apart by their names: accepting one says nothing of the
 * other.
 */
export const keysOfParts = (reason: Reason, fragments: readonly Fragment[]): string[] =>
  partsBy(madeOf, reason, fragments, (p) => p.apart);

function partsBy(
  of: MadeOf,
  reason: Reason,
  fragments: readonly Fragment[],
  apart: (part: ReasonPart) => string | undefined = () => undefined,
): string[] {
  const parts = reason.parts ?? [];
  const made = parts.map((p) => of(p, fragments));
  return parts.map((p, i) => {
    const twin = made.some((m, k) => k !== i && m === made[i]);
    return fnv(told(twin ? `${made[i]}\n\u0000\n${p.name}` : (made[i] ?? ""), apart(p)));
  });
}

/** The keys «Accept all» takes: the reason's and each part's, so a part whose code stays keeps its mark when another changes. */
export function allKeys(reason: Reason, fragments: readonly Fragment[]): string[] {
  return [reasonKey(reason, fragments), ...keysOfParts(reason, fragments)];
}

/**
 * The keys one part's «Accept» takes: its own, and the reason's once every part is in — the reason is decided when its
 * last part is, its own pieces (what no part owns) going with it.
 */
export function partKeys(
  reason: Reason,
  part: number,
  accepted: ReadonlySet<string>,
  fragments: readonly Fragment[],
): string[] {
  const keys = keysOfParts(reason, fragments);
  const key = keys[part];
  if (key === undefined) return [];
  const rest = keys.every((k, i) => i === part || accepted.has(k));
  return rest ? [key, reasonKey(reason, fragments)] : [key];
}
