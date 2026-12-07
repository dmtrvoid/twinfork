// What is in the lens, as one value. The list holds it (`EntryList.lens`: it keeps the
// element's uid through joins, a data root and the page), the session reads everything about the lens from it — what the
// crops show live, what the agents centre, whose marks are kept — and the screen gets it as it is (`SessionState.lensSubject`).
//   - `item` — an element's lens: its element, live in both versions;
//   - `group` — a group's lens, shown by `shape`, fixed when it opened: the member
//     `big` large — the exemplar, or the member the person went into (live; null — it left the page, the strip stays) — or
//     frames (no live version).
// Pure, a leaf: the list (`list.ts`) and the group's lens (`group-lens.ts`) both read it.

/** How a group's lens shows it (`group-lens.ts` `groupLensShape`): a member large (the exemplar first), or frames (C). */
export type GroupLensShape = "exemplar" | "frames";

/** What can be put into the lens: an element by its uid, a group by its key (the session decides how it shows it). */
export type LensOpen = { kind: "item"; uid: string } | { kind: "group"; key: string };

export type LensSubject =
  | { kind: "item"; uid: string }
  | { kind: "group"; key: string; shape: GroupLensShape; big: string | null };

/** The element the crops show live, with its own rows and numbers: an element's, a group's member shown large; null — none. */
export const liveElement = (s: LensSubject | null): string | null =>
  s === null ? null : s.kind === "item" ? s.uid : s.big;

/**
 * The lens shows the versions live — the agents measure what it holds and the page is not scrolled along: an element, a group's
 * member shown large (while it is there); a group's frames are drawn from the snapshots, no version in them.
 */
export function showsLive(s: LensSubject | null): boolean {
  if (s === null) return false;
  return s.kind === "item" || s.big !== null;
}

/**
 * One word for what is in the lens — `item:<uid>`, `group:<key>`: what the automatic lens compares with what the person
 * chose. A group's member picked large is still the group.
 */
export const subjectKey = (s: LensOpen | LensSubject | null): string | null =>
  s === null ? null : s.kind === "item" ? `item:${s.uid}` : `group:${s.key}`;

/** The lens with its element (an item's uid, a group's `big`) mapped through `f` — a join, a root, the page; null closes an item's. */
export function mapElement(
  s: LensSubject | null,
  f: (uid: string) => string | null,
): LensSubject | null {
  if (s === null) return null;
  if (s.kind === "item") {
    const uid = f(s.uid);
    return uid === null ? null : uid === s.uid ? s : { kind: "item", uid };
  }
  if (s.big === null) return s;
  const big = f(s.big);
  return big === s.big ? s : { ...s, big };
}

/** The same subject (the session tells the screen of the lens only when it changed). */
export const sameSubject = (a: LensSubject | null, b: LensSubject | null): boolean =>
  a === b ||
  (a !== null &&
    b !== null &&
    (a.kind === "item"
      ? b.kind === "item" && a.uid === b.uid
      : b.kind === "group" && a.key === b.key && a.shape === b.shape && a.big === b.big));
