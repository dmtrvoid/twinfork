// The window-width rules of the portal, in one place. Two thresholds
// and one word, «narrow»; whoever needs a width reads it here, nobody writes a literal.
import { createContext, useContext } from "react";

/**
 * From this width the window is wide: the review sidebar on the left, the lens a side panel, the toolbar with
 * its words, the split view. Narrower: one line on top, sheets, no sidebar.
 */
export const WIDE_WINDOW_MIN_PX = 768;
export const WIDE_WINDOW_QUERY = `(min-width: ${WIDE_WINDOW_MIN_PX}px)`;

/**
 * From this width the review panel stands in a column beside the site; narrower it lies at the bottom
 * by itself. With the workspace's sidebar (208) and its gaps the site keeps 556 px at the threshold.
 */
export const PANEL_COLUMN_MIN_PX = 1100;
export const PANEL_COLUMN_QUERY = `(min-width: ${PANEL_COLUMN_MIN_PX}px)`;

/** Under this width the bottom panel's one line has no room for the count's long words: «0 / 9 9 left» instead. */
export const ROOMY_LINE_QUERY = "(min-width: 1000px)";

/**
 * «Narrow» is a window under `WIDE_WINDOW_MIN_PX`: one line on top, no sidebar, no split view. The agent's own window
 * (`/review/<branch>`) is told by its width like any other; it only never draws the sidebar — its frame's own word
 * (`Workspace`'s `sidebar`).
 */
export const isNarrow = (wide: boolean): boolean => !wide;

/** What the workspace's frame (Workspace.tsx) tells the screens inside it. */
export interface WorkspaceInfo {
  /** A window under the threshold: `isNarrow`. */
  narrow: boolean;
  /**
   * The window itself is at least `WIDE_WINDOW_MIN_PX`, the agent's window or not (it is not `!narrow`: the agent's
   * window is narrow in a wide window). What a screen draws by the window's width — a dialog or a sheet, the roomy
   * bars — reads this, not its own media query.
   */
  wide: boolean;
  /** The agent's built-in window, `/review/<branch>`. */
  agent: boolean;
  /** The review sidebar is drawn. */
  sidebar: boolean;
}

export const WorkspaceContext = createContext<WorkspaceInfo | null>(null);

export function useWorkspace(): WorkspaceInfo {
  const info = useContext(WorkspaceContext);
  if (!info) throw new Error("useWorkspace outside the Workspace");
  return info;
}
