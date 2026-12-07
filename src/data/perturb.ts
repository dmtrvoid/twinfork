// The values of a data file
// the branch changed are moved, its shape kept, so that a second, hidden load of the branch shows which elements read them
// (an element that moves with the file depends on it). A pure leaf: the proxy of the branch's probe port answers with it
// (src/proxy/data-swap.ts); a probe proved the two moves below on a real project.

import type { Json } from "./types.js";

/**
 * How the values move. The shape stays (the same keys, the same types, arrays as long): an app that reads the file does not
 * fall over, it shows other values.
 * - `same` — nothing moves: the negative control (an element that differs under it is noise, not the file);
 * - `rotate` — among siblings of one type the values go round by one; numbers grow (×1.37);
 * - `shrink` — among siblings of one type the values go round the other way; numbers halve, a lone text gets a mark, a lone
 *   flag flips, arrays turn around;
 * - `key` — `rotate` and `shrink` of one top-level key only, the rest as it is: which part of the file an element reads.
 */
export type SwapVariant =
  | { kind: "same" }
  | { kind: "rotate" }
  | { kind: "shrink" }
  | { kind: "key"; key: string; move: "rotate" | "shrink" };

/** The mark a lone text gets under `shrink`: seen at once on a screen, and in no app's own data. */
export const SWAP_MARK = " ⁂";

type Kind = "null" | "boolean" | "number" | "string" | "array" | "object";

const kindOf = (v: Json): Kind =>
  v === null
    ? "null"
    : Array.isArray(v)
      ? "array"
      : (typeof v as "boolean" | "number" | "string" | "object");

/** A number moved: never the same as it was (a 0 becomes 1), an integer stays one (it may be an index or a count). */
function moveNumber(n: number, grow: boolean): number {
  const factor = grow ? 1.37 : 0.5;
  const raw = n * factor;
  let out = Number.isInteger(n) ? Math.round(raw) : Math.round(raw * 100) / 100;
  if (out === n) out = n + 1;
  return out;
}

/** Only scalars go round: an object or an array has a shape of its own, which another sibling's may not match. */
const ROUNDS = new Set<Kind>(["string", "number", "boolean"]);

/** The scalar values of `entries` go round by one within each group of one kind, forward or back. */
function roundSiblings<K>(entries: Array<[K, Json]>, forward: boolean): Array<[K, Json]> {
  const groups = new Map<Kind, number[]>();
  entries.forEach(([, v], i) => {
    const k = kindOf(v);
    if (ROUNDS.has(k)) groups.set(k, [...(groups.get(k) ?? []), i]);
  });
  const out = entries.map(([k, v]) => [k, v] as [K, Json]);
  for (const idx of groups.values()) {
    if (idx.length < 2) continue;
    idx.forEach((at, j) => {
      const from = idx[(j + (forward ? 1 : idx.length - 1)) % idx.length] as number;
      (out[at] as [K, Json])[1] = (entries[from] as [K, Json])[1];
    });
  }
  return out;
}

/** True when a scalar sibling of `at` has the same kind: then the value goes round, it is not moved alone. */
function hasTwin(values: Json[], at: number): boolean {
  const k = kindOf(values[at] as Json);
  return ROUNDS.has(k) && values.some((v, i) => i !== at && kindOf(v) === k);
}

function move(v: Json, grow: boolean, lone: boolean): Json {
  if (typeof v === "number") return moveNumber(v, grow);
  if (typeof v === "string") return lone && !grow ? `${v}${SWAP_MARK}` : v;
  if (typeof v === "boolean") return lone && !grow ? !v : v;
  if (v === null) return v;
  if (Array.isArray(v)) {
    const inner = v.map((x, i) => move(x, grow, !hasTwin(v, i)));
    // Reordered only when every element is a scalar of one kind: elements of objects keep their places (and shapes).
    const k = inner.length > 1 ? kindOf(inner[0] as Json) : null;
    if (!k || !ROUNDS.has(k) || inner.some((x) => kindOf(x) !== k)) return inner;
    return grow
      ? roundSiblings(
          inner.map((x, i) => [i, x] as [number, Json]),
          true,
        ).map(([, x]) => x)
      : [...inner].reverse();
  }
  const keys = Object.keys(v);
  const values = keys.map((k) => v[k] as Json);
  const inner = keys.map(
    (k, i) => [k, move(values[i] as Json, grow, !hasTwin(values, i))] as [string, Json],
  );
  return Object.fromEntries(roundSiblings(inner, grow));
}

/** The file's value with its values moved by `variant`; the shape is the file's own. */
export function perturb(value: Json, variant: SwapVariant): Json {
  switch (variant.kind) {
    case "same":
      return value;
    case "rotate":
      return move(value, true, false);
    case "shrink":
      return move(value, false, false);
    case "key": {
      if (
        value === null ||
        typeof value !== "object" ||
        Array.isArray(value) ||
        !(variant.key in value)
      )
        return value;
      const grow = variant.move === "rotate";
      // The key alone: its own value moves inside (it has no siblings to go round with here).
      return { ...value, [variant.key]: move(value[variant.key] as Json, grow, true) };
    }
  }
}

/** A name a module may export: what Vite's JSON plugin makes a named export of (the rest is in `default` only). */
const EXPORTABLE = /^[A-Za-z_$][\w$]*$/;
const RESERVED = new Set(
  "break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with yield let static implements interface package private protected public await".split(
    " ",
  ),
);

/**
 * The value as a dev server's module of a JSON file (Vite: `import cfg from "./x.json"` asks `/x.json?import`): each top-level
 * key a name may carry is a named export, the whole value the default one — what the app's code imports keeps working.
 */
export function jsonModule(value: Json): string {
  const lines: string[] = [];
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    for (const [k, v] of Object.entries(value))
      if (EXPORTABLE.test(k) && !RESERVED.has(k))
        lines.push(`export const ${k} = ${JSON.stringify(v)};`);
  }
  lines.push(`export default ${JSON.stringify(value)};`);
  return `${lines.join("\n")}\n`;
}

/** A variant as the portal sends it (`{variant}` of the keeper's `probe-swap`); null — not one. */
export function parseVariant(body: unknown): SwapVariant | null {
  const v = (body as { variant?: unknown } | null)?.variant as Record<string, unknown> | undefined;
  if (!v || typeof v !== "object") return null;
  if (v.kind === "same" || v.kind === "rotate" || v.kind === "shrink") return { kind: v.kind };
  if (v.kind === "key" && typeof v.key === "string" && (v.move === "rotate" || v.move === "shrink"))
    return { kind: "key", key: v.key, move: v.move };
  return null;
}

/** At most this many top-level keys are told apart: a file of many keys says «the file» for the rest. */
const KEYS_TOLD = 8;

/** The top-level keys of a data file's value worth telling apart: an object's own, at most `KEYS_TOLD`. */
export function topKeys(value: unknown): string[] {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return [];
  const keys = Object.keys(value);
  return keys.length > KEYS_TOLD ? [] : keys;
}
