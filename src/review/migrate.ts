// A review of version 1 as version 2 — the one change of the stored format for packages
// 12 and 10. Version 1 kept one item per page an element's change showed
// on (`<page>␟<kind>␟<anchor>`); version 2 keeps one per change in the code, its pages inside. Version 1 does not know
// the code that drew an element (the screen learns it from React's facts), but it knows the branch's files the branch
// map credited the item to: the same element (its anchor), changed the same way (its kind), credited to the same
// files, on another page — the same change. Those join into the first one found (review/join.ts): its id stays, the
// others' ids lead to it (`joined`), and what the person accepted on every page is accepted over all of them. An item
// no page shows gets a path in `page`, not a group's name: an API item — the page its action was on (version 1's
// `where`), a schema change — none. Pure: the parse of a file calls it (schema.ts).
import type { Anchor } from "../compare/anchor.js";
import { anchorKey } from "../compare/anchor.js";
import { isBackendEntry, isElement } from "../compare/list.js";
import { joinInto } from "./join.js";
import { isEntry } from "./subject.js";
import { REVIEW_VERSION, type ReviewFile, type ReviewItem, type Subject } from "./types.js";

/** A version-1 review as its schema read it: the shape of version 2 but for the version and the off-page `page`. */
export type ReviewFileV1 = Omit<ReviewFile, "version"> & { version: 1 };

export function fromV1(old: ReviewFileV1): ReviewFile {
  let review: ReviewFile = {
    ...old,
    version: REVIEW_VERSION,
    items: old.items.map((i) => ({ ...i, subject: pageIsPath(i.subject) })),
  };
  const first = new Map<string, string>();
  for (const i of old.items) {
    const key = changeKey(i);
    if (key === null) continue;
    const into = first.get(key);
    if (into === undefined) first.set(key, i.id);
    else review = joinInto(review, i.id, into);
  }
  return review;
}

/** Version 1's off-page items: `page` named the group («API», «Database»); an API item's place was `where`. */
function pageIsPath(s: Subject): Subject {
  if (!isEntry(s)) return s;
  if (isBackendEntry(s)) {
    const { where, ...rest } = s as typeof s & { where?: string };
    return { ...rest, page: where ?? "" };
  }
  return s.kind === "schema" ? { ...s, page: "" } : s;
}

/**
 * What makes two version-1 items one change: an element's kind, its anchor in the version that has it (base first, as
 * the list's uid takes it) and the branch's files credited to it; null — not an element, or nothing to tell it by (no
 * anchor, no file: such an item stays as it is, and the screen joins it once it sees its code).
 */
function changeKey(i: ReviewItem): string | null {
  const s = i.subject;
  // A change in a dialog or after a click keeps its page, as the list keys it (compare/list.ts `asOpens`).
  if (!isEntry(s) || !isElement(s) || !i.files.length || s.state !== null || s.signature !== "")
    return null;
  const a: Anchor | undefined = s.anchor.base ?? s.anchor.branch;
  if (!a || !Object.keys(a).length) return null;
  return [s.kind, anchorKey(a), [...i.files].sort().join("␟")].join("␞");
}
