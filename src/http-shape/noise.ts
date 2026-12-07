// Noise of an answer by experience: base asked the same request twice, and what
// differs between its two answers is that request's noise, left out of the comparison with the
// branch. Here — the shape's part: where two shapes of one request differ, and a shape with those
// places dropped. A place is a path of field names, «[]» for an array's items: «stats.lastError»,
// «items[].tags», "" — the whole answer. The values' part (counters, random numbers) is
// src/backend/noise.ts, in the same notation.
import { type Node, parse, print, same } from "./shape.js";

/** The path of field `key` under `path`. */
export const fieldPath = (path: string, key: string) => (path ? `${path}.${key}` : key);
/** The path of an array's items under `path`. */
export const itemsPath = (path: string) => `${path}[]`;

/**
 * Where two shapes of one request differ: a type that changed (null ↔ string), a field that came or
 * went, items of another form. An empty array differs from no array (shapesDiffer's rule).
 */
export function shapeNoise(a: string, b: string): string[] {
  const out: string[] = [];
  const walk = (x: Node, y: Node, path: string) => {
    if (x.k === "obj" && y.k === "obj") {
      for (const key of new Set([...x.fields.keys(), ...y.fields.keys()])) {
        const [v, w] = [x.fields.get(key), y.fields.get(key)];
        if (v && w) walk(v, w, fieldPath(path, key));
        else out.push(fieldPath(path, key));
      }
    } else if (x.k === "arr" && y.k === "arr") {
      const [v, w] = [x.items[0], y.items[0]];
      if (x.items.length === 1 && y.items.length === 1 && v && w) walk(v, w, itemsPath(path));
      else if (!same(x, y)) out.push(itemsPath(path));
    } else if (!same(x, y)) out.push(path);
  };
  walk(parse(a), parse(b), "");
  return out;
}

/** `shape` without the places of `noise`: a field is dropped, an array's items emptied, the whole answer «any». */
export function withoutNoise(shape: string, noise: ReadonlySet<string>): string {
  if (!noise.size) return shape;
  if (noise.has("")) return "any";
  const prune = (n: Node, path: string): Node => {
    if (n.k === "obj") {
      const fields = new Map<string, Node>();
      for (const [key, v] of n.fields) {
        const at = fieldPath(path, key);
        if (!noise.has(at)) fields.set(key, prune(v, at));
      }
      return { k: "obj", fields };
    }
    if (n.k === "arr") {
      const at = itemsPath(path);
      return { k: "arr", items: noise.has(at) ? [] : n.items.map((v) => prune(v, at)) };
    }
    return n;
  };
  return print(prune(parse(shape), ""));
}
