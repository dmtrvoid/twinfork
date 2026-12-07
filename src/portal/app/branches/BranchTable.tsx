// The branches a review can start from, in the middle of the screen while no review is open:
// what the sidebar keeps under the pointer — the whole name, the last
// commit, who made it, how much it changed — is said, and «Start review» is there without a hover. The sidebar stays as it was.
import { Button } from "@/components/ui/button";
import { AGENT_MARK, BRANCH_TABLE, SIDEBAR } from "../../../text/shell-words.js";
import type { BranchInfo } from "../../../types.js";
import { ActionError, branchScope } from "../pairs/action-errors";
import { dirtyLabel } from "./format";
import { LimitDialog } from "./LimitDialog";
import { useStartReview } from "./start";
import type { BranchTableRow } from "./table-rows";

const CELL = "py-2 pr-4 align-baseline";
const HEAD = "pb-2 pr-4 text-left text-meta font-normal text-muted-foreground";

/** «3 files +14 −3», and what is not committed where the branch is open: the review takes it too. */
function Size({ branch }: { branch: BranchInfo }) {
  const { size } = branch;
  const dirty = branch.checkout?.dirty ?? 0;
  return (
    <span className="tabular-nums">
      {size && (
        <>
          {BRANCH_TABLE.files(size.files)}
          {size.added > 0 && <span className="text-kind-added-ink"> +{size.added}</span>}
          {size.removed > 0 && <span className="text-kind-removed-ink"> −{size.removed}</span>}
        </>
      )}
      {dirty > 0 && <span className="block">{dirtyLabel(dirty)}</span>}
    </span>
  );
}

export function BranchTable({ rows }: { rows: readonly BranchTableRow[] }) {
  const start = useStartReview();
  const first = rows.find((r) => !r.starting)?.branch.name;
  return (
    <div data-testid="branch-table">
      <h1 className="text-title font-semibold">{BRANCH_TABLE.title}</h1>
      <p className="mt-0.5 text-meta text-muted-foreground">
        {SIDEBAR.byDate} · {rows.length}
      </p>
      <table className="mt-4 w-full border-collapse text-ui">
        <thead>
          <tr className="border-b">
            <th className={HEAD}>{BRANCH_TABLE.branch}</th>
            <th className={HEAD}>{BRANCH_TABLE.commit}</th>
            <th className={HEAD}>{BRANCH_TABLE.author}</th>
            <th className={HEAD}>{BRANCH_TABLE.size}</th>
            <th className="pb-2">
              <span className="sr-only">{SIDEBAR.startReview}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ branch, starting }) => {
            const busy = starting || start.busy === branch.name;
            return (
              <tr
                key={branch.name}
                data-testid={`branch-row:${branch.name}`}
                data-starting={busy || undefined}
                className="border-b"
              >
                <td className={`${CELL} max-w-80 font-mono text-meta wrap-anywhere`}>
                  {branch.name}
                  {!!branch.agents?.length && (
                    <span
                      title={AGENT_MARK.connected(branch.agents[0]?.agent ?? "")}
                      className="ml-1.5 inline-block size-1.5 rounded-full bg-agent align-middle"
                    />
                  )}
                </td>
                <td className={`${CELL} wrap-anywhere`}>
                  {branch.ahead ? (
                    branch.subject
                  ) : (
                    <span className="text-muted-foreground">{BRANCH_TABLE.noCommits}</span>
                  )}
                  <ActionError scope={branchScope(branch.name)} dense className="mt-1" />
                </td>
                <td className={`${CELL} text-muted-foreground`}>{branch.author}</td>
                <td className={`${CELL} whitespace-nowrap text-muted-foreground`}>
                  <Size branch={branch} />
                </td>
                <td className="py-1.5 text-right align-baseline">
                  <Button
                    variant={branch.name === first ? "pri" : "soft"}
                    size="22"
                    disabled={busy}
                    onClick={() => void start.begin(branch.name)}
                  >
                    {busy ? SIDEBAR.starting : SIDEBAR.startReview}
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <LimitDialog start={start} />
    </div>
  );
}
