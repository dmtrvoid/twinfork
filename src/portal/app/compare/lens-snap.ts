// The pictures of the versions' windows while the lens is open («the lens under the site»): each live
// frame is moved into the lens, and its page is drawn where it stood as a picture its agent made (src/agent/snapshot.ts).
// The lens asks for them (`askSnaps`) once the element is measured and placed, and again when the page may have changed under
// it; an answer to an older ask is dropped. The screen's own, like the lens's view: the session knows nothing of them.
import { useSyncExternalStore } from "react";
import type { PortalMessage } from "../../../compare/protocol.js";
import { SIDES, type Side } from "../../../types.js";
import { createStore } from "../store";

export interface Snap {
  url: string;
  /** The window the page had when it was drawn, CSS px. */
  w: number;
  h: number;
}

/** Per version: its picture; null — none yet; "failed" — the page could not draw one (the lens goes on without it). */
export type Snaps = Record<Side, Snap | null | "failed">;

const NONE: Snaps = { base: null, branch: null };
const store = createStore<Snaps>(NONE);
let asked = 0;
/** Who carries a message to a version's agent (the controller registers it while the screen is up). */
let send: ((side: Side, msg: PortalMessage) => void) | null = null;

export function onSnapSend(fn: typeof send) {
  send = fn;
}

/** Ask both versions for a picture of their window at `scale` of its CSS px; the pictures held stay until the answers come. */
export function askSnaps(scale: number) {
  asked += 1;
  const seq = asked;
  for (const side of SIDES) send?.(side, { type: "snap", seq, scale });
}

/** The latest ask's number: what an answer to it carries. */
export const askedSnap = (): number => asked;

/** A version's answer (`snapped`): kept only if it answers the latest ask. */
export function snapped(side: Side, a: { seq: number; url: string | null; w: number; h: number }) {
  if (a.seq !== asked) return;
  const next = a.url ? { url: a.url, w: a.w, h: a.h } : ("failed" as const);
  store.set({ ...store.get(), [side]: next });
}

/** The latest ask was not answered in time: a version with no picture yet goes on without one. */
export function lateSnaps() {
  const { base, branch } = store.get();
  store.set({ base: base ?? "failed", branch: branch ?? "failed" });
}

/** The lens closed: its pictures go with it, and an answer still on its way is not taken. */
export function dropSnaps() {
  asked += 1;
  if (store.get() !== NONE) store.set(NONE);
}

export const useSnaps = (): Snaps => useSyncExternalStore(store.subscribe, store.get);
export const snapsNow = (): Snaps => store.get();
