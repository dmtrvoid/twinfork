// The review sidebar of the workspace on the shell, no box. Open — 208 px: «Twinfork» and its chevron (B), the repository's
// name as a caption (one keeper per repository, nothing to
// switch), the sections of reviews and branches (branches/ReviewsList.tsx), «Shortcuts ?» and the theme at the foot.
// Folded — a 34 px rail: the logo, the chevron, a cell of 26 for each review (its state's icon, the open one ringed
// in the colour of the version on top), and the foot's two buttons. It reads the open review from the address
// (selection.ts) and takes the same rows of data as the list (pairs/use-review-rows.ts).
import { Folder, Keyboard } from "lucide-react";
import { Kbd } from "@/components/ui/kbd";
import { Rail, RailCell, StateIcon } from "@/components/work";
import { cn } from "@/lib/utils";
import { capOf } from "../../../compare/keytable.js";
import { KEY_HINT } from "../../../text/key-words.js";
import { SIDEBAR } from "../../../text/shell-words.js";
import { UPDATE } from "../../../text/update-words.js";
import { ReviewsList } from "../branches/ReviewsList";
import { usePairs } from "../pairs/store";
import { useReviewRows } from "../pairs/use-review-rows";
import { ThemeButton } from "../theme";
import { FoldToggle } from "./FoldToggle";
import { useFold } from "./folds";
import { Logo } from "./Logo";
import { useSelection } from "./selection";
import { toggleShortcuts } from "./shortcuts-state";

const FOOT_BUTTON =
  "grid size-5.5 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground [&_svg]:size-3.25";

/** «Shortcuts ?» at the foot (the sheet of keys); in the rail — its icon alone. */
function ShortcutsFoot({ short = false }: { short?: boolean }) {
  return (
    <button
      type="button"
      aria-label={SIDEBAR.shortcutsLabel}
      title={KEY_HINT.shortcuts}
      aria-keyshortcuts={capOf("help")}
      onClick={toggleShortcuts}
      className={cn(
        "flex h-5.5 shrink-0 items-center gap-1.5 rounded-md text-meta text-muted-foreground hover:text-foreground",
        short ? FOOT_BUTTON : "pr-1",
      )}
    >
      <span className={short ? undefined : FOOT_BUTTON}>
        <Keyboard aria-hidden />
      </span>
      {!short && (
        <>
          {SIDEBAR.shortcuts}{" "}
          <Kbd variant="quiet" aria-hidden>
            {capOf("help")}
          </Kbd>
        </>
      )}
    </button>
  );
}

/** The folded sidebar: a cell for each review, newest first, those without a branch after the rest. */
function SidebarRail() {
  const rows = useReviewRows();
  const { selected, open } = useSelection();
  return (
    <Rail of="sidebar" role="navigation" aria-label={SIDEBAR.navLabel} data-testid="sidebar">
      <Logo className="mt-0.75 mb-0.5" />
      <FoldToggle of="sidebar" />
      <div
        data-testid="rail-cells"
        className="mt-1.5 flex min-h-0 flex-col items-center gap-1.5 overflow-y-auto py-0.5"
      >
        {[...rows.reviews, ...rows.gone].map((r) => (
          <RailCell
            key={r.hash}
            label={`${r.branch}, ${r.word}`}
            current={selected === r.hash}
            onClick={() => open(r.hash)}
            data-testid={`rail-cell:${r.branch}`}
          >
            <StateIcon state={r.state} accepted={r.accepted} />
          </RailCell>
        ))}
      </div>
      <div className="mt-auto flex flex-col items-center gap-0.5">
        <ShortcutsFoot short />
        <ThemeButton className={FOOT_BUTTON} />
      </div>
    </Rail>
  );
}

export function Sidebar() {
  const folded = useFold("sidebar");
  const { meta } = usePairs();
  const { selected, open } = useSelection();
  if (folded) return <SidebarRail />;
  return (
    <nav
      aria-label={SIDEBAR.navLabel}
      data-testid="sidebar"
      className="flex w-52 shrink-0 flex-col px-0.5 pt-0.5"
    >
      <div className="flex h-7.5 shrink-0 items-center gap-1.75 pr-1 pl-2">
        <Logo />
        <span className="text-ui font-semibold">{SIDEBAR.brand}</span>
        <FoldToggle of="sidebar" className="ml-auto" />
      </div>
      {meta.repo && (
        <div
          data-testid="repo"
          className="flex h-6.5 shrink-0 items-center gap-1.75 px-2 text-ui [&_svg]:size-3.25"
        >
          <Folder aria-hidden className="shrink-0 text-muted-foreground" strokeWidth={1.8} />
          <span className="min-w-0 truncate">{meta.repo}</span>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        <ReviewsList selected={selected} onOpen={(row) => open(row.hash)} />
      </div>
      {meta.update && (
        <div
          data-testid="update"
          className="shrink-0 border-t px-2 py-1.5 text-meta text-muted-foreground"
        >
          <div>{UPDATE.portal(meta.update)}</div>
          <code className="font-mono">{UPDATE.portalCommand}</code>
        </div>
      )}
      <div className="flex shrink-0 items-center gap-0.5 border-t px-0.5 py-1.5">
        <ShortcutsFoot />
        <ThemeButton className={cn(FOOT_BUTTON, "ml-auto")} />
      </div>
    </nav>
  );
}
