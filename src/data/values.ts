// Value differences between two versions of one value (a response, a component's props): the
// scalar leaves that differ at the same place. Structure is not compared here — a field that
// appears or goes, an array that became an object, a list of another length belong to the shape
// diff of the backend comparison — so two values with different structure give only the leaves they share.
// Lists are matched as ./json.ts matches them: by `id`, else by position when equally long.
import { sameMoments } from "../text/moments.js";
import { MOMENT_SLACK_MS } from "../text/rules.js";
import { idOf, isObject, isScalar, pairItems } from "./json.js";
import { ID_MARK, MORE, NOW_MARK, PROPS_CUT } from "./normalize.js";
import type { Json } from "./types.js";

/** One differing scalar. */
export interface Leaf {
  /** Where: «[id=proj-website].spentCents», «lines[1].netCents». */
  path: string;
  /** The keys of the path without list positions: «spentCents», «lines.netCents». */
  field: string;
  /** What the nearest listed object calls itself: its name, title or label, else its id. */
  entity?: string;
  /** The currency the nearest object with one names: its `currency`, an ISO code («EUR»). */
  currency?: string;
  base: Json;
  branch: Json;
}

/** A mark masking or cutting put in place of a value (normalize.ts): not a value of its own. */
const isPlaceholder = (v: Json): boolean =>
  v === ID_MARK || v === NOW_MARK || (typeof v === "string" && v.startsWith(MORE));

function nameOf(v: Json): string | undefined {
  if (!isObject(v)) return undefined;
  for (const k of ["name", "title", "label"]) {
    const x = v[k];
    if (typeof x === "string" && x) return x;
  }
  return idOf(v) ?? undefined;
}

/** What each row of a list calls itself (`nameOf`), in order; [] — not a list. */
export const rowNames = (v: Json): string[] =>
  Array.isArray(v) ? v.map((x, i) => nameOf(x) ?? `#${i + 1}`) : [];

/** An object's own `currency` when it is an ISO code: «USD», «EUR». */
function currencyOf(v: Json): string | undefined {
  const c = isObject(v) ? v.currency : undefined;
  return typeof c === "string" && /^[A-Z]{3}$/.test(c) ? c : undefined;
}

/** An epoch in ms: a value of the years 2001–2033 that is no amount of anything. */
const isEpochMs = (n: number) => Number.isInteger(n) && n >= 1e12 && n < 2e12;

/** Two values are one but for moments that almost coincide («now + 90 days» of two versions, a seed's clock). */
const differ = (x: Json, y: Json): boolean => {
  if (x === y) return false;
  if (typeof x === "string" && typeof y === "string") return !sameMoments(x, y);
  if (typeof x === "number" && typeof y === "number")
    return !(Math.abs(x - y) <= MOMENT_SLACK_MS && isEpochMs(x) && isEpochMs(y));
  return true;
};

/** The scalar leaves where `a` and `b` differ; shared structure only. */
export function leafPairs(a: Json, b: Json): Leaf[] {
  return scalarPairs(a, b, differ);
}

/**
 * Every scalar pair at `field` — the same and the differing — one per row of the
 * answer, named by its row («Website»): what each row of the answer held in both versions, the rows that did not change
 * too. Shared structure only, as `leafPairs`.
 */
export function fieldPairs(a: Json, b: Json, field: string): Leaf[] {
  return scalarPairs(a, b, () => true).filter((l) => l.field === field);
}

function scalarPairs(a: Json, b: Json, keep: (x: Json, y: Json) => boolean): Leaf[] {
  const out: Leaf[] = [];
  const walk = (
    x: Json,
    y: Json,
    path: string,
    field: string,
    entity?: string,
    currency?: string,
  ) => {
    if (isScalar(x) && isScalar(y)) {
      if (keep(x, y) && !isPlaceholder(x) && !isPlaceholder(y)) {
        out.push({
          path,
          field,
          ...(entity ? { entity } : {}),
          ...(currency ? { currency } : {}),
          base: x,
          branch: y,
        });
      }
      return;
    }
    if (Array.isArray(x) && Array.isArray(y)) {
      for (const { a, b, n, id } of pairItems(x, y)) {
        const at = `${path}[${id === undefined ? n : `id=${id}`}]`;
        walk(a, b, at, field, nameOf(a) ?? entity, currency);
      }
      return;
    }
    if (isObject(x) && isObject(y)) {
      const own = currencyOf(x) ?? currency;
      for (const k of Object.keys(x)) {
        // «…»: the size of props too large to keep (agent/react.ts) — cut, not compared.
        if (!(k in y) || k === PROPS_CUT || k === MORE) continue;
        const p = path ? `${path}.${k}` : k;
        walk(x[k] as Json, y[k] as Json, p, field ? `${field}.${k}` : k, entity, own);
      }
    }
  };
  walk(a, b, "", "", nameOf(a));
  return out;
}

/**
 * Equal as values: the same JSON. A value nobody read (undefined: not JSON, too large, not kept)
 * equals nothing, itself included — two unread answers are not «the same answer».
 */
export const sameValue = (a: Json | undefined, b: Json | undefined): boolean =>
  a !== undefined && b !== undefined && JSON.stringify(a) === JSON.stringify(b);
