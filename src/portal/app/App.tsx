// The portal's screens behind a tiny history-API router, in the workspace's frame: on a
// wide window the review sidebar | the canvas | the review panel — the start `/` (the review of `?pair=`, or
// what to begin with), the compare screen `/pair/<hash>/compare` and a review's status `/pair/<hash>` (in the
// canvas); on a narrow one the branch list, a status page, or the compare screen alone as in the agent's window.
// The agent's window `/review/<branch>` keeps its own page. The workspace hears the shell's keys (B, T, F, ?) wherever
// it is drawn (shell/Workspace.tsx); the sidebar reads the open review from the address itself (shell/selection.ts).
import { useEffect } from "react";
import { BranchesPage } from "./branches/BranchesPage";
import { CompareScreen } from "./compare/CompareScreen";
import { useIsWide } from "./compare/hooks";
import { ReviewWindow } from "./compare/ReviewWindow";
import { SaveScenarioSheet } from "./compare/scenarios/RecordButton";
import { CanvasStatus } from "./compare/Unavailable";
import { TooltipProvider } from "./components/ui/tooltip";
import { PairStatusPage } from "./pairs/PairStatusPage";
import { latestReady, usePairs } from "./pairs/store";
import { loginOnIn, parseRoute, replace, useLocation, withLogin } from "./router";
import { Canvas } from "./shell/Canvas";
import { EmptyCanvas } from "./shell/EmptyCanvas";
import { isNarrow } from "./shell/layout";
import { ShortcutsSheet } from "./shell/Shortcuts";
import { Workspace } from "./shell/Workspace";

export function App() {
  const { pathname, search } = useLocation();
  const route = parseRoute(pathname);
  const wide = useIsWide();
  const open = new URLSearchParams(search).get("pair");
  const { pairs } = usePairs();
  // The wide portal opens the newest review that is up when the address names none.
  const autoOpen = route.name === "list" && wide && !open ? latestReady(pairs) : undefined;
  const status = route.name === "status" ? pairs.get(route.hash) : undefined;
  useEffect(() => {
    if (route.name === "list") document.title = "Twinfork";
    else if (route.name === "status" && wide)
      document.title = status ? `${status.branch} · Twinfork` : "Twinfork";
  }, [route.name, wide, status]);
  // Only while the address has no `?pair=`: what a person picked stays picked.
  useEffect(() => {
    if (autoOpen) replace(withLogin(`/?pair=${autoOpen}`, loginOnIn(search)));
  }, [autoOpen, search]);
  return (
    <TooltipProvider>
      {route.name === "list" && !wide && <BranchesPage />}
      {route.name === "list" && wide && (
        <Workspace sidebar>
          {open ? <CompareScreen key={open} hash={open} /> : <EmptyCanvas />}
        </Workspace>
      )}
      {route.name === "compare" && (
        <Workspace sidebar={wide}>
          <CompareScreen key={route.hash} hash={route.hash} />
        </Workspace>
      )}
      {route.name === "review" && <ReviewWindow key={route.branch} branch={route.branch} />}
      {route.name === "status" && wide && (
        <Workspace sidebar>
          <Canvas>
            <CanvasStatus key={route.hash} hash={route.hash} />
          </Canvas>
        </Workspace>
      )}
      {route.name === "status" && !wide && <PairStatusPage key={route.hash} hash={route.hash} />}
      {/* A recording that was stopped, or left behind by a screen, names itself here, on any screen. */}
      <SaveScenarioSheet narrow={isNarrow(route.name === "review", wide)} />
      <ShortcutsSheet />
    </TooltipProvider>
  );
}
