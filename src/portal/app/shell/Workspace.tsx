// The workspace's frame the window is the tinted shell, 6 px around and
// between the panes; on a wide window the review sidebar on the left, then the canvas — the site in a pane
// outlined in the colour of the version on top — and the review panel (right or under the canvas, the
// compare screen's layout). On a narrow window no sidebar. The columns take their content's width: the
// sidebar, its rail and the panel's say how wide they are. The frame tells the screens inside it whether
// the window is narrow (`useWorkspace`, layout.ts).
import { type ReactNode, useMemo } from "react";
import { useIsWide } from "../compare/hooks";
import { useShellKeys } from "./fold-keys";
import { isNarrow, WorkspaceContext } from "./layout";
import { Sidebar } from "./Sidebar";

export function Workspace({
  sidebar = false,
  agent = false,
  children,
}: {
  /** The review sidebar is drawn; it reads the open review from the address. Off — a narrow window, the agent's window. */
  sidebar?: boolean;
  /** The agent's built-in window (`/review/<branch>`, ReviewWindow.tsx): narrow by its width, as any window. */
  agent?: boolean;
  children: ReactNode;
}) {
  const wide = useIsWide();
  // The shell's keys (B, T, F, ?) are heard wherever the workspace is drawn.
  useShellKeys();
  const narrow = isNarrow(wide);
  const info = useMemo(() => ({ narrow, wide, agent, sidebar }), [narrow, wide, agent, sidebar]);
  return (
    <WorkspaceContext.Provider value={info}>
      <div
        data-testid="workspace"
        className="flex h-dvh gap-1.5 overflow-hidden bg-shell p-1.5 text-foreground"
      >
        {sidebar && <Sidebar />}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">{children}</div>
      </div>
    </WorkspaceContext.Provider>
  );
}
