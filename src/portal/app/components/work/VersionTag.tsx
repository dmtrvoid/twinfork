// A version's dot and its name beside it (the lens's head and rows, the half labels): the tables of the version's colour
// are in version.ts.
import { cn } from "@/lib/utils";
import { SIDE_BG, type VersionSide } from "./version";

/** The dot beside a version's name. */
export function VersionDot({ side, className }: { side: VersionSide; className?: string }) {
  return (
    <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", SIDE_BG[side], className)} />
  );
}

/** A version's dot and its name: «● base». */
export function VersionTag({ side, className }: { side: VersionSide; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <VersionDot side={side} />
      {side}
    </span>
  );
}
