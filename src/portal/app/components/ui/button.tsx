import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type * as React from "react";
import { cn } from "@/lib/utils";
import { WORK_FOCUS } from "./work";

// The workspace's buttons: the variants pri (one
// per screen), soft (the default of the new chrome), ghost, danger-word, danger-fill (only to confirm a dangerous
// action) in the sizes 24 and 22; a key inside the button is a quiet `<Kbd variant="quiet">`. The older variants and
// sizes stay for the screens that have not moved yet; a screen that moves swaps each old name for its new one:
//
//   variant   default     -> pri          the one filled button of a screen (same fill, plus the work focus outline)
//             outline     -> soft         the quiet bordered button (sunk fill and an inset ring, not a border)
//             secondary   -> soft         (no new counterpart of its own)
//             destructive -> danger-fill  only in the dialog that confirms the dangerous action
//             ghost       -> ghost        same name; the work focus outline is already on it
//             link        -> ghost        (no counterpart of its own: a words-only control is `ghost`, red words `danger-word`)
//   size      default, lg, sm (h-9/h-10/h-8), xs (h-6, the closest to it) -> 24    (h-6, the body size 12)
//             "22" is the dense bars and rows (h-5.5)
//             icon, icon-sm, icon-lg, icon-xs (size-9/8/10/6) -> icon-22            (size-5.5)
//
// The focus outline itself, FOCUS_OUTLINE and WORK_FOCUS, lives in ./work.ts with the other constants of the look.

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        pri: `bg-primary text-primary-foreground hover:bg-primary/90 ${WORK_FOCUS}`,
        soft: `bg-sunk text-foreground ring-1 ring-border ring-inset hover:bg-muted ${WORK_FOCUS}`,
        "danger-word": `text-danger hover:bg-danger/10 ${WORK_FOCUS}`,
        "danger-fill": `bg-danger font-semibold text-danger-foreground hover:bg-danger/90 ${WORK_FOCUS}`,
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        destructive:
          "bg-destructive text-danger-foreground hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40",
        outline:
          "border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        // A quiet button: grey words, a background on hover.
        ghost: `text-muted-foreground hover:bg-muted hover:text-foreground ${WORK_FOCUS}`,
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        "24": "h-6 gap-1.25 px-2.25 text-ui has-[>svg]:px-2 [&_svg:not([class*='size-'])]:size-3.25",
        "22": "h-5.5 gap-1.25 px-2 text-ui has-[>svg]:px-1.75 [&_svg:not([class*='size-'])]:size-3.25",
        "icon-22": "size-5.5 [&_svg:not([class*='size-'])]:size-3.25",
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        xs: "h-6 gap-1 rounded-md px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 rounded-md px-3 has-[>svg]:px-2.5",
        lg: "h-10 rounded-md px-6 has-[>svg]:px-4",
        icon: "size-9",
        "icon-xs": "size-6 rounded-md [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
