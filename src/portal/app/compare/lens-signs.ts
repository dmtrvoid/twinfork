// The frames and words the lens draws over an added or removed element and the neighbour it moved (compare/lens-shift.ts):
// where each word stands in its crop or on the picture of the page, and how far that picture is moved up. Pure: boxes in, boxes out.
import type { ElementEntry } from "../../../compare/list.js";
import type { Rect } from "../../../compare/protocol.js";
import { LENS_WORDS } from "../../../text/lens-words.js";
import type { Side } from "../../../types.js";
import { hit } from "./dimension-place";
import type { Box } from "./geometry";
import type { CompareState } from "./model";

/** A frame and its words over the site: the added or removed element, or the neighbour it moved. */
export interface Sign {
  key: "own" | "moved";
  box: Box;
  tone: "added" | "removed" | "moved";
  /** No frame: the words alone, under the box — the place already has its dashed outline. */
  bare?: boolean;
  tag: string;
}

/** The element inside its crop's rect `r`: the whole of it, or its own part when the rect takes in a moved neighbour. */
export const ownIn = (state: Pick<CompareState, "lensOwn">, side: Side, r: Rect): Rect =>
  state.lensOwn[side] ?? { x: 0, y: 0, w: r.w, h: r.h };

/**
 * The signs of `side` (the box `place` puts a rect from the crop rect's top left): the element in the version that has it;
 * the neighbour that stood at its place — framed where it went to or came from in that version, and said in the other.
 */
export function shiftSigns(
  state: Pick<CompareState, "lensRects" | "lensShift" | "lensOwn" | "lensPlace">,
  side: Side,
  kind: ElementEntry["kind"] | undefined,
  place: (rel: Rect) => Box,
): Sign[] {
  const r = state.lensRects[side];
  if (!r || (kind !== "added" && kind !== "removed")) return [];
  const element = ownIn(state, side, r);
  const has = !state.lensPlace[side];
  const out: Sign[] = has
    ? [{ key: "own", box: place(element), tone: kind, tag: LENS_WORDS.own[kind] }]
    : [];
  const stander = state.lensShift?.stander;
  if (!stander) return out;
  const at = stander.rect[side];
  const box = place({ x: element.x + at.x, y: element.y + at.y, w: at.w, h: at.h });
  const word = side === "base" ? LENS_WORDS.shift.moves : LENS_WORDS.shift.movedHere;
  out.push({
    key: "moved",
    box,
    tone: "moved",
    ...(has ? {} : { bare: true }),
    tag: word(stander.name, stander.dir),
  });
  return out;
}

/** The signs as the picture of the page has them: frames, and the element's own words — the neighbour's are the crop's alone. */
export const pictureSigns = (signs: readonly Sign[]): Sign[] =>
  signs.filter((s) => !s.bare).map((s) => (s.key === "own" ? s : { ...s, tag: "" }));

/** A sign's words, px high; their width by a letter, with the air at both ends — they are placed before they are drawn. */
const SIGN_HIGH = 18;
const SIGN_LETTER = 6.8;
const SIGN_AIR = 16;
const GAP = 2;

/**
 * Where the words of `signs` stand in `area` (its own px): over their box, under it for a bare one and for a neighbour that
 * stands below the element (over it they would cover the element); the other of the two when they meet words placed before. Always
 * whole inside the area. A box out of the area has no words: they would name something else.
 */
export function signTags(signs: readonly Sign[], area: { w: number; h: number }): Map<string, Box> {
  const out = new Map<string, Box>();
  const own = signs.find((s) => s.key === "own")?.box;
  for (const s of signs) {
    if (!s.tag || !hit(s.box, { x: 0, y: 0, ...area })) continue;
    const w = Math.min(area.w, s.tag.length * SIGN_LETTER + SIGN_AIR);
    const x = Math.max(0, Math.min(area.w - w, s.box.x + s.box.w / 2 - w / 2));
    const at = (y: number): Box => ({
      x,
      y: Math.max(GAP, Math.min(area.h - SIGN_HIGH - GAP, y)),
      w,
      h: SIGN_HIGH,
    });
    const [over, under] = [at(s.box.y - SIGN_HIGH - GAP), at(s.box.y + s.box.h + GAP)];
    const below = s.bare || (s.key === "moved" && !!own && s.box.y >= own.y + own.h - 1);
    const [first, second] = below ? [under, over] : [over, under];
    const taken = [...out.values()];
    out.set(s.key, taken.some((t) => hit(t, first)) ? second : first);
  }
  return out;
}

/** One version's picture over the band, stage px: the room it shows in, its foot, and the element (or its place) on it. */
export interface PictureRoom {
  from: number;
  to: number;
  foot: number;
  element: { y: number; h: number } | null;
}

/**
 * How far each picture is moved up, where the page itself could not scroll its element into the room above the band (a
 * bar pinned to the window's foot, the end of a page): until the element is in the middle of the room, or the picture's foot
 * meets the band; never so far that the element leaves by the top. Side by side both move alike — the versions are compared row by
 * row — unless that takes the other version's element out.
 */
export function pictureLifts(rooms: readonly PictureRoom[]): number[] {
  const headroom = rooms.map((r) => (r.element ? Math.max(0, r.element.y - r.from) : Infinity));
  const lifts = rooms.map((r, n) => {
    if (!r.element) return 0;
    const need = r.element.y + r.element.h / 2 - (r.from + r.to) / 2;
    return Math.max(0, Math.min(need, r.foot - r.to, headroom[n] ?? 0));
  });
  const both = Math.max(0, ...lifts);
  const level = rooms.every((r) => r.from === rooms[0]?.from);
  return level && headroom.every((h) => h >= both) ? lifts.map(() => both) : lifts;
}
