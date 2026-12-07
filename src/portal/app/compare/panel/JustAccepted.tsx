// «Just accepted» on top of «Decide»: the three newest
// accepts still standing, the newest first, each with «↶ Undo»; U takes back the top one (keys.ts, the same `lastTaken`).
// The older rows are faint, so the eye goes to the top one and to the list under them.
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { groupTitle } from "../../../../compare/groups.js";
import { capOf } from "../../../../compare/keytable.js";
import type { Entry } from "../../../../compare/list.js";
import { describeSubject } from "../../../../review/subject.js";
import { GROUP, JUST } from "../../../../text/group-words.js";
import { decides } from "../fresh-press";
import { headline } from "../headline";
import { useCompare } from "../model";
import { useSay } from "../review/ItemActions";
import { type Taken, takeBack } from "./just-accepted";

export function JustAccepted({
  rows,
  entries,
}: {
  rows: readonly Taken[];
  entries: readonly Entry[];
}) {
  if (!rows.length) return null;
  return (
    <section data-testid="just-accepted" className="flex flex-col gap-1.25 px-1 pt-2.5">
      <div className="flex justify-between text-meta text-muted-foreground">
        <span>{JUST.head}</span>
        <span>{JUST.topKey(capOf("undo-accept"))}</span>
      </div>
      {rows.map((r, i) => (
        <TakenLine key={r.key} row={r} entries={entries} top={i === 0} />
      ))}
    </section>
  );
}

/** One accept of the block: «✓ name · accepted · ↶ Undo», the top one with its key. A group's undo takes every member back. */
function TakenLine({ row, entries, top }: { row: Taken; entries: readonly Entry[]; top: boolean }) {
  const { actions } = useCompare();
  const { say, busy, error, can } = useSay();
  if (!can) return null;
  const group = row.kind === "group";
  const name = group ? groupTitle(row.group, entries) : describeSubject(row.entry).title;
  const n = row.ids.length;
  return (
    <div
      data-testid={group ? `group-accepted:${row.group.key}` : `item-accepted:${row.entry.uid}`}
      data-top={top || undefined}
      className={cn(
        "flex items-center gap-1.5 rounded-md border border-border bg-sunk px-2 py-1.5 text-meta",
        !top && "opacity-70",
      )}
    >
      <span
        aria-hidden
        className="grid size-3.5 shrink-0 place-items-center rounded-full bg-foreground text-[9px] font-black text-background"
      >
        ✓
      </span>
      <span className="min-w-0 flex-1 truncate text-ui text-foreground" title={name}>
        {group ? name : headline(row.entry).main}
        <span className="text-muted-foreground">
          {" "}
          · {group ? GROUP.justAccepted(n) : JUST.accepted}
        </span>
      </span>
      <Button
        variant={top ? "soft" : "ghost"}
        size="22"
        disabled={busy}
        {...decides(group ? `group-undo:${row.group.key}:${n}` : `item-undo:${row.entry.uid}`)}
        title={group ? GROUP.undoName(n, name) : JUST.undoName(name)}
        aria-keyshortcuts={top ? capOf("undo-accept") : undefined}
        onClick={() => void takeBack(row, { say, select: actions.select })}
      >
        {GROUP.undoShort}
        {top && (
          <Kbd variant="quiet" aria-hidden>
            {capOf("undo-accept")}
          </Kbd>
        )}
      </Button>
      {error && <span className="font-medium text-danger">{error}</span>}
    </div>
  );
}
