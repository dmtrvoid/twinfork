// The list of a review made of the branch's edits: what the page on screen shows, then the one it was opened for if it does not
// show it, then the rest in the order the person goes (compare/walk.ts), then — hardly ever — a difference no edit explains. Every edit is here from the first second, before any page is opened.
import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { EditRow } from "../../../../compare/edit-rows.js";
import type { Entry } from "../../../../compare/list.js";
import { EDIT_WORDS } from "../../../../text/edit-words.js";
import { SECTION_WORDS } from "../../../../text/group-words.js";
import { NOTHING_CHANGED } from "../../../../text/nothing-changed-words.js";
import { FIX_ROUND } from "../../../../text/review-words.js";
import { EditCard } from "./EditCard";
import { EntryCard } from "./ItemCard";
import type { CardMode } from "./RowParts";

export function EditList({
  fixed,
  here,
  same,
  now,
  next,
  loose,
  waiting,
  mode,
  faint,
}: {
  /** The agent's fixes to check: first, wherever they show. */
  fixed: EditRow[];
  here: EditRow[];
  /** The page in front is the same in both versions: said where its changes would stand. */
  same: boolean;
  /** In hand, and the page opened for it does not show it: the first of `next`, under a head of its own. */
  now?: EditRow;
  next: EditRow[];
  loose: Entry[];
  /** A difference just found, its edit not told yet. */
  waiting: boolean;
  mode: Exclude<CardMode, "aside">;
  faint: boolean;
}) {
  const cards = (rows: EditRow[]) => rows.map((r) => <EditCard key={r.uid} row={r} mode={mode} />);
  const rest = next.filter((r) => r !== now);
  return (
    <div className={cn(faint && "opacity-50")} data-testid="edit-list">
      <Part id="fixes" title={FIX_ROUND.section} n={fixed.length}>
        {cards(fixed)}
      </Part>
      {same ? (
        <section data-section="same">
          <div className="px-1 pt-2.5 text-caption text-muted-foreground uppercase">
            {SECTION_WORDS.head(EDIT_WORDS.here, 0)}
          </div>
          <p className="m-0 px-1 pt-1.5 text-ui font-medium">{NOTHING_CHANGED.all}.</p>
        </section>
      ) : (
        <Part id="here" title={EDIT_WORDS.here} n={here.length}>
          {cards(here)}
        </Part>
      )}
      {waiting && (
        <p
          data-testid="edit-waiting"
          className="m-0 flex items-center gap-1.5 px-1 pt-1.75 text-meta text-muted-foreground"
        >
          <Loader2 aria-hidden className="size-3 shrink-0 animate-spin" />
          {EDIT_WORDS.waiting}
        </p>
      )}
      <Part id="now" title={EDIT_WORDS.now} n={now ? 1 : 0}>
        {now && cards([now])}
      </Part>
      <Part id="next" title={EDIT_WORDS.next} n={rest.length}>
        {cards(rest)}
      </Part>
      <Part id="loose" title={EDIT_WORDS.loose} note={EDIT_WORDS.looseWhy} n={loose.length}>
        {loose.map((e) => (
          <EntryCard key={e.uid} entry={e} mode={mode} />
        ))}
      </Part>
    </div>
  );
}

function Part({
  id,
  title,
  note,
  n,
  children,
}: {
  id: string;
  title: string;
  note?: string;
  n: number;
  children: ReactNode;
}) {
  if (!n) return null;
  return (
    <section data-section={id}>
      <div className="px-1 pt-2.5 text-caption text-muted-foreground uppercase">
        {/* «Now» is the one in hand: nothing to count. */}
        {id === "now" ? title : SECTION_WORDS.head(title, n)}
      </div>
      {note && <p className="m-0 px-1 pt-0.5 text-meta text-muted-foreground">{note}</p>}
      <ul className="m-0 flex list-none flex-col gap-1.25 p-0 pt-1.5">{children}</ul>
    </section>
  );
}
