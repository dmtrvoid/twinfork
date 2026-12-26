// A note over the list or over the site — no box, a line under it: an icon, the line, a quiet line, the buttons. «API on another port
// — the backend is not observed», «behind main», a pause. An error says so by its icon («!» on the danger colour),
// not by a red band. What the person must not miss (`warning`) is a box in the warning's colour: in the quiet look the first
// glance goes past it.
import { Info } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { StateIcon } from "./ReviewStateBadge";

export type NoteProps = {
  /** info — the quiet ⓘ; error — «!» on the danger colour; warning — a box of its own (`WARNING_BOX`), with no sign. */
  tone?: "info" | "error" | "warning";
  /** The line, in medium weight. */
  title: ReactNode;
  /** The quiet line under it. */
  text?: ReactNode;
  /** The buttons: «How to fix». */
  actions?: ReactNode;
  /** Another sign than the tone's: a kind's tile for «New page», a lock for «behind login», a spinner. */
  icon?: ReactNode;
} & Omit<ComponentProps<"div">, "title" | "children">;

/** The box of a warning: this note's, and the merge dialog's «Not proven». */
export const WARNING_BOX =
  "rounded-lg border border-kind-changed/45 bg-kind-changed-soft px-2.5 py-2";

export function Note({ tone = "info", title, text, actions, icon, className, ...rest }: NoteProps) {
  if (tone === "warning")
    return (
      <div
        data-slot="note"
        className={cn(WARNING_BOX, "m-1.5 text-ui text-kind-changed-ink", className)}
        {...rest}
      >
        <div className="font-semibold">{title}</div>
        {text && <div className="mt-1">{text}</div>}
        {actions && <div className="mt-1.5 flex flex-wrap gap-1.25">{actions}</div>}
      </div>
    );
  return (
    <div
      data-slot="note"
      className={cn("flex items-start gap-2 border-b px-2.5 py-2 text-ui", className)}
      {...rest}
    >
      <span className="mt-px flex shrink-0 text-muted-foreground">
        {icon ??
          (tone === "error" ? (
            <StateIcon state="failed" />
          ) : (
            <Info aria-hidden className="size-3.25" strokeWidth={1.8} />
          ))}
      </span>
      <div className="min-w-0 flex-1">
        <div className="font-medium">{title}</div>
        {text && <div className="mt-px text-meta text-muted-foreground">{text}</div>}
        {actions && <div className="mt-1.5 flex flex-wrap gap-1.25">{actions}</div>}
      </div>
    </div>
  );
}
