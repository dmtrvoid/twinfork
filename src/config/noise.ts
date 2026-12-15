// The fields a person marked «Always differs — don't compare»: one file for the project, `.twinfork/noise.json` — every
// review of the project leaves them out of the data comparison. The only thing Twinfork writes into
// the reviewed repository besides the rest of `.twinfork/` (rule 1). A missing or broken file is no
// marks: a broken one is not overwritten silently — marking again rewrites it whole.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { NoisyField } from "../data/types.js";
import { writeAtomic } from "../fs-atomic.js";
import { NOISE } from "../text/data-words.js";

/** `.twinfork/noise.json` of the project, as the list «Noisy fields» says where marks are saved. */
export const noisePath = (mainRoot: string) => join(mainRoot, NOISE.file);

/** Marks kept at most: a bound, not an expectation. */
const MAX_MARKS = 500;

const isField = (x: unknown): x is NoisyField =>
  typeof x === "object" &&
  x !== null &&
  typeof (x as NoisyField).request === "string" &&
  typeof (x as NoisyField).field === "string";

const same = (a: NoisyField, b: NoisyField) => a.request === b.request && a.field === b.field;

/** The project's marked fields; none when the file is missing or not what it should be. */
export function readMarks(mainRoot: string): NoisyField[] {
  const path = noisePath(mainRoot);
  if (!existsSync(path)) return [];
  try {
    const raw = JSON.parse(readFileSync(path, "utf8")) as { fields?: unknown };
    return Array.isArray(raw.fields)
      ? raw.fields.filter(isField).map(({ request, field, compare }) => ({
          request,
          field,
          ...(compare === true ? { compare: true as const } : {}),
        }))
      : [];
  } catch {
    return [];
  }
}

/**
 * Marks `field` (`on`) or takes the mark off; the project's marks after it. A field has one mark: «always differs», or
 * «Compare it» (`compare`) for a value the server makes anew — setting one takes the other off.
 */
export function setMark(mainRoot: string, field: NoisyField, on: boolean): NoisyField[] {
  const had = readMarks(mainRoot).filter((m) => !same(m, field));
  const mark: NoisyField = {
    request: field.request,
    field: field.field,
    ...(field.compare ? { compare: true as const } : {}),
  };
  const fields = (on ? [...had, mark] : had).slice(-MAX_MARKS);
  mkdirSync(dirname(noisePath(mainRoot)), { recursive: true });
  writeAtomic(noisePath(mainRoot), `${JSON.stringify({ fields }, null, 2)}\n`);
  return fields;
}
