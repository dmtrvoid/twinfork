// The page a change is opened from, kept in the windows while the next one loads. A change starts from its page loaded anew,
// so nothing of the show before it is left — and both windows stood white for a second or more. The page is dimmed at once,
// a picture of it (lens-snap.ts: the lens's own, if it was open) takes its place, and only then is it left; the picture goes
// once the page the change starts from is drawn. The screen's own: the session knows nothing of it.
import { useSyncExternalStore } from "react";
import { SIDES } from "../../../types.js";
import { createStore } from "../store";
import { pictureOf, type Snaps, takeSnaps } from "./lens-snap";
import type { CompareState } from "./model";

/** `draw` — the live page dimmed, its picture on the way; `stand` — the picture in its place; `lift` — it fades out. */
type Kept = { phase: "draw" | "stand" | "lift"; pics: Snaps | null };

/** The longest the pictures are waited for: the change is opened without them then. */
const DRAW_MAX_MS = 1200;
export const KEEP_LIFT_MS = 200;

const store = createStore<{ kept: Kept | null }>({ kept: null });
const put = (kept: Kept | null) => store.set({ kept });
/** Pictures are being drawn, and what is to be opened after: a later choice takes its place, null — nothing any more. */
let drawing = false;
let next: (() => void) | null = null;
let lifting = 0;

/** Keep what stands in the windows, then `leave` it. At once where the picture is here already, or nobody can draw it. */
export function keepPage(scale: number, leave: () => void) {
  // One change after another: the page of the first is still there, the live one may be white by now.
  if (store.get().kept?.phase === "stand") return leave();
  clearTimeout(lifting);
  next = leave;
  if (!drawing) {
    drawing = true;
    takeSnaps(scale, DRAW_MAX_MS, (pics) => {
      drawing = false;
      const go = next;
      next = null;
      if (!go) return;
      const any = pics && SIDES.some((s) => pictureOf(pics[s]));
      put(any ? { phase: "stand", pics } : null);
      go();
    });
  }
  if (drawing) put({ phase: "draw", pics: null });
}

/** The page to come is drawn: the kept one fades out. */
export function liftPage() {
  const now = store.get().kept;
  if (now?.phase !== "stand") return;
  put({ ...now, phase: "lift" });
  clearTimeout(lifting);
  lifting = window.setTimeout(() => put(null), KEEP_LIFT_MS);
}

/** Nothing is opened any more: the live pages are back at once, a change still waiting for its picture is not opened. */
export function dropPage() {
  next = null;
  clearTimeout(lifting);
  if (store.get().kept) put(null);
}

export const useKeptPage = (): Kept | null =>
  useSyncExternalStore(store.subscribe, () => store.get().kept);

/**
 * The page a way starts from is not drawn in both versions yet: what they show till then — a sign-in, the page it leads to — is no
 * page of the way.
 */
export const startLoads = ({ scenarios, run }: Pick<CompareState, "scenarios" | "run">): boolean =>
  scenarios.active && run?.status.state === "running" && run.status.step === 0 && !run.status.drawn;
