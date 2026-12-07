// Noise of an answer's value: the
// places where two answers of base to one request differ — a counter, an uptime, a random number
// the masking rules do not know — and a value with such places left out. Learning them is the pair
// keeper's (src/backend/noise.ts, base asked once more); comparing two versions without them and
// saying «base answers differently each time» is the data (./requests.ts, ./analyze.ts). Places are
// written in the notation of src/http-shape/noise.ts: «visitors», «rows[].hits», "" — the whole answer.
// The marks of masking and cutting are never noise: a cut answer stays one (isCut).
import { fieldPath, itemsPath } from "../http-shape/noise.js";
import { isObject, isScalar, pairItems } from "./json.js";
import { ID_MARK, isCut, MORE, NOW_MARK, PROPS_CUT } from "./normalize.js";
import type { Json } from "./types.js";

/** A mark masking or cutting put in place of a value: not a value of its own. */
const isMark = (v: Json) =>
  v === ID_MARK || v === NOW_MARK || (typeof v === "string" && (v.startsWith(MORE) || isCut(v)));
const isMarkKey = (k: string) => k === MORE || k === PROPS_CUT;

/** What base answered at a place, first and asked again (two scalars); null — not two scalars. */
export type Seen = readonly [Json, Json] | null;

/**
 * Where two masked answers of one request differ, with what each said there: scalars, fields only
 * one has, a scalar against a container. Lists are matched as the data analysis matches them (./json.ts); items
 * only one list has are rows, not noise.
 */
export function valueNoise(a: Json, b: Json): Map<string, Seen> {
  const out = new Map<string, Seen>();
  const walk = (x: Json, y: Json, path: string) => {
    if (isScalar(x) && isScalar(y)) {
      if (x !== y && !isMark(x) && !isMark(y) && !out.has(path)) out.set(path, [x, y]);
    } else if (Array.isArray(x) && Array.isArray(y)) {
      for (const { a: v, b: w } of pairItems(x, y)) walk(v, w, itemsPath(path));
    } else if (isObject(x) && isObject(y)) {
      for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
        if (isMarkKey(k)) continue;
        if (k in x && k in y) walk(x[k] as Json, y[k] as Json, fieldPath(path, k));
        else out.set(fieldPath(path, k), null);
      }
    } else if (!isMark(x) && !isMark(y)) out.set(path, null);
  };
  walk(a, b, "");
  return out;
}

/** `value` without the places of `noise`: a field is dropped, an item or the whole answer is null. */
export function withoutValueNoise(value: Json, noise: ReadonlySet<string>): Json {
  if (!noise.size) return value;
  const prune = (v: Json, path: string): Json => {
    if (noise.has(path) && !isMark(v)) return null;
    if (Array.isArray(v)) return v.map((x) => prune(x, itemsPath(path)));
    if (!isObject(v)) return v;
    const out: { [key: string]: Json } = {};
    for (const [k, x] of Object.entries(v)) {
      const at = fieldPath(path, k);
      if (isMarkKey(k)) out[k] = x;
      else if (!noise.has(at) || isMark(x)) out[k] = prune(x, at);
    }
    return out;
  };
  return prune(value, "");
}
