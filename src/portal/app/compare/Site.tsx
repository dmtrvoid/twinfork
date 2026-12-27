// The live site in the canvas with the scenario player around it (the scenarios package's zone).
import { cn } from "@/lib/utils";
import { Capturing } from "./Banners";
import { useCompare } from "./model";
import { Opening } from "./ShowGlass";
import { Player } from "./scenarios/Player";
import { Stage } from "./stage";

/**
 * The live site with the scenario player around it. While the pair restarts its proxies
 * are closed — the old frames stay in view, dimmed, and take no clicks.
 */
export function Site() {
  const { state } = useCompare();
  const restarting = state.unavailable.base?.why === "starting";
  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <Player at="top" />
      <div
        data-restarting={restarting || undefined}
        className={cn(
          "relative flex min-h-0 flex-1 flex-col",
          restarting && "pointer-events-none",
          // Down for a change's way: the page kept in the windows is dimmed by itself (KeptPage.tsx), the line says why.
          restarting && !state.preparing?.back && "opacity-55 grayscale-50",
        )}
      >
        <Stage />
        <Opening />
        <Capturing />
      </div>
      <Player at="bottom" />
    </div>
  );
}
