// A button of the open change that says its key: in the card and under the lens.
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { capOf, type KeyId } from "../../../../compare/keytable.js";
import { POINTED } from "../review/pointed";

export function CardButton({
  of,
  variant = "soft",
  pointed = false,
  children,
  ...rest
}: Omit<ComponentProps<typeof Button>, "size" | "className"> & {
  of: KeyId;
  /** The site's own key points at it (`usePointed`). */
  pointed?: boolean;
}) {
  return (
    <Button
      size="22"
      variant={variant}
      aria-keyshortcuts={capOf(of)}
      // What it opened stands on the screen: the button says so, and closes it.
      className={cn("aria-pressed:bg-muted aria-pressed:ring-foreground", pointed && POINTED)}
      data-pointed={pointed || undefined}
      {...rest}
    >
      {children}
      <Kbd variant="quiet" aria-hidden>
        {capOf(of)}
      </Kbd>
    </Button>
  );
}
