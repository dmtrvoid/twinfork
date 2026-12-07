import { cn } from "@/lib/utils";

const CAP = cn(
  "pointer-events-none inline-flex h-5 w-fit min-w-5 items-center justify-center gap-1 rounded-sm bg-muted px-1 font-sans text-xs font-medium text-muted-foreground select-none",
  "[&_svg:not([class*='size-'])]:size-3",
  "[[data-slot=tooltip-content]_&]:bg-background/20 [[data-slot=tooltip-content]_&]:text-background dark:[[data-slot=tooltip-content]_&]:bg-background/10",
);

// The key inside a control in quiet
// mono, no box — «Accept  A». Inside a filled button or a tooltip it takes that fill's ink.
const QUIET = cn(
  "pointer-events-none inline-flex w-fit items-center font-mono text-caption font-normal text-muted-foreground select-none",
  "in-data-[variant=pri]:text-primary-foreground/60 in-data-[variant=danger-fill]:text-danger-foreground/70",
  "in-data-[slot=tooltip-content]:text-background/60",
);

function Kbd({
  className,
  variant = "cap",
  ...props
}: React.ComponentProps<"kbd"> & {
  /** cap — a key on a grey cap (the shortcuts sheet); quiet — mono words inside a control. */
  variant?: "cap" | "quiet";
}) {
  return (
    <kbd
      data-slot="kbd"
      data-variant={variant}
      className={cn(variant === "quiet" ? QUIET : CAP, className)}
      {...props}
    />
  );
}

function KbdGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <kbd
      data-slot="kbd-group"
      className={cn("inline-flex items-center gap-1", className)}
      {...props}
    />
  );
}

export { Kbd, KbdGroup };
