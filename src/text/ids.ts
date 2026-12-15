// What looks generated, and what is an id — the one classifier of the product (the rule «is this an id nobody
// named» was once written three times). A generated id is not the identity of a thing: the two versions of a page
// generate different ones, so it is masked, templated away or not trusted. The questions differ by
// the string they are asked of, and their answers differ on purpose (ids.test.ts: «where the three
// answer differently» and «an id in a path, form by form»):
//   - a path segment alone (`isGeneratedSegment`): the whole segment takes one shape;
//   - a path (`templateSegments`): a generated segment, or a slug right after a collection — the
//     one rule of the template, what the pairing of two versions'
//     requests (http-shape/pairing.ts) groups by before it compares;
//   - two versions' segments that differ at one place (`isPerVersionId`): one id generated per
//     version — what pairing merges when no template of the other version is the same;
//   - a path named for a person (`templateOf`: the backend's API items, the data analysis's requests): the ids of
//     the page's own address too, so one request has one name whichever page asked it — pairing has
//     no page;
//   - the value of an answer or of props: a segment's shapes, but not a plain number (a
//     phone, a count is a value);
//   - a text of the page — a caption, a link's address, a testid (`idsIn`): the runs in it
//     that take a value's shape whole, a uuid inside a slug too;
//   - the `id` attribute of an element: frameworks generate ids of their own kind (React's useId,
//     Radix) and a counter in a name is already too unstable to anchor an element on.
// The shapes and the numbers are in rules.ts. No imports outside src/text: a leaf.
import {
  COLLECTION,
  GENERATED_ELEMENT_ID,
  ID_MIN,
  ID_PARTS,
  ID_SHAPES,
  PAGE_ID_MIN_LENGTH,
  PER_VERSION_ID,
  SHORT_SHA,
  SLUG_SIGN,
  USE_ID,
} from "./rules.js";

/** A numeric id, a uuid, a cuid-like or a long hex id: generated, not named by a person. */
export const isGeneratedSegment = (s: string): boolean => ID_SHAPES.some((re) => re.test(s));

/** Two versions' differing segments at one place: one id each version generated (both carry a digit). */
export const isPerVersionId = (x: string, y: string): boolean =>
  PER_VERSION_ID.test(x) && PER_VERSION_ID.test(y);

/**
 * A path's segments with its ids as «:id» — the one rule of an id in a path, whoever asks: a generated segment (its shape alone), or a slug (a
 * digit or a dash) right after a collection («/projects/proj-website»). Pairing groups two
 * versions' requests by it; `templateOf` adds the ids of the page's own address on top.
 */
export function templateSegments(path: string): string[] {
  const segs = path.split("/");
  return segs.map((x, k) =>
    isGeneratedSegment(x) || (SLUG_SIGN.test(x) && COLLECTION.test(segs[k - 1] ?? "")) ? ":id" : x,
  );
}

/**
 * Segments of the page's address that are ids there (they carry a digit or a dash, or are long):
 * the backend's paths name the same thing (`/projects/proj-website` → `/api/projects/:id`).
 */
function pageIds(page: string): Set<string> {
  return new Set(
    (page.split("?")[0] ?? "")
      .split("/")
      .filter((x) => SLUG_SIGN.test(x) || x.length >= PAGE_ID_MIN_LENGTH),
  );
}

/**
 * The name of a request's path seen from the page that asked it: the path's template
 * (`templateSegments`) with the segments of the page's address that are ids there too — so the
 * same request has one template whichever page made it.
 */
export function templateOf(path: string, page: string): string {
  const ids = pageIds(page);
  return templateSegments(path)
    .map((x) => (ids.has(x) ? ":id" : x))
    .join("/");
}

/**
 * A string in a value that names nothing a person wrote: a uuid, a cuid, a long hex id. No length
 * of its own: every shape but a number is 16 characters or longer (the sweep in ids.test.ts), and
 * a number in a value is a value.
 */
export const isGeneratedValue = (s: string): boolean => !/^\d+$/.test(s) && isGeneratedSegment(s);

/** Where an id can stand in a text: letters and digits, single dashes inside. */
const RUN = /[0-9A-Za-z]+(?:-[0-9A-Za-z]+)*/g;
const LONG_RUN = new RegExp(`[0-9A-Za-z-]{${ID_MIN}}`);

/**
 * The generated ids standing in a text — a caption, a link's address, a testid: in each run
 * of letters and digits, the longest dash-separated parts that take a value's shape whole
 * (`isGeneratedValue`), left to right. So a uuid inside a slug is found («ann-lee-3f2a…»), a slug a
 * person wrote is not, and a number — a value — is not. `at` — where the id starts in the text.
 */
export function idsIn(text: string): Array<{ id: string; at: number }> {
  const out = longIdsIn(text);
  // React's useId inside a value (`base-ui-_r_4_-viewport`, a `data-id`): the underscores split it from
  // the runs above, so it is looked for on its own.
  if (text.includes("_r_"))
    for (const m of text.matchAll(new RegExp(USE_ID, "gi"))) out.push({ id: m[0], at: m.index });
  // A git sha shown short (a footer's build, a session's cut id): shorter than any run above, a shape of its own.
  if (text.length >= 7)
    for (const m of text.matchAll(SHORT_SHA)) out.push({ id: m[0], at: m.index });
  return out.length > 1 ? out.sort((x, y) => x.at - y.at) : out;
}

/** React's useId alone: a render's number, never the identity of a thing — masked even where both versions show it. */
export const isUseId = (id: string): boolean => new RegExp(`^${USE_ID.source}$`, "i").test(id);

function longIdsIn(text: string): Array<{ id: string; at: number }> {
  const out: Array<{ id: string; at: number }> = [];
  if (!LONG_RUN.test(text)) return out;
  for (const m of text.matchAll(RUN)) {
    if (m[0].length < ID_MIN) continue;
    const parts = m[0].split("-");
    let at = m.index;
    for (let i = 0; i < parts.length; ) {
      let end = Math.min(parts.length, i + ID_PARTS);
      for (; end > i; end--) {
        const id = parts.slice(i, end).join("-");
        if (isGeneratedValue(id)) {
          out.push({ id, at });
          break;
        }
      }
      const next = end > i ? end : i + 1;
      at += parts.slice(i, next).join("-").length + 1;
      i = next;
    }
  }
  return out;
}

/** Ids frameworks generate per render or per instance — useless as the identity of an element. */
export const isGeneratedElementId = (id: string): boolean =>
  GENERATED_ELEMENT_ID.some((re) => re.test(id));

/**
 * Two versions' values at one place read as made up anew by each: a token of letters and digits, or a code in capitals,
 * of one length («7f0dxqh9aw» and «hnxd244121», «LHRH» and «GUHQ»). A guess, only ever said to a person: never masks.
 */
export function looksRandom(a: string, b: string): boolean {
  const [x, y] = [a, b].map((s) => s.replace(/^"(.*)"$/, "$1"));
  if (x === undefined || y === undefined || x === y || x.length !== y.length) return false;
  const token = (s: string) => /^[0-9A-Za-z_-]{6,}$/.test(s) && /[A-Za-z]/.test(s);
  const code = (s: string) => /^[A-Z0-9]{4,}$/.test(s) && /[A-Z]/.test(s);
  if (code(x) && code(y)) return true;
  return token(x) && token(y) && /\d/.test(x) && /\d/.test(y);
}
