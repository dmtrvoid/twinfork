// The sections of the review sidebar: «Reviews», «Reviews without a branch» right under it,
// «Branches» (in worktrees / the others) — each folds by its chevron, the browser remembers it. The same list is
// the sidebar's body on a wide window and the page of the narrow one (`narrow`). The reviews' words come from
// `useReviewRows`, the same reading the rail's cells have.
import type { ReactNode } from "react";
import { SIDEBAR } from "../../../text/shell-words.js";
import { ReviewRow } from "../pairs/ReviewRow";
import type { ReviewRow as Row } from "../pairs/review-rows";
import { usePairs } from "../pairs/store";
import { useReviewRows } from "../pairs/use-review-rows";
import { FoldSection } from "../shell/FoldSection";
import { BranchRow } from "./BranchRow";
import { LimitDialog } from "./LimitDialog";
import { useStartReview } from "./start";
import { useBranches } from "./store";

/** «In worktrees», «Other branches · by commit date» inside «Branches»: a quiet subheading and its rows. */
function Group({
  group,
  title,
  note,
  count,
  children,
}: {
  group: "worktree" | "other";
  title: string;
  note?: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <div data-testid={`branch-group:${group}`}>
      <h3 className="flex items-baseline gap-2 px-2 pt-1.5 pb-0.5 text-caption font-normal text-muted-foreground">
        <span className="min-w-0 truncate">{title}</span>
        {note && <span className="min-w-0 flex-1 truncate">{note}</span>}
        <span className="ml-auto tabular-nums">{count}</span>
      </h3>
      {children}
    </div>
  );
}

export function ReviewsList({
  selected,
  onOpen,
  narrow = false,
}: {
  /** The review open in the canvas: its row is marked. */
  selected: string | null;
  /** Open a review: its comparison when it is up, its status when it is not (the route says where). */
  onOpen: (row: Row) => void;
  /** The narrow window's page: no pointer, so every row shows what a pointer would. */
  narrow?: boolean;
}) {
  const rows = useReviewRows();
  const { meta } = usePairs();
  const { branches } = useBranches();
  const start = useStartReview();
  const entry = (name: string) => branches.find((b) => b.name === name);
  const review = (row: Row, withBranch: boolean) => (
    <ReviewRow
      key={row.hash}
      row={row}
      root={meta.root}
      branch={withBranch ? entry(row.branch) : undefined}
      selected={selected === row.hash}
      narrow={narrow}
      start={start}
      onOpen={onOpen}
    />
  );
  const branch = (b: (typeof rows.branches)[number]) => (
    <BranchRow key={b.name} branch={b} root={meta.root} start={start} narrow={narrow} />
  );
  return (
    <>
      <div data-testid="reviews-list" className="flex flex-col pb-2">
        <FoldSection id="reviews" title={SIDEBAR.reviews} count={rows.reviews.length}>
          {rows.reviews.map((r) => review(r, true))}
        </FoldSection>
        {rows.gone.length > 0 && (
          <FoldSection
            id="reviews-gone"
            title={SIDEBAR.gone}
            count={rows.gone.length}
            testId="branch-group:gone"
          >
            {rows.gone.map((r) => review(r, false))}
          </FoldSection>
        )}
        <FoldSection id="branches" title={SIDEBAR.branches} count={rows.branches.length}>
          {rows.error && <p className="px-2 py-1 text-ui text-muted-foreground">{rows.error}</p>}
          {rows.empty && (
            <p className="px-2 py-1 text-ui leading-snug text-muted-foreground">
              {SIDEBAR.noBranches}
            </p>
          )}
          {rows.worktree.length > 0 && (
            <Group group="worktree" title={SIDEBAR.inWorktrees} count={rows.worktree.length}>
              {rows.worktree.map(branch)}
            </Group>
          )}
          {rows.other.length > 0 && (
            <Group
              group="other"
              title={SIDEBAR.otherBranches}
              note={SIDEBAR.byDate}
              count={rows.other.length}
            >
              {rows.other.map(branch)}
            </Group>
          )}
        </FoldSection>
      </div>
      <LimitDialog start={start} />
    </>
  );
}
