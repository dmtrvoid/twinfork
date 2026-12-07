// The narrow window's start: no sidebar
// there, so the sections of the sidebar are the whole page — «Twinfork · branches» and the repository's name on
// top, the reviews and the branches under it, a «Start review» on every branch (nobody points here). A review that
// is up opens its comparison; one that is not opens its status, which has the buttons the row has no room for.
import { SIDEBAR } from "../../../text/shell-words.js";
import { Column, Repo, TopBar } from "../pairs/parts";
import type { ReviewRow } from "../pairs/review-rows";
import { usePairs } from "../pairs/store";
import { navigate } from "../router";
import { Logo } from "../shell/Logo";
import { ReviewsList } from "./ReviewsList";

/** Where a click on a review's row takes the narrow window. */
export const narrowOpenPath = (row: Pick<ReviewRow, "hash" | "state">): string =>
  row.state === "ready" ? `/pair/${row.hash}/compare` : `/pair/${row.hash}`;

export function BranchesPage() {
  const { meta } = usePairs();
  return (
    <Column>
      <TopBar>
        <Logo />
        <span className="text-ui font-medium whitespace-nowrap">
          {SIDEBAR.brand}{" "}
          <span className="font-normal text-muted-foreground">· {SIDEBAR.branchesPage}</span>
        </span>
        <Repo name={meta.repo} />
      </TopBar>
      <main className="min-w-0 px-1.5 pb-6">
        <ReviewsList narrow selected={null} onOpen={(row) => navigate(narrowOpenPath(row))} />
      </main>
    </Column>
  );
}
