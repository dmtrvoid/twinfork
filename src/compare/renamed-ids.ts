// Ids a page builds from an element's words: Wagtail names a panel `panel-child-content-additional_metadata-section` after
// its heading «Additional Metadata», a docs site anchors a heading as `#extra-metadata`. A branch that renames the heading
// renames every such id and every reference to it (`aria-labelledby`, `aria-controls`, `for`, a link's `#…`). The ids are
// identity for the matching, so the block under the heading would be «removed» and «added» whole. The rename is the
// branch's change; ids that follow it are not. Found: a slug of words only base shows, held as one whole part of an id
// only base has, that becomes an id only the branch has when the slug of words only the branch shows takes its place.
import type { SnapNode, Snapshot } from "./protocol.js";

/** Attributes that name another element by its id. */
const ID_REFS = new Set([
  "for",
  "form",
  "list",
  "headers",
  "aria-labelledby",
  "aria-describedby",
  "aria-controls",
  "aria-owns",
  "aria-activedescendant",
  "aria-details",
  "aria-errormessage",
  "aria-flowto",
  "popovertarget",
  "commandfor",
]);
const SEPS = ["_", "-"] as const;
/** A slug shorter than this names nothing on its own (`a`, `id`). */
const SLUG_MIN = 3;
/** Words longer than this are a paragraph, not a name an id is built from. */
const WORDS_MAX = 60;
/** Past this many ids or words that only one side has, the page was not renamed — it is another page. */
const SCAN_MAX = 300;

function slug(words: string, sep: string): string {
  return words
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, sep)
    .replace(sep === "_" ? /^_+|_+$/g : /^-+|-+$/g, "");
}

/** Where `s` stands in `id` as one whole part, from `from` on: at its start or end, or between two separators; -1 — nowhere. */
function partAt(id: string, s: string, from = 0): number {
  for (let k = id.indexOf(s, from); k >= 0; k = id.indexOf(s, k + 1)) {
    const before = k === 0 || /[^a-z0-9]/i.test(id[k - 1] as string);
    const after = k + s.length === id.length || /[^a-z0-9]/i.test(id[k + s.length] as string);
    if (before && after) return k;
  }
  return -1;
}

/** `id` with every whole part `from` put as `to`, left to right (a `to` that holds `from` is not put again). */
function putPart(id: string, from: string, to: string): string {
  let out = id;
  for (let k = partAt(out, from); k >= 0; k = partAt(out, from, k + to.length)) {
    out = out.slice(0, k) + to + out.slice(k + from.length);
  }
  return out;
}

const wordsOn = (s: Snapshot): Set<string> => {
  const out = new Set<string>();
  for (const x of s.nodes) {
    for (const w of [x.text, x.label])
      if (w && w.length <= WORDS_MAX && /[a-z]/i.test(w)) out.add(w);
  }
  return out;
};

const idsOn = (s: Snapshot): Set<string> => new Set(s.nodes.flatMap((x) => (x.id ? [x.id] : [])));

const only = <T>(a: Set<T>, b: Set<T>): T[] => [...a].filter((x) => !b.has(x));

/** The renames (base slug → branch slug) that explain ids only base has by ids only the branch has. */
export function renamedSlugs(base: Snapshot, branch: Snapshot): Map<string, string> {
  const [ia, ib] = [idsOn(base), idsOn(branch)];
  const gone = only(ia, ib);
  const fresh = new Set(only(ib, ia));
  if (!gone.length || !fresh.size || gone.length > SCAN_MAX || fresh.size > SCAN_MAX)
    return new Map();
  const [wa, wb] = [wordsOn(base), wordsOn(branch)];
  const left = only(wa, wb);
  const came = only(wb, wa);
  if (!left.length || !came.length || left.length > SCAN_MAX || came.length > SCAN_MAX)
    return new Map();
  const votes = new Map<string, Map<string, number>>();
  for (const sep of SEPS) {
    const to = [...new Set(came.map((w) => slug(w, sep)))].filter((s) => s.length >= SLUG_MIN);
    for (const from of new Set(left.map((w) => slug(w, sep)))) {
      if (from.length < SLUG_MIN) continue;
      for (const id of gone) {
        if (partAt(id, from) < 0) continue;
        for (const s of to) {
          if (s === from || !fresh.has(putPart(id, from, s))) continue;
          const by = votes.get(from) ?? new Map<string, number>();
          by.set(s, (by.get(s) ?? 0) + 1);
          votes.set(from, by);
        }
      }
    }
  }
  const out = new Map<string, string>();
  for (const [from, by] of votes) {
    const best = [...by].sort((p, q) => q[1] - p[1])[0];
    if (best) out.set(from, best[0]);
  }
  return out;
}

/** Base's ids and references to them with each renamed slug put as the branch has it; the words stay as they are. */
export function followRenames(base: Snapshot, renames: Map<string, string>): Snapshot {
  if (!renames.size) return base;
  const rename = (v: string): string => {
    let out = v;
    for (const [from, to] of renames) out = putPart(out, from, to);
    return out;
  };
  const refs = (v: string) => v.split(/\s+/).map(rename).join(" ");
  const one = (x: SnapNode): SnapNode => {
    let attrs = x.attrs;
    for (const [k, v] of Object.entries(x.attrs)) {
      // A link's fragment names an element by its id: `#x`, or `/#x` as the snapshot writes it beside the page's path.
      const hash = k === "href" ? v.indexOf("#") : -1;
      const next = ID_REFS.has(k)
        ? refs(v)
        : hash >= 0
          ? `${v.slice(0, hash + 1)}${rename(v.slice(hash + 1))}`
          : v;
      if (next !== v) attrs = { ...attrs, [k]: next };
    }
    const id = x.id ? rename(x.id) : x.id;
    return id === x.id && attrs === x.attrs ? x : { ...x, id, attrs };
  };
  const nodes = base.nodes.map(one);
  return nodes.every((x, k) => x === base.nodes[k]) ? base : { ...base, nodes };
}
