// What is left of the branch's changes, by name, in the merge dialog (merge-groups.ts): a group for each thing the person can do
// about it, under its head and number. A group with nothing in it is not there.
import { MERGE } from "../../../../text/pile-words.js";
import type { GroupRow, MergeGroups } from "./merge-groups";

function Group({
  id,
  head,
  rows,
  open = true,
}: {
  id: string;
  head: string;
  rows: readonly GroupRow[];
  /** Each row is a thing to do; false — one press takes them all. */
  open?: boolean;
}) {
  if (!rows.length) return null;
  return (
    <section data-merge-group={id}>
      <div className="font-semibold" data-merge-head>
        {head}
      </div>
      <ul className="m-0 mt-0.5 list-none space-y-0.5 p-0 text-left">
        {rows.map((r) => (
          <li key={r.id} className="flex gap-1.5" data-merge-row={r.id}>
            <span aria-hidden className="w-3.5 shrink-0 text-center">
              {open && "○"}
            </span>
            <span className="min-w-0 wrap-anywhere text-foreground">
              {r.n !== undefined && `${r.n} · `}
              {r.name}
              {r.why && <span className="text-muted-foreground"> — {r.why}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MergeLeft({ groups: { notShown, shown, same, notRead } }: { groups: MergeGroups }) {
  if (!notShown.length && !shown.length && !same.length && !notRead.length) return null;
  return (
    <div className="max-h-[45dvh] space-y-2 overflow-y-auto" data-testid="merge-left">
      <Group id="not-shown" head={MERGE.notShown(notShown.length)} rows={notShown} />
      <Group id="shown" head={MERGE.notDecided(shown.length)} rows={shown} />
      <Group id="same" head={MERGE.same(same.length)} rows={same} open={false} />
      <Group id="not-read" head={MERGE.notRead(notRead.length)} rows={notRead} />
    </div>
  );
}
