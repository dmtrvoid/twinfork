// The logo mark: two bars on a dark tile. The sidebar's head, its rail and the narrow
// window's page wear it.
import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative block size-3.75 shrink-0 rounded-sm bg-foreground",
        "before:absolute before:inset-y-0.75 before:left-1 before:w-[2.5px] before:rounded-full before:bg-shell",
        "after:absolute after:inset-y-0.75 after:right-1 after:w-[2.5px] after:rounded-full after:bg-shell",
        className,
      )}
    />
  );
}
