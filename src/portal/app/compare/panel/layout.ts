// Where the item panel stands: on the right (P1, a 312 px column ⇄ a 38 px rail) or at the bottom
// (P2, a 300 px panel ⇄ a 44 px bar). From PANEL_COLUMN_MIN_PX (shell/layout.ts, 1100) — right, narrower — bottom, by itself; the
// person moves it with Shift+L or ◨ / ⬓, and the choice holds until the window crosses the
// threshold. Expanded or collapsed is the screen's `panelOpen` (L), not kept here.
import { useEffect, useSyncExternalStore } from "react";
import { PANEL_COLUMN_QUERY } from "../../shell/layout";
import { createStore } from "../../store";

export type PanelSide = "right" | "bottom";

const manual = createStore<{ side: PanelSide | null }>({ side: null });

function subscribeWide(fn: () => void) {
  const mq = window.matchMedia(PANEL_COLUMN_QUERY);
  mq.addEventListener("change", fn);
  return () => mq.removeEventListener("change", fn);
}
const isWide = () => window.matchMedia(PANEL_COLUMN_QUERY).matches;

/** Over the threshold: the window is wide enough for the column beside the site. */
function useWideForColumn(): boolean {
  return useSyncExternalStore(subscribeWide, isWide);
}

export interface PanelLayout {
  side: PanelSide;
  /** A column in a window too narrow for it: it lies over the site instead of narrowing it. */
  over: boolean;
}

export function usePanelLayout(): PanelLayout {
  const wide = useWideForColumn();
  const chosen = useSyncExternalStore(manual.subscribe, () => manual.get().side);
  // Crossing the threshold drops the person's choice: the panel goes where the width puts it.
  useEffect(() => subscribeWide(() => manual.set({ side: null })), []);
  const side = chosen ?? (wide ? "right" : "bottom");
  return { side, over: side === "right" && !wide };
}

/**
 * The frame of the panel's column or bottom, as one set of classes: the flex column, its size (P1 — the 312 px
 * column `w-78`, P2 — 300 px high, on a phone — 62 % of the window, `roomy` off), and, when the column lies over
 * the site, where (`over`). The panel and what stands in its place (PanelError) draw it the same; what a pane
 * adds is its own: the edge (`WORK_PANE_EDGE`), the lift of a panel over the site.
 */
export function panelFrame(
  layout: PanelLayout,
  { roomy = true }: { roomy?: boolean } = {},
): string {
  // Plain classes, no `cn`: this file is loaded by the node tests of the keys (no `@/` there).
  if (layout.side === "bottom") return `flex shrink-0 flex-col ${roomy ? "h-75" : "h-[62dvh]"}`;
  const column = "flex w-78 max-w-full shrink-0 flex-col";
  return layout.over ? `${column} absolute inset-y-0 right-0 z-30` : column;
}

/** Shift+L, ◨ / ⬓: the other place. */
export function movePanel() {
  const now = manual.get().side ?? (isWide() ? "right" : "bottom");
  manual.set({ side: now === "right" ? "bottom" : "right" });
}
