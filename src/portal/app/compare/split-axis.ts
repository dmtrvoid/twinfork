// How «Side by side» lays the two versions out: across the canvas (`side`, base left of the
// branch) or one over the other (`stacked`: base above the branch — rows of a table read best so). The person's
// choice, remembered; the screen's own, like the lens's view: the session knows only Overlay / split. The lens
// is cut the same way (geometry.ts `lensColumns`), in Overlay too.
import { useSyncExternalStore } from "react";
import { remembered } from "../lib/remembered";
import type { SplitAxis } from "./geometry";

export const splitAxis = remembered<SplitAxis, "side">(
  "twinfork.split.axis",
  ["side", "stacked"],
  "side",
);

export const useSplitAxis = (): SplitAxis =>
  useSyncExternalStore(splitAxis.subscribe, splitAxis.get);
