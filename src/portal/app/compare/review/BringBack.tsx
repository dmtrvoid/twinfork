// The comments are saved in the branch and the agent has
// not taken them — the plaque and the four ways to bring the agent back, in the «Send back to agent» dialog.
import { NOT_TAKEN, type Piece } from "../../../../text/review-words.js";
import { useCompare } from "../model";

const piece = (p: Piece, k: number) =>
  typeof p === "string" ? (
    p
  ) : (
    <span key={k} className="font-mono">
      {p.code}
    </span>
  );

/** Where the branch is checked out, when the portal knows it (an agent's worktree); else the steps say «the branch's folder». */
function useBranchFolder(): string | undefined {
  const { state } = useCompare();
  const source = state.pair?.source;
  return source?.kind === "worktree" ? source.path : undefined;
}

export function BringBack() {
  const folder = useBranchFolder();
  return (
    <div className="flex flex-col gap-2" data-testid="not-taken">
      <p
        className="rounded-lg bg-kind-changed-soft px-2.5 py-2 font-semibold text-kind-changed-ink"
        data-testid="not-taken-plaque"
      >
        {NOT_TAKEN.plaque}
      </p>
      <div className="rounded-lg bg-sunk px-2.5 py-2">
        <div className="font-semibold">{NOT_TAKEN.title}</div>
        <ol className="mt-1 list-decimal pl-4" data-testid="not-taken-steps">
          {NOT_TAKEN.steps(folder).map((step, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: four fixed steps
            <li key={i} className="break-words">
              {step.map(piece)}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
