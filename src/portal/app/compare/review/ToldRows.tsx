// The changes of a branch told as such, by where the person stands on them, as the dialogs of the decision name them: what goes to
// the agent with the comments (`ToldOutgoing`), what keeps the merge from being whole (`ToldOpen`). The lists are the keeper's
// (`Readiness.told`) — the same the head counts and `feedback.md` says.
import { useState } from "react";
import type { ToldRow, ToldStanding } from "../../../../review/types.js";
import { withoutSeeing } from "../../../../text/hold-words.js";
import { TOLD_COUNT } from "../../../../text/review-words.js";

/** So many are named before «N more». */
const NAMED = 3;

function Box({
  id,
  title,
  rows,
  tail,
}: {
  id: string;
  title: string;
  rows: readonly ToldRow[];
  /** After each name. */
  tail?: (r: ToldRow) => string | undefined;
}) {
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  // One more than named would be folded into a word as long as its name.
  const shown = all || rows.length <= NAMED + 1 ? rows : rows.slice(0, NAMED);
  return (
    <div className="rounded-lg border px-2 py-1.5 text-ui" data-testid={id}>
      <div className="font-medium">{title}</div>
      <ul className="m-0 mt-0.5 max-h-40 list-none overflow-y-auto p-0 text-muted-foreground">
        {shown.map((r) => (
          <li key={r.n} className="wrap-anywhere" data-change={r.n}>
            {r.n} · {r.name}
            {tail?.(r)}
          </li>
        ))}
      </ul>
      {shown.length < rows.length && (
        <button
          type="button"
          className="cursor-pointer text-meta text-muted-foreground underline decoration-border underline-offset-3"
          onClick={() => setAll(true)}
        >
          {TOLD_COUNT.more(rows.length - shown.length)}
        </button>
      )}
    </div>
  );
}

/** Of a change not accepted whole: which of its parts are. */
const partsTaken = (r: ToldRow): string | undefined =>
  r.parts?.length ? ` — ${TOLD_COUNT.partsTaken(r.parts)}` : undefined;

/** What the agent is told besides the comments: what to leave, and what is not decided yet. */
export function ToldOutgoing({ told }: { told: ToldStanding }) {
  return (
    <>
      <Box
        id="outgoing-accepted"
        title={TOLD_COUNT.acceptedBox}
        rows={told.accepted}
        tail={(r) => (r.unseen ? ` — ${withoutSeeing(1)}` : undefined)}
      />
      <Box id="outgoing-open" title={TOLD_COUNT.openBox} rows={told.open} tail={partsTaken} />
    </>
  );
}

/** The changes not accepted, in the merge's dialog: which wait for the person, which for the agent. */
export function ToldOpen({ told }: { told: ToldStanding }) {
  const rows = [
    ...told.commented.map((r) => ({ r, glyph: "✎", why: TOLD_COUNT.waits })),
    ...told.open.map((r) => ({ r, glyph: "○", why: TOLD_COUNT.notDecided })),
  ].sort((a, b) => a.r.n - b.r.n);
  if (!rows.length) return null;
  return (
    <ul
      className="m-0 max-h-[38dvh] list-none space-y-0.5 overflow-y-auto p-0 text-left"
      data-testid="open-changes"
    >
      {rows.map(({ r, glyph, why }) => (
        <li key={r.n} className="flex gap-1.5" data-change={r.n}>
          <span className="w-3.5 shrink-0 text-center">{glyph}</span>
          <span className="min-w-0 wrap-anywhere text-foreground">
            {r.n} · {r.name} <span className="text-muted-foreground">— {why}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
