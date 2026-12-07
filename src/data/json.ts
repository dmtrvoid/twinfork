// Two JSON values walked side by side: which items of two lists are one item. The differing
// leaves (./values.ts) and the noise by experience (src/backend/noise.ts) both match lists this way
// — by `id` when every item of both has its own, else by position when equally long — so a value
// base answered differently is the same place as a value the branch answers differently.
// A leaf: masking's id mark only.
import { ID_MARK } from "./normalize.js";
import type { Json } from "./types.js";

export const isObject = (v: Json): v is { [key: string]: Json } =>
  v !== null && typeof v === "object" && !Array.isArray(v);
export const isScalar = (v: Json): boolean => v === null || typeof v !== "object";

/** An item's own id: its `id` field, a string or a number. */
export const idOf = (v: Json): string | null =>
  isObject(v) && (typeof v.id === "string" || typeof v.id === "number") ? String(v.id) : null;

/** Ids that name every item once: masked or repeated ids cannot match items. */
function keyedBy(list: Json[]): string[] | null {
  const ids = list.map(idOf);
  if (!ids.length || ids.some((i) => i === null || i === ID_MARK)) return null;
  return new Set(ids).size === ids.length ? (ids as string[]) : null;
}

/** One item both lists have: `n` — its position in the first; `id` — when matched by it. */
export interface ItemPair {
  a: Json;
  b: Json;
  n: number;
  id?: string;
}

/**
 * The items of two lists that are one item: by `id` (items only one list has are rows, not a pair),
 * else by position when the lists are equally long; else none.
 */
export function pairItems(x: Json[], y: Json[]): ItemPair[] {
  const [ix, iy] = [keyedBy(x), keyedBy(y)];
  if (ix && iy) {
    const byId = new Map(y.map((v, n) => [iy[n] as string, v]));
    return x.flatMap((a, n) => {
      const id = ix[n] as string;
      const b = byId.get(id);
      return b === undefined ? [] : [{ a, b, n, id }];
    });
  }
  return x.length === y.length ? x.map((a, n) => ({ a, b: y[n] as Json, n })) : [];
}

/**
 * The place of a leaf's path (./values.ts: «[id=proj-website].spentCents», «lines[1].netCents») in
 * the notation of noise (src/http-shape/noise.ts: «[].spentCents», «lines[].netCents»).
 */
export const placeOf = (path: string): string => path.replace(/\[(?:id=[^\]]*|\d+)\]/g, "[]");
