// Small pieces shared by the narrow window's pages and the status screen: the page's column and its top line,
// the repository's name, the «⋯» of a review and the confirmation of removing one. (The old status chip is
// gone: a review's state is `ReviewStateBadge`, its words the rows' and the status header's.)
import { ChevronDown, ChevronRight, MoreHorizontal } from "lucide-react";
import { type ComponentProps, type ReactNode, useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FOCUS_OUTLINE } from "@/components/ui/work";
import { cn } from "@/lib/utils";
import { shellQuote } from "../../../shell.js";
import { REVIEW_DIALOG, restoreCommand, STATUS_WORD } from "../../../text/shell-words.js";
import { ThemeButton } from "../theme";

/** The narrow window's page: the shell's tint, one column the width of the window. */
export function Column({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn("mx-auto flex min-h-dvh w-full flex-col bg-shell text-foreground", className)}
    >
      {children}
    </div>
  );
}

/** The page's top line: what is on the left, the theme at the right. */
export function TopBar({ children }: { children: ReactNode }) {
  return (
    <header className="sticky top-0 z-10 flex h-9.5 shrink-0 items-center gap-1.75 bg-shell/95 pr-1.5 pl-3 backdrop-blur">
      {children}
      <ThemeButton className="grid size-5.5 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground [&_svg]:size-3.25" />
    </header>
  );
}

/** What is there for whoever wants it, shut: a quiet line that opens it. */
export function Fold({
  label,
  open,
  onToggle,
  children,
  ...rest
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
} & ComponentProps<"div">) {
  const Icon = open ? ChevronDown : ChevronRight;
  return (
    <div {...rest}>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={cn(
          "inline-flex cursor-pointer items-center gap-1 rounded-sm text-ui text-muted-foreground hover:text-foreground",
          FOCUS_OUTLINE,
        )}
      >
        <Icon aria-hidden className="size-3" strokeWidth={1.8} />
        {label}
      </button>
      {open && <div className="mt-2">{children}</div>}
    </div>
  );
}

export function Repo({ name }: { name: string }) {
  return (
    <span className="ml-auto min-w-0 truncate font-mono text-meta text-muted-foreground">
      {name}
    </span>
  );
}

/** The confirmation of deleting a review — what goes and what stays. */
export function DeleteReviewDialog({
  branch,
  open,
  onOpenChange,
  onConfirm,
}: {
  branch: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader className="place-items-start text-left">
          <AlertDialogTitle>
            {REVIEW_DIALOG.removeTitle} <span className="font-mono">{branch}</span>?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {REVIEW_DIALOG.removeText}{" "}
            <span className="font-mono">{restoreCommand(shellQuote(branch))}</span>{" "}
            {REVIEW_DIALOG.removeTextTail}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel variant="soft" size="24">
            {REVIEW_DIALOG.cancel}
          </AlertDialogCancel>
          <Button
            variant="danger-fill"
            size="24"
            onClick={() => {
              onOpenChange(false);
              onConfirm();
            }}
          >
            {REVIEW_DIALOG.removeConfirm}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * The «⋯» button of a review: the rare actions (the status screen is already there); the delete
 * asks through its dialog.
 */
export function ReviewMenu({
  branch,
  disabled,
  onDelete,
}: {
  branch: string;
  disabled?: boolean;
  onDelete: () => void;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-22" aria-label={STATUS_WORD.more} disabled={disabled}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            className="text-danger focus:text-danger"
            onSelect={() => setAsking(true)}
          >
            {STATUS_WORD.remove}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DeleteReviewDialog
        branch={branch}
        open={asking}
        onOpenChange={setAsking}
        onConfirm={onDelete}
      />
    </>
  );
}
