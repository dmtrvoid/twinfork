// What takes the item panel's place when drawing it throws: the
// screen, the toolbar and the site live on; «Reload panel» draws the panel anew, the details say what
// threw and where, and «Copy details» puts them on the clipboard for a bug report.
import { ChevronDown, TriangleAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Button } from "@/components/ui/button";
import { WORK_PANE_EDGE } from "@/components/ui/work";
import { cn } from "@/lib/utils";
import { type PanelLayout, panelFrame } from "./panel/layout";

/** The details of a failure: the error and the place, one text for the screen and the clipboard. */
export const failureDetails = (error: Error, where: string) =>
  `${error.name}: ${error.message}\n${where}`;

function PanelFallback({
  error,
  where,
  reload,
  layout,
}: {
  error: Error;
  where: string;
  reload: () => void;
  layout: PanelLayout;
}) {
  const [copied, setCopied] = useState(false);
  const details = failureDetails(error, where);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(details);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard (an insecure page): the details are on the screen to select.
    }
  };
  return (
    <aside
      aria-label="Items"
      data-panel-error
      className={cn(WORK_PANE_EDGE, panelFrame(layout), "gap-2.5 overflow-auto p-3 text-ui")}
    >
      <div className="grid size-8 place-items-center rounded-lg bg-danger/15 text-danger">
        <TriangleAlert className="size-4" />
      </div>
      <h2 className="text-title font-semibold">Something went wrong in this panel</h2>
      <p className="text-meta text-muted-foreground">
        The comparison and the rest of the portal keep working. Reload the panel to draw the list
        again.
      </p>
      <div className="flex flex-wrap gap-1.5">
        <Button variant="pri" size="24" onClick={reload}>
          Reload panel
        </Button>
        <Button variant="soft" size="24" onClick={() => void copy()}>
          {copied ? "Copied" : "Copy details"}
        </Button>
      </div>
      <details open className="group">
        <summary className="flex cursor-pointer list-none items-center text-meta text-muted-foreground">
          Details
          <ChevronDown className="ml-auto size-3.25 transition-transform group-open:rotate-180" />
        </summary>
        <pre className="mt-1.5 rounded-md bg-sunk px-2.5 py-2 font-mono text-caption leading-normal break-words whitespace-pre-wrap">
          {details}
        </pre>
      </details>
    </aside>
  );
}

/** The item panel's boundary: `where` names the place for the details («in the items panel · …»). */
export function PanelBoundary({
  where,
  layout,
  children,
}: {
  where: string;
  layout: PanelLayout;
  children: ReactNode;
}) {
  return (
    <ErrorBoundary
      fallback={(error, reload) => (
        <PanelFallback error={error} where={where} reload={reload} layout={layout} />
      )}
    >
      {children}
    </ErrorBoundary>
  );
}
