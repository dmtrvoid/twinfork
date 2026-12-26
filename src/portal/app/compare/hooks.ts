import { useEffect, useRef, useSyncExternalStore } from "react";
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
    const onKey = (e: KeyboardEvent) => {
      const key = heardKey(e);
      if (!key || !pressKey(key, get(), actions)) return;
      keyPressed(key);
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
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
