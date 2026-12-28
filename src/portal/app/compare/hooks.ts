import { useEffect, useRef, useSyncExternalStore } from "react";
import { CHORD_MS, isChord, startsChord } from "../../../compare/chord.js";
import type { KeyId } from "../../../compare/keytable.js";
import { heardKey } from "../shell/layers";
import { ROOMY_LINE_QUERY, WIDE_WINDOW_QUERY } from "../shell/layout";
import { drop, type EscLayer, escTop, raise } from "./esc-order";
import { keyPressed } from "./key-hint";
import { pressKey } from "./keys";
import type { CompareActions, CompareState } from "./model";

/**
 * The window is at least `WIDE_WINDOW_MIN_PX` wide (shell/layout.ts): the sidebar, the lens as a band under the
 * element and the roomy bars; phones get sheets. «Narrow» (which the agent's window is too) is `useWorkspace().narrow`.
 */
export const useIsWide = (): boolean => useMatches(WIDE_WINDOW_QUERY);

/** The bottom panel's line has room for the count's long words (shell/layout.ts). */
export const useRoomyLine = (): boolean => useMatches(ROOMY_LINE_QUERY);

function useMatches(query: string): boolean {
  return useSyncExternalStore(
    (fn) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", fn);
      return () => mq.removeEventListener("change", fn);
    },
    () => window.matchMedia(query).matches,
  );
}

/**
 * Portal-level hotkeys, from the table of src/compare/keytable.ts: ` switches the version, H the
 * highlight, M mirroring, S split view, ↑/↓ the list; the item panel's L, Shift+L, A, C, J, K
 * (keys.ts). R, recording, is the record button's own (scenarios/RecordButton.tsx).
 */
export function useHotkeys(actions: CompareActions, get: () => CompareState) {
  useEffect(() => {
    const press = (key: KeyId): boolean => {
      if (!pressKey(key, get(), actions)) return false;
      keyPressed(key);
      return true;
    };
    /** J or K down a moment ago, alone so far. */
    let waits: { key: KeyId; code: string; at: number; timer: number } | null = null;
    /** Both are down: their repeats say nothing. */
    let chord = false;
    /** No second key came, another one did, or it was let go: the first is carried out. */
    const goOn = () => {
      if (!waits) return;
      window.clearTimeout(waits.timer);
      const { key } = waits;
      waits = null;
      press(key);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat && chord) return;
      const key = heardKey(e);
      // J and K together: the first of them has waited for the second (compare/chord.ts).
      if (key && waits && isChord(waits, key, performance.now())) {
        window.clearTimeout(waits.timer);
        waits = null;
        chord = true;
        e.preventDefault();
        actions.toggleOverview();
        return;
      }
      goOn();
      if (!key) return;
      // The arrows mean the same and are no chord: they go at once.
      if (/^Key[JK]$/.test(e.code) && startsChord(key) && !e.repeat) {
        e.preventDefault();
        const timer = window.setTimeout(goOn, CHORD_MS);
        waits = { key, code: e.code, at: performance.now(), timer };
        return;
      }
      if (press(key)) e.preventDefault();
    };
    const onUp = (e: KeyboardEvent) => {
      // Let go, it is no half of a pair any more: a tap steps at once.
      if (waits?.code === e.code) goOn();
      chord = false;
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onUp);
    return () => {
      window.clearTimeout(waits?.timer);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onUp);
    };
  }, [actions, get]);
}

/** While `open`, the layer is on top of what Esc closes, and Esc closes it. */
export function useEscCloses(layer: EscLayer, open: boolean, close: () => void) {
  const now = useRef(close);
  now.current = close;
  useEffect(() => {
    if (!open) return;
    raise(layer);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || escTop() !== layer) return;
      e.preventDefault();
      now.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      drop(layer);
    };
  }, [layer, open]);
}
