// A branch with no review, in the sidebar's «Branches». Wide: the name alone, mono, 22 high;
// «Start review» stands at the right under the pointer, or at the keyboard's focus; the rest — the subject, the
// commits, the marks — is a card beside the row (nothing pressed in it). On the narrow window there is no pointer:
// three lines (name, subject, «N commits · date»), the marks and the button always.
import { Button } from "@/components/ui/button";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { AGENT_MARK, SIDEBAR } from "../../../text/shell-words.js";
import type { BranchInfo } from "../../../types.js";
import { ActionError, branchScope } from "../pairs/action-errors";
import { BranchMarks } from "./BranchMarks";
import { branchLine } from "./format";
import type { StartReview } from "./start";

type RowProps = {
  branch: BranchInfo;
  root: string;
  start: StartReview;
};

/** The button: «Start review», «Starting…» while the keeper answers. */
function StartButton({
  branch,
  start,
  className,
}: Omit<RowProps, "root"> & { className?: string }) {
  const busy = start.busy === branch.name;
  return (
    <Button
      variant="soft"
      size="22"
      disabled={busy}
      data-busy={busy ? "" : undefined}
      onClick={() => void start.begin(branch.name)}
      className={className}
    >
      {busy ? SIDEBAR.starting : SIDEBAR.startReview}
    </Button>
  );
}

/** The wide sidebar's row, and the card it shows beside it. */
function WideRow({ branch, root, start }: RowProps) {
  return (
    <div data-branch={branch.name} data-testid={`branch:${branch.name}`}>
      <HoverCard>
        <HoverCardTrigger asChild>
          <div className="group/row flex h-5.5 items-center gap-1 rounded-md pl-2 hover:bg-sunk focus-within:bg-sunk">
            <span className="min-w-0 flex-1 truncate font-mono text-meta text-muted-foreground group-hover/row:text-foreground group-focus-within/row:text-foreground">
              {branch.name}
            </span>
            {!!branch.agents?.length && (
              <span
                data-testid="branch-agent"
                title={AGENT_MARK.connected(branch.agents[0]?.agent ?? "")}
                className="size-1.5 shrink-0 rounded-full bg-agent group-hover/row:hidden group-focus-within/row:hidden"
              />
            )}
            <StartButton
              branch={branch}
              start={start}
              className="mr-px h-4.75 shrink-0 bg-pane px-1.75 text-meta opacity-0 shadow-edge ring-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 data-[busy]:opacity-100"
            />
          </div>
        </HoverCardTrigger>
        <HoverCardContent data-testid="hover-card">
          <div className="font-mono text-ui font-medium">{branch.name}</div>
          <div className="mt-0.5 text-ui">{branch.subject}</div>
          <div className="mt-px text-meta text-muted-foreground">{branchLine(branch)}</div>
          <BranchMarks branch={branch} root={root} className="mt-2" />
        </HoverCardContent>
      </HoverCard>
      <ActionError scope={branchScope(branch.name)} dense className="mx-px mt-0.5 mb-1" />
    </div>
  );
}

/** The narrow window's row: everything a pointer would have shown, and the button. */
function NarrowRow({ branch, root, start }: RowProps) {
  return (
    <div
      data-branch={branch.name}
      data-testid={`branch:${branch.name}`}
      className="flex flex-wrap items-start gap-x-2 gap-y-1.5 rounded-md px-2 py-1.5"
    >
      <div className="min-w-0 flex-1">
        <div className="truncate font-mono text-ui font-medium">{branch.name}</div>
        <div className="truncate text-ui">{branch.subject}</div>
        <div className="text-meta text-muted-foreground">{branchLine(branch)}</div>
      </div>
      <StartButton branch={branch} start={start} className="shrink-0" />
      <BranchMarks branch={branch} root={root} className="w-full" />
      <ActionError scope={branchScope(branch.name)} dense className="w-full" />
    </div>
  );
}

export function BranchRow({ narrow, ...props }: RowProps & { narrow: boolean }) {
  return narrow ? <NarrowRow {...props} /> : <WideRow {...props} />;
}
