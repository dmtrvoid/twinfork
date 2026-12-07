// The marks of a branch: where it is open, the agent on it, what is not committed there. In the sidebar's card
//  and, on the narrow window, under the row.
import { cn } from "@/lib/utils";
import { AGENT_MARK } from "../../../text/shell-words.js";
import type { BranchInfo } from "../../../types.js";
import { dirtyLabel, pathLabel } from "./format";

/** Where the branch is open and what is not committed there: small neutral tags. */
export function BranchMarks({
  branch,
  root,
  className,
}: {
  branch: BranchInfo;
  root: string;
  className?: string;
}) {
  const co = branch.checkout;
  if (!co) return null;
  const agents = branch.agents ?? [];
  const tag =
    "inline-flex h-5.25 max-w-full items-center gap-1 truncate rounded-md bg-sunk px-2 text-meta whitespace-nowrap ring-1 ring-border ring-inset";
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      <span data-branch-mark={co.kind} data-testid={`branch-mark:${co.kind}`} className={tag}>
        {co.kind === "worktree" ? (
          <>
            in worktree{" "}
            <span className="truncate font-mono text-caption text-muted-foreground">
              {pathLabel(co.path, root)}
            </span>
          </>
        ) : (
          "checked out in main checkout"
        )}
      </span>
      {agents.map((a) => (
        <span
          key={a.id}
          data-branch-mark="agent"
          data-testid="branch-mark:agent"
          className={cn(tag, "bg-agent-soft text-agent-ink")}
        >
          {AGENT_MARK.connected(a.agent)}
        </span>
      ))}
      {agents.length > 0 && !co.dirty && !branch.ahead && (
        <span data-branch-mark="quiet" className={cn(tag, "bg-pane text-muted-foreground")}>
          {AGENT_MARK.noChanges}
        </span>
      )}
      {co.dirty > 0 && (
        <span
          data-branch-mark="dirty"
          data-testid="branch-mark:dirty"
          className={cn(tag, "bg-pane font-medium")}
        >
          {dirtyLabel(co.dirty)}
        </span>
      )}
    </div>
  );
}
