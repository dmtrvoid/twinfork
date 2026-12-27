// The pictures of the versions' windows while the lens is open («the lens under the site»): each live
// frame is moved into the lens, and its page is drawn where it stood as a picture its agent made (src/agent/snapshot.ts).
// The lens asks for them (`askSnaps`) once the element is measured and placed, and again when the page may have changed under
// it; an answer to an older ask is dropped. The screen's own, like the lens's view: the session knows nothing of them.
import { useSyncExternalStore } from "react";
import type { PictureLook, PortalMessage } from "../../../compare/protocol.js";
import { SIDES, type Side } from "../../../types.js";
import { createStore } from "../store";

export interface Snap {
  url: string;
  /** The window the page had when it was drawn, CSS px. */
  w: number;
  h: number;
  /** How the page in it is scrolled against the live one, which stays with the lens (src/agent/picture-scroll.ts). */
  look: PictureLook;
  /** The person's wheel this picture does not show yet, the site's px: it is slid by that much until the next one comes. */
  ahead: number;
}

/**
 * Per version: its picture, or why there is none. null — asked for, the lens waits for it; "late" — still being drawn, the lens is
 * shown without it and the picture takes its place when it comes; "failed" — the page could not be drawn.
 */
export type Snaps = Record<Side, Snap | null | "late" | "failed">;

/** The picture itself; null — none, for whatever reason. */
export const pictureOf = (s: Snaps[Side]): Snap | null =>
  s === "late" || s === "failed" ? null : s;

const NONE: Snaps = { base: null, branch: null };
const store = createStore<Snaps>(NONE);
let asked = 0;
let scale = 1;
/** Who carries a message to a version's agent (the controller registers it while the screen is up). */
let send: ((side: Side, msg: PortalMessage) => void) | null = null;

/** The ask on its way: the wheel it carries (or the one before it that it took over), and who answered it. */
let flying: { dy: number; got: Set<Side>; timer: number } | null = null;
/** The wheel since that ask: it goes with the next one, so a fast hand does not queue a picture for every notch. */
let waiting: { dy: number; x: number; y: number } | null = null;

/**
 * The longest an opened lens keeps the pages where they are for their pictures. The one limit on them: the agent draws for as
 * long as it takes (snapshot.ts), and a picture that comes later is shown when it comes.
 */
export const SNAP_HOLD_MS = 2000;

/** The longest a picture of the scrolled page is waited for before the next is asked. */
const SCROLL_WAIT_MS = 1500;

export function onSnapSend(fn: typeof send) {
  send = fn;
}

/** The pictures held, each with the wheel it does not show yet. */
function slide() {
  const now = store.get();
  const of = (side: Side) => {
    const s = pictureOf(now[side]);
    if (!s) return now[side];
    const ahead = (waiting?.dy ?? 0) + (flying && !flying.got.has(side) ? flying.dy : 0);
    return ahead === s.ahead ? s : { ...s, ahead };
  };
  const next = { base: of("base"), branch: of("branch") };
  if (next.base !== now.base || next.branch !== now.branch) store.set(next);
}

function ask(by: typeof waiting) {
  asked += 1;
  // The agents keep the wheel they were told: an ask that takes over one on its way shows that one's too.
  const dy = (flying?.dy ?? 0) + (by?.dy ?? 0);
  if (flying) clearTimeout(flying.timer);
  flying = { dy, got: new Set(), timer: window.setTimeout(landed, SCROLL_WAIT_MS) };
  for (const side of SIDES)
    send?.(side, { type: "snap", seq: asked, scale, ...(by ? { by } : {}) });
}

/** The ask is answered by both, or no longer waited for: the wheel since then goes with the next. */
function landed() {
  if (flying) clearTimeout(flying.timer);
  flying = null;
  const by = waiting;
  waiting = null;
  if (by) ask(by);
  slide();
}

/** Ask both versions for a picture of their window at `s` of its CSS px; the pictures held stay until the answers come. */
export function askSnaps(s: number) {
  scale = s;
  ask(null);
}

/** The person's wheel over a picture, at a point of the site's window: both pages are drawn scrolled by it. */
export function scrollSnaps(dy: number, x: number, y: number) {
  waiting = { dy: (waiting?.dy ?? 0) + dy, x, y };
  if (flying) slide();
  else landed();
}

/** The latest ask's number: what an answer to it carries. */
export const askedSnap = (): number => asked;

/** A version's answer (`snapped`): kept only if it answers the latest ask. */
export function snapped(
  side: Side,
  a: { seq: number; url: string | null; why?: string; w: number; h: number; look: PictureLook },
) {
  if (a.seq !== asked) return;
  if (!a.url)
    console.warn(
      `Twinfork: the page of ${side} did not draw as a picture: ${a.why ?? "no reason"}`,
    );
  flying?.got.add(side);
  const next = a.url ? { url: a.url, w: a.w, h: a.h, look: a.look, ahead: 0 } : "failed";
  store.set({ ...store.get(), [side]: next });
  if (flying && SIDES.every((s) => flying?.got.has(s))) landed();
  else slide();
}

/** The lens has waited long enough: it is shown without the pictures that are not here yet. */
export function lateSnaps() {
  const { base, branch } = store.get();
  store.set({ base: base ?? "late", branch: branch ?? "late" });
}

/**
 * The pictures of both pages as they stand, for who keeps them past the lens (page-keep.ts): the lens's own when it has them,
 * else drawn now — `got` is called once both answered, or after `ms` with what there is; at once with null where nobody draws.
 */
export function takeSnaps(s: number, ms: number, got: (pics: Snaps | null) => void) {
  const have = store.get();
  if (!send) return got(null);
  if (have.base && have.branch) return got(have);
  const over = () => {
    clearTimeout(timer);
    off();
    const pics = store.get();
    dropSnaps();
    got(pics);
  };
  const timer = window.setTimeout(over, ms);
  const off = store.subscribe(() => {
    const { base, branch } = store.get();
    if (base && branch) over();
  });
  askSnaps(s);
}

/** The lens closed: its pictures go with it, and an answer still on its way is not taken. */
export function dropSnaps() {
  asked += 1;
  if (flying) clearTimeout(flying.timer);
  flying = null;
  waiting = null;
  if (store.get() !== NONE) store.set(NONE);
}

export const useSnaps = (): Snaps => useSyncExternalStore(store.subscribe, store.get);
/**
 * The pictures of an opened lens are on their way: the live pages stay where they are, and the lens shows once they can be
 * replaced — moved at once, they left an empty canvas for as long as the pictures were drawn (0.5–0.9 s).
 * Where nobody draws them (no agent), nothing is waited for.
 */
export const useSnapHold = (): boolean =>
  useSyncExternalStore(store.subscribe, () => {
    const { base, branch } = store.get();
    return send !== null && (base === null || branch === null);
  });
export const snapsNow = (): Snaps => store.get();
