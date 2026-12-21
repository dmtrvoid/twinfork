// The way the person goes through the branch's edits. The list puts first what the page on screen shows, so it is another
// list on every page: «the row below» alone would lead back to what was just passed, and some edits would never come. So the
// way is kept — what was chosen, in that order, and where in it the person stands — and the rows a page does not show go by
// it: what the page was opened for, what is still ahead, what was passed. Read as a page opens and kept until the next one:
// no row moves under the pointer. J is the first row below nobody has passed, K the edit the person came from. Pure: the session keeps it, the list
// is ordered by it (edit-rows.ts).

/** The edits chosen, in the order gone; `at` — the one in hand, -1 — none yet. */
export interface Walk {
  trail: readonly string[];
  at: number;
}

export const NOT_WALKED: Walk = { trail: [], at: -1 };

/** The way as the page on screen opened. */
export interface WalkOnPage {
  /** The edit in hand then: the page was opened for it, or it was kept in hand over the change of page. */
  came: string | null;
  /** Gone back from: the way forward again. */
  ahead: readonly string[];
  /** Passed, the latest last. */
  behind: readonly string[];
}

export const NOWHERE: WalkOnPage = { came: null, ahead: [], behind: [] };

/** A review just opened, or started over. */
export const NO_WALK = { way: NOT_WALKED, on: NOWHERE } as const;

/**
 * The edit `uid` is in hand now. A step back to the one gone before, or on to the one gone back from, is a step along the way;
 * any other choice goes on from here — a step back from the start of the way, in front of it. Which step it was is the
 * caller's to say (`back`): the row below may well be the one just passed. `open` — the edits still to decide: with each of
 * them on the way the round is over, and a new one starts.
 */
export function walkTo(walk: Walk, uid: string, open: readonly string[], back = false): Walk {
  const { trail, at } = walk;
  if (trail[at] === uid) return walk;
  const next = at + (back ? -1 : 1);
  if (trail[next] === uid) return { trail, at: next };
  if (open.every((u) => trail.includes(u))) return { trail: [uid], at: 0 };
  const rest = trail.filter((u) => u !== uid);
  const here = at < 0 ? -1 : rest.indexOf(trail[at] ?? "");
  const to = back && here <= 0 ? 0 : here + 1;
  return { trail: [...rest.slice(0, to), uid, ...rest.slice(to)], at: to };
}

/** The way as a page opens with `inHand` chosen (null — nothing is: what was in hand last is passed too). */
export function onPage({ trail, at }: Walk, inHand: string | null): WalkOnPage {
  const came = inHand !== null && trail[at] === inHand ? inHand : null;
  return {
    came,
    ahead: trail.slice(at + 1),
    behind: trail.slice(0, came === null ? at + 1 : at),
  };
}

/** Rows the page on screen shows: the one it was opened for first, so the row below comes to all the others. */
export const cameFirst = <R extends { uid: string }>(rows: readonly R[], on: WalkOnPage): R[] => [
  ...rows.filter((r) => r.uid === on.came),
  ...rows.filter((r) => r.uid !== on.came),
];

/** Rows the page on screen does not show, in the order the person goes: `rows` come by their numbers. */
export function inWalkOrder<R extends { uid: string }>(rows: readonly R[], on: WalkOnPage): R[] {
  const ahead = new Map(on.ahead.map((uid, k) => [uid, k - on.ahead.length] as const));
  const behind = new Map(on.behind.map((uid, k) => [uid, k + 1] as const));
  // Below 0 — still to go on to, 0 — not gone to yet, above — passed. `sort` keeps the order of the numbers among equals.
  const place = ({ uid }: R) =>
    uid === on.came ? Number.NEGATIVE_INFINITY : (ahead.get(uid) ?? behind.get(uid) ?? 0);
  return [...rows].sort((a, b) => (place(a) < place(b) ? -1 : place(a) > place(b) ? 1 : 0));
}

/**
 * The row J / K go to; -1 — there are none. `rows` — the list's, top to bottom, each by its edit's uid (null — no edit: a group, a
 * task), `at` — the one in hand, -1 — none of them is. Along the way where it was gone already (K — where the person came from, J
 * after it — on again). Else J goes down, round the end, to the first row not passed in this round: an edit on several pages is on
 * top of each of them, and one look at it is enough. All passed — the row below; K at the start of the way — the row above.
 */
export function nextRow(
  walk: Walk,
  rows: readonly (string | null)[],
  at: number,
  inHand: string | null,
  by: 1 | -1,
): number {
  const n = rows.length;
  if (!n) return -1;
  const gone = goneTo(walk, inHand, by);
  if (gone !== undefined && rows.includes(gone)) return rows.indexOf(gone);
  const beside = at < 0 ? (by > 0 ? 0 : n - 1) : (at + by + n) % n;
  if (by < 0) return beside;
  for (let k = 0; k < n; k++) {
    const uid = rows[(beside + k) % n] ?? null;
    if (uid === null || !walk.trail.includes(uid)) return (beside + k) % n;
  }
  return beside;
}

/** The same among rows with a uid each. */
export const stepOn = (
  walk: Walk,
  rows: readonly string[],
  inHand: string | null,
  by: 1 | -1,
): string | undefined =>
  rows[nextRow(walk, rows, inHand === null ? -1 : rows.indexOf(inHand), inHand, by)];

/** The edit before (after) the one in hand on the way; undefined — the way begins (ends) there, or it is not on it. */
const goneTo = ({ trail, at }: Walk, inHand: string | null, by: 1 | -1): string | undefined =>
  trail[at] === inHand ? trail[at + by] : undefined;
