// The container of a decision about the branch: Summary, «Send back to agent», merge and discard look alike —
// a dialog in the middle (radius 12, padding 14, the title 13 / 600, the buttons at the right),
// merge and discard as confirmations (`alertdialog`); in the narrow window a bottom sheet with a handle. A body says its
// title through `DecisionTitle` and its buttons through `DecisionActions`, so one body serves the dialog and the sheet.
import { createContext, type ReactNode, useContext } from "react";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useIsWide } from "../hooks";
import { useCompare } from "../model";

type Words = { children: ReactNode; className?: string };

/** The title and the line under it of the container a body is in: the dialog's, the alert's or the sheet's. */
interface Shell {
  Title: (p: Words) => ReactNode;
  Description: (p: Words) => ReactNode;
  /** A bottom sheet: the buttons spread, not at the right. */
  sheet: boolean;
}

const DIALOG: Shell = {
  Title: (p) => <DialogTitle {...p} />,
  Description: (p) => <DialogDescription {...p} />,
  sheet: false,
};
const ALERT: Shell = {
  Title: (p) => <AlertDialogTitle {...p} />,
  Description: (p) => <AlertDialogDescription {...p} />,
  sheet: false,
};
const SHEET: Shell = {
  Title: (p) => <SheetTitle {...p} />,
  Description: (p) => <SheetDescription {...p} />,
  sheet: true,
};

const ShellContext = createContext<Shell>(DIALOG);

/** A decision's title (13 / 600) and its quiet line under it: «calc-front · round 1 → 2». */
export function DecisionTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  const { Title, Description } = useContext(ShellContext);
  return (
    <div className="flex flex-col gap-0.5">
      <Title className="text-title font-semibold text-foreground">{children}</Title>
      {sub && <Description className="text-ui text-muted-foreground">{sub}</Description>}
    </div>
  );
}

/** A decision's buttons: at the right of a dialog; spread in a sheet — the quiet one left, the main one right. */
export function DecisionActions({ children }: { children: ReactNode }) {
  const { sheet } = useContext(ShellContext);
  return (
    <div
      className={cn("mt-1.5 flex items-center gap-1.5", sheet ? "justify-between" : "justify-end")}
    >
      {children}
    </div>
  );
}

/** One decision over the screen: a dialog (or a confirmation) in the middle; a bottom sheet in the narrow window. */
export function DecisionShell({
  open,
  alert,
  width,
  children,
}: {
  open: boolean;
  alert?: boolean;
  width?: number;
  children: ReactNode;
}) {
  const { actions } = useCompare();
  const wide = useIsWide();
  const onOpenChange = (o: boolean) => {
    if (!o) actions.setSheet(null);
  };
  const body = open && children;
  if (!wide) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="bottom"
          handle
          showCloseButton={false}
          className="max-h-[88dvh] overflow-y-auto"
        >
          <ShellContext.Provider value={SHEET}>{body}</ShellContext.Provider>
        </SheetContent>
      </Sheet>
    );
  }
  if (alert) {
    return (
      <AlertDialog open={open} onOpenChange={onOpenChange}>
        <AlertDialogContent style={width ? { maxWidth: `min(${width}px, calc(100% - 2rem))` } : {}}>
          <ShellContext.Provider value={ALERT}>{body}</ShellContext.Provider>
        </AlertDialogContent>
      </AlertDialog>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent width={width} className="max-h-[calc(100dvh-4rem)] overflow-y-auto">
        <ShellContext.Provider value={DIALOG}>{body}</ShellContext.Provider>
      </DialogContent>
    </Dialog>
  );
}
