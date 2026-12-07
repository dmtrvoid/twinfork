// The canvas's top chrome (the canvas package's zone): the toolbar — folded by T into the floating pill —, or the
// one line of a narrow window, the line «behind» and the banners over the site. The pill is absolute: the chrome is
// not positioned, so it floats over the canvas itself.
import type { ReactNode } from "react";
import { useFold } from "../shell/folds";
import { Banners } from "./Banners";
import { BehindLine } from "./BehindLine";
import { useCompare } from "./model";
import { NarrowTop } from "./NarrowChrome";
import { OlderLine } from "./older";
import { FloatingBar, Toolbar } from "./Toolbar";

export function CanvasChrome({
  hash,
  narrow,
  down,
  strip,
}: {
  hash: string;
  /** The agent's window or a window under the threshold (shell/layout.ts): one line, no toolbar. */
  narrow: boolean;
  /** The canvas shows the review's status, not the site (status-in-canvas.ts): no toolbar, no banners. */
  down: boolean;
  /** Above everything (the agent's «you are viewing another branch» line). */
  strip?: ReactNode;
}) {
  const folded = useFold("toolbar");
  const { state } = useCompare();
  return (
    <div className="shrink-0">
      {strip}
      {narrow ? <NarrowTop hash={hash} /> : !down && (folded ? <FloatingBar /> : <Toolbar />)}
      {/* On an older commit its line says how far the tip is — the line of what moved gives way to it. */}
      {state.pair?.older ? <OlderLine compact={narrow} /> : <BehindLine compact={narrow} />}
      {!down && <Banners />}
    </div>
  );
}
